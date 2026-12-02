import { describe, expect, test } from "bun:test";
import { WebhookUrlGuard } from "../../src/core/webhooks/webhook-url-guard";

describe("WebhookUrlGuard", () => {
  test("validates syntax and rejects credentials, bad schemes, and control chars", () => {
    expect(WebhookUrlGuard.validateSyntax("https://example.com/hook").toString()).toBe(
      "https://example.com/hook",
    );
    expect(() => WebhookUrlGuard.validateSyntax("ftp://example.com/hook")).toThrow();
    expect(() => WebhookUrlGuard.validateSyntax("https://user:pass@example.com/hook")).toThrow();
    expect(() => WebhookUrlGuard.validateSyntax("https://example.com/hook\r\n")).toThrow();
  });

  test("blocks private, loopback, metadata, alternate IPv4, and IPv6 addresses unless opted in", () => {
    const disallowed = [
      "http://localhost:8080/hook",
      "http://api.localhost/hook",
      "http://service.internal/hook",
      "http://127.0.0.1/hook",
      "http://127.1/hook",
      "http://0x7f000001/hook",
      "http://2130706433/hook",
      "http://10.0.0.5/hook",
      "http://172.16.4.1/hook",
      "http://192.168.1.10/hook",
      "http://169.254.169.254/latest/meta-data",
      "http://100.64.0.1/hook",
      "http://[::1]:8080/hook",
      "http://[::ffff:127.0.0.1]/hook",
      "http://[::ffff:169.254.169.254]/hook",
      "http://[fe80::1]/hook",
      "http://[fc00::1]/hook",
    ];

    for (const raw of disallowed) {
      const url = WebhookUrlGuard.validateSyntax(raw);
      expect(() => WebhookUrlGuard.assertAllowedHost(url, false)).toThrow(/SSRF policy/);
      expect(() => WebhookUrlGuard.assertAllowedHost(url, true)).not.toThrow();
    }

    const publicUrl = WebhookUrlGuard.validateSyntax("https://93.184.216.34/webhook");
    expect(() => WebhookUrlGuard.assertAllowedHost(publicUrl, false)).not.toThrow();
  });

  test("validates resolved IPv4 and IPv6 addresses including NAT64 and 6to4", () => {
    expect(() => WebhookUrlGuard.assertAllowedAddress("8.8.8.8", false)).not.toThrow();
    expect(() => WebhookUrlGuard.assertAllowedAddress("2606:4700:4700::1111", false)).not.toThrow();
    expect(() => WebhookUrlGuard.assertAllowedAddress("127.0.0.1", false)).toThrow();
    expect(() => WebhookUrlGuard.assertAllowedAddress("64:ff9b::127.0.0.1", false)).toThrow();
    expect(() => WebhookUrlGuard.assertAllowedAddress("2002:7f00:0001::1", false)).toThrow();
  });
});
