import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type { Hono } from "hono";
import { Claims } from "@silo/shared/claims";
import { WebhookEvents } from "@silo/shared/webhook-events";
import { SqliteStore } from "../../src/adapters/storage/sqlite/sqlite-store";
import { WebhooksDefaults } from "../../src/config/webhooks-defaults";
import { AuditUtils } from "../../src/core/audit/audit-utils";
import { Scope } from "../../src/core/domain/scope";
import { SiloService } from "../../src/core/services/silo-service";
import type { WebhookDeliveryView } from "../../src/core/services/webhooks/webhook-service";
import type {
  WebhookTransport,
  WebhookTransportRequest,
  WebhookTransportResponse,
} from "../../src/core/webhooks/webhook-transport";
import type { WebhookView } from "../../src/core/webhooks/webhook-view";
import { SiloServer } from "../../src/http/server";
import { Logger } from "../../src/logging/logger";

class ApiMockTransport implements WebhookTransport {
  nextStatus = 200;
  readonly requests: WebhookTransportRequest[] = [];

  async send(request: WebhookTransportRequest): Promise<WebhookTransportResponse> {
    this.requests.push(request);
    return {
      status: this.nextStatus,
      headers: { "content-type": "application/json" },
      bodySnippet: this.nextStatus >= 400 ? '{"error":"rejected"}' : '{"ok":true}',
      durationMs: 1,
    };
  }
}

