import { lookup as dnsLookup } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { WebhooksDefaults } from "../../config/webhooks-defaults";
import type {
  WebhookTransport,
  WebhookTransportRequest,
  WebhookTransportResponse,
} from "../../core/webhooks/webhook-transport";
import { WebhookUrlGuard } from "../../core/webhooks/webhook-url-guard";

export type DnsResolver = (
  hostname: string,
  options: { all: true },
  callback: (
    error: NodeJS.ErrnoException | null,
    addresses: Array<{ address: string; family: number }>,
  ) => void,
) => void;

/**
 * Outbound HTTP transport for webhook deliveries (D116).
 *
 * Uses `node:http` / `node:https` directly rather than `fetch()` so:
 * - A custom `lookup` callback validates every resolved address against
 *   `WebhookUrlGuard` and binds the exact validated IP to the socket — closing
 *   DNS-rebinding TOCTOU while keeping the original hostname for `Host` and TLS
 *   SNI/certificate verification.
 * - Implicit `HTTP_PROXY` / `HTTPS_PROXY` environment variables cannot route
 *   around the local SSRF check.
 * - Redirects (`3xx`) are never followed automatically.
 * - Response bodies stop reading and destroy the socket immediately past
 *   `MaxResponseBodyBytes` (`4 KiB`).
 * - A single overall deadline governs DNS + TCP + TLS + headers + body.
 */
export class WebhookHttpTransport implements WebhookTransport {
  private readonly resolveDns: DnsResolver;

  constructor(resolveDns: DnsResolver = dnsLookup as unknown as DnsResolver) {
    this.resolveDns = resolveDns;
  }

  async send(
    request: WebhookTransportRequest,
    externalSignal?: AbortSignal,
  ): Promise<WebhookTransportResponse> {
    const startedAt = Date.now();
    const url = WebhookUrlGuard.validateSyntax(request.url);
    WebhookUrlGuard.assertAllowedHost(url, request.allowPrivateUrls);

    if (externalSignal?.aborted) {
      throw new Error("delivery aborted");
    }

    return new Promise<WebhookTransportResponse>((resolve, reject) => {
      let settled = false;
      let socketRequest: ReturnType<typeof httpRequest> | undefined;

      const finishError = (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        externalSignal?.removeEventListener("abort", onAbort);
        reject(error instanceof Error ? error : new Error(String(error)));
      };

      const finishSuccess = (response: WebhookTransportResponse) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        externalSignal?.removeEventListener("abort", onAbort);
        resolve(response);
      };

      const onAbort = () => {
        socketRequest?.destroy(new Error("delivery aborted"));
        finishError(new Error("delivery aborted"));
      };

      const deadline = setTimeout(() => {
        const timeoutError = new Error(`request timed out after ${request.timeoutMs}ms`);
        socketRequest?.destroy(timeoutError);
        finishError(timeoutError);
      }, request.timeoutMs);

      externalSignal?.addEventListener("abort", onAbort, { once: true });

      const lookup: Parameters<typeof httpRequest>[1]["lookup"] = (
        hostname,
        options,
        callback,
      ) => {
        const wantsAll = typeof options === "object" && options !== null && options.all === true;
        const respondSingle = (address: string, family: number) => {
          if (wantsAll) {
            (callback as unknown as (err: null, addrs: Array<{ address: string; family: number }>) => void)(
              null,
              [{ address, family }],
            );
          } else {
            callback(null, address, family);
          }
        };

        const bare = hostname.startsWith("[") && hostname.endsWith("]")
          ? hostname.slice(1, -1)
          : hostname;
        const literalFamily = isIP(bare);
        if (literalFamily !== 0) {
          try {
            WebhookUrlGuard.assertAllowedAddress(bare, request.allowPrivateUrls);
            respondSingle(bare, literalFamily);
          } catch (caught) {
            callback(caught as Error, "", 4);
          }
          return;
        }

        this.resolveDns(bare, { all: true }, (error, addresses) => {
          if (error) {
            callback(error, "", 4);
            return;
          }
          if (!addresses || addresses.length === 0) {
            callback(new Error(`DNS lookup returned no addresses for "${bare}"`), "", 4);
            return;
          }
          try {
            for (const entry of addresses) {
              WebhookUrlGuard.assertAllowedAddress(entry.address, request.allowPrivateUrls);
            }
          } catch (caught) {
            callback(caught as Error, "", 4);
            return;
          }
          const picked = addresses[0];
          respondSingle(picked.address, picked.family);
        });
      };

      const requester = url.protocol === "https:" ? httpsRequest : httpRequest;
      const bodyBytes = Buffer.from(request.body, "utf8");

      socketRequest = requester(
        url,
        {
          method: request.method,
          headers: {
            ...request.headers,
            "Content-Length": String(bodyBytes.byteLength),
          },
          lookup,
        },
        (response) => {
          const status = response.statusCode ?? 0;
          const responseHeaders: Record<string, string> = {};
          for (const [key, value] of Object.entries(response.headers)) {
            if (typeof value === "string") responseHeaders[key.toLowerCase()] = value;
            else if (Array.isArray(value)) responseHeaders[key.toLowerCase()] = value.join(", ");
          }

          // Refuse redirects rather than following them automatically.
          if (status >= 300 && status < 400) {
            response.destroy();
            finishError(new Error(`redirect (${status}) refused by webhook security policy`));
            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;

          response.on("data", (chunk: Buffer) => {
            if (settled) return;
            const remaining = WebhooksDefaults.MaxResponseBodyBytes - totalBytes;
            if (remaining <= 0) {
              response.destroy();
              return;
            }
            const slice = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk;
            chunks.push(slice);
            totalBytes += slice.byteLength;
            if (totalBytes >= WebhooksDefaults.MaxResponseBodyBytes) {
              // Destroy the stream once we have our bounded snippet.
              response.destroy();
            }
          });

          const complete = () => {
            finishSuccess({
              status,
              headers: responseHeaders,
              bodySnippet: Buffer.concat(chunks).toString("utf8"),
              durationMs: Math.max(0, Date.now() - startedAt),
            });
          };

          response.on("end", complete);
          response.on("close", () => {
            if (!settled) complete();
          });
          response.on("error", (err) => {
            if (totalBytes >= WebhooksDefaults.MaxResponseBodyBytes) complete();
            else finishError(err);
          });
        },
      );

      socketRequest.on("error", finishError);
      socketRequest.write(bodyBytes);
      socketRequest.end();
    });
  }
}
