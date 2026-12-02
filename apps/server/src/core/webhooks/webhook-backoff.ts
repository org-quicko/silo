import { WebhooksDefaults } from "../../config/webhooks-defaults";

/**
 * Retry classification and exponential backoff calculation with jitter (D116).
 */
export class WebhookBackoff {
  static isRetryableStatus(status: number): boolean {
    if (status === 408 || status === 429) return true;
    return status >= 500 && status <= 599;
  }

  static nextDelayMs(
    attempt: number,
    baseSeconds: number,
    retryAfterHeader?: string | null,
    random: () => number = Math.random,
  ): number {
    const maxMs = WebhooksDefaults.MaxRetryDelaySeconds * 1000;
    const retryAfterMs = WebhookBackoff.parseRetryAfter(retryAfterHeader);
    if (retryAfterMs !== null) {
      return Math.min(Math.max(retryAfterMs, 1_000), maxMs);
    }

    const exponent = Math.max(0, attempt - 1);
    const rawMs = Math.min(baseSeconds * 1000 * 2 ** exponent, maxMs);
    // ±15% jitter avoids synchronized retry thundering herds.
    const jitterFactor = 0.85 + random() * 0.3;
    return Math.min(Math.max(Math.round(rawMs * jitterFactor), 1_000), maxMs);
  }

  private static parseRetryAfter(header?: string | null): number | null {
    if (!header) return null;
    const trimmed = header.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      return Number(trimmed) * 1000;
    }
    const parsedDate = Date.parse(trimmed);
    if (!Number.isFinite(parsedDate)) return null;
    return parsedDate - Date.now();
  }
}
