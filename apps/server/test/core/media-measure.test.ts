import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { SqliteStore } from "../../src/adapters/storage/sqlite/sqlite-store";
import { Scope } from "../../src/core/domain/scope";
import { SiloService } from "../../src/core/services/silo-service";
import { TestPictures } from "./support/test-pictures";

/**
 * The size a picture's record carries (D120): measured when its bytes arrive,
 * replaced with them, and filled in for an older library by
 * `silo media measure`.
 */
describe("recorded picture sizes", () => {
  let tempDir: string;
  let store: SqliteStore;
  let service: SiloService;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "silo-measure-"));
    store = await SqliteStore.open(path.join(tempDir, "test.db"));
    service = new SiloService(store, { mediaDir: path.join(tempDir, "media") });
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  /** Rewrites a record as one stored before D120 would read: no size. */
  const forgetSize = async (id: string) => {
    const entry = await store.get(Scope.System, "_media", id);
    const { width: _width, height: _height, ...data } = entry.data as Record<string, unknown>;
    await store.put({ ...entry, data }, { usages: [], search: null });
  };

  // ---- when the bytes arrive ----

  test("an uploaded picture is measured, and the media API returns its size", async () => {
    const asset = await service.media.save("photo.png", TestPictures.photo(640, 480));
    expect(asset).toMatchObject({ width: 640, height: 480 });
    expect(await service.media.get(asset.id)).toMatchObject({ width: 640, height: 480 });
  });

  test("an upload that is not a resizable picture has no size", async () => {
    const asset = await service.media.save("notes.pdf", new TextEncoder().encode("%PDF-1.7"));
    expect(asset.width).toBeUndefined();
    expect(asset.height).toBeUndefined();
  });

  test("a sideways phone photo is recorded upright", async () => {
    const asset = await service.media.save("portrait.jpg", await TestPictures.sideways(300, 100));
    expect(asset).toMatchObject({ width: 100, height: 300 });
  });

  test("a replace records the new picture's size, never the old one's", async () => {
    const asset = await service.media.save("hero.png", TestPictures.photo(640, 480));
    const replaced = await service.media.replaceContent(asset.id, "hero.png", TestPictures.photo(320, 200));
    expect(replaced).toMatchObject({ width: 320, height: 200 });
  });

  test("a replace with bytes that cannot be measured drops the old size", async () => {
    const asset = await service.media.save("hero.png", TestPictures.photo(640, 480));
    const replaced = await service.media.replaceContent(asset.id, "hero.png", new TextEncoder().encode("broken"));
    expect(replaced.width).toBeUndefined();
    expect(replaced.height).toBeUndefined();
  });

  test("a rename keeps the size", async () => {
    const asset = await service.media.save("hero.png", TestPictures.photo(640, 480));
    const renamed = await service.media.update(asset.id, { filename: "cover.png" });
    expect(renamed).toMatchObject({ filename: "cover.png", width: 640, height: 480 });
  });

  test("half a stored size is not believed", async () => {
    const asset = await service.media.save("hero.png", TestPictures.photo(640, 480));
    const entry = await store.get(Scope.System, "_media", asset.id);
    await store.put({ ...entry, data: { ...entry.data, height: "480" } }, { usages: [], search: null });
    const read = await service.media.get(asset.id);
    expect(read.width).toBeUndefined();
    expect(read.height).toBeUndefined();
  });

  // ---- silo media measure ----

  test("measure fills in a picture stored before D120, and a second run changes nothing", async () => {
    const asset = await service.media.save("photo.png", TestPictures.photo(640, 480));
    await forgetSize(asset.id);
    expect((await service.media.get(asset.id)).width).toBeUndefined();

    expect(await service.media.measure()).toEqual({
      measured: 1,
      current: 0,
      skipped: 0,
      unreadable: 0,
      missing: 0,
      failed: [],
    });
    expect(await service.media.get(asset.id)).toMatchObject({ width: 640, height: 480 });

    expect(await service.media.measure()).toMatchObject({ measured: 0, current: 1 });
  });

  test("measure skips other types and reports unreadable and missing bytes", async () => {
    await service.media.save("notes.pdf", new TextEncoder().encode("%PDF-1.7"));
    const broken = await service.media.save("broken.png", new TextEncoder().encode("not a picture"));
    const gone = await service.media.save("gone.png", TestPictures.photo(64, 64));
    await forgetSize(gone.id);
    await service.blobStorage.delete(gone.blob_key);

    const result = await service.media.measure();
    expect(result).toMatchObject({ measured: 0, skipped: 1, unreadable: 1, missing: 1, failed: [] });
    expect((await service.media.get(broken.id)).width).toBeUndefined();
  });
});
