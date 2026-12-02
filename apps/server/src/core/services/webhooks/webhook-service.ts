import { CronExpression } from "@silo/shared/cron-expression";
import { ValidationError } from "@silo/shared/validation-error";
import { WebhookEvents } from "@silo/shared/webhook-events";
import { WebhookScopeFilters } from "@silo/shared/webhook-scope-filter";
import { WebhookHttpTransport } from "../../../adapters/http/webhook-http-transport";
import type { WebhooksConfig } from "../../../config/webhooks-config";
import { WebhooksDefaults } from "../../../config/webhooks-defaults";
import type { Logger } from "../../../logging/logger";
import type { AuditActor } from "../../audit/audit-actor";
import type { Entry } from "../../domain/entry";
import { Scope } from "../../domain/scope";
import { ConflictError } from "../../errors/conflict-error";
import { NotFoundError } from "../../errors/not-found-error";
import type { CommitWrite } from "../../ports/commit-write";
import type { WebhookBufferRecord } from "../../webhooks/webhook-buffer";
import type {
  WebhookDeliveryRecord,
  WebhookDeliveryStatus,
  WebhookVisibilityRequirement,
} from "../../webhooks/webhook-delivery";
import type { WebhookDomainEvent } from "../../webhooks/webhook-domain-event";
import type { WebhookEventSink } from "../../webhooks/webhook-event-sink";
import { WebhookInputValidator } from "../../webhooks/webhook-input-validator";
import type { WebhookOutboxRecord } from "../../webhooks/webhook-outbox-event";
import type { WebhookRecord, WebhookTriggerMode } from "../../webhooks/webhook-record";
import { WebhookSecret } from "../../webhooks/webhook-secret";
import type { WebhookTransport } from "../../webhooks/webhook-transport";
import { WebhookUrlGuard } from "../../webhooks/webhook-url-guard";
import type { WebhookHeaderView, WebhookStatsView, WebhookView } from "../../webhooks/webhook-view";
import type { AuditService } from "../audit-service";
import type { MediaService } from "../media/media-service";
import type { ServiceContext } from "../support/service-context";
import type { VariableService } from "../variable-service";
import { WebhookBufferFlusher } from "./webhook-buffer-flusher";
import { WebhookDeliverer } from "./webhook-deliverer";
import { WebhookDispatcher } from "./webhook-dispatcher";
import { WebhookOutboxProcessor } from "./webhook-outbox-processor";
import { WebhookPayloadBuilder } from "./webhook-payload-builder";
import { WebhookScheduler } from "./webhook-scheduler";
import { WebhookStore } from "./webhook-store";
import { WebhookWorkIndex } from "./webhook-work-index";

export interface WebhookListQuery {
  enabled?: boolean;
  trigger?: WebhookTriggerMode;
  project?: string;
  env?: string;
  collection?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface WebhookDeliveryListQuery {
  status?: WebhookDeliveryStatus;
  event?: string;
  limit?: number;
  offset?: number;
}

export interface WebhookDeliveryView extends Omit<WebhookDeliveryRecord, "payload_json" | "claim_token" | "claimed_at"> {
  id: string;
  rev: number;
  created_at: string;
  updated_at: string;
}

/**
 * Facade for silo's durable webhook framework (D116).
 *
 * Implements `WebhookEventSink` so `ServiceContext` and every domain service can
 * emit outbox events atomically or post-lock, while owning CRUD, secret
 * rotation, delivery inspection, replay/cancellation, scheduling, and runtime
 * dispatch.
 */
export class WebhookService implements WebhookEventSink {
  private readonly context: ServiceContext;
  private readonly audit: AuditService;
  private readonly logger: Logger;
  private readonly store: WebhookStore;
  private readonly index: WebhookWorkIndex;
  private readonly payloadBuilder: WebhookPayloadBuilder;
  private readonly outboxProcessor: WebhookOutboxProcessor;
  private readonly bufferFlusher: WebhookBufferFlusher;
  private readonly scheduler: WebhookScheduler;
  private readonly deliverer: WebhookDeliverer;
  private readonly dispatcher: WebhookDispatcher;

  private config: WebhooksConfig = WebhooksDefaults.config();
  private transport: WebhookTransport = new WebhookHttpTransport();
  private version = "dev";
  private instanceIdLoaded = false;

