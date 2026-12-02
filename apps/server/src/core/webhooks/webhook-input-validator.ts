import { CronExpression } from "@silo/shared/cron-expression";
import { ValidationError } from "@silo/shared/validation-error";
import { WebhookEvents } from "@silo/shared/webhook-events";
import { WebhookScopeFilters } from "@silo/shared/webhook-scope-filter";
import { WebhooksDefaults } from "../../config/webhooks-defaults";
import type { WebhookCreateInput } from "./webhook-create-input";
import type {
  WebhookDataMode,
  WebhookHttpMethod,
  WebhookRecord,
  WebhookRetryPolicy,
  WebhookTriggerMode,
} from "./webhook-record";
import { WebhookSecret } from "./webhook-secret";
import type { WebhookUpdateInput } from "./webhook-update-input";
import { WebhookUrlGuard } from "./webhook-url-guard";

/**
 * Validates and normalizes create/update inputs for `_webhooks` (D116).
 *
 * Rejects unknown or server-managed fields (`status`, `attempts`, `created_by`,
 * `next_run_at`, `last_run_at`, `secret_prefix`), validates headers strictly,
 * and enforces trigger-mode invariants.
 */
export class WebhookInputValidator {
  static readonly MaxNameLength = 128;
  static readonly MaxDescriptionLength = 512;
  static readonly MaxHeaders = 20;
  static readonly MaxHeadersBytes = 4096;
  static readonly MinDebounceMs = 500;
  static readonly MaxDebounceMs = 300_000;
  static readonly MaxWaitCeilingMs = 3_600_000;

  private static readonly AllowedCreateKeys = new Set([
    "name",
    "description",
    "enabled",
    "url",
    "method",
    "headers",
    "secret",
    "trigger_mode",
    "events",
    "scopes",
    "debounce_ms",
    "max_wait_ms",
    "schedule",
    "data_mode",
    "retry_policy",
  ]);

  private static readonly AllowedUpdateKeys = new Set([
    "name",
    "description",
    "enabled",
    "url",
    "method",
    "headers",
    "headers_mode",
    "trigger_mode",
    "events",
    "scopes",
    "debounce_ms",
    "max_wait_ms",
    "schedule",
    "data_mode",
    "retry_policy",
  ]);

  private static readonly HeaderNamePattern = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

  private static readonly ReservedHeaders = new Set([
    "host",
    "content-length",
    "transfer-encoding",
    "connection",
    "keep-alive",
    "upgrade",
    "proxy-authorization",
    "proxy-connection",
    "te",
    "trailer",
    "content-type",
    "user-agent",
  ]);

  static parseCreate(raw: unknown, allowPrivateUrls: boolean): WebhookCreateInput {
    const body = WebhookInputValidator.requirePlainObject(raw, "webhook body");
    WebhookInputValidator.rejectUnknownKeys(body, WebhookInputValidator.AllowedCreateKeys);

    const name = WebhookInputValidator.parseName(body.name);
    const description =
      body.description === undefined ? "" : WebhookInputValidator.parseDescription(body.description);
    const enabled =
      body.enabled === undefined ? true : WebhookInputValidator.parseBoolean(body.enabled, "enabled");
    const url = WebhookInputValidator.parseUrl(body.url, allowPrivateUrls);
    const method =
      body.method === undefined ? "POST" : WebhookInputValidator.parseMethod(body.method);
    const headers =
      body.headers === undefined
        ? {}
        : WebhookInputValidator.parseCreateHeaders(body.headers);

    const { secretMode, secretValue } = WebhookInputValidator.parseCreateSecret(body.secret);

    const triggerMode: WebhookTriggerMode =
      body.trigger_mode === undefined
        ? "event"
        : WebhookInputValidator.parseTriggerMode(body.trigger_mode);

    const events =
      body.events === undefined ? [] : WebhookEvents.normalizeSubscriptions(body.events);
    const scopes =
      body.scopes === undefined ? [] : WebhookScopeFilters.normalize(body.scopes);

    const debounceMs =
      body.debounce_ms === undefined
        ? 0
        : WebhookInputValidator.parseDebounceMs(body.debounce_ms);
    const maxWaitMs =
      body.max_wait_ms === undefined
        ? WebhookInputValidator.defaultMaxWaitMs(debounceMs)
        : WebhookInputValidator.parseMaxWaitMs(body.max_wait_ms, debounceMs);

    const schedule =
      body.schedule === undefined || body.schedule === null
        ? null
        : WebhookInputValidator.parseSchedule(body.schedule);

    const dataMode: WebhookDataMode =
      body.data_mode === undefined ? "raw" : WebhookInputValidator.parseDataMode(body.data_mode);
    const retryPolicy =
      body.retry_policy === undefined
        ? {}
        : WebhookInputValidator.parseRetryPolicy(body.retry_policy);

    WebhookInputValidator.assertTriggerInvariants({
      trigger_mode: triggerMode,
      events,
      scopes,
      debounce_ms: debounceMs,
      schedule,
    });

    return {
      name,
      description,
      enabled,
      url,
      method,
      headers,
      secretMode,
      ...(secretValue !== undefined ? { secretValue } : {}),
      trigger_mode: triggerMode,
      events,
      scopes,
      debounce_ms: debounceMs,
      max_wait_ms: maxWaitMs,
      schedule,
      data_mode: dataMode,
      retry_policy: retryPolicy,
    };
  }

