import type { Context } from "hono";
import { Claims } from "@silo/shared/claims";
import { CronExpression } from "@silo/shared/cron-expression";
import { ValidationError } from "@silo/shared/validation-error";
import { WebhookEvents } from "@silo/shared/webhook-events";
import { ForbiddenError } from "../../core/errors/forbidden-error";
import type { SiloService } from "../../core/services/silo-service";
import type {
  WebhookDeliveryListQuery,
  WebhookListQuery,
} from "../../core/services/webhooks/webhook-service";
import type { WebhookDeliveryStatus } from "../../core/webhooks/webhook-delivery";
import type { WebhookRecord, WebhookTriggerMode } from "../../core/webhooks/webhook-record";
import { RouteAuth } from "../auth/route-auth";
import { WebhookAuthority } from "../auth/webhook-authority";
import { WebhookVisibility } from "../auth/webhook-visibility";

/**
 * `/api/webhooks`: CRUD, event catalog, schedule preview, secret rotation,
 * test/manual triggers, and delivery inspection/replay/cancel (D116).
 *
 * Registered before `ProjectsRoutes`; static routes (`/events`,
 * `/schedule/preview`) register before `/:id`.
 */
export class WebhookRoutes {
  private static readonly DeliveryStatuses = new Set<WebhookDeliveryStatus>([
    "pending",
    "delivering",
    "retrying",
    "succeeded",
    "failed",
    "cancelled",
  ]);

  private static readonly TriggerModes = new Set<WebhookTriggerMode>([
    "event",
    "schedule",
    "scheduled_digest",
  ]);

  static register(app: any, service: SiloService): void {
    app.get("/api/webhooks/events", (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksRead);
      return c.json({
        domains: WebhookEvents.Domains,
        items: WebhookEvents.Catalog,
      });
    });

