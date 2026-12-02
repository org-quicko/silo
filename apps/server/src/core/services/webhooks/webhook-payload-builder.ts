import type { WebhookEventType } from "@silo/shared/webhook-event";
import { WebhookEvents } from "@silo/shared/webhook-events";
import { WebhooksDefaults } from "../../../config/webhooks-defaults";
import { EntryUtils } from "../../domain/entry-utils";
import { Scope } from "../../domain/scope";
import type { WebhookBufferRecord } from "../../webhooks/webhook-buffer";
import type { WebhookVisibilityRequirement } from "../../webhooks/webhook-delivery";
import type { WebhookOutboxRecord } from "../../webhooks/webhook-outbox-event";
import type { WebhookPayloadEnvelope } from "../../webhooks/webhook-payload";
import type { WebhookDataMode, WebhookRecord } from "../../webhooks/webhook-record";
import type { MediaService } from "../media/media-service";
import type { VariableService } from "../variable-service";

export interface BuiltWebhookPayload {
  envelope: WebhookPayloadEnvelope;
  json: string;
  truncated: boolean;
  visibility: WebhookVisibilityRequirement[];
}

/**
 * Constructs immutable, size-bounded webhook JSON envelopes and computes
 * per-delivery visibility requirements (D116).
 */
export class WebhookPayloadBuilder {
  private readonly media: MediaService;
  private readonly variables: VariableService;
  private instanceId = "";

  constructor(media: MediaService, variables: VariableService) {
    this.media = media;
    this.variables = variables;
  }

  useInstanceId(instanceId: string): void {
    this.instanceId = instanceId;
  }

  async forOutboxEvent(
    deliveryId: string,
    webhookId: string,
    webhook: WebhookRecord,
    outbox: WebhookOutboxRecord,
  ): Promise<BuiltWebhookPayload> {
    const data = await this.buildEventData(webhook.data_mode, outbox);
    const envelope: WebhookPayloadEnvelope = {
      id: deliveryId,
      event: outbox.event,
      timestamp: outbox.timestamp,
      instance_id: this.instanceId,
      webhook_id: webhookId,
      ...(outbox.scope ? { scope: outbox.scope } : {}),
      ...(outbox.actor ? { actor: outbox.actor } : {}),
      data,
    };

    const serialized = WebhookPayloadBuilder.serializeBounded(envelope);
    return {
      envelope: serialized.envelope,
      json: serialized.json,
      truncated: serialized.truncated,
      visibility: [
        WebhookPayloadBuilder.visibilityForOutbox(outbox, webhook.data_mode),
      ],
    };
  }

  forDigest(
    deliveryId: string,
    webhookId: string,
    buffer: WebhookBufferRecord,
    timestamp: string,
  ): BuiltWebhookPayload {
    const envelope: WebhookPayloadEnvelope = {
      id: deliveryId,
      event: "webhook.digest",
      timestamp,
      instance_id: this.instanceId,
      webhook_id: webhookId,
      data: {
        trigger: buffer.reason,
        window_start: buffer.first_event_at,
        window_end: buffer.last_event_at,
        event_count: buffer.event_count,
        truncated: buffer.truncated,
        event_types: buffer.event_types,
        events: buffer.events,
      },
    };
    const serialized = WebhookPayloadBuilder.serializeBounded(envelope);
    return {
      envelope: serialized.envelope,
      json: serialized.json,
      truncated: serialized.truncated,
      visibility: buffer.visibility,
    };
  }

  forSynthetic(
    deliveryId: string,
    webhookId: string,
    event: Extract<WebhookEventType, "webhook.scheduled" | "webhook.test" | "webhook.manual">,
    data: Record<string, unknown>,
    visibility: WebhookVisibilityRequirement[],
    timestamp: string = new Date().toISOString(),
  ): BuiltWebhookPayload {
    const envelope: WebhookPayloadEnvelope = {
      id: deliveryId,
      event,
      timestamp,
      instance_id: this.instanceId,
      webhook_id: webhookId,
      data,
    };
    const serialized = WebhookPayloadBuilder.serializeBounded(envelope);
    return {
      envelope: serialized.envelope,
      json: serialized.json,
      truncated: serialized.truncated,
      visibility,
    };
  }