  static parseUpdate(raw: unknown, allowPrivateUrls: boolean): WebhookUpdateInput {
    const body = WebhookInputValidator.requirePlainObject(raw, "webhook patch body");
    WebhookInputValidator.rejectUnknownKeys(body, WebhookInputValidator.AllowedUpdateKeys);

    const patch: WebhookUpdateInput = {};
    if (body.name !== undefined) patch.name = WebhookInputValidator.parseName(body.name);
    if (body.description !== undefined) {
      patch.description = WebhookInputValidator.parseDescription(body.description);
    }
    if (body.enabled !== undefined) {
      patch.enabled = WebhookInputValidator.parseBoolean(body.enabled, "enabled");
    }
    if (body.url !== undefined) {
      patch.url = WebhookInputValidator.parseUrl(body.url, allowPrivateUrls);
    }
    if (body.method !== undefined) patch.method = WebhookInputValidator.parseMethod(body.method);
    if (body.headers_mode !== undefined) {
      if (body.headers_mode !== "merge" && body.headers_mode !== "replace") {
        throw new ValidationError('headers_mode must be "merge" or "replace"');
      }
      patch.headersMode = body.headers_mode;
    }
    if (body.headers !== undefined) {
      patch.headers = WebhookInputValidator.parseUpdateHeaders(body.headers);
    }
    if (body.trigger_mode !== undefined) {
      patch.trigger_mode = WebhookInputValidator.parseTriggerMode(body.trigger_mode);
    }
    if (body.events !== undefined) {
      patch.events = WebhookEvents.normalizeSubscriptions(body.events);
    }
    if (body.scopes !== undefined) {
      patch.scopes = WebhookScopeFilters.normalize(body.scopes);
    }
    if (body.debounce_ms !== undefined) {
      patch.debounce_ms = WebhookInputValidator.parseDebounceMs(body.debounce_ms);
    }
    if (body.max_wait_ms !== undefined) {
      if (
        typeof body.max_wait_ms !== "number" ||
        !Number.isFinite(body.max_wait_ms) ||
        body.max_wait_ms < 0 ||
        body.max_wait_ms > WebhookInputValidator.MaxWaitCeilingMs
      ) {
        throw new ValidationError(
          `max_wait_ms must be between 0 and ${WebhookInputValidator.MaxWaitCeilingMs}`,
        );
      }
      patch.max_wait_ms = Math.floor(body.max_wait_ms);
    }
    if (body.schedule !== undefined) {
      patch.schedule =
        body.schedule === null ? null : WebhookInputValidator.parseSchedule(body.schedule);
    }
    if (body.data_mode !== undefined) {
      patch.data_mode = WebhookInputValidator.parseDataMode(body.data_mode);
    }
    if (body.retry_policy !== undefined) {
      patch.retry_policy = WebhookInputValidator.parseRetryPolicy(body.retry_policy);
    }
    return patch;
  }

