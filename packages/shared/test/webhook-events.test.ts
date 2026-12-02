import { describe, expect, test } from "bun:test";
import { Claims } from "../src/claims/claims";
import { WebhookEvents } from "../src/webhooks/webhook-events";
import { WebhookScopeFilters } from "../src/webhooks/webhook-scope-filter";

describe("WebhookEvents", () => {
  test("validates and collapses wildcard subscriptions", () => {
    expect(
      WebhookEvents.normalizeSubscriptions([
        "entry.created",
        "entry.*",
        "settings.config.updated",
        "entry.updated",
      ]),
    ).toEqual(["entry.*", "settings.config.updated"]);

    expect(WebhookEvents.normalizeSubscriptions(["entry.created", "*"])).toEqual(["*"]);
    expect(() => WebhookEvents.normalizeSubscriptions(["entry.unknown"])).toThrow();
    expect(() => WebhookEvents.normalizeSubscriptions("entry.created")).toThrow();
  });

  test("matches exact events, domain wildcards, and universal wildcard", () => {
    expect(WebhookEvents.matches(["entry.*"], "entry.created")).toBe(true);
    expect(WebhookEvents.matches(["entry.*"], "media.uploaded")).toBe(false);
    expect(WebhookEvents.matches(["*"], "trash.purged")).toBe(true);
    expect(WebhookEvents.matches(["settings.config.updated"], "settings.media.updated")).toBe(false);
  });

  test("reports scoped vs unscoped event sets", () => {
    expect(WebhookEvents.anyScoped(["media.*"])).toBe(false);
    expect(WebhookEvents.anyScoped(["settings.*"])).toBe(false);
    expect(WebhookEvents.anyScoped(["entry.created"])).toBe(true);
    expect(WebhookEvents.anyScoped(["transfer.applied"])).toBe(true);
    expect(WebhookEvents.anyScoped(["transfer.imported"])).toBe(false);
  });
});

describe("WebhookScopeFilters", () => {
  test("validates segments and matches scoped and unscoped targets", () => {
    const filters = WebhookScopeFilters.normalize([
      { project: "acme*", env: "prod", collection: "posts" },
      { project: "acme*", env: "prod", collection: "posts" },
    ]);
    expect(filters).toEqual([{ project: "acme*", env: "prod", collection: "posts" }]);

    expect(
      WebhookScopeFilters.matches(filters, { project: "acme-web", env: "prod", collection: "posts" }),
    ).toBe(true);
    expect(
      WebhookScopeFilters.matches(filters, { project: "acme-web", env: "dev", collection: "posts" }),
    ).toBe(false);
    // Collection-specific filters do NOT match project-wide events lacking env/collection.
    expect(WebhookScopeFilters.matches(filters, { project: "acme-web" })).toBe(false);
    // Project-wide filter matches project-wide event.
    expect(
      WebhookScopeFilters.matches(
        [{ project: "acme", env: "*", collection: "*" }],
        { project: "acme" },
      ),
    ).toBe(true);
    // Empty filters match everything.
    expect(WebhookScopeFilters.matches([], { project: "other", env: "dev", collection: "x" })).toBe(
      true,
    );
  });

  test("rewrites literal filters on D51 rename and flags pattern-affected ones", () => {
    const filters = WebhookScopeFilters.normalize([
      { project: "acme", env: "prod", collection: "posts" },
      { project: "acm*", env: "prod", collection: "posts" },
      { project: "other", env: "prod", collection: "posts" },
    ]);

    const outcome = WebhookScopeFilters.rewrite(filters, {
      subject: "project",
      from: "acme",
      to: "beta",
      project: "acme",
    });

    expect(outcome.filters).toEqual([
      { project: "acm*", env: "prod", collection: "posts" },
      { project: "beta", env: "prod", collection: "posts" },
      { project: "other", env: "prod", collection: "posts" },
    ]);
    expect(outcome.rewritten).toEqual(["acme/prod/posts"]);
    expect(outcome.patternAffected).toEqual(["acm*/prod/posts"]);
  });

  test("webhook claims obey separation and plugin ban", () => {
    expect(Claims.isValid(Claims.WebhooksRead)).toBe(true);
    expect(Claims.isValid(Claims.WebhooksManage)).toBe(true);
    expect(Claims.presetFixedClaims("manage")).toContain(Claims.WebhooksRead);
    expect(Claims.presetFixedClaims("manage")).not.toContain(Claims.WebhooksManage);
    expect(Claims.presetFixedClaims("write")).not.toContain(Claims.WebhooksRead);
    expect(Claims.presetFixedClaims("root")).toContain(Claims.WebhooksManage);
    expect(Claims.PluginForbiddenClaims).toContain(Claims.WebhooksManage);
  });
});
