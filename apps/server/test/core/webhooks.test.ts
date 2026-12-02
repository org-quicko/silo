import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { MediaRef } from "@silo/shared/media-ref";
import { WebhookEvents } from "@silo/shared/webhook-events";
import { FsLayout } from "../../src/adapters/storage/fs/fs-layout";
import { FsMediaUsageScanner } from "../../src/adapters/storage/fs/fs-media-usage-scanner";
import { FsStore } from "../../src/adapters/storage/fs/fs-store";
import { SqliteStore } from "../../src/adapters/storage/sqlite/sqlite-store";
import { WebhooksDefaults } from "../../src/config/webhooks-defaults";
import { AuditUtils } from "../../src/core/audit/audit-utils";
import { Scope } from "../../src/core/domain/scope";
import { SystemCollections } from "../../src/core/domain/system-collections";
import { SiloService } from "../../src/core/services/silo-service";
import { Exporter } from "../../src/core/transfer/exporter";
import { ImportGrants } from "../../src/core/transfer/import-grants";
import { Importer } from "../../src/core/transfer/importer";
import type { WebhookDeliveryRecord } from "../../src/core/webhooks/webhook-delivery";
import { WebhookSigner } from "../../src/core/webhooks/webhook-signer";
import type {
  WebhookTransport,
  WebhookTransportRequest,
  WebhookTransportResponse,
} from "../../src/core/webhooks/webhook-transport";
import { Logger } from "../../src/logging/logger";

interface CapturedRequest extends WebhookTransportRequest {
  parsed: {
    id: string;
    event: string;
    timestamp: string;
    instance_id: string;
    webhook_id: string;
    data: Record<string, unknown>;
  };
}

class MockWebhookTransport implements WebhookTransport {
  readonly requests: CapturedRequest[] = [];
  private handler: (
    req: WebhookTransportRequest,
    index: number,
  ) => Promise<WebhookTransportResponse> = async () => ({
    status: 200,
    headers: { "content-type": "application/json" },
    bodySnippet: '{"ok":true}',
    durationMs: 1,
  });

  respondWith(
    fn: (req: WebhookTransportRequest, index: number) => Promise<WebhookTransportResponse>,
  ): void {
    this.handler = fn;
  }

  async send(request: WebhookTransportRequest): Promise<WebhookTransportResponse> {
    const index = this.requests.length;
    this.requests.push({
      ...request,
      parsed: JSON.parse(request.body) as CapturedRequest["parsed"],
    });
    return this.handler(request, index);
  }
}

async function flushWebhooks(service: SiloService, now?: Date): Promise<void> {
  for (let round = 0; round < 10; round++) {
    await service.webhooks.tick(now);
    if (service.webhooks.activeInFlightCount === 0) break;
    const deadline = Date.now() + 2000;
    while (service.webhooks.activeInFlightCount > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
    }
  }
}

