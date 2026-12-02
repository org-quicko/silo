import { SchemaAccess } from "@silo/shared/schema-access";
import { ValidationError } from "@silo/shared/validation-error";
import type { EnvironmentRecord } from "../domain/environment-record";
import type { ProjectRecord } from "../domain/project-record";
import type { ScopeCollection } from "../domain/scope-collection";
import { Scope } from "../domain/scope";
import { ConflictError } from "../errors/conflict-error";
import type { WriteContext } from "../hooks/write-context";
import { WriteContexts } from "../hooks/write-contexts";
import type { DeleteOptions } from "../trash/delete-options";
import { DeleteOptionsUtils } from "../trash/delete-options";
import type { CollectionService } from "./collection-service";
import { CollectionEvents } from "./support/collection-events";
import { CollectionEraser } from "./support/collection-eraser";
import type { ScopeRenameCascade } from "./support/scope-rename-cascade";
import type { ServiceContext } from "./support/service-context";
import type { TrashService } from "./trash/trash-service";
import type { VariableService } from "./variable-service";

/** One collection a scope delete erased, carried out of the write lock so the
 *  hook can be dispatched after it is released. */
interface Erased {
  scope: Scope;
  collection: string;
  erased: number;
}

/**
 * Projects and environments — the two plain string containers a collection is
 * addressed by (D18/D19/D20). Neither carries metadata beyond its id; both are
 * recorded explicitly so an empty one can exist.
 */
export class ScopeService {
  private readonly context: ServiceContext;
  private readonly collections: CollectionService;
  private readonly renames: ScopeRenameCascade;
  /** Held so a scope delete can take its variables with it (D57). Deleting a
   *  project or an environment is the one thing that can orphan a declaration
   *  or a value, because both are keyed by a record id that is about to stop
   *  existing. */
  private readonly variables: VariableService;
  private readonly trash: TrashService;

  /** Derived from schema content, so it is dropped whenever schemas change. */
  private publicScopeCache: ReadonlyMap<string, ReadonlySet<string>> | null = null;

  constructor(
    context: ServiceContext,
    collections: CollectionService,
    renames: ScopeRenameCascade,
    variables: VariableService,
    trash: TrashService
  ) {
    this.context = context;
    this.collections = collections;
    this.renames = renames;
    this.variables = variables;
    this.trash = trash;
    context.schemaRegistry.onInvalidate(() => {
      this.publicScopeCache = null;
    });
  }

  /**
   * Creates the configured default project and environment if they are missing.
   *
   * The ids come from configuration (`--project`/`--env`, the TOML file, or
   * `SILO_DEFAULT_*`), so they get the same validation every other id gets.
   * Skipping it created a scope no route could address and `deleteProject`
   * then refused to delete — an unreachable, unremovable project produced by a
   * typo in an env var. Failing at startup makes the typo obvious.
   */
  async initDefaults(defaultProject = "default", defaultEnv = "prod"): Promise<void> {
    let scope: Scope;
    try {
      scope = Scope.of(defaultProject, defaultEnv);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ValidationError(
        `invalid default scope in configuration (--project/--env, default_project/default_env, or SILO_DEFAULT_PROJECT/SILO_DEFAULT_ENV): ${reason}`
      );
    }

    // Seeded once per instance, recorded durably (D51). Recreating the scope
    // whenever it is *missing* resurrects it after a delete — and, now that the
    // name is mutable, after a rename too: rename `default` to `main`, restart,
    // and an empty `default` is back. Deriving the answer from "does the
    // instance hold any project" has the same fault one step further out.
    if ((await this.context.store.meta()).defaults_initialized) return;

    await this.context.withWriteLock(async () => {
      await this.context.store.createEnvironment(scope.project, scope.env);
      await this.context.store.markDefaultsInitialized();
    });
  }

  async listProjects(): Promise<ProjectRecord[]> {
    return this.context.store.listProjects();
  }

  async createProject(project: string): Promise<ProjectRecord> {
    Scope.validateProject(project);
    // A name still held by an unfinished claim cascade cannot be taken, or the
    // replay would rewrite claims that now legitimately point at this new
    // record (D51).
    await this.renames.assertNameFree("project", project);
    const created = await this.context.withWriteLock(() => this.context.store.createProject(project));
    await this.context.webhooks.record({
      event: "project.created",
      scope: { project: created.name },
      subjectId: created.id,
      data: { id: created.id, project: created.name },
    });
    return created;
  }

