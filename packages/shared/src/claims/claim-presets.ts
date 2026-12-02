import { ValidationError } from "../errors/validation-error";
import type { Claim } from "./claim";
import { ClaimGrammar } from "./claim-grammar";
import type { ClaimPreset } from "./claim-preset";
import { ClaimVocabulary } from "./claim-vocabulary";
import type { CollectionPermission } from "./collection-permission";
import type { FixedClaim } from "./fixed-claim";

/** A preset target, spelled `project/env/collection`, `project/env`, a bare
 *  collection name, or `*`. */
interface ClaimTarget {
  project: string;
  env: string;
  collection: string;
}

/** The four named bundles a key can be minted with, and what each grants. */
export class ClaimPresets {
  /**
   * What each non-root preset grants **per target**, widest last.
   *
   * `manage` exists because collection lifecycle — creating a collection,
   * editing its schema, flipping its public-read access, deleting it — was
   * otherwise reachable only one collection at a time by naming each claim
   * individually. It is the rung between `write` (an integration that moves
   * entries through collections someone else defined) and `root` (everything,
   * everywhere, including minting keys and moving the whole instance).
   */
  private static readonly Permissions: Record<
    Exclude<ClaimPreset, "root">,
    readonly CollectionPermission[]
  > = {
    read: [ClaimVocabulary.CollectionSchemaRead, ClaimVocabulary.CollectionEntriesRead],
    write: [
      ClaimVocabulary.CollectionSchemaRead,
      ClaimVocabulary.CollectionEntriesRead,
      ClaimVocabulary.CollectionEntriesCreate,
      ClaimVocabulary.CollectionEntriesUpdate,
      ClaimVocabulary.CollectionEntriesDelete,
    ],
    manage: [
      ClaimVocabulary.CollectionSchemaRead,
      ClaimVocabulary.CollectionEntriesRead,
      ClaimVocabulary.CollectionEntriesCreate,
      ClaimVocabulary.CollectionEntriesUpdate,
      ClaimVocabulary.CollectionEntriesDelete,
      ClaimVocabulary.CollectionCreate,
      ClaimVocabulary.CollectionSchemaUpdate,
      ClaimVocabulary.CollectionAccessUpdate,
      ClaimVocabulary.CollectionDelete,
    ],
  };

  /**
   * The unscoped claims each non-root preset carries alongside its collection
   * permissions.
   *
   * `plugins:grant` and `plugins:enable` are in **no** preset but `root` (D34).
   * Approving a plugin hands running code an authority set, and `canDelegate`
   * means the approver can only hand over what it holds — so leaving them out
   * of `manage` makes "who may empower a plugin" a deliberate grant rather than
   * a side effect of picking the second-widest preset. `manage` still reads and
   * configures, which is what an operator running an instance needs day to day.
   *
   * `media:configure` is root-only for the same reason (D45): it rewrites
   * `silo.toml` and decides which bucket and which credential every upload
   * lands in, so handing it out with the preset an operator picks for a
   * colleague would make "who may move the library" a side effect too.
   * `settings:configure` (D47) is absent for the third time over: it writes the
   * same file, and one of the fields it writes turns every schema validation
   * into an outbound fetch.
   *
   * `media:purge` is the fourth (D65), and the one that is *not* about
   * `silo.toml`. `write` and `manage` both carry `media:delete`, which is the
   * claim an integration managing its own uploads needs; purge ends every
   * asset in the instance in one request, which is not a larger version of
   * that job. Putting it in either preset would make "who may empty the
   * library" a side effect of picking a role, which is the same failure the
   * three above are kept out for.
   *
   * `media:replace` (D67) is the fifth, and the only one kept out of `write`
   * while staying **in** `manage`. The `write` half is purge's argument
   * again: `media:create` is what an integration managing its own uploads
   * needs, and overwriting bytes it did not upload is not a larger version of
   * that job. The `manage` half is where it stops. Replacing a stale asset is
   * ordinary content work, and pricing it at `root` would put editors in the
   * account D38 says to use least — the reason `audit:read` is in this list
   * too. It is no blank cheque at that reach either:
   * `RouteAuth.requireMediaContentAuthority` still requires `entries:update`
   * at every scope referring to the asset, and a `manage` key holds that only
   * on its own targets. The preset says what a key may do; the reach check
   * says where it may land.
   *
   * `trash:purge` (D113) is the sixth, on `media:purge`'s argument exactly:
   * every preset that can delete can already fill the trash, and emptying it
   * for good is a separate decision.
   */
  private static readonly Fixed: Record<
    Exclude<ClaimPreset, "root">,
    readonly FixedClaim[]
  > = {
    // Nothing fixed at all since D58 retired `media:read`: reading the library
    // needs no claim, so a read key is exactly its collection permissions.
    read: [],
    write: [ClaimVocabulary.MediaCreate, ClaimVocabulary.MediaDelete],
    manage: [
      ClaimVocabulary.MediaCreate,
      ClaimVocabulary.MediaDelete,
      ClaimVocabulary.MediaReplace,
      ClaimVocabulary.PluginsRead,
      ClaimVocabulary.PluginsConfigure,
      // Reading the trail is an operator's job, and withholding it from the
      // preset an operator is given would leave the log to `root` alone —
      // which is the account you want people using least (D38).
      ClaimVocabulary.AuditRead,
      // Aggregate operating health is an operator capability. It exposes no
      // content, id, caller identity or filesystem path, names only the scopes
      // the key's own collection claims reach (D99), and does not belong on
      // read/write integration keys.
      ClaimVocabulary.ObservabilityRead,
      // Viewing webhook configurations & deliveries within the key's own reach
      // (D116); managing outbound URLs and secrets remains root-only by preset.
      ClaimVocabulary.WebhooksRead,
    ],
  };

