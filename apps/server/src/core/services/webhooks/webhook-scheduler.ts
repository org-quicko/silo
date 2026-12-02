import { CronExpression } from "@silo/shared/cron-expression";
import type { Entry } from "../../domain/entry";
import { Scope } from "../../domain/scope";
import { SystemCollections } from "../../domain/system-collections";
import type { Logger } from "../../../logging/logger";
import type { CommitPrecondition } from "../../ports/commit-precondition";
import type { CommitWrite } from "../../ports/commit-write";
import type { WebhookBufferRecord } from "../../webhooks/webhook-buffer";
import type { WebhookDeliveryRecord } from "../../webhooks/webhook-delivery";
import type { WebhookRecord } from "../../webhooks/webhook-record";
import type { ServiceContext } from "../support/service-context";
import { WebhookBufferFlusher } from "./webhook-buffer-flusher";
import type { WebhookPayloadBuilder } from "./webhook-payload-builder";
import { WebhookStore } from "./webhook-store";
import type { WebhookWorkIndex } from "./webhook-work-index";

/**
 * Evaluates due cron schedules (`schedule` and `scheduled_digest`) and
 * atomically advances `next_run_at` alongside delivery creation (D116).
 */
export class WebhookScheduler {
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

  async runDue(now: Date = new Date()): Promise<string[]> {
    const dueIds = this.index.dueScheduleWebhookIds(now.getTime());
    if (dueIds.length === 0) return [];

    const created: string[] = [];
    for (const id of dueIds) {
      try {
        const deliveryId = await this.fireDueOne(id, now);
        if (deliveryId) created.push(deliveryId);
      } catch (caught) {
        this.logger.warn("failed to execute scheduled webhook", {
          webhook_id: id,
          message: caught instanceof Error ? caught.message : String(caught),
        });
      }
    }
    return created;
  }

  /**
   * Advances any past-due schedules at server startup (without firing missed
   * historical cron slots) and flushes any pending `scheduled_digest` buffer once
   * if events accumulated before downtime.
   */
  async settleOnStartup(now: Date = new Date()): Promise<number> {
    const webhooks = await this.store.listAllWebhooks();
    let settled = 0;

    for (const entry of webhooks) {
      const record = entry.data as WebhookRecord;
      if (record.deleted || !record.enabled || !record.schedule?.next_run_at) continue;
      if (Date.parse(record.schedule.next_run_at) > now.getTime()) continue;

      await this.fireDueOne(entry.id, now, { startupCatchUp: true });
      settled++;
    }
    return settled;
  }

  private async fireDueOne(
    webhookId: string,
    now: Date,
    options: { startupCatchUp?: boolean } = {},
  ): Promise<string | null> {
    return this.context.withWriteLock(async () => {
      const webhookEntry = await this.store.findWebhook(webhookId);
      if (!webhookEntry) {
        this.index.onWebhookDeleted(webhookId);
        return null;
      }

      const webhook = webhookEntry.data as WebhookRecord;
      if (
        webhook.deleted ||
        !webhook.enabled ||
        (webhook.trigger_mode !== "schedule" && webhook.trigger_mode !== "scheduled_digest") ||
        !webhook.schedule?.next_run_at
      ) {
        this.index.onWebhookSaved(webhookEntry, false);
        return null;
      }

      const scheduledForIso = webhook.schedule.next_run_at;
      if (Date.parse(scheduledForIso) > now.getTime()) {
        this.index.onWebhookSaved(webhookEntry, false);
        return null;
      }

      const cron = CronExpression.parse(webhook.schedule.cron, webhook.schedule.timezone);
      const nextRunAt = cron.nextAfter(now).toISOString();
      const nowIso = now.toISOString();

      const updatedWebhook: WebhookRecord = {
        ...webhook,
        schedule: {
          ...webhook.schedule,
          last_run_at: nowIso,
          next_run_at: nextRunAt,
        },
      };
      const updatedWebhookEntry: Entry = {
        ...webhookEntry,
        rev: webhookEntry.rev + 1,
        updated_at: now,
        data: updatedWebhook,
      };

      const preconditions: CommitPrecondition[] = [
        {
          kind: "entry",
          scope: Scope.System,
          collection: SystemCollections.Webhooks,
          id: webhookId,
          seq: webhookEntry.seq,
        },
      ];
      const writes: CommitWrite[] = [
        { kind: "put", entry: updatedWebhookEntry, derived: { usages: [], search: null } },
      ];

      let createdDelivery: { id: string; record: WebhookDeliveryRecord } | null = null;
      let consumedBuffer = false;

      if (webhook.trigger_mode === "schedule") {
        // On startup after downtime, plain cron schedules jump to the next future slot without backfilling.
        if (!options.startupCatchUp) {
          const deliveryId = WebhookScheduler.occurrenceDeliveryId(webhookId, scheduledForIso);
          const built = this.payloadBuilder.forSynthetic(
            deliveryId,
            webhookId,
            "webhook.scheduled",
            {
              scheduled_for: scheduledForIso,
              fired_at: nowIso,
              cron: webhook.schedule.cron,
              timezone: webhook.schedule.timezone,
            },
            [{ event: "webhook.scheduled" }],
            nowIso,
          );
          const delivery: WebhookDeliveryRecord = {
            webhook_id: webhookId,
            webhook_name: webhook.name,
            url: webhook.url,
            method: webhook.method,
            event: "webhook.scheduled",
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
          const deliveryEntry: Entry = {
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
          preconditions.push({
            kind: "entry",
            scope: Scope.System,
            collection: SystemCollections.WebhookDeliveries,
            id: deliveryId,
            seq: null,
          });
          writes.push({ kind: "put", entry: deliveryEntry, derived: { usages: [], search: null } });
          createdDelivery = { id: deliveryId, record: delivery };
        }
      } else {
        // scheduled_digest: emit only if there are buffered events.
        const bufferEntry = await this.store.findBuffer(webhookId);
        if (bufferEntry) {
          const buffer = bufferEntry.data as WebhookBufferRecord;
          if (buffer.event_count > 0) {
            const deliveryId = WebhookBufferFlusher.deliveryIdFor(buffer.generation);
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
            const deliveryEntry: Entry = {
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
            preconditions.push(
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
            );
            writes.push(
              { kind: "put", entry: deliveryEntry, derived: { usages: [], search: null } },
              {
                kind: "delete",
                scope: Scope.System,
                collection: SystemCollections.WebhookBuffers,
                id: bufferEntry.id,
              },
            );
            createdDelivery = { id: deliveryId, record: delivery };
            consumedBuffer = true;
          }
        }
      }

      await this.store.commitOrSequential(
        { preconditions, writes },
        async () => {
          if (createdDelivery) {
            const existing = await this.store.findDelivery(createdDelivery.id);
            if (!existing) {
              await this.store.putDelivery(createdDelivery.id, createdDelivery.record);
            }
          }
          if (consumedBuffer) await this.store.deleteBuffer(webhookId);
          await this.store.putWebhook(webhookId, updatedWebhook, webhookEntry);
        },
      );

      this.index.onWebhookSaved(updatedWebhookEntry, false);
      if (consumedBuffer) this.index.onBufferRemoved(webhookId);
      if (createdDelivery) {
        this.index.onDeliveryChanged(createdDelivery.id, createdDelivery.record);
      }
      return createdDelivery?.id ?? null;
    });
  }

  private static occurrenceDeliveryId(webhookId: string, scheduledForIso: string): string {
    const minuteBucket = Math.floor(Date.parse(scheduledForIso) / 60_000);
    return `whs_${webhookId}_${minuteBucket}`;
  }
}
