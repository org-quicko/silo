import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { Hono } from "hono";
import { Claims } from "@silo/shared/claims";
import { SqliteStore } from "../../src/adapters/storage/sqlite/sqlite-store";
import { SiloService } from "../../src/core/services/silo-service";
import { ForbiddenError } from "../../src/core/errors/forbidden-error";
import { SiloServer } from "../../src/http/server";
import { Logger } from "../../src/logging/logger";

/**
 * Media write claims confined to a folder (D117): `media:<folder>:<permission>`
 * covers that folder and everything beneath it, the plain `media:*` claims
 * keep meaning the whole library, and a folder rename is audited rather than
 * rewriting any claim.
 */
describe("media folder claims (D117)", () => {
  let tempDir: string;
  let store: SqliteStore;
  let service: SiloService;
  let app: Hono;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "silo-media-folder-claims-"));
    store = await SqliteStore.open(path.join(tempDir, "test.db"));
    service = new SiloService(store, { mediaDir: path.join(tempDir, "media") });
    await service.keys.bootstrap();
    app = new SiloServer(service, { version: "test", authDisabled: false, logger: Logger.silent() }).build();
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  const mint = async (claims: string[]) => (await service.keys.create("probe", claims)).secret;
  const bytes = (text: string) => new TextEncoder().encode(text);
  const seed = (folder: string, name = "file.png") => service.media.save(name, bytes(name), folder);

  const json = (key: string, method: string, url: string, body?: unknown) =>
    app.request(url, {
      method,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const upload = (key: string, folder?: string, url = "/api/media") => {
    const form = new FormData();
    form.append("file", new File([bytes("x")], "up.png", { type: "image/png" }));
    if (folder !== undefined) form.append("folder", folder);
    return app.request(url, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
  };

  describe("upload", () => {
    test("lands in the granted folder and beneath it, nowhere else", async () => {
      const key = await mint(["media:/marketing:create"]);
      expect((await upload(key, "/marketing")).status).toBe(201);
      expect((await upload(key, "/marketing/2026/q1")).status).toBe(201);

      const sibling = await upload(key, "/marketingx");
      expect(sibling.status).toBe(403);
      expect(((await sibling.json()) as any).error.message).toContain('"media:/marketingx:create"');
      expect((await upload(key, "/other")).status).toBe(403);
      expect((await upload(key)).status).toBe(403);
    });

    test("a key with no create claim anywhere is refused in the words it always was", async () => {
      const key = await mint(["media:/marketing:delete"]);
      const response = await upload(key, "/marketing");
      expect(response.status).toBe(403);
      expect(((await response.json()) as any).error.message).toBe('this key is missing claim "media:create"');
    });

    test("the library-wide claim still uploads anywhere", async () => {
      const key = await mint([Claims.MediaCreate]);
      expect((await upload(key)).status).toBe(201);
      expect((await upload(key, "/any/where")).status).toBe(201);
    });
  });

  describe("delete", () => {
    test("one asset, at the asset's own folder", async () => {
      const key = await mint(["media:/marketing:delete"]);
      const inside = await seed("/marketing/2026");
      const outside = await seed("/other");
      const atRoot = await seed("");

      expect((await json(key, "DELETE", `/api/media/${outside.id}`)).status).toBe(403);
      expect((await json(key, "DELETE", `/api/media/${atRoot.id}`)).status).toBe(403);
      expect((await json(key, "DELETE", `/api/media/${inside.id}`)).status).toBe(204);
    });

    test("a missing asset is a 404, not a 403, for a key that deletes somewhere", async () => {
      const key = await mint(["media:/marketing:delete"]);
      expect((await json(key, "DELETE", "/api/media/does-not-exist")).status).toBe(404);
    });

    test("a batch with one asset out of reach is refused whole", async () => {
      const key = await mint(["media:/marketing:delete"]);
      const inside = await seed("/marketing");
      const outside = await seed("/other");

      const refused = await json(key, "POST", "/api/media/delete", { ids: [inside.id, outside.id] });
      expect(refused.status).toBe(403);
      expect((await service.media.get(inside.id)).state).toBe("active");

      const allowed = await json(key, "POST", "/api/media/delete", { ids: [inside.id, "does-not-exist"] });
      expect(allowed.status).toBe(200);
      const body = (await allowed.json()) as any;
      expect(body.deleted).toEqual([inside.id]);
      expect(body.failed[0].code).toBe("not_found");
    });

    test("purge stays library-wide", async () => {
      const key = await mint(["media:/marketing:delete", Claims.MediaPurge]);
      const response = await json(key, "POST", "/api/media/purge", { confirm: "purge" });
      expect(response.status).toBe(403);
    });
  });

  describe("replace", () => {
    const replace = (key: string, id: string) => {
      const form = new FormData();
      form.append("file", new File([bytes("new")], "new.png", { type: "image/png" }));
      return app.request(`/api/media/${id}/content`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: form,
      });
    };

    test("at the asset's own folder", async () => {
      const key = await mint(["media:/marketing:replace"]);
      const inside = await seed("/marketing");
      const outside = await seed("/other");
      expect((await replace(key, outside.id)).status).toBe(403);
      expect((await replace(key, inside.id)).status).toBe(200);
    });
  });

  describe("move, rename, retag", () => {
    test("needs create where the file is and where it is going", async () => {
      const key = await mint(["media:/a:create"]);
      const file = await seed("/a/x");
      const elsewhere = await seed("/b");

      expect((await json(key, "PATCH", `/api/media/${file.id}`, { tags: ["t"] })).status).toBe(200);
      expect((await json(key, "PATCH", `/api/media/${file.id}`, { folder: "/a/y" })).status).toBe(200);
      expect((await json(key, "PATCH", `/api/media/${file.id}`, { folder: "/b" })).status).toBe(403);
      expect((await json(key, "PATCH", `/api/media/${elsewhere.id}`, { folder: "/a" })).status).toBe(403);
      expect((await json(key, "PATCH", `/api/media/${elsewhere.id}`, { filename: "n.png" })).status).toBe(403);
    });

    test("moving never needs delete at the source, as before folder claims", async () => {
      const key = await mint([Claims.MediaCreate]);
      const file = await seed("/a");
      expect((await json(key, "PATCH", `/api/media/${file.id}`, { folder: "/b" })).status).toBe(200);
    });
  });

  describe("folders", () => {
    test("create at the new folder's own path", async () => {
      const key = await mint(["media:/a:create"]);
      expect((await json(key, "POST", "/api/media/folders", { path: "/a" })).status).toBe(201);
      expect((await json(key, "POST", "/api/media/folders", { path: "/a/new" })).status).toBe(201);
      expect((await json(key, "POST", "/api/media/folders", { path: "/b/new" })).status).toBe(403);
    });

    test("rename needs create at both ends", async () => {
      const key = await mint(["media:/a:create"]);
      await service.media.createFolder("/a/x");
      expect((await json(key, "PATCH", "/api/media/folders", { from: "/a/x", to: "/a/y" })).status).toBe(200);
      expect((await json(key, "PATCH", "/api/media/folders", { from: "/a/y", to: "/b" })).status).toBe(403);
      expect((await json(key, "PATCH", "/api/media/folders", { from: "/a", to: "/c" })).status).toBe(403);
    });

    test("delete at the folder's own path covers everything a recursive delete reaches", async () => {
      const key = await mint(["media:/a:delete"]);
      await seed("/a/deep/er");
      await seed("/b");

      const refused = await json(key, "DELETE", "/api/media/folders?path=%2Fb&recursive=true");
      expect(refused.status).toBe(403);
      const allowed = await json(key, "DELETE", "/api/media/folders?path=%2Fa&recursive=true");
      expect(allowed.status).toBe(200);
      expect(((await allowed.json()) as any).deleted).toHaveLength(1);
    });
  });

  describe("a folder rename rewrites no claim and audits the ones it moved", () => {
    test("records every key whose folder claims changed reach", async () => {
      const mover = await mint([Claims.MediaCreate]);
      const inside = await service.keys.create("inside", ["media:/a/x:delete"]);
      const destination = await service.keys.create("destination", ["media:/b:create"]);
      await service.keys.create("unrelated", ["media:/c:create", Claims.MediaDelete]);
      await seed("/a/x");

      const response = await json(mover, "PATCH", "/api/media/folders", { from: "/a", to: "/b/a" });
      expect(response.status).toBe(200);

      const { items } = await service.audit.list({ subject: "/a" });
      const event = items.find((item) => item.action === "media.folder.rename");
      expect(event).toBeTruthy();
      expect(event!.detail.from).toBe("/a");
      expect(event!.detail.to).toBe("/b/a");
      expect(event!.detail.affected_claims).toEqual(["media:/a/x:delete", "media:/b:create"]);
      expect((event!.detail.keys as string[]).sort()).toEqual([inside.entry.id, destination.entry.id].sort());

      // The strings stay exactly as they were minted.
      const stored = await service.keys.list();
      expect(stored.find((key) => key.id === inside.entry.id)!.data.claims).toEqual(["media:/a/x:delete"]);
    });

    test("names a plugin whose silo.toml claims the move changed", async () => {
      service.mediaFolderGrants.useDeclaredPluginClaims(new Map([["mirror", ["media:/a:create"]]]));
      const mover = await mint([Claims.MediaCreate]);
      await service.media.createFolder("/a");

      expect((await json(mover, "PATCH", "/api/media/folders", { from: "/a", to: "/b" })).status).toBe(200);
      const event = (await service.audit.list()).items.find((item) => item.action === "media.folder.rename");
      expect(event!.detail.plugins).toEqual(["mirror"]);
      expect(event!.detail.affected_claims).toEqual(["media:/a:create"]);
    });

    test("merging a folder into its parent does not report the parent's claim", async () => {
      const mover = await mint([Claims.MediaCreate]);
      await service.keys.create("parent", ["media:/a:delete"]);
      await seed("/a/x");

      const response = await json(mover, "PATCH", "/api/media/folders", { from: "/a/x", to: "/a", merge: true });
      expect(response.status).toBe(200);
      const { items } = await service.audit.list();
      expect(items.some((item) => item.action === "media.folder.rename")).toBe(false);
    });

    test("writes nothing when no claim's reach changed", async () => {
      const mover = await mint([Claims.MediaCreate]);
      await service.keys.create("unrelated", ["media:/c:create"]);
      await service.media.createFolder("/a");

      expect((await json(mover, "PATCH", "/api/media/folders", { from: "/a", to: "/b" })).status).toBe(200);
      const { items } = await service.audit.list();
      expect(items.some((item) => item.action === "media.folder.rename")).toBe(false);
    });
  });

  describe("a move between the check and the write (the in-lock guard)", () => {
    const refuseOutside = (allowed: string) => (folder: string) => {
      if (folder !== allowed) throw new ForbiddenError(`not "${allowed}"`);
    };

    test("replace, update and delete judge the folder the write finds", async () => {
      const file = await seed("/a");
      await service.media.update(file.id, { folder: "/b" });

      await expect(
        service.media.replaceContent(file.id, "x.png", bytes("new"), refuseOutside("/a")),
      ).rejects.toThrow(ForbiddenError);
      await expect(service.media.update(file.id, { tags: ["t"] }, refuseOutside("/a"))).rejects.toThrow(
        ForbiddenError,
      );
      await expect(service.media.delete(file.id, { folderGuard: refuseOutside("/a") })).rejects.toThrow(
        ForbiddenError,
      );
      await expect(
        service.media.delete(file.id, { permanent: true, folderGuard: refuseOutside("/a") }),
      ).rejects.toThrow(ForbiddenError);
      expect((await service.media.get(file.id)).state).toBe("active");
    });

    test("a recursive folder delete leaves an asset moved out after it was listed", async () => {
      const stays = await seed("/a/x", "stays.png");
      const leaves = await seed("/a", "leaves.png");
      const ids = await service.media.folderAssetIds("/a");
      await service.media.update(leaves.id, { folder: "/b" });

      const outcome = await service.media.trashFolder("/a", ids, {});
      expect(outcome.deleted).toEqual([stays.id]);
      expect(outcome.failed.map((failure) => failure.id)).toEqual([leaves.id]);
      expect((await service.media.get(leaves.id)).folder).toBe("/b");
    });
  });

  describe("trash", () => {
    test("restoring an asset asks for create in the folder it goes back to", async () => {
      const deleter = await mint(["media:/a:delete"]);
      const file = await seed("/a");
      expect((await json(deleter, "DELETE", `/api/media/${file.id}`)).status).toBe(204);
      const receipt = (await service.trash.list()).items[0].id;

      const elsewhere = await mint(["media:/b:create"]);
      expect((await json(elsewhere, "POST", `/api/trash/${receipt}/restore`)).status).toBe(403);
      const here = await mint(["media:/a:create"]);
      expect((await json(here, "POST", `/api/trash/${receipt}/restore`)).status).toBe(200);
    });

    test("restoring a folder asks for create at the folder's own path", async () => {
      const deleter = await mint([Claims.MediaDelete]);
      await seed("/a/x");
      expect((await json(deleter, "DELETE", "/api/media/folders?path=%2Fa%2Fx&recursive=true")).status).toBe(200);
      const receipt = (await service.trash.list()).items[0].id;

      expect((await json(await mint(["media:/a/x/y:create"]), "POST", `/api/trash/${receipt}/restore`)).status).toBe(403);
      expect((await json(await mint(["media:/a:create"]), "POST", `/api/trash/${receipt}/restore`)).status).toBe(200);
    });
  });

  describe("delegation", () => {
    test("a folder grant mints its own folder or narrower, never the library", async () => {
      const parent = await mint([Claims.KeysCreate, "media:/a:create"]);
      const create = (claims: string[]) => json(parent, "POST", "/api/keys", { label: "child", claims });

      expect((await create(["media:/a:create"])).status).toBe(201);
      expect((await create(["media:/a/b:create"])).status).toBe(201);
      expect((await create([Claims.MediaCreate])).status).toBe(403);
      expect((await create(["media:/ab:create"])).status).toBe(403);
      expect((await create(["media:/a:delete"])).status).toBe(403);
    });

    test("an invalid folder claim is refused when minted", async () => {
      const response = await json(await mint([Claims.Root]), "POST", "/api/keys", {
        label: "bad",
        claims: ["media:/a/:create"],
      });
      expect(response.status).toBe(400);
    });
  });
});
