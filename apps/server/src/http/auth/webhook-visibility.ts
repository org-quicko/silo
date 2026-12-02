import type { Context } from "hono";
import type { AuthenticatedKey } from "../../core/keys/authenticated-key";
import type { WebhookDeliveryRecord } from "../../core/webhooks/webhook-delivery";
import type { WebhookRecord } from "../../core/webhooks/webhook-record";
import { WebhookAuthority } from "./webhook-authority";

/**
 * Per-webhook and per-delivery visibility predicates (D116, mirroring `TrashVisibility`).
 *
 * Holding `webhooks:read` (included in `manage`) is necessary to call webhook
 * read routes, never sufficient on its own to view subscriptions or delivery
 * payloads from scopes or settings surfaces the caller cannot read.
 */
export class WebhookVisibility {
  static webhookPredicate(c: Context): (record: WebhookRecord) => boolean {
    const key = c.get("keyInfo") as AuthenticatedKey | undefined;
    return (record) => (key ? WebhookAuthority.coversRecord(key, record) : false);
  }

  static canSeeWebhook(c: Context, record: WebhookRecord): boolean {
    const key = c.get("keyInfo") as AuthenticatedKey | undefined;
    return key ? WebhookAuthority.coversRecord(key, record) : false;
  }

  static deliveryPredicate(c: Context): (delivery: WebhookDeliveryRecord) => boolean {
    const key = c.get("keyInfo") as AuthenticatedKey | undefined;
    return (delivery) =>
      key ? WebhookAuthority.coversVisibility(key, delivery.visibility) : false;
  }

  static canSeeDelivery(c: Context, delivery: WebhookDeliveryRecord): boolean {
    const key = c.get("keyInfo") as AuthenticatedKey | undefined;
    return key ? WebhookAuthority.coversVisibility(key, delivery.visibility) : false;
  }
}
