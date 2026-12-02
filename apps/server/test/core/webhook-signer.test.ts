import { describe, expect, test } from "bun:test";
import { WebhookSigner } from "../../src/core/webhooks/webhook-signer";
import { WebhookSecret } from "../../src/core/webhooks/webhook-secret";

describe("WebhookSigner & WebhookSecret", () => {
  test("generates prefixed secrets and verifies timestamp-bound HMAC-SHA256", () => {
    const secret = WebhookSecret.generate();
    expect(secret.startsWith("whsec_")).toBe(true);
    expect(WebhookSecret.displayPrefix(secret)).toMatch(/^whsec_.{6}…$/);

    const timestamp = "1700000000";
    const body = JSON.stringify({ event: "entry.created", id: "01ABC" });
    const signature = WebhookSigner.sign(secret, timestamp, body);

    expect(signature.startsWith("sha256=")).toBe(true);
    expect(WebhookSigner.verify(secret, timestamp, body, signature)).toBe(true);
    expect(WebhookSigner.verify(secret, "1700000001", body, signature)).toBe(false);
    expect(WebhookSigner.verify(secret, timestamp, `${body} `, signature)).toBe(false);
    expect(WebhookSigner.verify(secret, timestamp, body, "sha256=deadbeef")).toBe(false);
  });
});