  static visibilityForOutbox(
    outbox: WebhookOutboxRecord,
    dataMode: WebhookDataMode,
  ): WebhookVisibilityRequirement {
    const section =
      outbox.event === "settings.config.updated" || outbox.event === "settings.media.updated"
        ? typeof outbox.data.section === "string"
          ? outbox.data.section
          : undefined
        : undefined;
    return {
      event: outbox.event,
      ...(outbox.scope ? { scope: outbox.scope } : {}),
      ...(WebhookEvents.domainOf(outbox.event) === "entry" ? { data_mode: dataMode } : {}),
      ...(section ? { section } : {}),
    };
  }

  static summaryForBuffer(outbox: WebhookOutboxRecord): Record<string, unknown> {
    if (outbox.entry_snapshot) {
      return {
        id: outbox.entry_snapshot.entry.id,
        rev: outbox.entry_snapshot.entry.rev,
        ...(typeof outbox.data.method === "string" ? { method: outbox.data.method } : {}),
      };
    }
    return outbox.data;
  }

  private async buildEventData(
    dataMode: WebhookDataMode,
    outbox: WebhookOutboxRecord,
  ): Promise<Record<string, unknown>> {
    if (!outbox.entry_snapshot) {
      return outbox.data;
    }

    const { entry, schema } = outbox.entry_snapshot;
    if (dataMode === "metadata") {
      return {
        id: entry.id,
        rev: entry.rev,
        created_at: WebhookPayloadBuilder.iso(entry.created_at),
        updated_at: WebhookPayloadBuilder.iso(entry.updated_at),
        ...(typeof outbox.data.method === "string" ? { method: outbox.data.method } : {}),
      };
    }

    if (dataMode === "raw") {
      return {
        entry: EntryUtils.toApiResponse(entry),
        ...(typeof outbox.data.method === "string" ? { method: outbox.data.method } : {}),
      };
    }

    // `resolved`: resolve media refs (using [media] base_url or storeRoot) and {{NAME}} variables.
    const scope = Scope.of(entry.project, entry.env);
    const requestBase = this.mediaBaseUrl();
    const [links, values] = await Promise.all([
      this.media.links(requestBase, entry.data),
      this.variables.forPayload(scope, entry.data),
    ]);
    return {
      entry: EntryUtils.toApiResponse(entry, schema, links, values),
      ...(typeof outbox.data.method === "string" ? { method: outbox.data.method } : {}),
    };
  }

  private mediaBaseUrl(): string {
    // Accessed via a method on mediaConfig? MediaService doesn't expose base_url directly,
    // so `links("", payload)` still honors `mediaConfig.base_url` and `storeRoot` inside MediaLinkResolver!
    return "";
  }

  private static serializeBounded(envelope: WebhookPayloadEnvelope): {
    envelope: WebhookPayloadEnvelope;
    json: string;
    truncated: boolean;
  } {
    const json = JSON.stringify(envelope);
    if (Buffer.byteLength(json, "utf8") <= WebhooksDefaults.MaxPayloadBytes) {
      return { envelope, json, truncated: false };
    }

    // Truncate oversized entry body or digest event list cleanly while preserving envelope metadata.
    const stripped: WebhookPayloadEnvelope = {
      ...envelope,
      data: {
        ...(typeof envelope.data.id === "string" ? { id: envelope.data.id } : {}),
        ...(typeof envelope.data.event_count === "number"
          ? { event_count: envelope.data.event_count }
          : {}),
        ...(Array.isArray(envelope.data.event_types)
          ? { event_types: envelope.data.event_types }
          : {}),
        truncated: true,
        reason: `payload exceeded ${WebhooksDefaults.MaxPayloadBytes} bytes`,
      },
    };
    return {
      envelope: stripped,
      json: JSON.stringify(stripped),
      truncated: true,
    };
  }

  private static iso(at: Date | string): string {
    return at instanceof Date ? at.toISOString() : new Date(at).toISOString();
  }
}
