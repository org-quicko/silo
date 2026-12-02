import { describe, expect, test } from "bun:test";
import { ValidationError } from "../src/errors/validation-error";
import { CronExpression } from "../src/webhooks/cron-expression";

describe("CronExpression", () => {
  test("parses standard 5-field expressions and macros", () => {
    const hourly = CronExpression.parse("@hourly", "UTC");
    expect(hourly.nextRuns(2, new Date("2026-01-01T00:15:30Z"))).toEqual([
      new Date("2026-01-01T01:00:00Z"),
      new Date("2026-01-01T02:00:00Z"),
    ]);

    const daily = CronExpression.parse("@daily", "UTC");
    expect(daily.nextAfter(new Date("2026-01-01T00:00:00Z"))).toEqual(
      new Date("2026-01-02T00:00:00Z"),
    );

    const step = CronExpression.parse("*/15 9-17 * JAN,JUN MON-FRI", "UTC");
    expect(step.nextAfter(new Date("2026-01-02T08:59:00Z"))).toEqual(
      new Date("2026-01-02T09:00:00Z"),
    );
  });

  test("applies Vixie OR semantics when both DOM and DOW are restricted", () => {
    // 15th of the month OR Mondays at 00:00 UTC
    const cron = CronExpression.parse("0 0 15 * 1", "UTC");
    // 2026-06-01 is a Monday; 2026-06-15 is also a Monday; 2026-06-08 is Monday.
    const runs = cron.nextRuns(3, new Date("2026-05-31T23:59:00Z"));
    expect(runs).toEqual([
      new Date("2026-06-01T00:00:00Z"),
      new Date("2026-06-08T00:00:00Z"),
      new Date("2026-06-15T00:00:00Z"),
    ]);
  });

  test("evaluates IANA timezones including DST spring-forward and fall-back", () => {
    // America/New_York springs forward on 2026-03-08 at 02:00 -> 03:00 (02:30 never exists).
    const spring = CronExpression.parse("30 2 * * *", "America/New_York");
    const afterSpring = spring.nextAfter(new Date("2026-03-08T05:00:00Z"));
    // Skips 2026-03-08 and fires on 2026-03-09 at 02:30 EDT (06:30Z).
    expect(afterSpring).toEqual(new Date("2026-03-09T06:30:00Z"));

    // America/New_York falls back on 2026-11-01 at 02:00 -> 01:00 (01:30 occurs twice).
    const fall = CronExpression.parse("30 1 * * *", "America/New_York");
    const firstPass = fall.nextAfter(new Date("2026-11-01T05:00:00Z"));
    expect(firstPass).toEqual(new Date("2026-11-01T05:30:00Z"));
    // Calling nextAfter(firstPass) skips the repeated 01:30 EST fold and advances to next day.
    const secondPass = fall.nextAfter(firstPass);
    expect(secondPass).toEqual(new Date("2026-11-02T06:30:00Z"));
  });

  test("rejects invalid syntax, invalid timezone, and impossible dates", () => {
    expect(() => CronExpression.parse("", "UTC")).toThrow(ValidationError);
    expect(() => CronExpression.parse("* * *", "UTC")).toThrow(ValidationError);
    expect(() => CronExpression.parse("60 * * * *", "UTC")).toThrow(ValidationError);
    expect(() => CronExpression.parse("0 0 * * *", "Mars/Olympus")).toThrow(ValidationError);
    expect(() => CronExpression.parse("0 0 31 2 *", "UTC")).toThrow(/never matches/);
  });

  test("caps nextRuns count to MaxPreviewCount", () => {
    const cron = CronExpression.parse("* * * * *", "UTC");
    expect(cron.nextRuns(50, new Date("2026-01-01T00:00:00Z"))).toHaveLength(
      CronExpression.MaxPreviewCount,
    );
  });
});