  /** Applies `patch` onto a copy of `existing` and checks full post-merge invariants. */
  static mergeRecord(
    existing: WebhookRecord,
    patch: WebhookUpdateInput,
    now: Date,
  ): WebhookRecord {
    const headers = WebhookInputValidator.applyHeaderPatch(
      existing.headers,
      patch.headers,
      patch.headersMode ?? "merge",
    );

    const triggerMode = patch.trigger_mode ?? existing.trigger_mode;
    const events = patch.events ?? existing.events;
    const scopes = patch.scopes ?? existing.scopes;
    const debounceMs = patch.debounce_ms ?? existing.debounce_ms;

    let maxWaitMs = patch.max_wait_ms ?? existing.max_wait_ms;
    if (patch.debounce_ms !== undefined && patch.max_wait_ms === undefined) {
      maxWaitMs =
        debounceMs === 0
          ? 0
          : Math.max(debounceMs, WebhookInputValidator.defaultMaxWaitMs(debounceMs));
    }
    if (debounceMs > 0 && maxWaitMs < debounceMs) {
      throw new ValidationError("max_wait_ms must be >= debounce_ms");
    }

    let schedule = existing.schedule;
    if (patch.schedule === null) {
      schedule = null;
    } else if (patch.schedule !== undefined) {
      const changed =
        !existing.schedule ||
        existing.schedule.cron !== patch.schedule.cron ||
        existing.schedule.timezone !== patch.schedule.timezone;
      const cron = CronExpression.parse(patch.schedule.cron, patch.schedule.timezone);
      schedule = {
        cron: patch.schedule.cron,
        timezone: patch.schedule.timezone,
        next_run_at:
          changed || !existing.schedule?.next_run_at
            ? cron.nextAfter(now).toISOString()
            : existing.schedule.next_run_at,
        last_run_at: existing.schedule?.last_run_at ?? null,
      };
    }

    // Enabling a scheduled webhook refreshes a stale/null next_run_at to the future.
    const nextEnabled = patch.enabled ?? existing.enabled;
    if (nextEnabled && schedule && (!schedule.next_run_at || schedule.next_run_at <= now.toISOString())) {
      const cron = CronExpression.parse(schedule.cron, schedule.timezone);
      schedule = { ...schedule, next_run_at: cron.nextAfter(now).toISOString() };
    }

    WebhookInputValidator.assertTriggerInvariants({
      trigger_mode: triggerMode,
      events,
      scopes,
      debounce_ms: debounceMs,
      schedule,
    });

    return {
      ...existing,
      name: patch.name ?? existing.name,
      description: patch.description ?? existing.description,
      enabled: nextEnabled,
      url: patch.url ?? existing.url,
      method: patch.method ?? existing.method,
      headers,
      trigger_mode: triggerMode,
      events,
      scopes,
      debounce_ms: debounceMs,
      max_wait_ms: maxWaitMs,
      schedule,
      data_mode: patch.data_mode ?? existing.data_mode,
      retry_policy: patch.retry_policy ?? existing.retry_policy,
    };
  }

  /** Validates an imported `_webhooks` record during `--instance` restore. */
  static assertImportedRecord(raw: unknown, allowPrivateUrls: boolean): WebhookRecord {
    const record = WebhookInputValidator.requirePlainObject(raw, "imported webhook record");
    const name = WebhookInputValidator.parseName(record.name);
    const description =
      typeof record.description === "string"
        ? WebhookInputValidator.parseDescription(record.description)
        : "";
    const enabled =
      typeof record.enabled === "boolean"
        ? record.enabled
        : WebhookInputValidator.parseBoolean(record.enabled, "enabled");
    const url = WebhookInputValidator.parseUrl(record.url, allowPrivateUrls);
    const method = WebhookInputValidator.parseMethod(record.method ?? "POST");
    const headers = WebhookInputValidator.parseCreateHeaders(record.headers ?? {});
    const secret =
      record.secret === null || record.secret === undefined
        ? null
        : WebhookSecret.validate(record.secret);
    const triggerMode = WebhookInputValidator.parseTriggerMode(record.trigger_mode ?? "event");
    const events = WebhookEvents.normalizeSubscriptions(record.events ?? []);
    const scopes = WebhookScopeFilters.normalize(record.scopes ?? []);
    const debounceMs = WebhookInputValidator.parseDebounceMs(record.debounce_ms ?? 0);
    const maxWaitMs = WebhookInputValidator.parseMaxWaitMs(
      record.max_wait_ms ?? WebhookInputValidator.defaultMaxWaitMs(debounceMs),
      debounceMs,
    );
    const scheduleInput =
      record.schedule === null || record.schedule === undefined
        ? null
        : WebhookInputValidator.parseSchedule(record.schedule);
    const schedule = scheduleInput
      ? {
          cron: scheduleInput.cron,
          timezone: scheduleInput.timezone,
          next_run_at: CronExpression.parse(scheduleInput.cron, scheduleInput.timezone)
            .nextAfter(new Date())
            .toISOString(),
          last_run_at: null,
        }
      : null;

    WebhookInputValidator.assertTriggerInvariants({
      trigger_mode: triggerMode,
      events,
      scopes,
      debounce_ms: debounceMs,
      schedule,
    });

    const dataMode = WebhookInputValidator.parseDataMode(record.data_mode ?? "raw");
    const retryPolicy = WebhookInputValidator.parseRetryPolicy(record.retry_policy ?? {});
    const createdBy =
      record.created_by && typeof record.created_by === "object"
        ? (record.created_by as WebhookRecord["created_by"])
        : { kind: "system" as const };

    return {
      name,
      description,
      enabled,
      url,
      method,
      headers,
      secret,
      secret_prefix: secret ? WebhookSecret.displayPrefix(secret) : null,
      trigger_mode: triggerMode,
      events,
      scopes,
      debounce_ms: debounceMs,
      max_wait_ms: maxWaitMs,
      schedule,
      data_mode: dataMode,
      retry_policy: retryPolicy,
      created_by: createdBy,
    };
  }

