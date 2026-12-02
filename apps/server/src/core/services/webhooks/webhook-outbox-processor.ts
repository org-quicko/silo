import { WebhooksDefaults } from "../../../config/webhooks-defaults";
import type { Entry } from "../../domain/entry";
import { Scope } from "../../domain/scope";
import { SystemCollections } from "../../domain/system-collections";
import type { Logger } from "../../../logging/logger";
import type { WebhookBufferRecord } from "../../webhooks/webhook-buffer";
import type { WebhookDeliveryRecord } from "../../webhooks/webhook-delivery";
import type { WebhookOutboxRecord } from "../../webhooks/webhook-outbox-event";
import type { ServiceContext } from "../support/service-context";
import { WebhookPayloadBuilder } from "./webhook-payload-builder";
import { WebhookStore } from "./webhook-store";
import type { ActiveWebhookEntry, WebhookWorkIndex } from "./webhook-work-index";

/**
 * Consumes `_webhook_outbox` records and materializes them into either
 * immediate `_webhook_deliveries` or debounced/scheduled `_webhook_buffers`
 * (D116).
 *
 * Uses deterministic delivery IDs (`whd_<outboxId>_<webhookId>`) and records
 * `processed_webhooks` on the outbox row so crash recovery is idempotent.
 */
export class WebhookOutboxProcessor {
  private readonly context: ServiceContext;
  private readonly store: WebhookStore;
  private readonly index: WebhookWorkIndex;
  private readonly payloadBuilder: WebhookPayloadBuilder;
  private readonly logger: Logger;
  private getDefaultMaxAttempts: () => number;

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

  async processAll(now: Date = new Date()): Promise<number> {
    const ids = this.index.pendingOutboxIds();
    if (ids.length === 0) return 0;

    let processedCount = 0;
    for (const id of ids) {
      try {
        await this.processOne(id, now);
        processedCount++;
      } catch (caught) {
        this.logger.warn("failed to process webhook outbox item", {
          outbox_id: id,
          message: caught instanceof Error ? caught.message : String(caught),
        });
      }
    }
    return processedCount;
  }

