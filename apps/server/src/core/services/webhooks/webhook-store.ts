import { monotonicFactory } from "ulidx";
import { JsonPath } from "@silo/shared/json-path";
import type { Entry } from "../../domain/entry";
import { EntryUtils } from "../../domain/entry-utils";
import { Scope } from "../../domain/scope";
import { SystemCollections } from "../../domain/system-collections";
import { ConflictError } from "../../errors/conflict-error";
import { NotFoundError } from "../../errors/not-found-error";
import type { AtomicStorage } from "../../ports/atomic-storage";
import type { ChangeSet } from "../../ports/change-set";
import type { CommitWrite } from "../../ports/commit-write";
import type { Query } from "../../query/query";
import type { WebhookBufferRecord } from "../../webhooks/webhook-buffer";
import type { WebhookDeliveryRecord } from "../../webhooks/webhook-delivery";
import type { WebhookOutboxRecord } from "../../webhooks/webhook-outbox-event";
import type { WebhookRecord } from "../../webhooks/webhook-record";
import type { ServiceContext } from "../support/service-context";

/**
 * Storage accessor for `_webhooks`, `_webhook_outbox`, `_webhook_deliveries`,
 * and `_webhook_buffers` in `Scope.System` (D116).
 */
export class WebhookStore {
  static readonly PageSize = 500;

  private static readonly nextOutboxId = monotonicFactory();
  private static readonly nextDeliveryId = monotonicFactory();

  private readonly context: ServiceContext;

  constructor(context: ServiceContext) {
    this.context = context;
  }

  get scope(): Scope {
    return Scope.System;
  }

  static newOutboxId(): string {
    return WebhookStore.nextOutboxId();
  }

  static newDeliveryId(): string {
    return WebhookStore.nextDeliveryId();
  }

  asAtomic(): AtomicStorage | null {
    const candidate = this.context.store as Partial<AtomicStorage>;
    return typeof candidate.commit === "function" ? (candidate as AtomicStorage) : null;
  }

  /** Builds a `CommitWrite` for `_webhook_outbox` to land atomically inside another commit. */
  buildOutboxCommitWrite(record: WebhookOutboxRecord, id = WebhookStore.newOutboxId()): {
    id: string;
    write: CommitWrite;
  } {
    const now = EntryUtils.now();
    const entry: Entry = {
      id,
      project: Scope.System.project,
      env: Scope.System.env,
      collection: SystemCollections.WebhookOutbox,
      rev: 1,
      seq: 0,
      created_at: now,
      updated_at: now,
      data: record,
    };
    return { id, write: { kind: "put", entry, derived: { usages: [], search: null } } };
  }

  async commitOrSequential(
    changes: ChangeSet,
    fallback: () => Promise<void>,
  ): Promise<void> {
    const atomic = this.asAtomic();
    if (atomic) {
      await atomic.commit(changes);
      return;
    }
    await fallback();
  }

  async listAllWebhooks(): Promise<Entry[]> {
    return this.listAll(SystemCollections.Webhooks, false);
  }

  async findWebhook(id: string): Promise<Entry | null> {
    return this.find(SystemCollections.Webhooks, id);
  }

  async requireWebhook(id: string): Promise<Entry> {
    EntryUtils.assertSafeSegment(id, "id");
    const found = await this.findWebhook(id);
    if (!found || (found.data as WebhookRecord).deleted === true) {
      throw new NotFoundError(`webhook "${id}" not found`);
    }
    return found;
  }

  async putWebhook(
    id: string,
    record: WebhookRecord,
    existing?: Entry,
  ): Promise<Entry> {
    const now = EntryUtils.now();
    const entry: Entry = {
      id,
      project: Scope.System.project,
      env: Scope.System.env,
      collection: SystemCollections.Webhooks,
      rev: existing ? existing.rev + 1 : 1,
      seq: existing ? existing.seq : 0,
      created_at: existing ? WebhookStore.toDate(existing.created_at) : now,
      updated_at: now,
      data: record,
    };
    await this.context.store.put(entry, { usages: [], search: null });
    return entry;
  }

  async deleteWebhook(id: string): Promise<void> {
    await this.deleteIgnoreMissing(SystemCollections.Webhooks, id);
  }

  async listOutbox(): Promise<Entry[]> {
    return this.listAll(SystemCollections.WebhookOutbox, false);
  }

  async putOutbox(id: string, record: WebhookOutboxRecord, existing?: Entry): Promise<Entry> {
    const now = EntryUtils.now();
    const entry: Entry = {
      id,
      project: Scope.System.project,
      env: Scope.System.env,
      collection: SystemCollections.WebhookOutbox,
      rev: existing ? existing.rev + 1 : 1,
      seq: existing ? existing.seq : 0,
      created_at: existing ? WebhookStore.toDate(existing.created_at) : now,
      updated_at: now,
      data: record,
    };
    await this.context.store.put(entry, { usages: [], search: null });
    return entry;
  }

  async deleteOutbox(id: string): Promise<void> {
    await this.deleteIgnoreMissing(SystemCollections.WebhookOutbox, id);
  }

  async findDelivery(id: string): Promise<Entry | null> {
    return this.find(SystemCollections.WebhookDeliveries, id);
  }

