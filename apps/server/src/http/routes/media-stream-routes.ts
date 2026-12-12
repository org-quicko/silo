import type { Context } from "hono";
import type { SiloService } from "../../core/services/silo-service";
import { ByteRange, type ByteRangeRequest } from "../../core/media/byte-range";
import { MediaDisposition } from "../../core/media/media-disposition";
import type { MediaImageAnswer } from "../../core/media/media-image-answer";
import { MediaImageRequest } from "../../core/media/media-image-request";
import { MimeUtils } from "../../core/media/mime-utils";
import { ResponseSandbox } from "../response-sandbox";

/**
 * `GET /media/{id}`: public asset streaming, and since D120 the resized
 * copies `?w=` asks for.
 *
 * By catalog id, so the URL survives a rename. A pre-D23 `/media/<key>`
 * still resolves while an instance is being backfilled. A request without
 * `w` takes exactly the path it always took.
 */
export class MediaStreamRoutes {
  static register(app: any, service: SiloService) {
    app.get("/media/:idOrKey", async (c: Context) => {
      const idOrKey = c.req.param("idOrKey") || "";
      if (idOrKey.includes("..") || idOrKey.includes("/") || idOrKey.includes("\\")) {
        return c.text("invalid media identifier", 400);
      }

      // A malformed `w`, or `h`, `format` or `quality`, is a 400 here, before
      // anything is read.
      const spec = MediaImageRequest.parse(c.req.query());
      if (!spec) return MediaStreamRoutes.upload(c, service, idOrKey, ByteRange.parse(c.req.header("range")));

      const answer = await service.media.openImage(idOrKey, spec, c.req.header("if-none-match"));
      if (!answer) return c.text("not found", 404);
      // Served as the upload, but under the copy's `ETag` and whole: the
      // answer is the URL's, and a copy is a picture, not something to seek.
      if (answer.kind === "upload") return MediaStreamRoutes.upload(c, service, idOrKey, null, answer.etag);
      return MediaStreamRoutes.image(c, answer);
    });
  }

  /** A resized copy, or the `304` its `ETag` earns. */
  private static image(c: Context, answer: Exclude<MediaImageAnswer, { kind: "upload" }>): Response {
    const download = c.req.query("download") === "true";
    const headers = ResponseSandbox.apply(
      {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=3600",
        ETag: answer.etag,
        ...(answer.kind === "copy"
          ? { "Content-Disposition": MediaDisposition.header("image/webp", answer.filename, { download }) }
          : {}),
      },
      ResponseSandbox.MediaPolicy
    );
    if (answer.kind === "not-modified") return new Response(null, { status: 304, headers });

    headers["Content-Length"] = String(answer.size);
    const body = answer.body instanceof Blob ? answer.body.stream() : answer.body;
    return new Response(body, { headers });
  }

  /**
   * The upload itself. `etag`, when given, is a copy's that this upload
   * stands in for, and no range is honoured under it.
   */
  private static async upload(
    c: Context,
    service: SiloService,
    idOrKey: string,
    range: ByteRangeRequest | null,
    etag?: string
  ): Promise<Response> {
    // Opened, not read: the body is a handle the runtime sends as it goes,
    // so a request costs the bytes it asks for and never the whole file
    // held in memory (D80). A `Range` is honoured, which is what lets a
    // browser seek a video without fetching all of it each time.
    const media = await service.media.open(idOrKey, range);
    if (!media) {
      return c.text("not found", 404);
    }

    // These bytes are somebody's upload served from the origin the admin
    // lives on, so they leave with the two headers that stop a browser
    // treating them as a page here (D83): `nosniff`, a `sandbox` policy, and
    // an `attachment` disposition for anything a browser could execute.
    // `?download=true` asks for an attachment whatever the type (D100); only
    // the literal `true` opts in, as with `force`.
    const contentType = media.contentType || MimeUtils.lookup(media.filename || idOrKey);
    const download = c.req.query("download") === "true";
    const headers = ResponseSandbox.apply(
      {
        "Content-Type": contentType,
        // Not `immutable` any more: an asset is addressed by a stable id, and
        // what that id points at can be replaced. The hash gives revalidation
        // something exact to compare (D23).
        "Cache-Control": "public, max-age=3600",
        ...(etag ? {} : { "Accept-Ranges": "bytes" }),
        "Content-Disposition": MediaDisposition.header(contentType, media.filename, { download }),
      },
      ResponseSandbox.MediaPolicy
    );
    const tag = etag ?? (media.hash ? `"${media.hash}"` : undefined);
    if (tag) {
      headers["ETag"] = tag;
      if (c.req.header("if-none-match") === tag) {
        return new Response(null, { status: 304, headers });
      }
    }
    // Always a stream, never a `Blob` handed to the response: measured, the
    // runtime reads a file handle whole per request where it forwards a
    // stream as it goes. The length is stated here since a stream carries
    // none, from the catalog or from the blob when a store answered one.
    const length = media.range
      ? media.range.end - media.range.start + 1
      : media.size ?? (media.body instanceof Blob ? media.body.size : undefined);
    if (length !== undefined) headers["Content-Length"] = String(length);
    const body = media.body instanceof Blob ? media.body.stream() : media.body;

    if (media.range) {
      headers["Content-Range"] =
        `bytes ${media.range.start}-${media.range.end}/${media.size ?? "*"}`;
      return new Response(body, { status: 206, headers });
    }
    return new Response(body, { headers });
  }
}