  constructor(
    context: ServiceContext,
    audit: AuditService,
    media: MediaService,
    variables: VariableService,
    logger: Logger,
  ) {
    this.context = context;
    this.audit = audit;
    this.logger = logger;
    this.store = new WebhookStore(context);
    this.index = new WebhookWorkIndex(this.store);
    this.payloadBuilder = new WebhookPayloadBuilder(media, variables);
    this.outboxProcessor = new WebhookOutboxProcessor({
      context,
      store: this.store,
      index: this.index,
      payloadBuilder: this.payloadBuilder,
      logger,
      getDefaultMaxAttempts: () => this.config.max_attempts,
    });
    this.bufferFlusher = new WebhookBufferFlusher({
      context,
      store: this.store,
      index: this.index,
      payloadBuilder: this.payloadBuilder,
      logger,
      getDefaultMaxAttempts: () => this.config.max_attempts,
    });
    this.scheduler = new WebhookScheduler({
      context,
      store: this.store,
      index: this.index,
      payloadBuilder: this.payloadBuilder,
      logger,
      getDefaultMaxAttempts: () => this.config.max_attempts,
    });
    this.deliverer = new WebhookDeliverer({
      context,
      store: this.store,
      index: this.index,
      logger,
      getConfig: () => this.config,
      getTransport: () => this.transport,
      getVersion: () => this.version,
    });
    this.dispatcher = new WebhookDispatcher({
      index: this.index,
      deliverer: this.deliverer,
      logger,
      getMaxConcurrency: () => this.config.max_concurrency,
    });
  }

  useConfig(config: WebhooksConfig): void {
    this.config = config;
  }

  get currentConfig(): WebhooksConfig {
    return this.config;
  }

  useTransport(transport: WebhookTransport): void {
    this.transport = transport;
  }

  useVersion(version: string): void {
    this.version = version;
  }

  onWake(handler: () => void): void {
    this.dispatcher.onWake(handler);
  }

  /** Exposed for `WebhookWorkIndex` consumers & admin metrics. */
  get activeInFlightCount(): number {
    return this.dispatcher.activeCount;
  }

  // ---- WebhookEventSink ----

  hasMatching(event: WebhookDomainEvent["event"], scope?: Scope, collection?: string): boolean {
    if (!this.config.enabled || !this.index.isInitialized) return false;
    return this.index.hasMatching(
      event,
      scope
        ? {
            project: scope.project,
            env: scope.env,
            ...(collection !== undefined ? { collection } : {}),
          }
        : undefined,
    );
  }

  outboxWriteFor(event: WebhookDomainEvent): CommitWrite | null {
    if (!this.config.enabled || !this.index.isInitialized) return null;
    if (!this.index.hasMatching(event.event, event.scope)) {
      return null;
    }
    const record: WebhookOutboxRecord = {
      event: event.event,
      timestamp: event.timestamp ?? new Date().toISOString(),
      ...(event.scope ? { scope: event.scope } : {}),
      ...(event.actor ? { actor: event.actor } : {}),
      ...(event.subjectId ? { subject_id: event.subjectId } : {}),
      data: event.data,
      ...(event.entrySnapshot ? { entry_snapshot: event.entrySnapshot } : {}),
      processed_webhooks: [],
    };
    const { id, write } = this.store.buildOutboxCommitWrite(record);
    this.index.onOutboxAdded(id);
    return write;
  }

  async record(event: WebhookDomainEvent): Promise<void> {
    if (!this.config.enabled) return;
    try {
      await this.ensureReady();
      if (!this.index.hasMatching(event.event, event.scope)) return;

      const outboxId = WebhookStore.newOutboxId();
      const record: WebhookOutboxRecord = {
        event: event.event,
        timestamp: event.timestamp ?? new Date().toISOString(),
        ...(event.scope ? { scope: event.scope } : {}),
        ...(event.actor ? { actor: event.actor } : {}),
        ...(event.subjectId ? { subject_id: event.subjectId } : {}),
        data: event.data,
        ...(event.entrySnapshot ? { entry_snapshot: event.entrySnapshot } : {}),
        processed_webhooks: [],
      };
      await this.store.putOutbox(outboxId, record);
      this.index.onOutboxAdded(outboxId);
      this.dispatcher.wake();
    } catch (caught) {
      this.logger.warn("failed to record webhook event", {
        event: event.event,
        message: caught instanceof Error ? caught.message : String(caught),
      });
    }
  }

  wake(): void {
    this.dispatcher.wake();
  }