  /**
   * Renames a project by its id.
   *
   * The schema registry is dropped afterwards, and not because any schema
   * changed: `SchemaValidator` caches compiled validators under
   * `${scope.key()}:${collection}`, so a later project taking the freed name
   * would otherwise be validated by whatever the old one had compiled. It also
   * clears `publicScopeCache`, which is keyed by name for the same reason.
   */
  async renameProject(id: string, name: string): Promise<void> {
    Scope.validateProject(name);
    await this.context.withWriteLock(async () => {
      await this.context.store.renameProject(id, name);
      this.context.schemaRegistry.invalidate();
    });
  }

  async renameEnvironment(id: string, name: string): Promise<void> {
    Scope.validateEnv(name);
    await this.context.withWriteLock(async () => {
      await this.context.store.renameEnvironment(id, name);
      this.context.schemaRegistry.invalidate();
    });
  }

  async findProject(name: string): Promise<ProjectRecord | null> {
    Scope.validateProject(name);
    return this.context.store.findProject(name);
  }

  async findEnvironment(project: string, env: string): Promise<EnvironmentRecord | null> {
    const scope = Scope.of(project, env);
    return this.context.store.findEnvironment(scope.project, scope.env);
  }

  async deleteProject(
    project: string,
    force: boolean,
    writeContext: WriteContext = WriteContexts.Api,
    options: DeleteOptions = {}
  ): Promise<void> {
    Scope.validateProject(project);

    const erased = await this.context.withWriteLock(async () => {
      // Every environment is inspected before any of them is touched: checking
      // and erasing env by env would empty the first environments before
      // discovering that a later one still holds content, leaving the project
      // half-deleted and the request reporting failure.
      const plans: Array<{ scope: Scope; collections: ScopeCollection[] }> = [];
      for (const environment of await this.context.store.listEnvironments(project)) {
        const scope = Scope.of(project, environment.name);
        plans.push({ scope, collections: await this.collectionsIn(scope) });
      }

      if (!force) {
        for (const plan of plans) {
          ScopeService.refuseNonEmpty(
            `project "${project}" environment "${plan.scope.env}"`,
            plan.collections
          );
        }
      }

      if (this.trash.enabled && !DeleteOptionsUtils.isPermanent(options)) {
        await this.trash.capture.project(
          project,
          DeleteOptionsUtils.actorOf(options),
          this.trash.expiryStamp()
        );
      }

      const counts: Erased[] = [];
      for (const plan of plans) {
        for (const collection of plan.collections) {
          counts.push({
            scope: plan.scope,
            collection: collection.name,
            erased: await CollectionEraser.erase(this.context.store, plan.scope, collection.name),
          });
        }
      }
      // Before the record goes: every declaration is keyed by this project's
      // id, so deleting the project first would leave documents nothing can
      // ever address again (D57).
      const record = await this.context.store.findProject(project);
      if (record) await this.variables.forgetProject(record.id);

      this.context.schemaRegistry.invalidate();
      await this.context.store.deleteProject(project);
      return counts;
    });

    await this.dispatchErased(erased, "project", writeContext);
    await this.context.webhooks.record({
      event: "project.deleted",
      scope: { project },
      actor: options.actor,
      data: {
        project,
        permanent: DeleteOptionsUtils.isPermanent(options) || !this.trash.enabled,
        collections_deleted: erased.length,
      },
    });
  }

  async listEnvironments(project: string): Promise<EnvironmentRecord[]> {
    Scope.validateProject(project);
    return this.context.store.listEnvironments(project);
  }

  async createEnvironment(project: string, env: string): Promise<EnvironmentRecord> {
    const scope = Scope.of(project, env);
    await this.renames.assertNameFree("environment", scope.env);
    const created = await this.context.withWriteLock(() =>
      this.context.store.createEnvironment(scope.project, scope.env)
    );
    await this.context.webhooks.record({
      event: "environment.created",
      scope: { project: scope.project, env: created.name },
      subjectId: created.id,
      data: { id: created.id, project: scope.project, env: created.name },
    });
    return created;
  }

