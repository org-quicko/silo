import { EntryUtils } from "../../domain/entry-utils";
import { Scope } from "../../domain/scope";
import { SystemCollections } from "../../domain/system-collections";
import type { Logger } from "../../../logging/logger";
import type { WebhookBufferRecord } from "../../webhooks/webhook-buffer";
import type { WebhookDeliveryRecord } from "../../webhooks/webhook-delivery";
import type { WebhookRecord } from "../../webhooks/webhook-record";
import type { ServiceContext } from "../support/service-context";
import type { WebhookPayloadBuilder } from "./webhook-payload-builder";
import { WebhookStore } from "./webhook-store";
import type { WebhookWorkIndex } from "./webhook-work-index";

/**
 * Flushes due debounced `_webhook_buffers` into `_webhook_deliveries` (D116).
 *
 * Uses `buffer.generation` for a deterministic delivery id (`whb_<gen>`) and
 * `AtomicStorage` when available so buffer deletion and delivery creation land
 * in one transaction without duplicating or losing concurrent events.
 */
export class WebhookBufferFlusher {
  private readonly context: ServiceContext;
  private readonly store: WebhookStore;
  private readonly index: WebhookWorkIndex;
  private readonly payloadBuilder: WebhookPayloadBuilder;
  private readonly logger: Logger;
  private readonly getDefaultMaxAttempts: () => number;

  constructor(options: {
    context: ServiceContext;
    store: WebhookStore;
    index: WebhookWorkIndex;
    payloadBuilder: WebhookPayloadBuilder;
    logger: Logger;
    getDefaultMaxAttempts: () => number;
  }) {
    this.context = options.context;
    this.store = options.store;
    this.index = options.index;
    this.payloadBuilder = options.payloadBuilder;
    this.logger = options.logger;
    this.getDefaultMaxAttempts = options.getDefaultMaxAttempts;
  }

  async flushDue(now: Date = new Date()): Promise<string[]> {
    const dueIds = this.index.dueBufferWebhookIds(now.getTime());
    if (dueIds.length === 0) return [];

    const createdDeliveries: string[] = [];
    for (const webhookId of dueIds) {
      try {
        const deliveryId = await this.flushOne(webhookId, false, now);
        if (deliveryId) createdDeliveries.push(deliveryId);
      } catch (caught) {
        this.logger.warn("failed to flush webhook debounce buffer", {
          webhook_id: webhookId,
          message: caught instanceof Error ? caught.message : String(caught),
        });
      }
    }
    return createdDeliveries;
  }

  async flushOne(
    webhookId: string,
    force: boolean,
    now: Date = new Date(),
  ): Promise<string | null> {
    return this.context.withWriteLock(async () => {
      const bufferEntry = await this.store.findBuffer(webhookId);
      if (!bufferEntry) {
        this.index.onBufferRemoved(webhookId);
        return null;
      }

      const buffer = bufferEntry.data as WebhookBufferRecord;
      if (!force) {
        if (buffer.reason !== "debounce" || !buffer.flush_at) return null;
        if (Date.parse(buffer.flush_at) > now.getTime()) return null;
      }

      const webhookEntry = await this.store.findWebhook(webhookId);
      if (!webhookEntry || (webhookEntry.data as WebhookRecord).deleted) {
        await this.store.deleteBuffer(webhookId);
        this.index.onBufferRemoved(webhookId);
        return null;
      }

      const webhook = webhookEntry.data as WebhookRecord;
      if (!force && !webhook.enabled) return null;

      const deliveryId = WebhookBufferFlusher.deliveryIdFor(buffer.generation);
      const nowIso = now.toISOString();
      const built = this.payloadBuilder.forDigest(deliveryId, webhookId, buffer, nowIso);
      const delivery: WebhookDeliveryRecord = {
        webhook_id: webhookId,
        webhook_name: webhook.name,
        url: webhook.url,
        method: webhook.method,
        event: "webhook.digest",
        status: "pending",
        payload: built.envelope,
        payload_json: built.json,
        payload_truncated: built.truncated,
        visibility: built.visibility,
        attempts: 0,
        max_attempts: webhook.retry_policy.max_attempts ?? this.getDefaultMaxAttempts(),
        claim_token: null,
        claimed_at: null,
        next_attempt_at: nowIso,
        last_http_status: null,
        last_error: null,
        last_duration_ms: null,
        last_response_snippet: null,
        history: [],
        completed_at: null,
        expires_at: null,
      };

      const deliveryEntry = {
        id: deliveryId,
        project: Scope.System.project,
        env: Scope.System.env,
        collection: SystemCollections.WebhookDeliveries,
        rev: 1,
        seq: 0,
        created_at: now,
        updated_at: now,
        data: delivery,
      };

      await this.store.commitOrSequential(
        {
          preconditions: [
            {
              kind: "entry",
              scope: Scope.System,
              collection: SystemCollections.WebhookBuffers,
              id: bufferEntry.id,
              seq: bufferEntry.seq,
            },
            {
              kind: "entry",
              scope: Scope.System,
              collection: SystemCollections.WebhookDeliveries,
              id: deliveryId,
              seq: null,
            },
          ],
          writes: [
            { kind: "put", entry: deliveryEntry, derived: { usages: [], search: null } },
            {
              kind: "delete",
              scope: Scope.System,
              collection: SystemCollections.WebhookBuffers,
              id: bufferEntry.id,
            },
          ],
        },
        async () => {
          const existing = await this.store.findDelivery(deliveryId);
          if (!existing) await this.store.putDelivery(deliveryId, delivery);
          await this.store.deleteBuffer(webhookId);
        },
      );

      this.index.onBufferRemoved(webhookId);
      this.index.onDeliveryChanged(deliveryId, delivery);
      return deliveryId;
    });
  }

  static deliveryIdFor(generation: string): string {
    return `whb_${generation}`;
  }
}
