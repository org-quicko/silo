import type { WebhookActionEvent } from "@silo/shared/webhook-event";
import { WebhookEvents } from "@silo/shared/webhook-events";
import { WebhookScopeFilters, type WebhookScopeTarget } from "@silo/shared/webhook-scope-filter";
import type { Entry } from "../../domain/entry";
import type { WebhookBufferRecord } from "../../webhooks/webhook-buffer";
import type { WebhookDeliveryRecord } from "../../webhooks/webhook-delivery";
import type { WebhookRecord } from "../../webhooks/webhook-record";
import type { WebhookStore } from "./webhook-store";

export interface ActiveWebhookEntry {
  id: string;
  entry: Entry;
  record: WebhookRecord;
}

/**
 * In-memory index of active webhooks and pending due timestamps (D116).
 *
 * Eliminates 1-second full-collection scans on idle servers (critical for FS
 * and `SqliteReadWorker` latency). Rebuilt at startup and reconciled every 60s,
 * and kept fresh on every create/edit/delete/enqueue/transition.
 */
export class WebhookWorkIndex {
  private readonly store: WebhookStore;

  private activeWebhooks = new Map<string, ActiveWebhookEntry>();
  private totalWebhookCount = 0;
  private outboxIds = new Set<string>();
  /** webhookId -> flush_at epoch ms (for debounced buffers). */
  private dueBuffers = new Map<string, number>();
  /** webhookId -> next_run_at epoch ms (for scheduled / scheduled_digest). */
  private dueSchedules = new Map<string, number>();
  /** deliveryId -> next_attempt_at epoch ms (for pending / retrying deliveries). */
  private dueDeliveries = new Map<string, { atMs: number; webhookId: string }>();
  private tombstoneIds = new Set<string>();
  private initialized = false;

