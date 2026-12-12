import { describe, expect, test } from "bun:test";
import { MediaImageBusyError } from "../../src/core/errors/media-image-busy-error";
import { MediaImageGate } from "../../src/core/services/media/media-image-gate";

/** A task that runs until `release` is called, counting how many run at once. */
function hold(counter: { now: number; most: number }) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  const task = async () => {
    counter.now++;
    counter.most = Math.max(counter.most, counter.now);
    await released;
    counter.now--;
    return "done";
  };
  return { task, release };
}

/** How many resizes run at once (D120). */
describe("MediaImageGate", () => {
  test("never runs more than its limit at once, and runs the rest in turn", async () => {
    const gate = new MediaImageGate(2);
    const counter = { now: 0, most: 0 };
    const held = [hold(counter), hold(counter), hold(counter), hold(counter)];
    const results = held.map((entry, index) => gate.run(`key-${index}`, entry.task));

    await Bun.sleep(5);
    expect(counter.now).toBe(2);
    for (const entry of held) entry.release();
    expect(await Promise.all(results)).toEqual(["done", "done", "done", "done"]);
    expect(counter.most).toBe(2);
  });

  test("two requests for the same copy share one resize", async () => {
    const gate = new MediaImageGate(2);
    let runs = 0;
    const task = async () => {
      runs++;
      await Bun.sleep(5);
      return runs;
    };
    const [first, second] = await Promise.all([gate.run("same", task), gate.run("same", task)]);
    expect(runs).toBe(1);
    expect(first).toBe(second);
  });

  test("past the limit and the waiting places, a request is turned away", async () => {
    const gate = new MediaImageGate(1);
    const counter = { now: 0, most: 0 };
    const held = Array.from({ length: 1 + MediaImageGate.MaxWaiting }, () => hold(counter));
    const accepted = held.map((entry, index) => gate.run(`key-${index}`, entry.task));

    await expect(gate.run("one-too-many", async () => "never")).rejects.toBeInstanceOf(MediaImageBusyError);

    for (const entry of held) entry.release();
    await Promise.all(accepted);
    // And once the queue drains, it accepts again.
    expect(await gate.run("later", async () => "ok")).toBe("ok");
  });

  test("a failed resize frees its slot", async () => {
    const gate = new MediaImageGate(1);
    await expect(gate.run("bad", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await gate.run("next", async () => "ok")).toBe("ok");
  });
});