describe("Webhooks HTTP API (D116)", () => {
  let tempDir: string;
  let store: SqliteStore;
  let service: SiloService;
  let app: Hono;
  let rootKey: string;
  let transport: ApiMockTransport;

  const request = (
    method: string,
    url: string,
    secret: string | null,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ) =>
    app.request(url, {
      method,
      headers: {
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...extraHeaders,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "silo-webhooks-http-"));
    store = await SqliteStore.open(path.join(tempDir, "silo.db"));
    service = new SiloService(store, {
      mediaDir: path.join(tempDir, "media"),
      webhooks: {
        ...WebhooksDefaults.config(),
        allow_private_urls: true,
      },
      logger: Logger.silent(),
    });
    await service.scopes.initDefaults();
    transport = new ApiMockTransport();
    service.webhooks.useTransport(transport);
    rootKey = await service.keys.bootstrap();
    app = new SiloServer(service, {
      version: "test",
      authDisabled: false,
      logger: Logger.silent(),
    }).build();
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test("event catalog and schedule preview routes work with webhooks:read", async () => {
    const reader = await service.keys.create("reader", [Claims.WebhooksRead], {
      actor: AuditUtils.cli(),
    });

    const eventsRes = await request("GET", "/api/webhooks/events", reader.secret);
    expect(eventsRes.status).toBe(200);
    const catalog = (await eventsRes.json()) as {
      domains: string[];
      items: { name: string }[];
    };
    expect(catalog.domains).toContain("entry");
    expect(catalog.items.some((e) => e.name === "entry.created")).toBe(true);

    const previewRes = await request("POST", "/api/webhooks/schedule/preview", reader.secret, {
      cron: "0 9 * * *",
      timezone: "UTC",
      count: 3,
    });
    expect(previewRes.status).toBe(200);
    const preview = (await previewRes.json()) as {
      cron: string;
      timezone: string;
      next_runs: string[];
    };
    expect(preview.cron).toBe("0 9 * * *");
    expect(preview.timezone).toBe("UTC");
    expect(preview.next_runs).toHaveLength(3);

    const invalidPreviewRes = await request("POST", "/api/webhooks/schedule/preview", reader.secret, {
      cron: "0 0 31 2 *",
      timezone: "UTC",
    });
    expect(invalidPreviewRes.status).toBe(400);
  });

  test("full CRUD, header normalization/masking/merge/delete, If-Match, and secret rotation", async () => {
    const createRes = await request("POST", "/api/webhooks", rootKey, {
      name: "CMS Hook",
      url: "https://hooks.example.com/cms",
      events: ["entry.created", "entry.updated"],
      scopes: [{ project: "default", env: "prod" }],
      secret: "auto",
      headers: {
        "X-Api-Key": "top-secret-1",
        "X-Tenant": "acme",
      },
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { webhook: WebhookView; secret?: string };
    expect(created.secret).toBeString();
    expect(created.webhook.has_secret).toBe(true);
    expect(created.webhook.secret_prefix).toBeString();
    expect(created.webhook.headers.map((h) => h.name)).toEqual(["X-Api-Key", "X-Tenant"]);
    expect(created.webhook.headers.every((h) => typeof h.masked_value === "string")).toBe(true);
    // Plaintext header values and secret must never appear in API webhook views.
    expect(JSON.stringify(created.webhook)).not.toContain("top-secret-1");
    expect(JSON.stringify(created.webhook)).not.toContain(created.secret!);

    const hookId = created.webhook.id;

    // Stale If-Match rejected with 409 Conflict
    const stalePatch = await request(
      "PATCH",
      `/api/webhooks/${hookId}`,
      rootKey,
      { description: "stale" },
      { "If-Match": '"999"' },
    );
    expect(stalePatch.status).toBe(409);

    // Header merge deletes x-tenant, adds X-Env, keeps X-Api-Key
    const patchRes = await request(
      "PATCH",
      `/api/webhooks/${hookId}`,
      rootKey,
      {
        headers: {
          "x-tenant": null,
          "X-Env": "production",
        },
      },
      { "If-Match": `"${created.webhook.rev}"` },
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as WebhookView;
    expect(patched.headers.map((h) => h.name)).toEqual(["X-Api-Key", "X-Env"]);

    // Rotate secret -> returns new one-time secret
    const rotateRes = await request("POST", `/api/webhooks/${hookId}/rotate-secret`, rootKey, {});
    expect(rotateRes.status).toBe(200);
    const rotated = (await rotateRes.json()) as { webhook: WebhookView; secret: string | null };
    expect(rotated.secret).toBeString();
    expect(rotated.secret).not.toBe(created.secret);

    // Clear secret -> has_secret becomes false
    const clearRes = await request("POST", `/api/webhooks/${hookId}/rotate-secret`, rootKey, {
      clear: true,
    });
    expect(clearRes.status).toBe(200);
    const cleared = (await clearRes.json()) as { webhook: WebhookView; secret: string | null };
    expect(cleared.secret).toBeNull();
    expect(cleared.webhook.has_secret).toBe(false);

    // Delete webhook -> 204 and GET returns 404
    const delRes = await request("DELETE", `/api/webhooks/${hookId}`, rootKey);
    expect(delRes.status).toBe(204);
    const afterDel = await request("GET", `/api/webhooks/${hookId}`, rootKey);
    expect(afterDel.status).toBe(404);

    // Audit records exist for create, update, rotate_secret, delete
    const auditRes = await request("GET", "/api/audit?limit=50", rootKey);
    const audit = (await auditRes.json()) as { items: { action: string; subject: string }[] };
    const actions = audit.items.filter((a) => a.subject === hookId).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "webhook.create",
        "webhook.update",
        "webhook.rotate_secret",
        "webhook.delete",
      ]),
    );
  });

  test("test, trigger (sync & buffer flush), delivery inspect, replay, and cancel work end-to-end", async () => {
    await service.collections.putSchema(Scope.Default, "posts", {
      type: "object",
      properties: { title: { type: "string" } },
    });

    const createRes = await request("POST", "/api/webhooks", rootKey, {
      name: "Manual & Replay",
      url: "https://hooks.example.com/manual",
      events: ["entry.created"],
      debounce_ms: 60_000,
    });
    const { webhook } = (await createRes.json()) as { webhook: WebhookView };

    // Test delivery (executes immediately)
    const testRes = await request("POST", `/api/webhooks/${webhook.id}/test`, rootKey, {});
    expect(testRes.status).toBe(200);
    const testDelivery = (await testRes.json()) as WebhookDeliveryView;
    expect(testDelivery.status).toBe("succeeded");
    expect(testDelivery.event).toBe("webhook.test");

    // Trigger ?sync=true -> 200 succeeded
    const triggerSyncRes = await request(
      "POST",
      `/api/webhooks/${webhook.id}/trigger?sync=true`,
      rootKey,
      { payload: { note: "deploy" } },
    );
    expect(triggerSyncRes.status).toBe(200);
    const syncDelivery = (await triggerSyncRes.json()) as WebhookDeliveryView;
    expect(syncDelivery.status).toBe("succeeded");
    expect(syncDelivery.event).toBe("webhook.manual");

    // Buffer flush trigger after an entry creation
    await service.entries.create(Scope.Default, "posts", { title: "Buffered Post" });
    await service.webhooks.tick(); // moves outbox to buffer (debounce 60s, not flushed yet)

    const flushRes = await request(
      "POST",
      `/api/webhooks/${webhook.id}/trigger?sync=true`,
      rootKey,
      { flush_buffer: true },
    );
    expect(flushRes.status).toBe(200);
    const flushedDelivery = (await flushRes.json()) as WebhookDeliveryView;
    expect(flushedDelivery.event).toBe("webhook.digest");
    expect(flushedDelivery.status).toBe("succeeded");

    // Async trigger -> cancel
    const asyncTrigger = await request("POST", `/api/webhooks/${webhook.id}/trigger`, rootKey, {
      payload: { note: "queued" },
    });
    expect(asyncTrigger.status).toBe(202);
    const queued = (await asyncTrigger.json()) as WebhookDeliveryView;

    const cancelRes = await request(
      "POST",
      `/api/webhooks/${webhook.id}/deliveries/${queued.id}/cancel`,
      rootKey,
    );
    expect(cancelRes.status).toBe(200);
    expect(((await cancelRes.json()) as WebhookDeliveryView).status).toBe("cancelled");

    // Replay delivery -> 202 pending new delivery
    const replayRes = await request(
      "POST",
      `/api/webhooks/${webhook.id}/deliveries/${syncDelivery.id}/replay`,
      rootKey,
    );
    expect(replayRes.status).toBe(202);
    const replayed = (await replayRes.json()) as WebhookDeliveryView;
    expect(replayed.id).not.toBe(syncDelivery.id);
    expect(replayed.status).toBe("pending");

    const listDeliveriesRes = await request(
      "GET",
      `/api/webhooks/${webhook.id}/deliveries?limit=20`,
      rootKey,
    );
    expect(listDeliveriesRes.status).toBe(200);
    const page = (await listDeliveriesRes.json()) as { items: WebhookDeliveryView[]; total: number };
    expect(page.total).toBeGreaterThanOrEqual(4);

    const singleRes = await request(
      "GET",
      `/api/webhooks/${webhook.id}/deliveries/${syncDelivery.id}`,
      rootKey,
    );
    expect(singleRes.status).toBe(200);
  });

  test("enforces WebhookVisibility and WebhookAuthority scoped + plugin isolation", async () => {
    await service.scopes.createProject("other");
    await service.collections.putSchema(Scope.Default, "posts", {
      type: "object",
      properties: { title: { type: "string" } },
    });

    const globalHook = await service.webhooks.create(
      {
        name: "global-settings",
        url: "https://hooks.example.com/global",
        events: ["settings.config.updated"],
      },
      AuditUtils.cli(),
    );
    const defaultPostsHook = await service.webhooks.create(
      {
        name: "default-posts",
        url: "https://hooks.example.com/posts",
        events: ["entry.created"],
        scopes: [{ project: "default", env: "prod", collection: "posts" }],
      },
      AuditUtils.cli(),
    );
    const otherHook = await service.webhooks.create(
      {
        name: "other-project",
        url: "https://hooks.example.com/other",
        events: ["entry.created"],
        scopes: [{ project: "other" }],
      },
      AuditUtils.cli(),
    );
    const mixedHook = await service.webhooks.create(
      {
        name: "mixed-posts",
        url: "https://hooks.example.com/mixed",
        events: ["entry.created", "collection.deleted"],
        scopes: [{ project: "default", env: "prod", collection: "posts" }],
      },
      AuditUtils.cli(),
    );

    const scopedKey = await service.keys.create(
      "posts-webhook-admin",
      [
        Claims.WebhooksRead,
        Claims.WebhooksManage,
        Claims.collection("default", "prod", "posts", Claims.CollectionEntriesRead),
        Claims.collection("default", "prod", "posts", Claims.CollectionEntriesCreate),
      ],
      { actor: AuditUtils.cli() },
    );

    // List only reveals defaultPostsHook
    const listRes = await request("GET", "/api/webhooks", scopedKey.secret);
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { items: WebhookView[] };
    expect(listed.items.map((w) => w.id)).toEqual([defaultPostsHook.webhook.id]);

    // Direct GET on global / other / mixed hook -> 403
    expect(
      (await request("GET", `/api/webhooks/${globalHook.webhook.id}`, scopedKey.secret)).status,
    ).toBe(403);
    expect(
      (await request("GET", `/api/webhooks/${otherHook.webhook.id}`, scopedKey.secret)).status,
    ).toBe(403);
    expect(
      (await request("GET", `/api/webhooks/${mixedHook.webhook.id}`, scopedKey.secret)).status,
    ).toBe(403);

    // Scoped key cannot create wildcard or out-of-scope webhooks
    const wildcardCreate = await request("POST", "/api/webhooks", scopedKey.secret, {
      name: "bad-wildcard",
      url: "https://hooks.example.com/bad",
      events: [WebhookEvents.Wildcard],
    });
    expect(wildcardCreate.status).toBe(403);

    const badScopeCreate = await request("POST", "/api/webhooks", scopedKey.secret, {
      name: "bad-scope",
      url: "https://hooks.example.com/bad",
      events: ["entry.created"],
      scopes: [{ project: "other" }],
    });
    expect(badScopeCreate.status).toBe(403);

    // Scoped key can create within default/prod/posts + entry.created
    const validCreate = await request("POST", "/api/webhooks", scopedKey.secret, {
      name: "posts-ok",
      url: "https://hooks.example.com/ok",
      events: ["entry.created"],
      scopes: [{ project: "default", env: "prod", collection: "posts" }],
    });
    expect(validCreate.status).toBe(201);

    // Scoped key cannot edit mixedHook because existing target covers collection.deleted
    const editMixed = await request(
      "PATCH",
      `/api/webhooks/${mixedHook.webhook.id}`,
      scopedKey.secret,
      { description: "hijack" },
    );
    expect(editMixed.status).toBe(403);

    // Plugin grants forbid webhooks:manage completely
    await service.plugins.reconcile("bad-plugin", [Claims.WebhooksManage], []);
    await expect(
      service.plugins.grant("bad-plugin", [Claims.WebhooksManage], {
        actor: AuditUtils.cli(),
      }),
    ).rejects.toThrow(/webhooks:manage|plugin/i);
  });
});
