import { afterEach, describe, expect, test } from "bun:test";
import { createServer, type RequestListener, type Server } from "node:http";
import { WebhookHttpTransport } from "../../src/adapters/http/webhook-http-transport";
import { WebhooksDefaults } from "../../src/config/webhooks-defaults";

describe("WebhookHttpTransport", () => {
  let server: Server | null = null;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  const listen = async (handler: RequestListener): Promise<{ port: number }> => {
    server = createServer(handler);
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("unexpected address");
    return { port: addr.port };
  };

  test("binds validated DNS IP directly without allowing private rebinding", async () => {
    const { port } = await listen((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
    });

    // Hostname resolves to 127.0.0.1: blocked when allowPrivateUrls = false
    const blockedTransport = new WebhookHttpTransport((_host, _opts, cb) => {
      cb(null, [{ address: "127.0.0.1", family: 4 }]);
    });
    await expect(
      blockedTransport.send({
        url: `http://webhook.example.com:${port}/hook`,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        timeoutMs: 2000,
        allowPrivateUrls: false,
      }),
    ).rejects.toThrow(/disallowed address/);

    // Same custom lookup works end-to-end against real socket when allowPrivateUrls = true
    const allowedTransport = new WebhookHttpTransport((_host, _opts, cb) => {
      cb(null, [{ address: "127.0.0.1", family: 4 }]);
    });
    const result = await allowedTransport.send({
      url: `http://webhook.example.com:${port}/hook`,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"hello":1}',
      timeoutMs: 2000,
      allowPrivateUrls: true,
    });
    expect(result.status).toBe(200);
    expect(result.bodySnippet).toBe('{"ok":true}');
  });

  test("refuses redirects instead of following them", async () => {
    const { port } = await listen((_req, res) => {
      res.writeHead(302, { Location: "http://169.254.169.254/latest" });
      res.end();
    });

    const transport = new WebhookHttpTransport();
    await expect(
      transport.send({
        url: `http://127.0.0.1:${port}/hook`,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        timeoutMs: 2000,
        allowPrivateUrls: true,
      }),
    ).rejects.toThrow(/redirect \(302\) refused/);
  });

  test("caps streamed response body at MaxResponseBodyBytes", async () => {
    const { port } = await listen((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("A".repeat(WebhooksDefaults.MaxResponseBodyBytes * 8));
    });

    const transport = new WebhookHttpTransport();
    const result = await transport.send({
      url: `http://127.0.0.1:${port}/large`,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      timeoutMs: 2000,
      allowPrivateUrls: true,
    });
    expect(result.status).toBe(200);
    expect(Buffer.byteLength(result.bodySnippet, "utf8")).toBe(
      WebhooksDefaults.MaxResponseBodyBytes,
    );
  });

  test("enforces per-attempt timeout", async () => {
    const { port } = await listen((_req, _res) => {
      // Never respond
    });

    const transport = new WebhookHttpTransport();
    await expect(
      transport.send({
        url: `http://127.0.0.1:${port}/slow`,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        timeoutMs: 80,
        allowPrivateUrls: true,
      }),
    ).rejects.toThrow(/timed out/);
  });
});
