import type { WebhookHttpMethod } from "./webhook-record";

export interface WebhookTransportRequest {
  url: string;
  method: WebhookHttpMethod;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
  allowPrivateUrls: boolean;
}

export interface WebhookTransportResponse {
  status: number;
  headers: Record<string, string>;
  bodySnippet: string;
  durationMs: number;
}

/** Outbound HTTP transport port so SSRF-pinned networking can be swapped in unit tests. */
export interface WebhookTransport {
  send(request: WebhookTransportRequest, signal?: AbortSignal): Promise<WebhookTransportResponse>;
}
