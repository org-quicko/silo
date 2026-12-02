import type { WebhooksConfig } from "../../../config/webhooks-config";
import type { Entry } from "../../domain/entry";
import { EntryUtils } from "../../domain/entry-utils";
import type { Logger } from "../../../logging/logger";
import { WebhookBackoff } from "../../webhooks/webhook-backoff";
import type { WebhookAttemptRecord, WebhookDeliveryRecord } from "../../webhooks/webhook-delivery";
import type { WebhookRecord } from "../../webhooks/webhook-record";
import { WebhookSigner } from "../../webhooks/webhook-signer";
import type { WebhookTransport } from "../../webhooks/webhook-transport";
import type { ServiceContext } from "../support/service-context";
import { WebhookStore } from "./webhook-store";
import type { WebhookWorkIndex } from "./webhook-work-index";

/**
 * Executes one delivery attempt with a strict claim -> send -> finalize protocol
 * so concurrent ticks, cancellations, and deletions cannot corrupt state (D116).
 */
export class WebhookDeliverer {
  private readonly context: ServiceContext;
  private readonly store: WebhookStore;
  private readonly index: WebhookWorkIndex;
  private readonly logger: Logger;
  private readonly getConfig: () => WebhooksConfig;
  private readonly getTransport: () => WebhookTransport;
  private readonly getVersion: () => string;

  constructor(options: {
    context: ServiceContext;
    store: WebhookStore;
    index: WebhookWorkIndex;
    logger: Logger;
    getConfig: () => WebhooksConfig;
    getTransport: () => WebhookTransport;
    getVersion: () => string;
  }) {
    this.context = options.context;
    this.store = options.store;
    this.index = options.index;
    this.logger = options.logger;
    this.getConfig = options.getConfig;
    this.getTransport = options.getTransport;
    this.getVersion = options.getVersion;
  }

  /**
   * Executes one attempt for `deliveryId` (or returns immediately if ineligible).
   * Used both by the async `WebhookDispatcher` and synchronous `/test` / `?sync=true`.
   */
  async executeOne(
    deliveryId: string,
    signal?: AbortSignal,
    now: Date = new Date(),
  ): Promise<Entry | null> {
    const config = this.getConfig();
    if (!config.enabled) return null;

    const claimed = await this.claim(deliveryId, now);
    if (!claimed) return null;

    const { attemptNumber, claimToken, webhook, delivery } = claimed;
    const timeoutMs = webhook.retry_policy.timeout_ms ?? config.timeout_ms;
    const startedAt = new Date();
    const timestampSec = String(Math.floor(startedAt.getTime() / 1000));

    const headers: Record<string, string> = {
      ...webhook.headers,
      "Content-Type": "application/json",
      "User-Agent": `silo-webhooks/${this.getVersion()}`,
      [WebhookSigner.EventHeader]: delivery.event,
      [WebhookSigner.DeliveryHeader]: deliveryId,
      [WebhookSigner.WebhookIdHeader]: delivery.webhook_id,
      [WebhookSigner.TimestampHeader]: timestampSec,
      [WebhookSigner.AttemptHeader]: String(attemptNumber),
    };
    if (webhook.secret) {
      headers[WebhookSigner.SignatureHeader] = WebhookSigner.sign(
        webhook.secret,
        timestampSec,
        delivery.payload_json,
      );
    }

    let attemptRecord: WebhookAttemptRecord;
    let retryAfterHeader: string | null = null;
    let succeeded = false;
    let retryable = false;

    try {
      const response = await this.getTransport().send(
        {
          url: webhook.url,
          method: webhook.method,
          headers,
          body: delivery.payload_json,
          timeoutMs,
          allowPrivateUrls: config.allow_private_urls,
        },
        signal,
      );

      succeeded = response.status >= 200 && response.status < 300;
      retryable = !succeeded && WebhookBackoff.isRetryableStatus(response.status);
      retryAfterHeader = response.headers["retry-after"] ?? null;
      const snippet = WebhookDeliverer.redactSnippet(response.bodySnippet, webhook);
      attemptRecord = {
        attempt: attemptNumber,
        started_at: startedAt.toISOString(),
        duration_ms: response.durationMs,
        http_status: response.status,
        error: succeeded ? null : `HTTP ${response.status}`,
        response_snippet: snippet || null,
      };
    } catch (caught) {
      const durationMs = Math.max(0, Date.now() - startedAt.getTime());
      const message = caught instanceof Error ? caught.message : String(caught);
      // Do not burn retry behavior on an aborted shutdown/deletion if aborted externally.
      retryable = !signal?.aborted;
      attemptRecord = {
        attempt: attemptNumber,
        started_at: startedAt.toISOString(),
        duration_ms: durationMs,
        http_status: null,
        error: message,
        response_snippet: null,
      };
    }

    return this.finalize(deliveryId, claimToken, attemptRecord, {
      succeeded,
      retryable,
      retryAfterHeader,
      aborted: Boolean(signal?.aborted),
    });
  }