  /** The collection permissions `preset` grants on each of its targets. */
  static collectionPermissions(preset: ClaimPreset): readonly CollectionPermission[] {
    if (preset === "root") {
      return Object.keys(ClaimVocabulary.CollectionPermissions) as CollectionPermission[];
    }
    return ClaimPresets.Permissions[preset];
  }

  /** The unscoped claims `preset` grants regardless of its targets. */
  static fixedClaims(preset: ClaimPreset): readonly FixedClaim[] {
    if (preset === "root") return Object.keys(ClaimVocabulary.FixedClaims) as FixedClaim[];
    return ClaimPresets.Fixed[preset];
  }

  /** Expands a preset into the claim list a key is minted with. */
  static toClaims(preset: ClaimPreset, targets: readonly string[] = [ClaimVocabulary.Root]): Claim[] {
    if (preset === "root") return [ClaimVocabulary.Root];

    // Exhaustiveness is enforced by the `Record<Exclude<ClaimPreset, "root">>`
    // type on both tables — a new preset that forgets to say what it grants is a
    // compile error there. This only catches a caller that bypassed the types.
    const permissions = ClaimPresets.Permissions[preset];
    const fixed = ClaimPresets.Fixed[preset];
    if (permissions === undefined || fixed === undefined) {
      throw new ValidationError(`unhandled preset "${String(preset)}"`);
    }

    const claims: Claim[] = [...fixed];
    for (const target of targets) {
      const { project, env, collection } = ClaimPresets.parseTarget(target);
      for (const permission of permissions) {
        claims.push(ClaimGrammar.collection(project, env, collection, permission));
      }
    }
    return ClaimGrammar.normalize(claims);
  }

  private static parseTarget(target: string): ClaimTarget {
    if (target === ClaimVocabulary.Root || target === "*/*/*") {
      return { project: "*", env: "*", collection: "*" };
    }
    if (!target.includes("/")) {
      return { project: "*", env: "*", collection: target };
    }

    const parts = target.split("/");
    if (parts.length === 3) {
      return { project: parts[0], env: parts[1], collection: parts[2] };
    }
    if (parts.length === 2) {
      return { project: parts[0], env: parts[1], collection: "*" };
    }
    throw new ValidationError(
      `invalid target "${target}": want project/env/collection, project/env, or *`,
    );
  }
}