  // ---- CRUD & Configuration ----

  async list(
    query: WebhookListQuery = {},
    visible: (record: WebhookRecord) => boolean = () => true,
  ): Promise<{ items: WebhookView[]; total: number; limit: number; offset: number }> {
    await this.ensureReady();
    const limit = Math.min(Math.max(Math.floor(query.limit ?? 50), 1), 100);
    const offset = Math.max(Math.floor(query.offset ?? 0), 0);

    const all = await this.store.listAllWebhooks();
    const matched: Entry[] = [];
    for (const entry of all) {
      const record = entry.data as WebhookRecord;
      if (record.deleted) continue;
      if (!visible(record)) continue;
      if (!WebhookService.matchesListQuery(record, query)) continue;
      matched.push(entry);
    }

    matched.sort((left, right) => right.id.localeCompare(left.id));
    const page = matched.slice(offset, offset + limit);
    const views: WebhookView[] = [];
    for (const entry of page) {
      views.push(await this.toView(entry, false));
    }
    return { items: views, total: matched.length, limit, offset };
  }

  async getRecordEntry(id: string): Promise<Entry> {
    await this.ensureReady();
    return this.store.requireWebhook(id);
  }

  async get(id: string): Promise<WebhookView> {
    const entry = await this.getRecordEntry(id);
    return this.toView(entry, true);
  }

  async create(
    rawInput: unknown,
    actor: AuditActor,
    authorize?: (proposed: WebhookRecord) => void,
  ): Promise<{ webhook: WebhookView; secret?: string }> {
    await this.ensureReady();
    const input = WebhookInputValidator.parseCreate(rawInput, this.config.allow_private_urls);

    const plainSecret =
      input.secretMode === "auto"
        ? WebhookSecret.generate()
        : input.secretMode === "custom"
          ? input.secretValue!
          : null;

    const now = new Date();
    const schedule = input.schedule
      ? {
          cron: input.schedule.cron,
          timezone: input.schedule.timezone,
          next_run_at: CronExpression.parse(input.schedule.cron, input.schedule.timezone)
            .nextAfter(now)
            .toISOString(),
          last_run_at: null,
        }
      : null;

    const record: WebhookRecord = {
      name: input.name,
      description: input.description,
      enabled: input.enabled,
      url: input.url,
      method: input.method,
      headers: input.headers,
      secret: plainSecret,
      secret_prefix: plainSecret ? WebhookSecret.displayPrefix(plainSecret) : null,
      trigger_mode: input.trigger_mode,
      events: input.events,
      scopes: input.scopes,
      debounce_ms: input.debounce_ms,
      max_wait_ms: input.max_wait_ms,
      schedule,
      data_mode: input.data_mode,
      retry_policy: input.retry_policy,
      created_by: actor,
    };

    authorize?.(record);

    const saved = await this.context.withWriteLock(async () => {
      const currentTotal = (await this.store.listAllWebhooks()).filter(
        (entry) => !(entry.data as WebhookRecord).deleted,
      ).length;
      if (currentTotal >= WebhooksDefaults.MaxWebhooks) {
        throw new ConflictError(
          `webhook limit reached (max ${WebhooksDefaults.MaxWebhooks} webhooks)`,
        );
      }
      const id = WebhookStore.newDeliveryId();
      const entry = await this.store.putWebhook(id, record);
      this.index.onWebhookSaved(entry, true);
      return entry;
    });

    await this.audit.record("webhook.create", actor, saved.id, {
      name: record.name,
      url: record.url,
      trigger_mode: record.trigger_mode,
      events: record.events,
      scopes: record.scopes.map(WebhookScopeFilters.keyOf),
      has_secret: Boolean(plainSecret),
    });

    return {
      webhook: await this.toView(saved, false),
      ...(input.secretMode === "auto" && plainSecret ? { secret: plainSecret } : {}),
    };
  }

