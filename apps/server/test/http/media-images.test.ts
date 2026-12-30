import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type { Hono } from "hono";
import { FsMediaImageCache } from "../../src/adapters/cache/fs-media-image-cache";
import { SqliteStore } from "../../src/adapters/storage/sqlite/sqlite-store";
import { MediaImageBusyError } from "../../src/core/errors/media-image-busy-error";
import { SharpImageEngine } from "../../src/core/media/sharp-image-engine";
import { MediaImageGate } from "../../src/core/services/media/media-image-gate";
import { SiloService } from "../../src/core/services/silo-service";
import { SiloServer } from "../../src/http/server";
import { Logger } from "../../src/logging/logger";
import { TestPictures } from "../core/support/test-pictures";

/** The width and format of a response body, read back with `Bun.Image`. */
async function pictureOf(response: Response) {
  return new Bun.Image(new Uint8Array(await response.arrayBuffer())).metadata();
}

/**
 * `/media/{id}?w=` (D120, storage §6.7): a resized WebP copy, made once and
 * kept, and every request without `w` exactly as before.
 */
describe("resized images on /media", () => {
  let tempDir: string;
  let cacheDir: string;
  let store: SqliteStore;
  let service: SiloService;
  let app: Hono;
  let id: string;
  let hash: string;
  const upload = TestPictures.photo(1600, 1000);

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "silo-media-images-"));
    cacheDir = path.join(tempDir, "cache", "images");
    store = await SqliteStore.open(path.join(tempDir, "test.db"));
    service = new SiloService(store, { mediaDir: path.join(tempDir, "media"), imageCacheDir: cacheDir });
    app = new SiloServer(service, { version: "test", authDisabled: true, logger: Logger.silent() }).build();
    const asset = await service.media.save("hero.png", upload);
    id = asset.id;
    hash = asset.hash;
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test("w answers a WebP of that width with its own ETag and headers", async () => {
    const response = await app.request(`/media/${id}?w=1024`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("etag")).toBe(`"${hash}.w1024.q90.v1"`);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("accept-ranges")).toBeNull();
    expect(await pictureOf(response)).toMatchObject({ width: 1024, format: "webp" });
  });

  test("every srcset candidate answers a picture exactly as wide as its label", async () => {
    const asset = await service.media.get(id);
    const srcset = asset.srcset;
    const v = `&v=${asset.hash.slice(0, 8)}`;
    expect(srcset).toBe(`/media/${id}?w=512${v} 512w, /media/${id}?w=1024${v} 1024w, /media/${id}?w=2048${v} 1600w`);
    for (const candidate of srcset!.split(", ")) {
      const [url, label] = candidate.split(" ");
      const response = await app.request(url);
      expect((await pictureOf(response)).width).toBe(Number.parseInt(label));
    }
  });

  test("an AVIF upload is measured, offered a srcset and resized (D121)", async () => {
    const picture = await TestPictures.avif(TestPictures.photo(1100, 700));
    const asset = await service.media.save("cover.avif", picture);
    expect(asset).toMatchObject({ content_type: "image/avif", width: 1100, height: 700 });
    const candidates = asset.srcset!.split(", ");
    expect(candidates.map((candidate) => candidate.split(" ")[1])).toEqual(["512w", "1024w", "1100w"]);
    for (const candidate of candidates.slice(0, 2)) {
      const [url, label] = candidate.split(" ");
      const response = await app.request(url);
      expect(response.headers.get("etag")).toBe(`"${asset.hash}.w${Number.parseInt(label)}.q80.v1s"`);
      expect(await pictureOf(response)).toMatchObject({ width: Number.parseInt(label), format: "webp" });
    }
    const plain = await app.request(`/media/${asset.id}`);
    expect(plain.headers.get("content-type")).toBe("image/avif");
    expect((await plain.arrayBuffer()).byteLength).toBe(picture.byteLength);
  });

  test("a fault while resizing is a 500 that is not remembered, so the next request tries again", async () => {
    const asset = await service.media.save("cover.avif", await TestPictures.avif(TestPictures.photo(1100, 700)));
    const fault = spyOn(SharpImageEngine.prototype, "webp").mockRejectedValueOnce(new Error("vips_malloc: out of memory"));
    try {
      expect((await app.request(`/media/${asset.id}?w=512`)).status).toBe(500);
      const response = await app.request(`/media/${asset.id}?w=512`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/webp");
    } finally {
      fault.mockRestore();
    }
  });

  test("a copy is made once and then read from the cache", async () => {
    await (await app.request(`/media/${id}?w=512`)).arrayBuffer();
    const files = await fs.readdir(path.join(cacheDir, id));
    expect(files).toEqual([`${hash}.w512.q90.v1.webp`]);
    // Overwrite the cached copy: a second request must answer it, not resize.
    await fs.writeFile(path.join(cacheDir, id, files[0]), "cached");
    expect(await (await app.request(`/media/${id}?w=512`)).text()).toBe("cached");
  });

  test("lossless is a different copy", async () => {
    const response = await app.request(`/media/${id}?w=512&lossless=true`);
    expect(response.headers.get("etag")).toBe(`"${hash}.w512.lossless.v1"`);
    expect((await pictureOf(response)).width).toBe(512);
  });

  test("If-None-Match on the copy's ETag is a 304", async () => {
    const response = await app.request(`/media/${id}?w=1024`, {
      headers: { "if-none-match": `"${hash}.w1024.q90.v1"` },
    });
    expect(response.status).toBe(304);
  });

  test("download=true saves the copy under its width", async () => {
    const response = await app.request(`/media/${id}?w=512&download=true`);
    expect(response.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''hero-512.webp");
  });

  test("a Range is ignored on a copy, which is sent whole", async () => {
    const response = await app.request(`/media/${id}?w=512`, { headers: { range: "bytes=0-9" } });
    expect(response.status).toBe(200);
    expect((await pictureOf(response)).width).toBe(512);
  });

  test("a replace makes a new copy, never the old one", async () => {
    await (await app.request(`/media/${id}?w=512`)).arrayBuffer();
    const replaced = await service.media.replaceContent(id, "hero.png", TestPictures.photo(800, 800));
    const response = await app.request(`/media/${id}?w=512`);
    expect(response.headers.get("etag")).toBe(`"${replaced.hash}.w512.q90.v1"`);
    expect(await pictureOf(response)).toMatchObject({ width: 512, height: 512 });
  });

  test("a deleted asset is a 404 even while its copy is still cached", async () => {
    await (await app.request(`/media/${id}?w=512`)).arrayBuffer();
    expect((await app.request(`/api/media/${id}`, { method: "DELETE" })).status).toBeLessThan(300);
    expect((await app.request(`/media/${id}?w=512`)).status).toBe(404);
    expect((await service.media.sweepImageCache()).removed).toBe(1);
  });

  test("a file that is not a picture is served as uploaded", async () => {
    const pdf = await service.media.save("notes.pdf", new TextEncoder().encode("%PDF-1.7"));
    const response = await app.request(`/media/${pdf.id}?w=512`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("etag")).toBe(`"${pdf.hash}.w512.q90.v1"`);
    expect(await response.text()).toBe("%PDF-1.7");
    expect(pdf.srcset).toBeUndefined();
  });

  test("a malformed request is a 400, and an unknown id a 404", async () => {
    for (const query of ["w=800", "w=0512", "lossless=true", "w=512&h=100", "format=avif", "quality=50"]) {
      expect((await app.request(`/media/${id}?${query}`)).status).toBe(400);
    }
    expect((await app.request(`/media/01NOSUCHASSET0000000000000?w=512`)).status).toBe(404);
  });

  test("without w, the upload is served exactly as before", async () => {
    const response = await app.request(`/media/${id}`);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("etag")).toBe(`"${hash}"`);
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(upload));
  });

  test("when every resize place is taken the answer is a 503 with Retry-After", async () => {
    const busy = spyOn(MediaImageGate.prototype, "run").mockRejectedValue(new MediaImageBusyError());
    try {
      const response = await app.request(`/media/${id}?w=512`);
      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("1");
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe("busy");
    } finally {
      busy.mockRestore();
    }
  });

  test("a cache that refuses a name or fails a read is a miss, never a 500", async () => {
    // `reconcile` adopts a pre-D23 blob key's prefix as the hash, which can
    // hold characters the cache refuses as a file name.
    const refused = spyOn(FsMediaImageCache.prototype, "read").mockRejectedValue(
      new Error('invalid image cache name "x/y"')
    );
    try {
      const response = await app.request(`/media/${id}?w=512`);
      expect(response.status).toBe(200);
      expect((await pictureOf(response)).width).toBe(512);
    } finally {
      refused.mockRestore();
    }
  });

  test("a cache that throws before it returns a promise is a miss too", async () => {
    const refused = spyOn(FsMediaImageCache.prototype, "read").mockImplementation(() => {
      throw new Error("invalid image cache name");
    });
    try {
      const response = await app.request(`/media/${id}?w=512`);
      expect(response.status).toBe(200);
      expect((await pictureOf(response)).width).toBe(512);
    } finally {
      refused.mockRestore();
    }
  });

  test("without a cache directory every request still resizes", async () => {
    const uncached = new SiloService(store, { mediaDir: path.join(tempDir, "media") });
    const plain = new SiloServer(uncached, { version: "test", authDisabled: true, logger: Logger.silent() }).build();
    expect((await pictureOf(await plain.request(`/media/${id}?w=512`))).width).toBe(512);
  });
});
