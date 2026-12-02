import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Outbound HMAC-SHA256 signing and constant-time verification (D116).
 *
 * Signs `"${timestampSeconds}.${rawBody}"` so signatures bind both the exact
 * payload bytes and the delivery timestamp (`X-Silo-Timestamp`), preventing
 * replay past a receiver's tolerance window.
 */
export class WebhookSigner {
  static readonly SignatureHeader = "X-Silo-Signature-256";
  static readonly TimestampHeader = "X-Silo-Timestamp";
  static readonly EventHeader = "X-Silo-Event";
  static readonly DeliveryHeader = "X-Silo-Delivery";
  static readonly WebhookIdHeader = "X-Silo-Webhook-Id";
  static readonly AttemptHeader = "X-Silo-Attempt";

  static sign(secret: string, timestampSeconds: string, rawBody: string): string {
    const mac = createHmac("sha256", secret)
      .update(`${timestampSeconds}.${rawBody}`, "utf8")
      .digest("hex");
    return `sha256=${mac}`;
  }

  static verify(
    secret: string,
    timestampSeconds: string,
    rawBody: string,
    headerValue: string,
  ): boolean {
    if (!headerValue.startsWith("sha256=")) return false;
    const expected = WebhookSigner.sign(secret, timestampSeconds, rawBody);
    const left = Buffer.from(headerValue, "utf8");
    const right = Buffer.from(expected, "utf8");
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  }
}
