import type { WebhooksConfig } from "./webhooks-config";

/** Defaults, bounds, and strict env parsers for `[webhooks]` (D116). */
export class WebhooksDefaults {
  static readonly Enabled = true;
  static readonly AllowPrivateUrls = false;
  static readonly TimeoutMs = 10_000;
  static readonly MinTimeoutMs = 1_000;
  static readonly MaxTimeoutMs = 60_000;
  static readonly MaxAttempts = 5;
  static readonly MinAttempts = 1;
  static readonly MaxAttemptsCeiling = 20;
  static readonly RetryBaseSeconds = 10;
  static readonly MaxRetryDelaySeconds = 3_600;
  static readonly MaxConcurrency = 5;
  static readonly MaxConcurrencyCeiling = 50;
  static readonly MaxPerWebhookConcurrency = 2;
  static readonly DeliveryRetentionDays = 14;
  static readonly MaxRetentionDays = 365;

  static readonly MaxWebhooks = 100;
  static readonly MaxPendingDeliveries = 10_000;
  static readonly MaxDeliveriesPerWebhook = 500;
  static readonly MaxPayloadBytes = 256 * 1024;
  static readonly MaxBufferBytes = 64 * 1024;
  static readonly MaxBufferedEvents = 25;
  static readonly MaxResponseBodyBytes = 4_096;

  static readonly TickIntervalMs = 1_000;
  static readonly ReconcileIntervalMs = 60_000;
  static readonly SweepIntervalMs = 60 * 60 * 1000;
  static readonly ShutdownDrainMs = 2_500;

  static config(): WebhooksConfig {
    return {
      enabled: WebhooksDefaults.Enabled,
      allow_private_urls: WebhooksDefaults.AllowPrivateUrls,
      timeout_ms: WebhooksDefaults.TimeoutMs,
      max_attempts: WebhooksDefaults.MaxAttempts,
      retry_base_seconds: WebhooksDefaults.RetryBaseSeconds,
      max_concurrency: WebhooksDefaults.MaxConcurrency,
      delivery_retention_days: WebhooksDefaults.DeliveryRetentionDays,
    };
  }

  static boundedInt(value: number, min: number, max: number, fallback: number): number {
    if (!Number.isFinite(value)) return fallback;
    const whole = Math.floor(value);
    if (whole < min) return min;
    if (whole > max) return max;
    return whole;
  }

  /**
   * Strict boolean env parser (following `TrashDefaults.parseEnabled`): typos
   * must throw at startup rather than silently flipping a security control.
   */
  static parseBool(envName: string, raw: string): boolean {
    const value = raw.trim().toLowerCase();
    if (value === "true") return true;
    if (value === "false") return false;
    throw new Error(`config: ${envName} must be "true" or "false", not "${raw}"`);
  }
}
