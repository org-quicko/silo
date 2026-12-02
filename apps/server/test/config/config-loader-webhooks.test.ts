import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { ConfigLoader } from "../../src/config/config-loader";
import { WebhooksDefaults } from "../../src/config/webhooks-defaults";

describe("ConfigLoader [webhooks]", () => {
  let dir: string;
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "silo-webhooks-config-"));
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("SILO_")) {
        savedEnv[key] = process.env[key];
        delete process.env[key];
      }
    }
  });

  afterEach(async () => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("SILO_")) delete process.env[key];
    }
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value !== undefined) process.env[key] = value;
    }
    await fs.rm(dir, { recursive: true, force: true });
  });

  test("reads [webhooks] table from TOML with bounds", async () => {
    const configPath = path.join(dir, "silo.toml");
    await fs.writeFile(
      configPath,
      `
[webhooks]
enabled = false
allow_private_urls = true
timeout_ms = 500
max_attempts = 99
retry_base_seconds = 30
max_concurrency = 12
delivery_retention_days = 0
`,
      "utf8",
    );

    const config = await ConfigLoader.loadConfig(configPath, true);
    expect(config.webhooks).toEqual({
      enabled: false,
      allow_private_urls: true,
      timeout_ms: WebhooksDefaults.MinTimeoutMs,
      max_attempts: WebhooksDefaults.MaxAttemptsCeiling,
      retry_base_seconds: 30,
      max_concurrency: 12,
      delivery_retention_days: 0,
    });
  });

  test("applies SILO_WEBHOOKS_* environment overrides and rejects invalid booleans", async () => {
    const configPath = path.join(dir, "silo.toml");
    await fs.writeFile(configPath, `[webhooks]\nenabled = true\n`, "utf8");

    process.env.SILO_WEBHOOKS_ENABLED = "false";
    process.env.SILO_WEBHOOKS_ALLOW_PRIVATE_URLS = "true";
    process.env.SILO_WEBHOOKS_TIMEOUT_MS = "15000";
    process.env.SILO_WEBHOOKS_MAX_ATTEMPTS = "8";
    process.env.SILO_WEBHOOKS_RETRY_BASE_SECONDS = "20";
    process.env.SILO_WEBHOOKS_MAX_CONCURRENCY = "10";
    process.env.SILO_WEBHOOKS_DELIVERY_RETENTION_DAYS = "7";

    const config = await ConfigLoader.loadConfig(configPath, true);
    expect(config.webhooks).toEqual({
      enabled: false,
      allow_private_urls: true,
      timeout_ms: 15_000,
      max_attempts: 8,
      retry_base_seconds: 20,
      max_concurrency: 10,
      delivery_retention_days: 7,
    });

    process.env.SILO_WEBHOOKS_ALLOW_PRIVATE_URLS = "maybe";
    await expect(ConfigLoader.loadConfig(configPath, true)).rejects.toThrow(
      /SILO_WEBHOOKS_ALLOW_PRIVATE_URLS must be "true" or "false"/,
    );
  });
});