  constructor(store: WebhookStore) {
    this.store = store;
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  get webhookCount(): number {
    return this.totalWebhookCount;
  }

  async rebuild(): Promise<void> {
    const [webhooks, outbox, buffers, deliveries] = await Promise.all([
      this.store.listAllWebhooks(),
      this.store.listOutbox(),
      this.store.listAllBuffers(),
      this.store.listAllDeliveries(),
    ]);

    const nextActive = new Map<string, ActiveWebhookEntry>();
    const nextSchedules = new Map<string, number>();
    const nextTombstones = new Set<string>();
    let count = 0;

    for (const entry of webhooks) {
      const record = entry.data as WebhookRecord;
      if (record.deleted) {
        nextTombstones.add(entry.id);
        continue;
      }
      count++;
      if (!record.enabled) continue;

      nextActive.set(entry.id, { id: entry.id, entry, record });
      if (
        (record.trigger_mode === "schedule" || record.trigger_mode === "scheduled_digest") &&
        record.schedule?.next_run_at
      ) {
        const ms = Date.parse(record.schedule.next_run_at);
        if (Number.isFinite(ms)) nextSchedules.set(entry.id, ms);
      }
    }

    const nextOutbox = new Set<string>(outbox.map((entry) => entry.id));

    const nextBuffers = new Map<string, number>();
    for (const entry of buffers) {
      const buf = entry.data as WebhookBufferRecord;
      if (buf.reason === "debounce" && buf.flush_at) {
        const ms = Date.parse(buf.flush_at);
        if (Number.isFinite(ms)) nextBuffers.set(buf.webhook_id, ms);
      }
    }

    const nextDeliveries = new Map<string, { atMs: number; webhookId: string }>();
    for (const entry of deliveries) {
      const delivery = entry.data as WebhookDeliveryRecord;
      if (delivery.status === "pending" || delivery.status === "retrying") {
        const ms = delivery.next_attempt_at ? Date.parse(delivery.next_attempt_at) : 0;
        nextDeliveries.set(entry.id, {
          atMs: Number.isFinite(ms) ? ms : 0,
          webhookId: delivery.webhook_id,
        });
      }
    }

    this.activeWebhooks = nextActive;
    this.totalWebhookCount = count;
    this.dueSchedules = nextSchedules;
    this.tombstoneIds = nextTombstones;
    this.outboxIds = nextOutbox;
    this.dueBuffers = nextBuffers;
    this.dueDeliveries = nextDeliveries;
    this.initialized = true;
  }

  matchingWebhooks(
    event: WebhookActionEvent,
    target?: WebhookScopeTarget,
  ): ActiveWebhookEntry[] {
    const matched: ActiveWebhookEntry[] = [];
    for (const active of this.activeWebhooks.values()) {
      if (active.record.trigger_mode === "schedule") continue;
      if (!WebhookEvents.matches(active.record.events, event)) continue;
      if (
        WebhookEvents.metadata(event).scoped !== "none" &&
        !WebhookScopeFilters.matches(active.record.scopes, target)
      ) {
        continue;
      }
      matched.push(active);
    }
    return matched;
  }

  hasMatching(event: WebhookActionEvent, target?: WebhookScopeTarget): boolean {
    if (!this.initialized) return false;
    return this.matchingWebhooks(event, target).length > 0;
  }

  getActiveWebhook(id: string): ActiveWebhookEntry | undefined {
    return this.activeWebhooks.get(id);
  }

  listTombstones(): string[] {
    return [...this.tombstoneIds];
  }

  onWebhookSaved(entry: Entry, isNew: boolean): void {
    const record = entry.data as WebhookRecord;
    if (record.deleted) {
      this.activeWebhooks.delete(entry.id);
      this.dueSchedules.delete(entry.id);
      this.dueBuffers.delete(entry.id);
      this.tombstoneIds.add(entry.id);
      if (!isNew && this.totalWebhookCount > 0) this.totalWebhookCount--;
      return;
    }

    if (isNew) this.totalWebhookCount++;
    this.tombstoneIds.delete(entry.id);
    if (record.enabled) {
      this.activeWebhooks.set(entry.id, { id: entry.id, entry, record });
      if (
        (record.trigger_mode === "schedule" || record.trigger_mode === "scheduled_digest") &&
        record.schedule?.next_run_at
      ) {
        const ms = Date.parse(record.schedule.next_run_at);
        if (Number.isFinite(ms)) this.dueSchedules.set(entry.id, ms);
      } else {
        this.dueSchedules.delete(entry.id);
      }
    } else {
      this.activeWebhooks.delete(entry.id);
      this.dueSchedules.delete(entry.id);
    }
  }

  onWebhookDeleted(id: string): void {
    this.activeWebhooks.delete(id);
    this.dueSchedules.delete(id);
    this.dueBuffers.delete(id);
    this.tombstoneIds.delete(id);
    for (const [deliveryId, info] of this.dueDeliveries) {
      if (info.webhookId === id) this.dueDeliveries.delete(deliveryId);
    }
  }

  onOutboxAdded(id: string): void {
    this.outboxIds.add(id);
  }

  onOutboxRemoved(id: string): void {
    this.outboxIds.delete(id);
  }

  onBufferUpdated(webhookId: string, buffer: WebhookBufferRecord): void {
    if (buffer.reason === "debounce" && buffer.flush_at) {
      const ms = Date.parse(buffer.flush_at);
      if (Number.isFinite(ms)) this.dueBuffers.set(webhookId, ms);
    } else {
      this.dueBuffers.delete(webhookId);
    }
  }

  onBufferRemoved(webhookId: string): void {
    this.dueBuffers.delete(webhookId);
  }

  onDeliveryChanged(id: string, record: WebhookDeliveryRecord): void {
    if (record.status === "pending" || record.status === "retrying") {
      const ms = record.next_attempt_at ? Date.parse(record.next_attempt_at) : 0;
      this.dueDeliveries.set(id, {
        atMs: Number.isFinite(ms) ? ms : 0,
        webhookId: record.webhook_id,
      });
    } else {
      this.dueDeliveries.delete(id);
    }
  }

  onDeliveryRemoved(id: string): void {
    this.dueDeliveries.delete(id);
  }

  pendingOutboxIds(): string[] {
    return [...this.outboxIds];
  }

  dueBufferWebhookIds(nowMs: number): string[] {
    const due: string[] = [];
    for (const [webhookId, flushAt] of this.dueBuffers) {
      if (flushAt <= nowMs) due.push(webhookId);
    }
    return due;
  }

  dueScheduleWebhookIds(nowMs: number): string[] {
    const due: string[] = [];
    for (const [webhookId, nextRun] of this.dueSchedules) {
      if (nextRun <= nowMs) due.push(webhookId);
    }
    return due;
  }

  dueDeliveryIds(nowMs: number): Array<{ id: string; webhookId: string }> {
    const due: Array<{ id: string; webhookId: string; atMs: number }> = [];
    for (const [id, info] of this.dueDeliveries) {
      if (info.atMs <= nowMs) due.push({ id, webhookId: info.webhookId, atMs: info.atMs });
    }
    due.sort((left, right) => left.atMs - right.atMs || left.id.localeCompare(right.id));
    return due.map(({ id, webhookId }) => ({ id, webhookId }));
  }

  hasAnyDueWork(nowMs: number): boolean {
    if (this.outboxIds.size > 0) return true;
    for (const ms of this.dueBuffers.values()) if (ms <= nowMs) return true;
    for (const ms of this.dueSchedules.values()) if (ms <= nowMs) return true;
    for (const info of this.dueDeliveries.values()) if (info.atMs <= nowMs) return true;
    return false;
  }
}
