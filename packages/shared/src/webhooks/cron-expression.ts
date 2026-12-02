import { ValidationError } from "../errors/validation-error";

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

/**
 * Zero-dependency 5-field POSIX cron parser & scheduler (D116).
 *
 * Supports standard `minute hour day-of-month month day-of-week` expressions,
 * `@hourly`/`@daily`/`@weekly`/`@monthly` macros, named months (`JAN`-`DEC`),
 * named weekdays (`SUN`-`SAT`, with `0` and `7` both mapping to Sunday),
 * Vixie DOM/DOW OR semantics when both are restricted, and IANA timezones
 * evaluated via `Intl.DateTimeFormat`.
 */
export class CronExpression {
  static readonly MaxPreviewCount = 10;
  private static readonly MaxSearchMinutes = 4 * 366 * 24 * 60;

  private static readonly Macros: Record<string, string> = {
    "@hourly": "0 * * * *",
    "@daily": "0 0 * * *",
    "@midnight": "0 0 * * *",
    "@weekly": "0 0 * * 0",
    "@monthly": "0 0 1 * *",
  };

  private static readonly MonthNames: Record<string, number> = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    oct: 10,
    nov: 11,
    dec: 12,
  };

  private static readonly WeekdayNames: Record<string, number> = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
  };

  private static readonly WeekdayShortToNum: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  readonly expression: string;
  readonly timezone: string;

  private readonly minutes: ReadonlySet<number>;
  private readonly hours: ReadonlySet<number>;
  private readonly daysOfMonth: ReadonlySet<number>;
  private readonly months: ReadonlySet<number>;
  private readonly daysOfWeek: ReadonlySet<number>;
  private readonly domRestricted: boolean;
  private readonly dowRestricted: boolean;
  private readonly formatter: Intl.DateTimeFormat;

  private constructor(
    expression: string,
    timezone: string,
    fields: {
      minutes: Set<number>;
      hours: Set<number>;
      daysOfMonth: Set<number>;
      months: Set<number>;
      daysOfWeek: Set<number>;
      domRestricted: boolean;
      dowRestricted: boolean;
    },
    formatter: Intl.DateTimeFormat,
  ) {
    this.expression = expression;
    this.timezone = timezone;
    this.minutes = fields.minutes;
    this.hours = fields.hours;
    this.daysOfMonth = fields.daysOfMonth;
    this.months = fields.months;
    this.daysOfWeek = fields.daysOfWeek;
    this.domRestricted = fields.domRestricted;
    this.dowRestricted = fields.dowRestricted;
    this.formatter = formatter;
  }

  static parse(rawExpression: string, rawTimezone = "UTC"): CronExpression {
    if (typeof rawExpression !== "string" || rawExpression.trim().length === 0) {
      throw new ValidationError("cron expression is required");
    }
    if (typeof rawTimezone !== "string" || rawTimezone.trim().length === 0) {
      throw new ValidationError("timezone is required");
    }

    const trimmed = rawExpression.trim();
    const timezone = rawTimezone.trim();
    const formatter = CronExpression.createFormatter(timezone);

    const expanded = CronExpression.Macros[trimmed.toLowerCase()] ?? trimmed;
    const parts = expanded.split(/\s+/);
    if (parts.length !== 5) {
      throw new ValidationError(
        `invalid cron expression "${trimmed}": expected 5 fields (minute hour day-of-month month day-of-week)`,
      );
    }

    const minutes = CronExpression.parseField(parts[0], 0, 59, "minute");
    const hours = CronExpression.parseField(parts[1], 0, 23, "hour");
    const domField = CronExpression.parseField(parts[2], 1, 31, "day-of-month");
    const months = CronExpression.parseField(
      parts[3],
      1,
      12,
      "month",
      CronExpression.MonthNames,
    );
    const dowRaw = CronExpression.parseField(
      parts[4],
      0,
      7,
      "day-of-week",
      CronExpression.WeekdayNames,
    );
    const daysOfWeek = new Set<number>();
    for (const day of dowRaw) daysOfWeek.add(day === 7 ? 0 : day);

    const cron = new CronExpression(
      trimmed,
      timezone,
      {
        minutes,
        hours,
        daysOfMonth: domField,
        months,
        daysOfWeek,
        domRestricted: parts[2] !== "*",
        dowRestricted: parts[4] !== "*",
      },
      formatter,
    );

    // Reject impossible calendar dates (e.g. Feb 31) upfront in < 1ms.
    if (!cron.hasPossibleCalendarDate()) {
      throw new ValidationError(
        `cron expression "${trimmed}" never matches a valid calendar date`,
      );
    }
    return cron;
  }

  private hasPossibleCalendarDate(): boolean {
    // 1461 consecutive days covers a full 4-year leap cycle (including Feb 29).
    const probe = new Date(Date.UTC(2024, 0, 1, 12, 0, 0));
    for (let dayOffset = 0; dayOffset < 1461; dayOffset++) {
      const candidate = new Date(probe.getTime() + dayOffset * 86_400_000);
      const month = candidate.getUTCMonth() + 1;
      if (!this.months.has(month)) continue;
      const domMatch = this.daysOfMonth.has(candidate.getUTCDate());
      const dowMatch = this.daysOfWeek.has(candidate.getUTCDay());
      const dayMatches =
        this.domRestricted && this.dowRestricted
          ? domMatch || dowMatch
          : this.domRestricted
            ? domMatch
            : this.dowRestricted
              ? dowMatch
              : true;
      if (dayMatches) return true;
    }
    return false;
  }

  /**
   * Computes the first UTC instant strictly after `from` matching this cron in
   * `this.timezone`. Truncates sub-minute seconds, handles DST gaps and
   * repeated local-hour folds without double-firing the same local minute.
   */
  nextAfter(from: Date): Date {
    const next = this.findNextAfter(from);
    if (!next) {
      throw new ValidationError(
        `cron expression "${this.expression}" did not match within search horizon`,
      );
    }
    return next;
  }

  nextRuns(count: number, from: Date = new Date()): Date[] {
    const bounded = Math.min(Math.max(Math.floor(count), 1), CronExpression.MaxPreviewCount);
    const runs: Date[] = [];
    let cursor = from;
    for (let index = 0; index < bounded; index++) {
      const next = this.nextAfter(cursor);
      runs.push(next);
      cursor = next;
    }
    return runs;
  }

  private findNextAfter(from: Date): Date | null {
    const startMs = Math.floor(from.getTime() / 60_000) * 60_000 + 60_000;
    const fromParts = this.zonedParts(new Date(Math.floor(from.getTime() / 60_000) * 60_000));
    const fromWallKey = CronExpression.wallKey(fromParts);

    for (let step = 0; step < CronExpression.MaxSearchMinutes; ) {
      const candidate = new Date(startMs + step * 60_000);
      const parts = this.zonedParts(candidate);
      if (!this.matchesDateParts(parts)) {
        // Safe to skip 30 minutes mid-day on non-matching days without missing midnight or DST boundaries.
        step += parts.hour >= 2 && parts.hour <= 21 ? 30 : 1;
        continue;
      }
      if (!this.hours.has(parts.hour) || !this.minutes.has(parts.minute)) {
        step += 1;
        continue;
      }

      // During a fall-back DST fold, the same local wall minute occurs twice in UTC;
      // skip if `from` was already at the exact same local wall minute (first pass).
      if (CronExpression.wallKey(parts) === fromWallKey) {
        step += 1;
        continue;
      }
      return candidate;
    }
    return null;
  }

  private matchesDateParts(parts: ZonedParts): boolean {
    if (!this.months.has(parts.month)) return false;

    const domMatch = this.daysOfMonth.has(parts.day);
    const dowMatch = this.daysOfWeek.has(parts.weekday);
    if (this.domRestricted && this.dowRestricted) {
      return domMatch || dowMatch;
    }
    if (this.domRestricted) return domMatch;
    if (this.dowRestricted) return dowMatch;
    return true;
  }

  private zonedParts(date: Date): ZonedParts {
    const parts = this.formatter.formatToParts(date);
    let year = 0;
    let month = 0;
    let day = 0;
    let hour = 0;
    let minute = 0;
    let weekday = 0;

    for (const part of parts) {
      if (part.type === "year") year = Number(part.value);
      else if (part.type === "month") month = Number(part.value);
      else if (part.type === "day") day = Number(part.value);
      else if (part.type === "hour") hour = Number(part.value) % 24;
      else if (part.type === "minute") minute = Number(part.value);
      else if (part.type === "weekday") {
        weekday = CronExpression.WeekdayShortToNum[part.value] ?? 0;
      }
    }
    return { year, month, day, hour, minute, weekday };
  }

  private static wallKey(parts: ZonedParts): string {
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
  }

  private static createFormatter(timezone: string): Intl.DateTimeFormat {
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        weekday: "short",
        hourCycle: "h23",
      });
    } catch {
      throw new ValidationError(`invalid IANA timezone "${timezone}"`);
    }
  }

  private static parseField(
    raw: string,
    min: number,
    max: number,
    label: string,
    names?: Record<string, number>,
  ): Set<number> {
    if (!raw) throw new ValidationError(`empty ${label} field in cron expression`);
    const values = new Set<number>();

    for (const token of raw.split(",")) {
      if (!token) throw new ValidationError(`invalid empty segment in cron ${label} "${raw}"`);
      const slashParts = token.split("/");
      if (slashParts.length > 2) {
        throw new ValidationError(`invalid step syntax "${token}" in cron ${label}`);
      }

      const rangePart = slashParts[0];
      const step = slashParts.length === 2 ? CronExpression.parseStep(slashParts[1], label) : 1;

      let start: number;
      let end: number;
      if (rangePart === "*") {
        start = min;
        end = max;
      } else if (rangePart.includes("-")) {
        const bounds = rangePart.split("-");
        if (bounds.length !== 2) {
          throw new ValidationError(`invalid range "${rangePart}" in cron ${label}`);
        }
        start = CronExpression.parseAtom(bounds[0], min, max, label, names);
        end = CronExpression.parseAtom(bounds[1], min, max, label, names);
        if (start > end) {
          throw new ValidationError(
            `invalid range "${rangePart}" in cron ${label}: start exceeds end`,
          );
        }
      } else {
        start = CronExpression.parseAtom(rangePart, min, max, label, names);
        end = slashParts.length === 2 ? max : start;
      }

      for (let current = start; current <= end; current += step) {
        values.add(current);
      }
    }
    return values;
  }

  private static parseStep(raw: string, label: string): number {
    if (!/^\d+$/.test(raw)) {
      throw new ValidationError(`invalid step "${raw}" in cron ${label}`);
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new ValidationError(`step "${raw}" in cron ${label} must be >= 1`);
    }
    return parsed;
  }

  private static parseAtom(
    raw: string,
    min: number,
    max: number,
    label: string,
    names?: Record<string, number>,
  ): number {
    const lower = raw.toLowerCase();
    if (names && Object.hasOwn(names, lower)) return names[lower];
    if (!/^\d+$/.test(raw)) {
      throw new ValidationError(`invalid value "${raw}" in cron ${label}`);
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      throw new ValidationError(
        `value "${raw}" in cron ${label} must be between ${min} and ${max}`,
      );
    }
    return parsed;
  }
}