  private static assertTriggerInvariants(input: {
    trigger_mode: WebhookTriggerMode;
    events: readonly string[];
    scopes: readonly unknown[];
    debounce_ms: number;
    schedule: { cron: string; timezone: string } | null;
  }): void {
    if (input.trigger_mode === "event") {
      if (input.events.length === 0) {
        throw new ValidationError('trigger_mode "event" requires at least one event');
      }
      if (input.schedule !== null) {
        throw new ValidationError('trigger_mode "event" cannot set schedule');
      }
      return;
    }

    if (input.trigger_mode === "schedule") {
      if (!input.schedule) {
        throw new ValidationError('trigger_mode "schedule" requires schedule');
      }
      if (input.events.length > 0) {
        throw new ValidationError('trigger_mode "schedule" must not declare events');
      }
      if (input.scopes.length > 0) {
        throw new ValidationError('trigger_mode "schedule" must not declare scopes');
      }
      if (input.debounce_ms > 0) {
        throw new ValidationError('trigger_mode "schedule" cannot set debounce_ms');
      }
      return;
    }

    // scheduled_digest
    if (!input.schedule) {
      throw new ValidationError('trigger_mode "scheduled_digest" requires schedule');
    }
    if (input.events.length === 0) {
      throw new ValidationError('trigger_mode "scheduled_digest" requires at least one event');
    }
    if (input.debounce_ms > 0) {
      throw new ValidationError('trigger_mode "scheduled_digest" cannot set debounce_ms');
    }
  }

