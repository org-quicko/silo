import { deflateSync } from "node:zlib";
import sharp from "sharp";
import { SharpImageEngine } from "../../../src/core/media/sharp-image-engine";

/**
 * Pictures made in memory for the image tests, so no binary fixture is
 * checked in and every size a test needs is one call away.
 *
 * `photo` is noise over a gradient: it compresses about as badly as a
 * photograph does, so a WebP copy of it is reliably smaller than its PNG.
 * `flat` is one colour, which every encoder squeezes to almost nothing.
 */
export class TestPictures {
  static photo(width: number, height: number): Uint8Array {
    let seed = 7;
    return TestPictures.png(width, height, (x, y) => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const noise = (seed >>> 24) & 0x3f;
      return [((x * 255) / width + noise) & 0xff, ((y * 255) / height + noise) & 0xff, noise * 3];
    });
  }

  static flat(width: number, height: number): Uint8Array {
    return TestPictures.png(width, height, () => [40, 120, 200]);
  }

  /** A PNG whose header claims `width` × `height` but holds one row of data:
   *  small on disk, huge if anything believed it and allocated. */
  static claiming(width: number, height: number): Uint8Array {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([8, 2, 0, 0, 0], 8);
    return TestPictures.file(header, deflateSync(Buffer.alloc(width * 3 + 1)));
  }

  /** The same picture in another format, through `Bun.Image` itself. */
  static async as(png: Uint8Array, format: "jpeg" | "webp", quality = 95): Promise<Uint8Array> {
    const image = new Bun.Image(png);
    return format === "jpeg" ? image.jpeg({ quality }).bytes() : image.webp({ quality }).bytes();
  }

  /** An AVIF of the same picture. Through sharp: `Bun.Image` cannot write one
   *  on Linux. */
  static async avif(png: Uint8Array, quality = 60): Promise<Uint8Array> {
    return TestPictures.sharp(() => sharp(png).avif({ quality, effort: 0 }).toBuffer());
  }

  /** Runs `task` with every decoder of sharp on. `SharpImageEngine` leaves
   *  only AVIF's, for the whole process, and loading it again restores that. */
  static async sharp<T extends object>(task: () => Promise<T>): Promise<T> {
    sharp.unblock({ operation: ["VipsForeignLoad"] });
    try {
      return await task();
    } finally {
      SharpImageEngine.load();
    }
  }

  /** A small AVIF whose header claims `width` × `height`, as `claiming` is
   *  for PNG: the size is two numbers in its `ispe` box. */
  static async claimingAvif(width: number, height: number): Promise<Uint8Array> {
    const bytes = Buffer.from(await TestPictures.avif(TestPictures.flat(64, 64)));
    const box = bytes.indexOf("ispe");
    bytes.writeUInt32BE(width, box + 8);
    bytes.writeUInt32BE(height, box + 12);
    return bytes;
  }

  /** A WebP of two frames. Through sharp: `Bun.Image` cannot write one. */
  static async animated(width: number, height: number): Promise<Uint8Array> {
    const frames = [TestPictures.photo(width, height), TestPictures.flat(width, height)];
    return TestPictures.sharp(() => sharp(frames, { join: { animated: true } }).webp().toBuffer());
  }

  /**
   * A JPEG stored as `width` × `height` but carrying EXIF orientation 6
   * ("rotate 90° clockwise to view"), as a phone writes a portrait photo:
   * upright, it is `height` wide.
   */
  static async sideways(width: number, height: number): Promise<Uint8Array> {
    const jpeg = await TestPictures.as(TestPictures.photo(width, height), "jpeg");
    // A big-endian TIFF with one IFD entry: Orientation (0x0112), SHORT, 1, 6.
    const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
    const body = [...Buffer.from("Exif\0\0", "latin1"), ...tiff];
    const length = body.length + 2;
    const app1 = [0xff, 0xe1, length >> 8, length & 0xff, ...body];
    // Right after the SOI marker, where a camera puts it.
    return Buffer.concat([jpeg.subarray(0, 2), Buffer.from(app1), jpeg.subarray(2)]);
  }

  /** An 8-bit RGB PNG: signature, IHDR, one IDAT, IEND. */
  private static png(width: number, height: number, pixel: (x: number, y: number) => number[]): Uint8Array {
    const rows = Buffer.alloc((width * 3 + 1) * height);
    let offset = 0;
    for (let y = 0; y < height; y++) {
      rows[offset++] = 0; // filter: none
      for (let x = 0; x < width; x++) {
        for (const channel of pixel(x, y)) rows[offset++] = channel;
      }
    }

    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([8, 2, 0, 0, 0], 8); // depth 8, RGB, deflate, no filter set, no interlace

    return TestPictures.file(header, deflateSync(rows));
  }

  private static file(header: Buffer, data: Buffer): Uint8Array {
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      TestPictures.chunk("IHDR", header),
      TestPictures.chunk("IDAT", data),
      TestPictures.chunk("IEND", Buffer.alloc(0)),
    ]);
  }

  private static chunk(type: string, data: Buffer): Buffer {
    const typeBytes = Buffer.from(type, "ascii");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(Bun.hash.crc32(Buffer.concat([typeBytes, data])) >>> 0);
    return Buffer.concat([length, typeBytes, data, crc]);
  }
}