  async deleteEnvironment(
    project: string,
    env: string,
    force: boolean,
    writeContext: WriteContext = WriteContexts.Api,
    options: DeleteOptions = {}
  ): Promise<void> {
    const scope = Scope.of(project, env);

    const erased = await this.context.withWriteLock(async () => {
      const collections = await this.collectionsIn(scope);
      if (!force) {
        ScopeService.refuseNonEmpty(`environment "${scope.key()}"`, collections);
      }
      if (this.trash.enabled && !DeleteOptionsUtils.isPermanent(options)) {
        await this.trash.capture.environment(
          project,
          env,
          DeleteOptionsUtils.actorOf(options),
          this.trash.expiryStamp()
        );
      }

      const counts: Erased[] = [];
      for (const collection of collections) {
        counts.push({
          scope,
          collection: collection.name,
          erased: await CollectionEraser.erase(this.context.store, scope, collection.name),
        });
      }
      // This environment's values, dropped from declarations that survive it
      // (D57). The declarations belong to the project, so they stay.
      const record = await this.context.store.findEnvironment(project, env);
      const projectRecord = await this.context.store.findProject(project);
      if (record && projectRecord) {
        await this.variables.forgetEnvironment(projectRecord.id, record.id);
      }

      this.context.schemaRegistry.invalidate();
      await this.context.store.deleteEnvironment(project, env);
      return counts;
    });

    await this.dispatchErased(erased, "environment", writeContext);
    await this.context.webhooks.record({
      event: "environment.deleted",
      scope: { project: scope.project, env: scope.env },
      actor: options.actor,
      data: {
        project: scope.project,
        env: scope.env,
        permanent: DeleteOptionsUtils.isPermanent(options) || !this.trash.enabled,
        collections_deleted: erased.length,
      },
    });
  }

  /**
   * One `collection.afterDelete` per collection the scope delete erased,
   * dispatched after the lock (D36, closing D37's F6).
   *
   * In order and one at a time, matching how `HookBus` already delivers: a
   * plugin mirroring a scope wants to see it emptied in the order it was
   * emptied, and a fan-out here would let a slow plugin overlap itself.
   */
  private async dispatchErased(
    erased: readonly Erased[],
    cause: "environment" | "project",
    writeContext: WriteContext
  ): Promise<void> {
    for (const each of erased) {
      await this.context.webhooks.record({
        event: "collection.deleted",
        scope: { project: each.scope.project, env: each.scope.env, collection: each.collection },
        data: { erased: each.erased, cause },
      });
      await this.context.hooks.afterCollectionDelete(
        CollectionEvents.deleted(writeContext, each.scope, each.collection, each.erased, cause)
      );
    }
  }

  async list(): Promise<Scope[]> {
    return this.context.store.listScopes();
  }

  /**
   * Which scopes expose at least one collection readable without a key, as
   * `project -> envs`.
   *
   * Anonymous project and env discovery needs this, and computing it reads
   * every schema in the instance — so it is derived once and held until the
   * next schema write.
   */
  async publicScopes(): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    if (this.publicScopeCache) return this.publicScopeCache;

    const found = new Map<string, Set<string>>();
    for (const scope of await this.context.store.listScopes()) {
      const collections = await this.collections.list(scope);
      const anyPublic = collections.some(
        (collection) => !SchemaAccess.requiresAuth(collection.schema)
      );
      if (!anyPublic) continue;

      const environments = found.get(scope.project);
      if (environments) environments.add(scope.env);
      else found.set(scope.project, new Set([scope.env]));
    }

    this.publicScopeCache = found;
    return found;
  }

  /**
   * Every collection in `scope`, with each one's entry count.
   *
   * Two reads: one for the records — a collection is a record since D51, so the
   * schema/entry union this used to need has nothing left to add — and one
   * grouped count. It used to run a `limit: 1` list per collection, which reads
   * an entry off disk to learn a number (D54).
   */
  private async collectionsIn(scope: Scope): Promise<ScopeCollection[]> {
    const [records, counts] = await Promise.all([
      this.context.store.listCollections(scope),
      this.context.store.countEntries(scope),
    ]);

    return records
      .map((record) => ({ name: record.name, total: counts.get(record.name) ?? 0 }))
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  /**
   * `force` guards the collections themselves, not just their rows. Gating on
   * entry counts alone let an un-forced delete destroy every schema in a
   * scope — a project holding twenty collection definitions and no content yet
   * is exactly the state a project is in right after it is set up.
   */
  private static refuseNonEmpty(subject: string, collections: ScopeCollection[]): void {
    if (collections.length === 0) return;

    const listed = collections
      .map((collection) => `"${collection.name}" (${collection.total})`)
      .join(", ");
    throw new ConflictError(
      `${subject} still has collections (name and entry count): ${listed}; delete them or pass force`
    );
  }
}