  private static parseName(value: unknown): string {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new ValidationError("name is required");
    }
    const trimmed = value.trim();
    if (trimmed.length > WebhookInputValidator.MaxNameLength) {
      throw new ValidationError(
        `name must be at most ${WebhookInputValidator.MaxNameLength} characters`,
      );
    }
    return trimmed;
  }

  private static parseDescription(value: unknown): string {
    if (typeof value !== "string") {
      throw new ValidationError("description must be a string");
    }
    if (value.length > WebhookInputValidator.MaxDescriptionLength) {
      throw new ValidationError(
        `description must be at most ${WebhookInputValidator.MaxDescriptionLength} characters`,
      );
    }
    return value;
  }

  private static parseBoolean(value: unknown, label: string): boolean {
    if (typeof value !== "boolean") {
      throw new ValidationError(`${label} must be a boolean`);
    }
    return value;
  }

  private static parseUrl(value: unknown, allowPrivateUrls: boolean): string {
    const url = WebhookUrlGuard.validateSyntax(value);
    WebhookUrlGuard.assertAllowedHost(url, allowPrivateUrls);
    return url.toString();
  }

  private static parseMethod(value: unknown): WebhookHttpMethod {
    if (value === "POST" || value === "PUT" || value === "PATCH") return value;
    throw new ValidationError('method must be "POST", "PUT", or "PATCH"');
  }

  private static parseTriggerMode(value: unknown): WebhookTriggerMode {
    if (value === "event" || value === "schedule" || value === "scheduled_digest") return value;
    throw new ValidationError('trigger_mode must be "event", "schedule", or "scheduled_digest"');
  }

  private static parseDataMode(value: unknown): WebhookDataMode {
    if (value === "raw" || value === "resolved" || value === "metadata") return value;
    throw new ValidationError('data_mode must be "raw", "resolved", or "metadata"');
  }

  private static parseCreateSecret(value: unknown): {
    secretMode: "none" | "auto" | "custom";
    secretValue?: string;
  } {
    if (value === undefined || value === null || value === false) {
      return { secretMode: "none" };
    }
    if (value === true || value === "auto") {
      return { secretMode: "auto" };
    }
    return { secretMode: "custom", secretValue: WebhookSecret.validate(value) };
  }

  private static parseDebounceMs(value: unknown): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new ValidationError("debounce_ms must be a number");
    }
    const ms = Math.floor(value);
    if (ms === 0) return 0;
    if (ms < WebhookInputValidator.MinDebounceMs || ms > WebhookInputValidator.MaxDebounceMs) {
      throw new ValidationError(
        `debounce_ms must be 0 or between ${WebhookInputValidator.MinDebounceMs} and ${WebhookInputValidator.MaxDebounceMs}`,
      );
    }
    return ms;
  }

  private static parseMaxWaitMs(value: unknown, debounceMs: number): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new ValidationError("max_wait_ms must be a number");
    }
    const ms = Math.floor(value);
    if (debounceMs === 0) {
      if (ms !== 0) {
        throw new ValidationError("max_wait_ms requires debounce_ms > 0");
      }
      return 0;
    }
    if (ms < debounceMs || ms > WebhookInputValidator.MaxWaitCeilingMs) {
      throw new ValidationError(
        `max_wait_ms must be between debounce_ms (${debounceMs}) and ${WebhookInputValidator.MaxWaitCeilingMs}`,
      );
    }
    return ms;
  }

  private static defaultMaxWaitMs(debounceMs: number): number {
    if (debounceMs === 0) return 0;
    return Math.min(debounceMs * 5, WebhookInputValidator.MaxDebounceMs);
  }

  private static parseSchedule(value: unknown): { cron: string; timezone: string } {
    const obj = WebhookInputValidator.requirePlainObject(value, "schedule");
    if (typeof obj.cron !== "string") {
      throw new ValidationError("schedule.cron must be a string");
    }
    const timezone = obj.timezone === undefined ? "UTC" : obj.timezone;
    if (typeof timezone !== "string") {
      throw new ValidationError("schedule.timezone must be a string");
    }
    const parsed = CronExpression.parse(obj.cron, timezone);
    return { cron: parsed.expression, timezone: parsed.timezone };
  }

  private static parseRetryPolicy(value: unknown): WebhookRetryPolicy {
    const obj = WebhookInputValidator.requirePlainObject(value, "retry_policy");
    for (const key of Object.keys(obj)) {
      if (key !== "max_attempts" && key !== "timeout_ms") {
        throw new ValidationError(`unknown retry_policy field "${key}"`);
      }
    }
    const policy: WebhookRetryPolicy = {};
    if (obj.max_attempts !== undefined) {
      if (
        typeof obj.max_attempts !== "number" ||
        !Number.isFinite(obj.max_attempts) ||
        obj.max_attempts < WebhooksDefaults.MinAttempts ||
        obj.max_attempts > WebhooksDefaults.MaxAttemptsCeiling
      ) {
        throw new ValidationError(
          `retry_policy.max_attempts must be between ${WebhooksDefaults.MinAttempts} and ${WebhooksDefaults.MaxAttemptsCeiling}`,
        );
      }
      policy.max_attempts = Math.floor(obj.max_attempts);
    }
    if (obj.timeout_ms !== undefined) {
      if (
        typeof obj.timeout_ms !== "number" ||
        !Number.isFinite(obj.timeout_ms) ||
        obj.timeout_ms < WebhooksDefaults.MinTimeoutMs ||
        obj.timeout_ms > WebhooksDefaults.MaxTimeoutMs
      ) {
        throw new ValidationError(
          `retry_policy.timeout_ms must be between ${WebhooksDefaults.MinTimeoutMs} and ${WebhooksDefaults.MaxTimeoutMs}`,
        );
      }
      policy.timeout_ms = Math.floor(obj.timeout_ms);
    }
    return policy;
  }

  private static parseCreateHeaders(raw: unknown): Record<string, string> {
    const obj = WebhookInputValidator.requirePlainObject(raw, "headers");
    const result: Record<string, string> = {};
    const seenLower = new Set<string>();
    let totalBytes = 0;

    for (const [name, value] of Object.entries(obj)) {
      const normalized = WebhookInputValidator.validateHeaderName(name, seenLower);
      if (typeof value !== "string") {
        throw new ValidationError(`header "${name}" value must be a string`);
      }
      if (/[\r\n\0]/.test(value)) {
        throw new ValidationError(`header "${name}" value must not contain CR, LF, or NUL`);
      }
      totalBytes += Buffer.byteLength(normalized, "utf8") + Buffer.byteLength(value, "utf8");
      result[normalized] = value;
    }

    WebhookInputValidator.assertHeaderBudget(result, totalBytes);
    return result;
  }

  private static parseUpdateHeaders(raw: unknown): Record<string, string | null> {
    const obj = WebhookInputValidator.requirePlainObject(raw, "headers");
    const result: Record<string, string | null> = {};
    const seenLower = new Set<string>();

    for (const [name, value] of Object.entries(obj)) {
      const normalized = WebhookInputValidator.validateHeaderName(name, seenLower);
      if (value !== null && typeof value !== "string") {
        throw new ValidationError(`header "${name}" value must be a string or null`);
      }
      if (typeof value === "string" && /[\r\n\0]/.test(value)) {
        throw new ValidationError(`header "${name}" value must not contain CR, LF, or NUL`);
      }
      result[normalized] = value;
    }
    return result;
  }

  private static applyHeaderPatch(
    existing: Record<string, string>,
    patch: Record<string, string | null> | undefined,
    mode: "merge" | "replace",
  ): Record<string, string> {
    if (!patch) return mode === "replace" ? {} : { ...existing };

    const next: Record<string, string> = mode === "replace" ? {} : {};
    const byLower = new Map<string, string>();

    if (mode === "merge") {
      for (const [key, val] of Object.entries(existing)) {
        next[key] = val;
        byLower.set(key.toLowerCase(), key);
      }
    }

    for (const [key, val] of Object.entries(patch)) {
      const existingKey = byLower.get(key.toLowerCase());
      if (existingKey && existingKey !== key) delete next[existingKey];
      if (val === null) {
        delete next[key];
      } else {
        next[key] = val;
        byLower.set(key.toLowerCase(), key);
      }
    }

    let totalBytes = 0;
    for (const [key, val] of Object.entries(next)) {
      totalBytes += Buffer.byteLength(key, "utf8") + Buffer.byteLength(val, "utf8");
    }
    WebhookInputValidator.assertHeaderBudget(next, totalBytes);
    return next;
  }

  private static validateHeaderName(name: string, seenLower: Set<string>): string {
    const trimmed = name.trim();
    if (!trimmed || !WebhookInputValidator.HeaderNamePattern.test(trimmed)) {
      throw new ValidationError(`invalid header name "${name}"`);
    }
    const lower = trimmed.toLowerCase();
    if (seenLower.has(lower)) {
      throw new ValidationError(`duplicate header name "${trimmed}" (case-insensitive)`);
    }
    seenLower.add(lower);

    if (WebhookInputValidator.ReservedHeaders.has(lower) || lower.startsWith("x-silo-")) {
      throw new ValidationError(`header "${trimmed}" is reserved and cannot be overridden`);
    }
    return trimmed;
  }

  private static assertHeaderBudget(headers: Record<string, string>, totalBytes: number): void {
    if (Object.keys(headers).length > WebhookInputValidator.MaxHeaders) {
      throw new ValidationError(`at most ${WebhookInputValidator.MaxHeaders} custom headers allowed`);
    }
    if (totalBytes > WebhookInputValidator.MaxHeadersBytes) {
      throw new ValidationError(
        `custom headers exceed ${WebhookInputValidator.MaxHeadersBytes} bytes`,
      );
    }
  }

  private static rejectUnknownKeys(body: Record<string, unknown>, allowed: ReadonlySet<string>): void {
    for (const key of Object.keys(body)) {
      if (!allowed.has(key)) {
        throw new ValidationError(`unknown or read-only field "${key}"`);
      }
    }
  }

  private static requirePlainObject(value: unknown, label: string): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new ValidationError(`${label} must be a JSON object`);
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new ValidationError(`${label} must be a plain JSON object`);
    }
    return value as Record<string, unknown>;
  }
}