  private async claim(deliveryId: string, now: Date = new Date()): Promise<{
    attemptNumber: number;
    claimToken: string;
    webhook: WebhookRecord;
    delivery: WebhookDeliveryRecord;
  } | null> {
    return this.context.withWriteLock(async () => {
      const entry = await this.store.findDelivery(deliveryId);
      if (!entry) {
        this.index.onDeliveryRemoved(deliveryId);
        return null;
      }

      const delivery = entry.data as WebhookDeliveryRecord;
      if (delivery.status !== "pending" && delivery.status !== "retrying") {
        this.index.onDeliveryChanged(deliveryId, delivery);
        return null;
      }

      if (delivery.next_attempt_at && Date.parse(delivery.next_attempt_at) > now.getTime()) {
        return null;
      }

      const webhookEntry = await this.store.findWebhook(delivery.webhook_id);
      if (!webhookEntry || (webhookEntry.data as WebhookRecord).deleted) {
        const cancelled: WebhookDeliveryRecord = {
          ...delivery,
          status: "cancelled",
          claim_token: null,
          claimed_at: null,
          next_attempt_at: null,
          completed_at: now.toISOString(),
          expires_at: this.expiryStamp(now),
          last_error: "webhook was deleted",
        };
        await this.store.putDelivery(deliveryId, cancelled, entry);
        this.index.onDeliveryChanged(deliveryId, cancelled);
        return null;
      }

      const webhook = webhookEntry.data as WebhookRecord;
      // Disabled webhooks do not run scheduled/action deliveries, though explicit `/test` can still run.
      if (!webhook.enabled && delivery.event !== "webhook.test") {
        return null;
      }

      const claimToken = EntryUtils.newID();
      const attemptNumber = delivery.attempts + 1;
      const delivering: WebhookDeliveryRecord = {
        ...delivery,
        status: "delivering",
        attempts: attemptNumber,
        claim_token: claimToken,
        claimed_at: now.toISOString(),
        // Refresh url/method in case the endpoint was edited before retry.
        url: webhook.url,
        method: webhook.method,
        webhook_name: webhook.name,
      };
      await this.store.putDelivery(deliveryId, delivering, entry);
      this.index.onDeliveryChanged(deliveryId, delivering);
      return { attemptNumber, claimToken, webhook, delivery: delivering };
    });
  }

  private async finalize(
    deliveryId: string,
    claimToken: string,
    attemptRecord: WebhookAttemptRecord,
    outcome: {
      succeeded: boolean;
      retryable: boolean;
      retryAfterHeader: string | null;
      aborted: boolean;
    },
  ): Promise<Entry | null> {
    return this.context.withWriteLock(async () => {
      const entry = await this.store.findDelivery(deliveryId);
      if (!entry) {
        this.index.onDeliveryRemoved(deliveryId);
        return null;
      }

      const current = entry.data as WebhookDeliveryRecord;
      if (current.claim_token !== claimToken || current.status === "cancelled") {
        // Cancelled or superseded while in flight; leave authoritative state untouched.
        return entry;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const history = [...current.history, attemptRecord];

      // If aborted due to server shutdown, leave as pending so next boot retries cleanly without losing an attempt.
      if (outcome.aborted && !outcome.succeeded) {
        const paused: WebhookDeliveryRecord = {
          ...current,
          status: "pending",
          attempts: Math.max(0, current.attempts - 1),
          claim_token: null,
          claimed_at: null,
          next_attempt_at: nowIso,
        };
        const saved = await this.store.putDelivery(deliveryId, paused, entry);
        this.index.onDeliveryChanged(deliveryId, paused);
        return saved;
      }

      let nextStatus: WebhookDeliveryRecord["status"];
      let nextAttemptAt: string | null = null;
      let completedAt: string | null = null;
      let expiresAt: string | null = null;

      if (outcome.succeeded) {
        nextStatus = "succeeded";
        completedAt = nowIso;
        expiresAt = this.expiryStamp(now);
      } else if (outcome.retryable && current.attempts < current.max_attempts) {
        nextStatus = "retrying";
        const delayMs = WebhookBackoff.nextDelayMs(
          current.attempts,
          this.getConfig().retry_base_seconds,
          outcome.retryAfterHeader,
        );
        nextAttemptAt = new Date(now.getTime() + delayMs).toISOString();
      } else {
        nextStatus = "failed";
        completedAt = nowIso;
        expiresAt = this.expiryStamp(now);
      }

      const updated: WebhookDeliveryRecord = {
        ...current,
        status: nextStatus,
        claim_token: null,
        claimed_at: null,
        next_attempt_at: nextAttemptAt,
        last_http_status: attemptRecord.http_status,
        last_error: attemptRecord.error,
        last_duration_ms: attemptRecord.duration_ms,
        last_response_snippet: attemptRecord.response_snippet,
        history,
        completed_at: completedAt,
        expires_at: expiresAt,
      };
      const saved = await this.store.putDelivery(deliveryId, updated, entry);
      this.index.onDeliveryChanged(deliveryId, updated);
      if (nextStatus === "failed") {
        this.logger.warn("webhook delivery failed permanently", {
          webhook_id: current.webhook_id,
          delivery_id: deliveryId,
          event: current.event,
          attempts: current.attempts,
          error: attemptRecord.error,
        });
      }
      return saved;
    });
  }

  private expiryStamp(from: Date): string | null {
    const days = this.getConfig().delivery_retention_days;
    if (days <= 0) return null;
    return new Date(from.getTime() + days * 86_400_000).toISOString();
  }

  /** Strips configured webhook secret or custom header secret values if echoed by a receiver. */
  private static redactSnippet(snippet: string, webhook: WebhookRecord): string {
    if (!snippet) return "";
    let clean = snippet;
    const secrets: string[] = [];
    if (webhook.secret) secrets.push(webhook.secret);
    for (const value of Object.values(webhook.headers)) {
      if (value.length >= 4) secrets.push(value);
    }
    for (const secret of secrets) {
      if (clean.includes(secret)) {
        clean = clean.split(secret).join("[REDACTED]");
      }
    }
    return clean;
  }
}
