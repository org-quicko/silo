import { describe, expect, test } from "bun:test";
import { SharpImageEngine } from "../../src/core/media/sharp-image-engine";

/** An engine whose sharp reads this header off any upload. White-box, because
 *  no encoder here can write a HEIC or an AVIF sequence. */
function reading(header: Record<string, unknown>): SharpImageEngine {
  const engine = SharpImageEngine.load();
  const metadata = async () => ({ autoOrient: { width: 640, height: 480 }, ...header });
  return Object.assign(engine, { sharp: () => ({ metadata }) });
}

/** What the engine makes of whatever `measure` throws. */
async function measured(engine: SharpImageEngine): Promise<unknown> {
  try {
    return await engine.measure(new Uint8Array());
  } catch (caught) {
    return engine.refusal(caught);
  }
}

/**
 * What sharp is asked and how its errors are read (D121). A refusal is
 * remembered for as long as the upload lives, so only a bad picture may be one.
 */
describe("SharpImageEngine", () => {
  test("a still AVIF is measured", async () => {
    expect(await measured(reading({ compression: "av1" }))).toEqual({ width: 640, height: 480 });
    expect(await measured(reading({ compression: "av1", pages: 1 }))).toEqual({ width: 640, height: 480 });
  });

  test("a HEIC and an AVIF sequence are refused from their header", async () => {
    expect(await measured(reading({ compression: "hevc" }))).toBe("rejected");
    expect(await measured(reading({ compression: "av1", pages: 12 }))).toBe("rejected");
  });

  test("a bad picture is a refusal", () => {
    const engine = SharpImageEngine.load();
    for (const message of [
      "Input buffer contains unsupported image format",
      "Input Buffer is empty",
      "Input buffer has corrupt header: heifload: bad dimensions",
      "Input buffer has corrupt header: heif: Invalid input: No 'iprp' box (2.107)",
      "source: bad seek to 13038\nheif: Invalid input: Unexpected end of file (2.100)",
      "heif: Unsupported feature: Unsupported data version (4.3)",
      "heif: Memory allocation error: Security limit exceeded: Image size exceeds the maximum (6.1000)",
    ]) {
      expect(engine.refusal(new Error(message))).toBe("rejected");
    }
    expect(engine.refusal(new Error("Input image exceeds pixel limit"))).toBe("size");
  });

  test("anything else is a fault, to be thrown and never remembered", () => {
    const engine = SharpImageEngine.load();
    for (const message of ["heif: Memory allocation error: Unspecified (6.0)", "vips_malloc: out of memory", "Too many open files"]) {
      expect(engine.refusal(new Error(message))).toBeUndefined();
    }
    expect(engine.refusal(new TypeError("sharp is not a function"))).toBeUndefined();
    expect(engine.refusal("a string")).toBeUndefined();
  });
});