  async processOne(outboxId: string, now: Date = new Date()): Promise<void> {
    const outboxEntry = await this.readOutbox(outboxId);
    if (!outboxEntry) {
      this.index.onOutboxRemoved(outboxId);
      return;
    }

    const outbox = outboxEntry.data as WebhookOutboxRecord;
    const matched = this.index.matchingWebhooks(outbox.event, outbox.scope);
    const alreadyProcessed = new Set(outbox.processed_webhooks ?? []);

    const builtPayloads = new Map<
      string,
      { active: ActiveWebhookEntry; built: Awaited<ReturnType<WebhookPayloadBuilder["forOutboxEvent"]>> }
    >();

    for (const active of matched) {
      if (alreadyProcessed.has(active.id)) continue;
      if (active.record.trigger_mode === "event" && active.record.debounce_ms === 0) {
        const deliveryId = WebhookOutboxProcessor.deterministicDeliveryId(outboxId, active.id);
        const built = await this.payloadBuilder.forOutboxEvent(
          deliveryId,
          active.id,
          active.record,
          outbox,
        );
        builtPayloads.set(active.id, { active, built });
      }
    }

    await this.context.withWriteLock(async () => {
      const currentOutbox = await this.readOutbox(outboxId);
      if (!currentOutbox) {
        this.index.onOutboxRemoved(outboxId);
        return;
      }
      const currentData = currentOutbox.data as WebhookOutboxRecord;
      const done = new Set(currentData.processed_webhooks ?? []);

      // Check queue capacity once before adding immediate deliveries.
      const pendingCount =
        builtPayloads.size > 0 ? await this.store.countPendingDeliveries() : 0;
      let remainingCapacity = Math.max(0, WebhooksDefaults.MaxPendingDeliveries - pendingCount);

      for (const active of matched) {
        if (done.has(active.id)) continue;

        // Verify the webhook wasn't deleted or disabled while building payloads.
        const freshWebhook = await this.store.findWebhook(active.id);
        if (!freshWebhook) continue;
        const freshRecord = freshWebhook.data as ActiveWebhookEntry["record"];
        if (freshRecord.deleted || !freshRecord.enabled) continue;

        if (freshRecord.trigger_mode === "scheduled_digest" || freshRecord.debounce_ms > 0) {
          await this.appendToBuffer(active.id, freshRecord, currentData, now);
          done.add(active.id);
          continue;
        }

        const prepared = builtPayloads.get(active.id);
        if (!prepared) continue;
        if (remainingCapacity <= 0) {
          this.logger.warn("webhook delivery queue capacity reached; skipping enqueue", {
            webhook_id: active.id,
            outbox_id: outboxId,
            max_pending: WebhooksDefaults.MaxPendingDeliveries,
          });
          done.add(active.id);
          continue;
        }

        const deliveryId = WebhookOutboxProcessor.deterministicDeliveryId(outboxId, active.id);
        const existingDelivery = await this.store.findDelivery(deliveryId);
        if (!existingDelivery) {
          const nowIso = now.toISOString();
          const delivery: WebhookDeliveryRecord = {
            webhook_id: active.id,
            webhook_name: freshRecord.name,
            url: freshRecord.url,
            method: freshRecord.method,
            event: currentData.event,
            status: "pending",
            payload: prepared.built.envelope,
            payload_json: prepared.built.json,
            payload_truncated: prepared.built.truncated,
            visibility: prepared.built.visibility,
            attempts: 0,
            max_attempts:
              freshRecord.retry_policy.max_attempts ?? this.getDefaultMaxAttempts(),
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
          await this.store.putDelivery(deliveryId, delivery);
          this.index.onDeliveryChanged(deliveryId, delivery);
          remainingCapacity--;
        }
        done.add(active.id);
      }

      await this.store.deleteOutbox(outboxId);
      this.index.onOutboxRemoved(outboxId);
    });
  }

  private async appendToBuffer(
    webhookId: string,
    webhook: ActiveWebhookEntry["record"],
    outbox: WebhookOutboxRecord,
    now: Date,
  ): Promise<void> {
    const existing = await this.store.findBuffer(webhookId);
    const nowIso = now.toISOString();
    const reason = webhook.trigger_mode === "scheduled_digest" ? "scheduled_digest" : "debounce";
    const vis = WebhookPayloadBuilder.visibilityForOutbox(outbox, webhook.data_mode);
    const summaryItem = {
      event: outbox.event,
      timestamp: outbox.timestamp,
      ...(outbox.scope ? { scope: outbox.scope } : {}),
      ...(outbox.subject_id ? { subject_id: outbox.subject_id } : {}),
      summary: WebhookPayloadBuilder.summaryForBuffer(outbox),
    };

    if (!existing) {
      const flushAt =
        reason === "debounce"
          ? new Date(now.getTime() + webhook.debounce_ms).toISOString()
          : null;
      const buffer: WebhookBufferRecord = {
        webhook_id: webhookId,
        reason,
        generation: WebhookStore.newDeliveryId(),
        first_event_at: nowIso,
        last_event_at: nowIso,
        flush_at: flushAt,
        event_count: 1,
        truncated: false,
        event_types: [outbox.event],
        events: [summaryItem],
        visibility: [vis],
      };
      await this.store.putBuffer(webhookId, buffer);
      this.index.onBufferUpdated(webhookId, buffer);
      return;
    }

    const current = existing.data as WebhookBufferRecord;
    const firstMs = Date.parse(current.first_event_at);
    const maxWaitDeadline =
      Number.isFinite(firstMs) && webhook.max_wait_ms > 0
        ? firstMs + webhook.max_wait_ms
        : Number.POSITIVE_INFINITY;
    const nextFlushAt =
      reason === "debounce"
        ? new Date(Math.min(now.getTime() + webhook.debounce_ms, maxWaitDeadline)).toISOString()
        : null;

    const nextEventTypes = current.event_types.includes(outbox.event)
      ? current.event_types
      : [...current.event_types, outbox.event];

    let nextEvents = current.events;
    let truncated = current.truncated;
    if (nextEvents.length < WebhooksDefaults.MaxBufferedEvents) {
      const candidate = [...nextEvents, summaryItem];
      if (Buffer.byteLength(JSON.stringify(candidate), "utf8") <= WebhooksDefaults.MaxBufferBytes) {
        nextEvents = candidate;
      } else {
        truncated = true;
      }
    } else {
      truncated = true;
    }

    const nextVisibility = WebhookOutboxProcessor.mergeVisibility(current.visibility, vis);
    const updated: WebhookBufferRecord = {
      ...current,
      reason,
      last_event_at: nowIso,
      flush_at: nextFlushAt,
      event_count: current.event_count + 1,
      truncated,
      event_types: nextEventTypes,
      events: nextEvents,
      visibility: nextVisibility,
    };
    await this.store.putBuffer(webhookId, updated, existing);
    this.index.onBufferUpdated(webhookId, updated);
  }

  private static deterministicDeliveryId(outboxId: string, webhookId: string): string {
    return `whd_${outboxId}_${webhookId}`;
  }

  private static mergeVisibility(
    existing: WebhookBufferRecord["visibility"],
    incoming: WebhookBufferRecord["visibility"][number],
  ) {
    const key = JSON.stringify(incoming);
    if (existing.some((item) => JSON.stringify(item) === key)) return existing;
    return [...existing, incoming];
  }

  private async readOutbox(id: string): Promise<Entry | null> {
    try {
      return await this.context.store.get(Scope.System, SystemCollections.WebhookOutbox, id);
    } catch {
      return null;
    }
  }
}