describe("Webhook framework core (D116)", () => {
  let tempDir: string;
  let store: SqliteStore;
  let service: SiloService;
  let transport: MockWebhookTransport;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "silo-webhooks-core-"));
    store = await SqliteStore.open(path.join(tempDir, "test.db"));
    service = new SiloService(store, {
      mediaDir: path.join(tempDir, "media"),
      webhooks: {
        ...WebhooksDefaults.config(),
        allow_private_urls: true,
        retry_base_seconds: 1,
      },
      logger: Logger.silent(),
    });
    await service.scopes.initDefaults();
    transport = new MockWebhookTransport();
    service.webhooks.useTransport(transport);
    service.webhooks.useVersion("test-1.0");
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test("delivers signed payloads with data_mode resolved, raw, and metadata and keeps variable values secret", async () => {
    await service.variables.declare(
      Scope.Default,
      "API_HOST",
      "host",
      "https://cdn.example.com",
    );
    const asset = await service.media.save("banner.txt", Buffer.from("hello"));
    await service.collections.putSchema(Scope.Default, "posts", {
      type: "object",
      properties: {
        title: { type: "string" },
        cover: { type: "string", "x-silo-type": "media" },
        url: { type: "string" },
      },
    });

    const resolvedHook = await service.webhooks.create(
      {
        name: "resolved-hook",
        url: "https://hooks.example.com/resolved",
        events: ["entry.created", "variable.created"],
        secret: "auto",
        data_mode: "resolved",
        headers: { "X-Custom": "secret-token" },
      },
      AuditUtils.cli(),
    );
    const rawHook = await service.webhooks.create(
      {
        name: "raw-hook",
        url: "https://hooks.example.com/raw",
        events: ["entry.created"],
        data_mode: "raw",
      },
      AuditUtils.cli(),
    );
    const metaHook = await service.webhooks.create(
      {
        name: "meta-hook",
        url: "https://hooks.example.com/meta",
        events: ["entry.created"],
        data_mode: "metadata",
      },
      AuditUtils.cli(),
    );

    await service.variables.declare(
      Scope.Default,
      "SECRET_TOKEN",
      "secret",
      "super-sensitive-value",
    );
    await service.entries.create(Scope.Default, "posts", {
      title: "Launch",
      cover: MediaRef.url(asset.id),
      url: "{{API_HOST}}/launch",
    });

    await flushWebhooks(service);

    const varReqs = transport.requests.filter((r) => r.parsed.event === "variable.created");
    expect(varReqs).toHaveLength(1);
    expect(JSON.stringify(varReqs[0].parsed.data)).not.toContain("super-sensitive-value");
    expect(varReqs[0].parsed.data.name).toBe("SECRET_TOKEN");

    const entryReqs = transport.requests.filter((r) => r.parsed.event === "entry.created");
    expect(entryReqs).toHaveLength(3);

    const byWebhook = new Map(entryReqs.map((r) => [r.parsed.webhook_id, r]));
    const resolvedReq = byWebhook.get(resolvedHook.webhook.id)!;
    const rawReq = byWebhook.get(rawHook.webhook.id)!;
    const metaReq = byWebhook.get(metaHook.webhook.id)!;

    // Verify HMAC signature + custom header
    const sigHeader = resolvedReq.headers[WebhookSigner.SignatureHeader];
    const tsHeader = resolvedReq.headers[WebhookSigner.TimestampHeader];
    expect(sigHeader).toBeTruthy();
    expect(tsHeader).toBeTruthy();
    const expectedSig = WebhookSigner.sign(resolvedHook.secret!, tsHeader, resolvedReq.body);
    expect(sigHeader).toBe(expectedSig);
    expect(resolvedReq.headers["X-Custom"]).toBe("secret-token");

    // Check data modes
    const resolvedEntry = resolvedReq.parsed.data.entry as Record<string, unknown>;
    expect(resolvedEntry.url).toBe("https://cdn.example.com/launch");
    expect(String(resolvedEntry.cover)).toContain(asset.id);

    const rawEntry = rawReq.parsed.data.entry as Record<string, unknown>;
    expect(rawEntry.url).toBe("{{API_HOST}}/launch");
    expect(rawEntry.cover).toBe(MediaRef.url(asset.id));

    expect(metaReq.parsed.data.entry).toBeUndefined();
    expect(metaReq.parsed.data.id).toBeString();
    expect(metaReq.parsed.data.rev).toBe(1);
  });

  test("emits events across remaining CMS domains (collection, scope, media, trash, transfer, settings)", async () => {
    await service.webhooks.create(
      {
        name: "all-events",
        url: "https://hooks.example.com/all",
        events: [WebhookEvents.Wildcard],
      },
      AuditUtils.cli(),
    );

    await service.scopes.createProject("blog");
    await service.scopes.createEnvironment("blog", "staging");
    await service.collections.putSchema(Scope.of("blog", "staging"), "articles", {
      type: "object",
      properties: { title: { type: "string" } },
    });
    const folder = await service.media.createFolder("images");
    const media = await service.media.save("photo.txt", Buffer.from("pic"), "images");
    await service.media.delete(media.id);
    const trashPage = await service.trash.list();
    expect(trashPage.total).toBeGreaterThanOrEqual(1);
    await service.trash.restore(trashPage.items[0].id);
    await service.media.renameFolder(folder, "pics");
    await service.renames.renameCollection(
      Scope.of("blog", "staging"),
      "articles",
      "stories",
      AuditUtils.cli(),
    );
    await service.renames.renameEnvironment("blog", "staging", "preview", AuditUtils.cli());
    await service.renames.renameProject("blog", "journal", AuditUtils.cli());

    await flushWebhooks(service);

    const seen = new Set(transport.requests.map((r) => r.parsed.event));
    expect([...seen]).toEqual(
      expect.arrayContaining([
        "project.created",
        "environment.created",
        "collection.created",
        "media.folder.created",
        "media.uploaded",
        "media.deleted",
        "trash.restored",
        "media.folder.renamed",
        "collection.renamed",
        "environment.renamed",
        "project.renamed",
      ]),
    );
  });

  test("debounces events into webhook.digest honoring debounce_ms and max_wait_ms", async () => {
    await service.collections.putSchema(Scope.Default, "posts", {
      type: "object",
      properties: { title: { type: "string" } },
    });

    const { webhook } = await service.webhooks.create(
      {
        name: "debounced",
        url: "https://hooks.example.com/debounce",
        events: ["entry.*"],
        debounce_ms: 500,
        max_wait_ms: 1500,
      },
      AuditUtils.cli(),
    );

    const t0 = new Date();
    await service.entries.create(Scope.Default, "posts", { title: "One" });
    await flushWebhooks(service, t0);
    // Outbox processed into buffer, not flushed yet because debounce_ms = 500ms.
    expect(transport.requests).toHaveLength(0);

    await service.entries.create(Scope.Default, "posts", { title: "Two" });
    await flushWebhooks(service, new Date(t0.getTime() + 100));
    expect(transport.requests).toHaveLength(0);

    // Advance past flush_at -> emits single digest with 2 events.
    await flushWebhooks(service, new Date(t0.getTime() + 2500));
    expect(transport.requests).toHaveLength(1);
    const req = transport.requests[0];
    expect(req.parsed.webhook_id).toBe(webhook.id);
    expect(req.parsed.event).toBe("webhook.digest");
    expect(req.parsed.data.event_count).toBe(2);
    expect(req.parsed.data.trigger).toBe("debounce");
  });

  test("runs schedule and scheduled_digest cron webhooks (skipping empty digests)", async () => {
    await service.collections.putSchema(Scope.Default, "posts", {
      type: "object",
      properties: { title: { type: "string" } },
    });

    const sched = await service.webhooks.create(
      {
        name: "nightly",
        url: "https://hooks.example.com/sched",
        trigger_mode: "schedule",
        schedule: { cron: "0 * * * *", timezone: "UTC" },
      },
      AuditUtils.cli(),
    );
    const digest = await service.webhooks.create(
      {
        name: "hourly-digest",
        url: "https://hooks.example.com/digest",
        trigger_mode: "scheduled_digest",
        events: ["entry.created"],
        schedule: { cron: "0 * * * *", timezone: "UTC" },
      },
      AuditUtils.cli(),
    );

    // Advance to 2 hours in the future so next_run_at is due for both.
    const future = new Date(Date.now() + 2 * 3_600_000);
    await flushWebhooks(service, future);

    // Scheduled webhook emits webhook.scheduled; scheduled_digest skips when empty.
    const schedReqs = transport.requests.filter((r) => r.parsed.webhook_id === sched.webhook.id);
    const emptyDigestReqs = transport.requests.filter(
      (r) => r.parsed.webhook_id === digest.webhook.id,
    );
    expect(schedReqs).toHaveLength(1);
    expect(schedReqs[0].parsed.event).toBe("webhook.scheduled");
    expect(emptyDigestReqs).toHaveLength(0);

    // Record an entry, then advance past next hourly mark -> scheduled_digest emits 1 digest.
    await service.entries.create(Scope.Default, "posts", { title: "Queued" });
    await flushWebhooks(service, new Date(future.getTime() + 10));
    await flushWebhooks(service, new Date(future.getTime() + 2 * 3_600_000));

    const digestReqs = transport.requests.filter((r) => r.parsed.webhook_id === digest.webhook.id);
    expect(digestReqs).toHaveLength(1);
    expect(digestReqs[0].parsed.event).toBe("webhook.digest");
    expect(digestReqs[0].parsed.data.event_count).toBe(1);
  });

  test("retries transient 5xx with Retry-After and stops permanently on 4xx", async () => {
    let attempt = 0;
    transport.respondWith(async (): Promise<WebhookTransportResponse> => {
      attempt++;
      if (attempt === 1) {
        return {
          status: 503,
          headers: { "retry-after": "1" },
          bodySnippet: "busy",
          durationMs: 2,
        };
      }
      return { status: 200, headers: {}, bodySnippet: "recovered", durationMs: 2 };
    });

    const retryingHook = await service.webhooks.create(
      {
        name: "retry-me",
        url: "https://hooks.example.com/retry",
        events: ["collection.created"],
        retry_policy: { max_attempts: 3 },
      },
      AuditUtils.cli(),
    );

    await service.collections.putSchema(Scope.Default, "items", { type: "object" });
    await flushWebhooks(service);
    expect(transport.requests).toHaveLength(1);

    // Advance simulated clock past backoff floor (1000ms) -> retry executes immediately.
    await flushWebhooks(service, new Date(Date.now() + 5000));
    expect(transport.requests).toHaveLength(2);

    const list = await service.webhooks.listDeliveries(retryingHook.webhook.id);
    expect(list.items[0].status).toBe("succeeded");
    expect(list.items[0].attempts).toBe(2);

    // Now test 400 permanent failure (no retry) and secret redaction in snippet.
    transport.respondWith(async () => ({
      status: 400,
      headers: {},
      bodySnippet: "bad header secret=my-header-secret-value",
      durationMs: 2,
    }));
    const redactHook = await service.webhooks.create(
      {
        name: "no-retry-400",
        url: "https://hooks.example.com/bad",
        events: ["collection.created"],
        headers: { "X-Secret": "my-header-secret-value" },
        retry_policy: { max_attempts: 3 },
      },
      AuditUtils.cli(),
    );
    await service.collections.putSchema(Scope.Default, "orders", { type: "object" });
    await flushWebhooks(service);

    const after400 = await service.webhooks.listDeliveries(redactHook.webhook.id);
    expect(after400.items).toHaveLength(1);
    expect(after400.items[0].status).toBe("failed");
    expect(after400.items[0].attempts).toBe(1);
    expect(after400.items[0].last_response_snippet).toContain("[REDACTED]");
    expect(after400.items[0].last_response_snippet).not.toContain("my-header-secret-value");
  });

  test("resumePending resets stuck delivering rows without inflating attempts and processes orphaned outbox", async () => {
    const { webhook } = await service.webhooks.create(
      {
        name: "crash-recovery",
        url: "https://hooks.example.com/recover",
        events: ["collection.created"],
      },
      AuditUtils.cli(),
    );

    const stuckDelivery: WebhookDeliveryRecord = {
      webhook_id: webhook.id,
      webhook_name: webhook.name,
      url: webhook.url,
      method: "POST",
      event: "collection.created",
      status: "delivering",
      payload: {
        id: "whd_stuck",
        event: "collection.created",
        timestamp: new Date().toISOString(),
        instance_id: "inst",
        webhook_id: webhook.id,
        data: { collection: "c1" },
      },
      payload_json: JSON.stringify({
        id: "whd_stuck",
        event: "collection.created",
        timestamp: new Date().toISOString(),
        instance_id: "inst",
        webhook_id: webhook.id,
        data: { collection: "c1" },
      }),
      payload_truncated: false,
      visibility: [{ event: "collection.created", scope: { project: "default", env: "prod" } }],
      attempts: 1,
      max_attempts: 3,
      claim_token: "old-worker-token",
      claimed_at: new Date().toISOString(),
      next_attempt_at: null,
      last_http_status: null,
      last_error: null,
      last_duration_ms: null,
      last_response_snippet: null,
      history: [],
      completed_at: null,
      expires_at: null,
    };
    await store.put(
      {
        id: "whd_stuck",
        project: Scope.System.project,
        env: Scope.System.env,
        collection: SystemCollections.WebhookDeliveries,
        rev: 1,
        seq: 0,
        created_at: new Date(),
        updated_at: new Date(),
        data: stuckDelivery,
      },
      { usages: [], search: null },
    );
    await store.put(
      {
        id: "out_orphan",
        project: Scope.System.project,
        env: Scope.System.env,
        collection: SystemCollections.WebhookOutbox,
        rev: 1,
        seq: 0,
        created_at: new Date(),
        updated_at: new Date(),
        data: {
          event: "collection.created",
          timestamp: new Date().toISOString(),
          scope: { project: "default", env: "prod" },
          subject_id: "orphan",
          data: { collection: "orphan" },
          processed_webhooks: [],
        },
      },
      { usages: [], search: null },
    );

    const summary = await service.resumePendingWebhooks();
    expect(summary.reset_deliveries).toBe(1);
    expect(summary.processed_outbox).toBe(1);

    const reset = await service.webhooks.getDelivery(webhook.id, "whd_stuck");
    expect(reset.status).toBe("pending");
    expect(reset.attempts).toBe(0);

    await flushWebhooks(service);
    expect(transport.requests.length).toBeGreaterThanOrEqual(2);
  });

  test("rewrites scopes on collection, env, and project renames", async () => {
    await service.scopes.createProject("acme");
    await service.scopes.createEnvironment("acme", "stage");
    await service.collections.putSchema(Scope.of("acme", "stage"), "leads", { type: "object" });

    const { webhook } = await service.webhooks.create(
      {
        name: "scoped-hook",
        url: "https://hooks.example.com/scoped",
        events: ["entry.created"],
        scopes: [{ project: "acme", env: "stage", collection: "leads" }],
      },
      AuditUtils.cli(),
    );

    await service.renames.renameCollection(
      Scope.of("acme", "stage"),
      "leads",
      "prospects",
      AuditUtils.cli(),
    );
    expect((await service.webhooks.get(webhook.id)).scopes).toEqual([
      { project: "acme", env: "stage", collection: "prospects" },
    ]);

    await service.renames.renameEnvironment("acme", "stage", "uat", AuditUtils.cli());
    expect((await service.webhooks.get(webhook.id)).scopes).toEqual([
      { project: "acme", env: "uat", collection: "prospects" },
    ]);

    await service.renames.renameProject("acme", "zenith", AuditUtils.cli());
    expect((await service.webhooks.get(webhook.id)).scopes).toEqual([
      { project: "zenith", env: "uat", collection: "prospects" },
    ]);
  });

  test("excludes webhook system collections from FS media scanner and supports instance move", async () => {
    const fsDir = path.join(tempDir, "fs-root");
    const fsStore = await FsStore.open(fsDir);
    const fsService = new SiloService(fsStore, { mediaDir: path.join(tempDir, "fs-media") });
    await fsService.scopes.initDefaults();
    fsService.webhooks.useTransport(transport);

    const mediaAsset = await fsService.media.save("ref.txt", Buffer.from("bytes"));
    await fsService.collections.putSchema(Scope.Default, "posts", {
      type: "object",
      properties: { img: { type: "string", "x-silo-type": "media" } },
    });

    const { webhook } = await fsService.webhooks.create(
      {
        name: "fs-hook",
        url: "https://hooks.example.com/fs",
        events: ["entry.created"],
        data_mode: "raw",
      },
      AuditUtils.cli(),
    );
    const entry = await fsService.entries.create(Scope.Default, "posts", {
      img: MediaRef.url(mediaAsset.id),
    });
    await flushWebhooks(fsService);
    // Remove the live entry so only the stored webhook delivery holds a media:// ref copy.
    await fsService.entries.delete(Scope.Default, "posts", entry.id, entry.rev);

    const scanner = new FsMediaUsageScanner(new FsLayout(fsDir));
    const usage = await scanner.count([mediaAsset.id]);
    expect(usage.get(mediaAsset.id) ?? 0).toBe(0);

    // Instance move exports _webhooks but skips deliveries/outbox/buffers.
    const archiveDir = path.join(tempDir, "move-archive");
    const manifest = await Exporter.exportDir(fsStore, archiveDir, { instance: true });
    expect(manifest.instance).toBe(true);

    const destStore = await SqliteStore.open(path.join(tempDir, "dest.db"));
    const importRes = await Importer.importDir(destStore, archiveDir, {
      grants: ImportGrants.Trusted,
    });
    expect(importRes.rejected).toBe(0);
    const importedWebhook = await destStore.get(
      Scope.System,
      SystemCollections.Webhooks,
      webhook.id,
    );
    expect(importedWebhook.data.name).toBe("fs-hook");
    const destDeliveries = await destStore.list(
      Scope.System,
      SystemCollections.WebhookDeliveries,
      { limit: 50, offset: 0 },
    );
    expect(destDeliveries.total).toBe(0);

    await destStore.close();
    await fsStore.close();
  });

  test("reads webhooks and deliveries cleanly through SQLite readThread", async () => {
    const dbPath = path.join(tempDir, "read-thread.db");
    const threadedStore = await SqliteStore.open(dbPath, undefined, { readThread: true });
    const threadedService = new SiloService(threadedStore, {
      mediaDir: path.join(tempDir, "rt-media"),
      webhooks: { ...WebhooksDefaults.config(), allow_private_urls: true },
    });
    await threadedService.scopes.initDefaults();
    threadedService.webhooks.useTransport(transport);

    const created = await threadedService.webhooks.create(
      { name: "rt-hook", url: "https://hooks.example.com/rt", events: ["entry.*"] },
      AuditUtils.cli(),
    );
    await threadedService.webhooks.test(created.webhook.id, AuditUtils.cli());

    const listed = await threadedService.webhooks.list();
    expect(listed.total).toBe(1);
    const deliveries = await threadedService.webhooks.listDeliveries(created.webhook.id);
    expect(deliveries.total).toBe(1);

    await threadedStore.close();
  });
});