  async requireDelivery(webhookId: string, deliveryId: string): Promise<Entry> {
    EntryUtils.assertSafeSegment(deliveryId, "delivery_id");
    const found = await this.findDelivery(deliveryId);
    if (!found || (found.data as WebhookDeliveryRecord).webhook_id !== webhookId) {
      throw new NotFoundError(`delivery "${deliveryId}" not found for webhook "${webhookId}"`);
    }
    return found;
  }

  async putDelivery(
    id: string,
    record: WebhookDeliveryRecord,
    existing?: Entry,
  ): Promise<Entry> {
    const now = EntryUtils.now();
    const entry: Entry = {
      id,
      project: Scope.System.project,
      env: Scope.System.env,
      collection: SystemCollections.WebhookDeliveries,
      rev: existing ? existing.rev + 1 : 1,
      seq: existing ? existing.seq : 0,
      created_at: existing ? WebhookStore.toDate(existing.created_at) : now,
      updated_at: now,
      data: record,
    };
    await this.context.store.put(entry, { usages: [], search: null });
    return entry;
  }

  async listAllDeliveries(): Promise<Entry[]> {
    return this.listAll(SystemCollections.WebhookDeliveries, true);
  }

  async listDeliveriesForWebhook(webhookId: string): Promise<Entry[]> {
    const seen = new Map<string, Entry>();
    for (let offset = 0; ; ) {
      const page = await this.context.store.list(
        this.scope,
        SystemCollections.WebhookDeliveries,
        {
          filter: { op: "eq", path: "$.data.webhook_id", value: webhookId },
          sort: [{ path: JsonPath.Id, desc: true }],
          limit: WebhookStore.PageSize,
          offset,
        },
      );
      for (const entry of page.items) {
        if (!seen.has(entry.id)) seen.set(entry.id, entry);
      }
      offset += page.items.length;
      if (page.items.length === 0 || offset >= page.total) return [...seen.values()];
    }
  }

  async countPendingDeliveries(): Promise<number> {
    const pending = await this.context.store.list(
      this.scope,
      SystemCollections.WebhookDeliveries,
      {
        filter: { op: "in", path: "$.data.status", value: ["pending", "delivering", "retrying"] },
        limit: 1,
        offset: 0,
      },
    );
    return pending.total;
  }

  async deleteDelivery(id: string): Promise<void> {
    await this.deleteIgnoreMissing(SystemCollections.WebhookDeliveries, id);
  }

  async findBuffer(webhookId: string): Promise<Entry | null> {
    return this.find(SystemCollections.WebhookBuffers, WebhookStore.bufferId(webhookId));
  }

  async listAllBuffers(): Promise<Entry[]> {
    return this.listAll(SystemCollections.WebhookBuffers, false);
  }

  async putBuffer(
    webhookId: string,
    record: WebhookBufferRecord,
    existing?: Entry,
  ): Promise<Entry> {
    const id = WebhookStore.bufferId(webhookId);
    const now = EntryUtils.now();
    const entry: Entry = {
      id,
      project: Scope.System.project,
      env: Scope.System.env,
      collection: SystemCollections.WebhookBuffers,
      rev: existing ? existing.rev + 1 : 1,
      seq: existing ? existing.seq : 0,
      created_at: existing ? WebhookStore.toDate(existing.created_at) : now,
      updated_at: now,
      data: record,
    };
    await this.context.store.put(entry, { usages: [], search: null });
    return entry;
  }

  async deleteBuffer(webhookId: string): Promise<void> {
    await this.deleteIgnoreMissing(
      SystemCollections.WebhookBuffers,
      WebhookStore.bufferId(webhookId),
    );
  }

  static bufferId(webhookId: string): string {
    return `buf_${webhookId}`;
  }

  static assertRev(current: number, expected: number | undefined): void {
    if (expected === undefined) return;
    if (current !== expected) {
      throw new ConflictError(`rev mismatch: expected ${expected}, current is ${current}`);
    }
  }

  static toIso(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  }

  static toDate(value: Date | string): Date {
    return value instanceof Date ? value : new Date(value);
  }

  private async find(collection: string, id: string): Promise<Entry | null> {
    try {
      return await this.context.store.get(this.scope, collection, id);
    } catch (caught) {
      if (caught instanceof NotFoundError) return null;
      throw caught;
    }
  }

  private async deleteIgnoreMissing(collection: string, id: string): Promise<void> {
    try {
      await this.context.store.delete(this.scope, collection, id);
    } catch (caught) {
      if (!(caught instanceof NotFoundError)) throw caught;
    }
  }

  private async listAll(collection: string, desc: boolean): Promise<Entry[]> {
    const seen = new Map<string, Entry>();
    for (let offset = 0; ; ) {
      const query: Query = {
        sort: [{ path: JsonPath.Id, desc }],
        limit: WebhookStore.PageSize,
        offset,
      };
      const page = await this.context.store.list(this.scope, collection, query);
      for (const entry of page.items) {
        if (!seen.has(entry.id)) seen.set(entry.id, entry);
      }
      offset += page.items.length;
      if (page.items.length === 0 || offset >= page.total) return [...seen.values()];
    }
  }
}