    app.post("/api/webhooks/schedule/preview", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksRead);
      const body = await c.req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new ValidationError("invalid body: want { cron, timezone?, count? }");
      }
      const { cron, timezone, count } = body as Record<string, unknown>;
      if (typeof cron !== "string") throw new ValidationError("cron must be a string");
      if (timezone !== undefined && typeof timezone !== "string") {
        throw new ValidationError("timezone must be a string");
      }
      const parsed = CronExpression.parse(cron, timezone ?? "UTC");
      const runs = parsed
        .nextRuns(typeof count === "number" && Number.isFinite(count) ? count : 5)
        .map((date) => date.toISOString());
      return c.json({
        cron: parsed.expression,
        timezone: parsed.timezone,
        next_runs: runs,
      });
    });

    app.get("/api/webhooks", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksRead);
      const query = WebhookRoutes.parseListQuery(c);
      return c.json(await service.webhooks.list(query, WebhookVisibility.webhookPredicate(c)));
    });

    app.post("/api/webhooks", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksManage);
      const body = await c.req.json();
      const created = await service.webhooks.create(body, RouteAuth.getActor(c), (proposed) => {
        WebhookAuthority.requireManage(c, undefined, proposed);
      });
      return c.json(created, 201);
    });

    app.get("/api/webhooks/:id", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksRead);
      const id = c.req.param("id") || "";
      const entry = await service.webhooks.getRecordEntry(id);
      if (!WebhookVisibility.canSeeWebhook(c, entry.data as WebhookRecord)) {
        throw new ForbiddenError(
          `cannot view webhook "${id}": this key's scope or event reach does not cover its subscription`,
        );
      }
      return c.json(await service.webhooks.get(id));
    });

    app.patch("/api/webhooks/:id", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksManage);
      const id = c.req.param("id") || "";
      const expectedRev = RouteAuth.findExpectedRev(c);
      const body = await c.req.json();
      const updated = await service.webhooks.update(id, body, RouteAuth.getActor(c), {
        expectedRev,
        authorize: (existing, proposed) => {
          WebhookAuthority.requireManage(c, existing, proposed);
        },
      });
      return c.json(updated);
    });

    app.delete("/api/webhooks/:id", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksManage);
      const id = c.req.param("id") || "";
      await service.webhooks.delete(id, RouteAuth.getActor(c), (existing) => {
        WebhookAuthority.requireManage(c, existing);
      });
      return c.body(null, 204);
    });

    app.post("/api/webhooks/:id/rotate-secret", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksManage);
      const id = c.req.param("id") || "";
      const body = await c.req.json().catch(() => ({}));
      const result = await service.webhooks.rotateSecret(id, body, RouteAuth.getActor(c), (existing) => {
        WebhookAuthority.requireManage(c, existing);
      });
      return c.json(result);
    });

    app.post("/api/webhooks/:id/test", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksManage);
      const id = c.req.param("id") || "";
      const delivery = await service.webhooks.test(id, RouteAuth.getActor(c), (existing) => {
        WebhookAuthority.requireManage(c, existing);
      });
      return c.json(delivery);
    });

    app.post("/api/webhooks/:id/trigger", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksManage);
      const id = c.req.param("id") || "";
      const sync = c.req.query("sync") === "true";
      const body = await c.req.json().catch(() => ({}));
      const delivery = await service.webhooks.trigger(id, body, RouteAuth.getActor(c), {
        sync,
        authorizeWebhook: (existing) => {
          WebhookAuthority.requireManage(c, existing);
        },
        authorizeVisibility: (visibility) => {
          WebhookAuthority.requireVisibilityReach(c, visibility, "buffered events");
        },
      });
      return c.json(delivery, sync ? 200 : 202);
    });

    app.get("/api/webhooks/:id/deliveries", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksRead);
      const id = c.req.param("id") || "";
      const entry = await service.webhooks.getRecordEntry(id);
      if (!WebhookVisibility.canSeeWebhook(c, entry.data as WebhookRecord)) {
        throw new ForbiddenError(
          `cannot view deliveries for webhook "${id}": this key's reach does not cover its subscription`,
        );
      }
      const query = WebhookRoutes.parseDeliveryQuery(c);
      return c.json(
        await service.webhooks.listDeliveries(id, query, WebhookVisibility.deliveryPredicate(c)),
      );
    });

    app.get("/api/webhooks/:id/deliveries/:deliveryId", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksRead);
      const id = c.req.param("id") || "";
      const deliveryId = c.req.param("deliveryId") || "";
      const entry = await service.webhooks.getDeliveryEntry(id, deliveryId);
      const record = entry.data as Parameters<typeof WebhookVisibility.canSeeDelivery>[1];
      if (!WebhookVisibility.canSeeDelivery(c, record)) {
        throw new ForbiddenError(
          `cannot view delivery "${deliveryId}": this key's reach does not cover its payload`,
        );
      }
      return c.json(await service.webhooks.getDelivery(id, deliveryId));
    });

    app.post("/api/webhooks/:id/deliveries/:deliveryId/replay", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksManage);
      const id = c.req.param("id") || "";
      const deliveryId = c.req.param("deliveryId") || "";
      const replayed = await service.webhooks.replayDelivery(id, deliveryId, RouteAuth.getActor(c), {
        authorize: (existing, delivery) => {
          WebhookAuthority.requireManage(c, existing);
          WebhookAuthority.requireVisibilityReach(c, delivery.visibility, "delivery replay");
        },
      });
      return c.json(replayed, 202);
    });

    app.post("/api/webhooks/:id/deliveries/:deliveryId/cancel", async (c: Context) => {
      RouteAuth.requireClaim(c, Claims.WebhooksManage);
      const id = c.req.param("id") || "";
      const deliveryId = c.req.param("deliveryId") || "";
      const cancelled = await service.webhooks.cancelDelivery(
        id,
        deliveryId,
        (existing, delivery) => {
          WebhookAuthority.requireManage(c, existing);
          WebhookAuthority.requireVisibilityReach(c, delivery.visibility, "delivery cancel");
        },
      );
      return c.json(cancelled);
    });
  }

  private static parseListQuery(c: Context): WebhookListQuery {
    const enabledRaw = c.req.query("enabled");
    let enabled: boolean | undefined;
    if (enabledRaw !== undefined) {
      if (enabledRaw !== "true" && enabledRaw !== "false") {
        throw new ValidationError('enabled query parameter must be "true" or "false"');
      }
      enabled = enabledRaw === "true";
    }

    const triggerRaw = c.req.query("trigger");
    if (
      triggerRaw !== undefined &&
      !WebhookRoutes.TriggerModes.has(triggerRaw as WebhookTriggerMode)
    ) {
      throw new ValidationError('trigger must be "event", "schedule", or "scheduled_digest"');
    }

    return {
      ...(enabled !== undefined ? { enabled } : {}),
      ...(triggerRaw ? { trigger: triggerRaw as WebhookTriggerMode } : {}),
      ...(c.req.query("project") ? { project: c.req.query("project") } : {}),
      ...(c.req.query("env") ? { env: c.req.query("env") } : {}),
      ...(c.req.query("collection") ? { collection: c.req.query("collection") } : {}),
      ...(c.req.query("q") ? { q: c.req.query("q") } : {}),
      ...WebhookRoutes.parsePage(c),
    };
  }

  private static parseDeliveryQuery(c: Context): WebhookDeliveryListQuery {
    const statusRaw = c.req.query("status");
    if (
      statusRaw !== undefined &&
      !WebhookRoutes.DeliveryStatuses.has(statusRaw as WebhookDeliveryStatus)
    ) {
      throw new ValidationError(`invalid delivery status "${statusRaw}"`);
    }
    return {
      ...(statusRaw ? { status: statusRaw as WebhookDeliveryStatus } : {}),
      ...(c.req.query("event") ? { event: c.req.query("event") } : {}),
      ...WebhookRoutes.parsePage(c),
    };
  }

  private static parsePage(c: Context): { limit?: number; offset?: number } {
    const limitRaw = c.req.query("limit");
    const offsetRaw = c.req.query("offset");
    const out: { limit?: number; offset?: number } = {};
    if (limitRaw !== undefined) {
      const parsed = Number(limitRaw);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
        throw new ValidationError("limit must be an integer between 1 and 100");
      }
      out.limit = parsed;
    }
    if (offsetRaw !== undefined) {
      const parsed = Number(offsetRaw);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new ValidationError("offset must be an integer >= 0");
      }
      out.offset = parsed;
    }
    return out;
  }
}
