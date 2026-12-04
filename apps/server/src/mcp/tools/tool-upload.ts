import { McpInvalidParamsError } from "../mcp-invalid-params-error";

/**
 * The file a tool uploads, built from its arguments: `filename`, and exactly
 * one of `content_base64` (a `data:` URL is accepted) or `text`. The "exactly
 * one" is checked here, not with a `oneOf` in the input schema, because some
 * clients refuse a combinator at the top of a tool's schema.
 */
export class ToolUpload {
  private static readonly DataUrlPrefix = /^data:[^,]*;base64,/i;

  /** The multipart form `POST /api/media` reads: `file`, and `folder` when given. */
  static form(tool: string, args: Record<string, unknown>): FormData {
    const form = new FormData();
    form.append("file", new File([ToolUpload.content(tool, args)], String(args.filename)));
    if (typeof args.folder === "string") form.append("folder", args.folder);
    return form;
  }

  /** The bytes, or the text for `File` to encode as UTF-8. */
  private static content(tool: string, args: Record<string, unknown>): Uint8Array | string {
    const { content_base64: encoded, text } = args;
    if ((encoded === undefined) === (text === undefined)) {
      throw new McpInvalidParamsError(`tool "${tool}": pass exactly one of content_base64 or text`);
    }
    if (typeof text === "string") return text;

    try {
      return Uint8Array.fromBase64(String(encoded).replace(ToolUpload.DataUrlPrefix, ""));
    } catch {
      throw new McpInvalidParamsError(`tool "${tool}": content_base64 is not valid base64`);
    }
  }
}