  async update(
    id: string,
    rawPatch: unknown,
    actor: AuditActor,
    options: {
      expectedRev?: number;
      authorize?: (existing: WebhookRecord, proposed: WebhookRecord) => void;
    } = {},
  ): Promise<WebhookView> {
    await this.ensureReady();
    const patch = WebhookInputValidator.parseUpdate(rawPatch, this.config.allow_private_urls);

    const { entry: saved, previous } = await this.context.withWriteLock(async () => {
      const current = await this.store.requireWebhook(id);
      WebhookStore.assertRev(current.rev, options.expectedRev);
      const existing = current.data as WebhookRecord;
      const merged = WebhookInputValidator.mergeRecord(existing, patch, new Date());
      options.authorize?.(existing, merged);

      const updated = await this.store.putWebhook(id, merged, current);
      this.index.onWebhookSaved(updated, false);
      return { entry: updated, previous: existing };
    });

    const nextRecord = saved.data as WebhookRecord;
    await this.audit.record("webhook.update", actor, id, {
      name: nextRecord.name,
      enabled_from: previous.enabled,
      enabled_to: nextRecord.enabled,
      url_changed: previous.url !== nextRecord.url,
      trigger_mode: nextRecord.trigger_mode,
      events: nextRecord.events,
      scopes: nextRecord.scopes.map(WebhookScopeFilters.keyOf),
    });

    return this.toView(saved, true);
  }

  async rotateSecret(
    id: string,
    rawBody: unknown,
    actor: AuditActor,
    authorize?: (existing: WebhookRecord) => void,
  ): Promise<{ webhook: WebhookView; secret: string | null }> {
    await this.ensureReady();
    if (rawBody !== undefined && rawBody !== null && typeof rawBody !== "object") {
      throw new ValidationError("rotate-secret body must be a JSON object");
    }
    const body = (rawBody ?? {}) as Record<string, unknown>;
    let mode: "auto" | "clear" | "custom" = "auto";
    let customSecret: string | undefined;

    if (body.clear === true || body.secret === null) {
      mode = "clear";
    } else if (typeof body.secret === "string") {
      mode = "custom";
      customSecret = WebhookSecret.validate(body.secret);
    } else if (body.secret !== undefined && body.secret !== "auto") {
      throw new ValidationError('secret must be a string, "auto", or null');
    }

    const nextSecret =
      mode === "clear" ? null : mode === "custom" ? customSecret! : WebhookSecret.generate();

    const saved = await this.context.withWriteLock(async () => {
      const current = await this.store.requireWebhook(id);
      const existing = current.data as WebhookRecord;
      authorize?.(existing);

      const updatedRecord: WebhookRecord = {
        ...existing,
        secret: nextSecret,
        secret_prefix: nextSecret ? WebhookSecret.displayPrefix(nextSecret) : null,
      };
      const updated = await this.store.putWebhook(id, updatedRecord, current);
      this.index.onWebhookSaved(updated, false);
      return updated;
    });

    await this.audit.record("webhook.rotate_secret", actor, id, {
      cleared: nextSecret === null,
      secret_prefix: nextSecret ? WebhookSecret.displayPrefix(nextSecret) : null,
    });

    return {
      webhook: await this.toView(saved, false),
      secret: mode === "auto" ? nextSecret : null,
    };
  }

  async delete(
    id: string,
    actor: AuditActor,
    authorize?: (existing: WebhookRecord) => void,
  ): Promise<void> {
    await this.ensureReady();
    this.dispatcher.abortWebhook(id);

    let deletedName = "";
    await this.context.withWriteLock(async () => {
      const current = await this.store.requireWebhook(id);
      const record = current.data as WebhookRecord;
      authorize?.(record);
      deletedName = record.name;

      // Tombstone first so in-flight workers cannot re-enqueue or finalize deliveries.
      const tombstoned: WebhookRecord = {
        ...record,
        enabled: false,
        deleted: true,
        secret: null,
        headers: {},
      };
      const savedTombstone = await this.store.putWebhook(id, tombstoned, current);
      this.index.onWebhookSaved(savedTombstone, false);
      await this.store.deleteBuffer(id);
    });

    await this.cleanupTombstone(id);
    await this.audit.record("webhook.delete", actor, id, { name: deletedName });
  }

  // ---- Triggering, Testing & Delivery Management ----

