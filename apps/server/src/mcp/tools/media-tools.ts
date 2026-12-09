import type { McpTool } from "../mcp-tool";
import { ToolPaths } from "./tool-paths";
import { ToolSchemas } from "./tool-schemas";
import { ToolUpload } from "./tool-upload";

/** The media catalog, and uploads small enough to travel inside a tool call. */
export class MediaTools {
  static all(): McpTool[] {
    return [MediaTools.listMedia(), MediaTools.getMedia(), MediaTools.uploadMedia()];
  }

  private static listMedia(): McpTool {
    return {
      name: "list_media",
      title: "List media",
      description:
        "Page through the media library's catalog records: id, filename, folder, tags, content type, size, url, and for a picture its width, height and a ready-made srcset. An entry refers to an asset as silo://media/<id>. Open to any valid key (no claim required).",
      inputSchema: ToolSchemas.object({
        q: { type: "string", description: "Text to match against filenames and tags." },
        folder: { type: "string", description: "Folder path to list, e.g. images/hero." },
        recursive: { type: "boolean", description: "Include descendant folders." },
        type: { type: "string", description: "A type family: image, video, audio, document." },
        ext: { type: "string", description: "One file extension, without the dot." },
        tag: { type: "string", description: "One tag." },
        sort: { type: "string", description: "Sort key, e.g. -updated_at or filename." },
        limit: ToolSchemas.Limit,
        offset: ToolSchemas.Offset,
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      request: (args) => ({
        method: "GET",
        path: "/api/media",
        query: ToolPaths.query(args, [
          "q",
          "folder",
          "recursive",
          "type",
          "ext",
          "tag",
          "sort",
          "limit",
          "offset",
        ]),
      }),
    };
  }

  private static getMedia(): McpTool {
    return {
      name: "get_media",
      title: "Get media",
      description: "One asset's catalog record by id. Open to any valid key (no claim required).",
      inputSchema: ToolSchemas.object({ id: ToolSchemas.MediaId }, ["id"]),
      annotations: { readOnlyHint: true, openWorldHint: false },
      request: (args) => ({ method: "GET", path: `/api/media/${ToolPaths.text(args, "id")}` }),
    };
  }

  private static uploadMedia(): McpTool {
    return {
      name: "upload_media",
      title: "Upload media",
      description:
        "Add a file to the media library and answer its catalog record. Put it in an entry's media field as silo://media/<id>. Pass exactly one of content_base64 (any file) or text (SVG, Markdown, CSV, JSON). The whole call must fit the server's JSON body ceiling (4 MB by default, so about 3 MB of file once base64-encoded); upload anything larger with POST /api/media. Every call makes a new asset. Needs media:create, or media:<folder>:create for the folder it lands in.",
      inputSchema: ToolSchemas.object(
        {
          filename: {
            type: "string",
            minLength: 1,
            description:
              "The file's name with its extension, e.g. hero.png. The extension decides the type it is served as and must be one the library allows.",
          },
          folder: {
            type: "string",
            description: "Folder path to put it in, e.g. images/hero. Omitted, the library root.",
          },
          content_base64: {
            type: "string",
            contentEncoding: "base64",
            description: "The file's bytes, base64-encoded. A data: URL is accepted.",
          },
          text: {
            type: "string",
            description: "The file's content as text, stored as UTF-8. Instead of content_base64.",
          },
        },
        ["filename"]
      ),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      request: (args) => ({
        method: "POST",
        path: "/api/media",
        form: ToolUpload.form("upload_media", args),
      }),
    };
  }
}
