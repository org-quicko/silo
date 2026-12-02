import { ClaimGrammar } from "../claims/claim-grammar";
import type { ScopeRename } from "../claims/claim-rewrite";
import { ClaimSegment } from "../claims/claim-segment";
import { ValidationError } from "../errors/validation-error";

/**
 * Scope filter on a webhook subscription (`*`, literal, or `prefix*` per segment).
 * Empty array on a webhook means "all scopes".
 */
export interface WebhookScopeFilter {
  project: string;
  env: string;
  collection: string;
}

/** Concrete scope target carried by an emitted event. */
export interface WebhookScopeTarget {
  project?: string;
  env?: string;
  collection?: string;
}

/**
 * Validation, normalization, matching, and D51 rename rewriting for webhook
 * scope filters (D116). Uses `ClaimSegment` / `ClaimGrammar` so segment rules
 * never drift from API key claims.
 */
export class WebhookScopeFilters {
  private static readonly ProjectSegmentPattern = new RegExp(
    `^(?:\\*|${ClaimGrammar.PrefixSegment}|${ClaimGrammar.IdSegment})$`,
  );
  private static readonly CollectionSegmentPattern = new RegExp(
    `^(?:\\*|${ClaimGrammar.CollectionPrefixSegment}|${ClaimGrammar.CollectionSegment})$`,
  );

  static isValidSegment(segment: unknown, kind: "project" | "env" | "collection"): boolean {
    if (typeof segment !== "string" || segment.length === 0) return false;
    return kind === "collection"
      ? WebhookScopeFilters.CollectionSegmentPattern.test(segment)
      : WebhookScopeFilters.ProjectSegmentPattern.test(segment);
  }

  static normalize(value: unknown): WebhookScopeFilter[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
      throw new ValidationError("scopes must be an array of { project, env, collection } objects");
    }

    const deduped = new Map<string, WebhookScopeFilter>();
    for (let index = 0; index < value.length; index++) {
      const raw = value[index];
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new ValidationError(`scopes[${index}] must be an object`);
      }
      const record = raw as Record<string, unknown>;
      const project = record.project === undefined ? ClaimSegment.Wildcard : record.project;
      const env = record.env === undefined ? ClaimSegment.Wildcard : record.env;
      const collection =
        record.collection === undefined ? ClaimSegment.Wildcard : record.collection;

      if (!WebhookScopeFilters.isValidSegment(project, "project")) {
        throw new ValidationError(
          `scopes[${index}].project "${String(project)}" must be "*", a valid id, or a 3+ char prefix pattern`,
        );
      }
      if (!WebhookScopeFilters.isValidSegment(env, "env")) {
        throw new ValidationError(
          `scopes[${index}].env "${String(env)}" must be "*", a valid id, or a 3+ char prefix pattern`,
        );
      }
      if (!WebhookScopeFilters.isValidSegment(collection, "collection")) {
        throw new ValidationError(
          `scopes[${index}].collection "${String(collection)}" must be "*", a valid collection name, or a 3+ char prefix pattern`,
        );
      }

      const normalized: WebhookScopeFilter = {
        project: project as string,
        env: env as string,
        collection: collection as string,
      };
      deduped.set(WebhookScopeFilters.keyOf(normalized), normalized);
    }

    const sorted = [...deduped.values()].sort((left, right) =>
      WebhookScopeFilters.keyOf(left).localeCompare(WebhookScopeFilters.keyOf(right)),
    );
    // A universal wildcard absorbs all narrower filters.
    if (
      sorted.some(
        (filter) =>
          filter.project === ClaimSegment.Wildcard &&
          filter.env === ClaimSegment.Wildcard &&
          filter.collection === ClaimSegment.Wildcard,
      )
    ) {
      return [{ project: "*", env: "*", collection: "*" }];
    }
    return sorted;
  }

  /**
   * Whether `filters` admit `target`.
   *
   * An empty filter list matches everything. When a dimension is absent on an
   * event (for example `project.created` has `project` only and no `env` or
   * `collection`), that dimension only matches if the filter leaves it as `*`
   * — so a collection-specific filter `{ project: "acme", env: "prod", collection: "posts" }`
   * never fires on project-wide or environment-wide events.
   */
  static matches(filters: readonly WebhookScopeFilter[], target?: WebhookScopeTarget): boolean {
    if (filters.length === 0) return true;
    if (!target || target.project === undefined) return true;

    return filters.some((filter) => {
      if (!ClaimSegment.matches(filter.project, target.project!)) return false;

      if (target.env === undefined) {
        if (!ClaimSegment.isWildcard(filter.env)) return false;
      } else if (!ClaimSegment.matches(filter.env, target.env)) {
        return false;
      }

      if (target.collection === undefined) {
        if (!ClaimSegment.isWildcard(filter.collection)) return false;
      } else if (!ClaimSegment.matches(filter.collection, target.collection)) {
        return false;
      }

      return true;
    });
  }

  /**
   * Rewrites literal scope filter segments during a D51 rename cascade, using
   * the same entity-identity vs pattern-edge distinction as `ClaimRewrite`.
   */
  static rewrite(
    filters: readonly WebhookScopeFilter[],
    rename: ScopeRename,
  ): {
    filters: WebhookScopeFilter[];
    rewritten: string[];
    patternAffected: string[];
  } {
    const next: WebhookScopeFilter[] = [];
    const rewritten: string[] = [];
    const patternAffected: string[] = [];

    for (const filter of filters) {
      const outcome = WebhookScopeFilters.rewriteOne(filter, rename);
      next.push(outcome.filter);
      if (outcome.rewritten) rewritten.push(WebhookScopeFilters.keyOf(filter));
      if (outcome.patternAffected) patternAffected.push(WebhookScopeFilters.keyOf(filter));
    }

    return { filters: next, rewritten, patternAffected };
  }

  static keyOf(filter: WebhookScopeFilter): string {
    return `${filter.project}/${filter.env}/${filter.collection}`;
  }

  private static rewriteOne(
    filter: WebhookScopeFilter,
    rename: ScopeRename,
  ): { filter: WebhookScopeFilter; rewritten: boolean; patternAffected: boolean } {
    const segments = [filter.project, filter.env, filter.collection];
    const index = rename.subject === "project" ? 0 : rename.subject === "environment" ? 1 : 2;
    const ancestors = [rename.project, rename.env];

    let broader = false;
    for (let position = 0; position < index; position++) {
      const segment = segments[position];
      const actual = ancestors[position] ?? "";
      if (WebhookScopeFilters.isLiteral(segment)) {
        if (segment !== actual) return { filter, rewritten: false, patternAffected: false };
      } else {
        if (!ClaimSegment.matches(segment, actual)) {
          return { filter, rewritten: false, patternAffected: false };
        }
        broader = true;
      }
    }

    const subject = segments[index];
    if (!WebhookScopeFilters.isLiteral(subject)) {
      const movedAcrossEdge =
        ClaimSegment.matches(subject, rename.from) !== ClaimSegment.matches(subject, rename.to);
      return { filter, rewritten: false, patternAffected: movedAcrossEdge };
    }

    if (subject !== rename.from) return { filter, rewritten: false, patternAffected: false };
    if (broader) return { filter, rewritten: false, patternAffected: true };

    const updated = [...segments];
    updated[index] = rename.to;
    return {
      filter: { project: updated[0], env: updated[1], collection: updated[2] },
      rewritten: true,
      patternAffected: false,
    };
  }

  private static isLiteral(segment: string): boolean {
    return !ClaimSegment.isWildcard(segment) && !ClaimSegment.isPattern(segment);
  }
}