  async test(
    id: string,
    actor: AuditActor,
    authorize?: (existing: WebhookRecord) => void,
  ): Promise<WebhookDeliveryView> {
    this.assertWebhooksEnabled();
    await this.ensureReady();

    const webhookEntry = await this.store.requireWebhook(id);
    const webhook = webhookEntry.data as WebhookRecord;
    authorize?.(webhook);
    WebhookUrlGuard.assertAllowedHost(
      WebhookUrlGuard.validateSyntax(webhook.url),
      this.config.allow_private_urls,
    );

    const deliveryId = WebhookStore.newDeliveryId();
    const nowIso = new Date().toISOString();
    const built = this.payloadBuilder.forSynthetic(
      deliveryId,
      id,
      "webhook.test",
      {
        message: "Test webhook delivery from silo",
        triggered_by: actor,
      },
      [{ event: "webhook.test" }],
      nowIso,
    );

    const delivery: WebhookDeliveryRecord = {
      webhook_id: id,
      webhook_name: webhook.name,
      url: webhook.url,
      method: webhook.method,
      event: "webhook.test",
      status: "pending",
      payload: built.envelope,
      payload_json: built.json,
      payload_truncated: built.truncated,
      visibility: built.visibility,
      attempts: 0,
      max_attempts: 1,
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

    await this.context.withWriteLock(async () => {
      await this.store.putDelivery(deliveryId, delivery);
      this.index.onDeliveryChanged(deliveryId, delivery);
    });

    const executed = await this.deliverer.executeOne(deliveryId);
    if (!executed) {
      const latest = await this.store.requireDelivery(id, deliveryId);
      return WebhookService.toDeliveryView(latest);
    }
    return WebhookService.toDeliveryView(executed);
  }

  async trigger(
    id: string,
    rawOptions: unknown,
    actor: AuditActor,
    options: {
      sync?: boolean;
      authorizeWebhook?: (existing: WebhookRecord) => void;
      authorizeVisibility?: (visibility: readonly WebhookVisibilityRequirement[]) => void;
    } = {},
  ): Promise<WebhookDeliveryView> {
    this.assertWebhooksEnabled();
    await this.ensureReady();

    if (rawOptions !== undefined && rawOptions !== null && typeof rawOptions !== "object") {
      throw new ValidationError("trigger body must be a JSON object");
    }
    const body = (rawOptions ?? {}) as Record<string, unknown>;
    const flushBuffer = body.flush_buffer === true;
    const customPayload = body.payload;
    if (
      customPayload !== undefined &&
      (typeof customPayload !== "object" || customPayload === null || Array.isArray(customPayload))
    ) {
      throw new ValidationError("trigger payload must be a JSON object");
    }

    const webhookEntry = await this.store.requireWebhook(id);
    const webhook = webhookEntry.data as WebhookRecord;
    options.authorizeWebhook?.(webhook);

    if (!webhook.enabled) {
      throw new ConflictError(`webhook "${id}" is disabled; enable it before triggering`, "webhook_disabled");
    }

    let deliveryId: string | null = null;
    if (flushBuffer) {
      const buf = await this.store.findBuffer(id);
      if (buf) {
        const bufferData = buf.data as WebhookBufferRecord;
        options.authorizeVisibility?.(bufferData.visibility);
        deliveryId = await this.bufferFlusher.flushOne(id, true);
      }
    }

    if (!deliveryId) {
      deliveryId = WebhookStore.newDeliveryId();
      const nowIso = new Date().toISOString();
      const built = this.payloadBuilder.forSynthetic(
        deliveryId,
        id,
        "webhook.manual",
        {
          triggered_by: actor,
          ...(customPayload ? { custom: customPayload } : {}),
        },
        [{ event: "webhook.manual" }],
        nowIso,
      );
      const delivery: WebhookDeliveryRecord = {
        webhook_id: id,
        webhook_name: webhook.name,
        url: webhook.url,
        method: webhook.method,
        event: "webhook.manual",
        status: "pending",
        payload: built.envelope,
        payload_json: built.json,
        payload_truncated: built.truncated,
        visibility: built.visibility,
        attempts: 0,
        max_attempts: webhook.retry_policy.max_attempts ?? this.config.max_attempts,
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
      await this.context.withWriteLock(async () => {
        await this.store.putDelivery(deliveryId!, delivery);
        this.index.onDeliveryChanged(deliveryId!, delivery);
      });
    }

    await this.audit.record("webhook.trigger", actor, id, {
      delivery_id: deliveryId,
      flush_buffer: flushBuffer,
      sync: Boolean(options.sync),
    });

    if (options.sync) {
      const executed = await this.deliverer.executeOne(deliveryId);
      if (executed) return WebhookService.toDeliveryView(executed);
    } else {
      this.dispatcher.wake();
    }

    return WebhookService.toDeliveryView(await this.store.requireDelivery(id, deliveryId));
  }

  async listDeliveries(
    webhookId: string,
    query: WebhookDeliveryListQuery = {},
    visible: (delivery: WebhookDeliveryRecord) => boolean = () => true,
  ): Promise<{ items: WebhookDeliveryView[]; total: number; limit: number; offset: number }> {
    await this.ensureReady();
    await this.store.requireWebhook(webhookId);

    const limit = Math.min(Math.max(Math.floor(query.limit ?? 50), 1), 100);
    const offset = Math.max(Math.floor(query.offset ?? 0), 0);

    const all = await this.store.listDeliveriesForWebhook(webhookId);
    const matched: WebhookDeliveryView[] = [];
    for (const entry of all) {
      const record = entry.data as WebhookDeliveryRecord;
      if (!visible(record)) continue;
      if (query.status && record.status !== query.status) continue;
      if (query.event && record.event !== query.event) continue;
      matched.push(WebhookService.toDeliveryView(entry));
    }

    const page = matched.slice(offset, offset + limit);
    return { items: page, total: matched.length, limit, offset };
  }

  async getDeliveryEntry(webhookId: string, deliveryId: string): Promise<Entry> {
    await this.ensureReady();
    await this.store.requireWebhook(webhookId);
    return this.store.requireDelivery(webhookId, deliveryId);
  }

  async getDelivery(webhookId: string, deliveryId: string): Promise<WebhookDeliveryView> {
    return WebhookService.toDeliveryView(await this.getDeliveryEntry(webhookId, deliveryId));
  }

  async replayDelivery(
    webhookId: string,
    deliveryId: string,
    actor: AuditActor,
    options: {
      authorize?: (webhook: WebhookRecord, delivery: WebhookDeliveryRecord) => void;
    } = {},
  ): Promise<WebhookDeliveryView> {
    this.assertWebhooksEnabled();
    await this.ensureReady();

    const webhookEntry = await this.store.requireWebhook(webhookId);
    const webhook = webhookEntry.data as WebhookRecord;
    const originalEntry = await this.store.requireDelivery(webhookId, deliveryId);
    const original = originalEntry.data as WebhookDeliveryRecord;

    options.authorize?.(webhook, original);

    if (
      original.status !== "succeeded" &&
      original.status !== "failed" &&
      original.status !== "cancelled"
    ) {
      throw new ConflictError(
        `delivery "${deliveryId}" is ${original.status}; only terminal deliveries can be replayed`,
        "delivery_not_terminal",
      );
    }

    const nextId = WebhookStore.newDeliveryId();
    const nowIso = new Date().toISOString();
    const replayed: WebhookDeliveryRecord = {
      webhook_id: webhookId,
      webhook_name: webhook.name,
      url: webhook.url,
      method: webhook.method,
      event: original.event,
      status: "pending",
      payload: original.payload,
      payload_json: original.payload_json,
      payload_truncated: original.payload_truncated,
      visibility: original.visibility,
      attempts: 0,
      max_attempts: webhook.retry_policy.max_attempts ?? this.config.max_attempts,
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
      replay_of: deliveryId,
    };

    const saved = await this.context.withWriteLock(async () => {
      const entry = await this.store.putDelivery(nextId, replayed);
      this.index.onDeliveryChanged(nextId, replayed);
      return entry;
    });

    await this.audit.record("webhook.trigger", actor, webhookId, {
      delivery_id: nextId,
      replay_of: deliveryId,
    });
    this.dispatcher.wake();
    return WebhookService.toDeliveryView(saved);
  }

  async cancelDelivery(
    webhookId: string,
    deliveryId: string,
    authorize?: (webhook: WebhookRecord, delivery: WebhookDeliveryRecord) => void,
  ): Promise<WebhookDeliveryView> {
    await this.ensureReady();
    const webhookEntry = await this.store.requireWebhook(webhookId);
    const webhook = webhookEntry.data as WebhookRecord;

    const updated = await this.context.withWriteLock(async () => {
      const currentEntry = await this.store.requireDelivery(webhookId, deliveryId);
      const current = currentEntry.data as WebhookDeliveryRecord;
      authorize?.(webhook, current);

      if (current.status !== "pending" && current.status !== "retrying" && current.status !== "delivering") {
        throw new ConflictError(
          `delivery "${deliveryId}" is already ${current.status}`,
          "delivery_already_terminal",
        );
      }

      const now = new Date();
      const days = this.config.delivery_retention_days;
      const cancelled: WebhookDeliveryRecord = {
        ...current,
        status: "cancelled",
        claim_token: null,
        claimed_at: null,
        next_attempt_at: null,
        completed_at: now.toISOString(),
        expires_at:
          days > 0 ? new Date(now.getTime() + days * 86_400_000).toISOString() : null,
      };
      const saved = await this.store.putDelivery(deliveryId, cancelled, currentEntry);
      this.index.onDeliveryChanged(deliveryId, cancelled);
      return saved;
    });

    this.dispatcher.abortDelivery(deliveryId);
    return WebhookService.toDeliveryView(updated);
  }

  // ---- Lifecycle, Tick, Recovery & Sweep ----

  async tick(now: Date = new Date()): Promise<void> {
    if (!this.config.enabled) return;
    await this.ensureReady();

    if (!this.index.hasAnyDueWork(now.getTime())) return;

    await this.outboxProcessor.processAll(now);
    await this.bufferFlusher.flushDue(now);
    await this.scheduler.runDue(now);
    this.dispatcher.dispatchDue(now);
  }

  async reconcile(): Promise<void> {
    await this.ensureInstanceId();
    await this.index.rebuild();
    for (const id of this.index.listTombstones()) {
      await this.cleanupTombstone(id);
    }
  }

  async resumePending(): Promise<{
    reset_deliveries: number;
    processed_outbox: number;
    settled_schedules: number;
    cleaned_tombstones: number;
  }> {
    await this.ensureInstanceId();
    await this.index.rebuild();

    let resetDeliveries = 0;
    const allDeliveries = await this.store.listAllDeliveries();
    const nowIso = new Date().toISOString();
    for (const entry of allDeliveries) {
      const record = entry.data as WebhookDeliveryRecord;
      if (record.status !== "delivering") continue;
      await this.context.withWriteLock(async () => {
        const fresh = await this.store.findDelivery(entry.id);
        if (!fresh) return;
        const freshData = fresh.data as WebhookDeliveryRecord;
        if (freshData.status !== "delivering") return;
        const recovered: WebhookDeliveryRecord = {
          ...freshData,
          status: "pending",
          attempts: Math.max(0, freshData.attempts - 1),
          claim_token: null,
          claimed_at: null,
          next_attempt_at: nowIso,
        };
        await this.store.putDelivery(entry.id, recovered, fresh);
      });
      resetDeliveries++;
    }

    let cleanedTombstones = 0;
    for (const id of this.index.listTombstones()) {
      await this.cleanupTombstone(id);
      cleanedTombstones++;
    }

    await this.index.rebuild();
    const processedOutbox = await this.outboxProcessor.processAll();
    const settledSchedules = await this.scheduler.settleOnStartup(new Date());

    return {
      reset_deliveries: resetDeliveries,
      processed_outbox: processedOutbox,
      settled_schedules: settledSchedules,
      cleaned_tombstones: cleanedTombstones,
    };
  }

  async sweep(now: Date = new Date()): Promise<{ purged: number }> {
    await this.ensureReady();
    const nowIso = now.toISOString();
    const all = await this.store.listAllDeliveries();
    const byWebhook = new Map<string, Entry[]>();
    let purged = 0;

    for (const entry of all) {
      const record = entry.data as WebhookDeliveryRecord;
      const isTerminal =
        record.status === "succeeded" ||
        record.status === "failed" ||
        record.status === "cancelled";

      if (isTerminal && record.expires_at && record.expires_at <= nowIso) {
        await this.store.deleteDelivery(entry.id);
        this.index.onDeliveryRemoved(entry.id);
        purged++;
        continue;
      }

      const list = byWebhook.get(record.webhook_id);
      if (list) list.push(entry);
      else byWebhook.set(record.webhook_id, [entry]);
    }

    // Enforce per-webhook cap on terminal deliveries (newest first).
    for (const entries of byWebhook.values()) {
      if (entries.length <= WebhooksDefaults.MaxDeliveriesPerWebhook) continue;
      entries.sort((left, right) => right.id.localeCompare(left.id));
      for (let idx = WebhooksDefaults.MaxDeliveriesPerWebhook; idx < entries.length; idx++) {
        const entry = entries[idx];
        const record = entry.data as WebhookDeliveryRecord;
        if (
          record.status === "pending" ||
          record.status === "delivering" ||
          record.status === "retrying"
        ) {
          continue;
        }
        await this.store.deleteDelivery(entry.id);
        this.index.onDeliveryRemoved(entry.id);
        purged++;
      }
    }

    return { purged };
  }

  async drain(budgetMs: number = WebhooksDefaults.ShutdownDrainMs): Promise<void> {
    await this.dispatcher.drain(budgetMs);
  }

  async invalidateCache(): Promise<void> {
    if (!this.index.isInitialized) return;
    await this.index.rebuild();
  }

  // ---- Helpers ----

  private async ensureReady(): Promise<void> {
    await this.ensureInstanceId();
    if (!this.index.isInitialized) {
      await this.index.rebuild();
    }
  }

  private async ensureInstanceId(): Promise<void> {
    if (this.instanceIdLoaded) return;
    const meta = await this.context.store.meta();
    this.payloadBuilder.useInstanceId(meta.instance_id);
    this.instanceIdLoaded = true;
  }

  private assertWebhooksEnabled(): void {
    if (!this.config.enabled) {
      throw new ConflictError(
        "webhooks are disabled by server configuration ([webhooks] enabled = false)",
        "webhooks_disabled",
      );
    }
  }

  private async cleanupTombstone(webhookId: string): Promise<void> {
    await this.store.deleteBuffer(webhookId);
    const deliveries = await this.store.listDeliveriesForWebhook(webhookId);
    for (const entry of deliveries) {
      await this.store.deleteDelivery(entry.id);
      this.index.onDeliveryRemoved(entry.id);
    }
    await this.context.withWriteLock(async () => {
      await this.store.deleteWebhook(webhookId);
      this.index.onWebhookDeleted(webhookId);
    });
  }

  private async toView(entry: Entry, includeStats: boolean): Promise<WebhookView> {
    const record = entry.data as WebhookRecord;
    const headers: WebhookHeaderView[] = Object.entries(record.headers)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => ({
        name,
        masked_value: WebhookSecret.maskHeaderValue(value),
      }));

    let stats: WebhookStatsView | undefined;
    if (includeStats) {
      const [deliveries, buffer] = await Promise.all([
        this.store.listDeliveriesForWebhook(entry.id),
        this.store.findBuffer(entry.id),
      ]);
      const latest = deliveries[0];
      const latestRecord = latest?.data as WebhookDeliveryRecord | undefined;
      stats = {
        last_delivery_status: latestRecord?.status ?? null,
        last_delivery_at: latest ? WebhookStore.toIso(latest.created_at) : null,
        pending_buffer_count: buffer ? (buffer.data as WebhookBufferRecord).event_count : 0,
      };
    }

    return {
      id: entry.id,
      rev: entry.rev,
      name: record.name,
      description: record.description,
      enabled: record.enabled,
      url: record.url,
      method: record.method,
      headers,
      has_secret: Boolean(record.secret),
      secret_prefix: record.secret_prefix,
      trigger_mode: record.trigger_mode,
      events: record.events,
      scopes: record.scopes,
      debounce_ms: record.debounce_ms,
      max_wait_ms: record.max_wait_ms,
      schedule: record.schedule,
      data_mode: record.data_mode,
      retry_policy: record.retry_policy,
      created_at: WebhookStore.toIso(entry.created_at),
      updated_at: WebhookStore.toIso(entry.updated_at),
      ...(stats ? { stats } : {}),
    };
  }

  static toDeliveryView(entry: Entry): WebhookDeliveryView {
    const record = entry.data as WebhookDeliveryRecord;
    const { payload_json: _json, claim_token: _claim, claimed_at: _claimedAt, ...rest } = record;
    return {
      id: entry.id,
      rev: entry.rev,
      ...rest,
      created_at: WebhookStore.toIso(entry.created_at),
      updated_at: WebhookStore.toIso(entry.updated_at),
    };
  }

  private static matchesListQuery(record: WebhookRecord, query: WebhookListQuery): boolean {
    if (query.enabled !== undefined && record.enabled !== query.enabled) return false;
    if (query.trigger && record.trigger_mode !== query.trigger) return false;
    if (query.project || query.env || query.collection) {
      if (record.trigger_mode === "schedule") return false;
      if (
        !WebhookScopeFilters.matches(record.scopes, {
          ...(query.project ? { project: query.project } : {}),
          ...(query.env ? { env: query.env } : {}),
          ...(query.collection ? { collection: query.collection } : {}),
        })
      ) {
        return false;
      }
    }
    if (query.q) {
      const needle = query.q.toLowerCase();
      const hay = `${record.name}\n${record.description}\n${record.url}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  }
}
