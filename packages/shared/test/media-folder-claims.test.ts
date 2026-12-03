import { describe, expect, test } from "bun:test";
import { Claims } from "../src/claims/claims";
import { MediaFolderClaimReach } from "../src/claims/media-folder-claim-reach";
import { MediaFolderPath } from "../src/media/media-folder-path";

describe("media folder claims: grammar", () => {
  test("a normalized folder path with a folder permission is a claim", () => {
    for (const claim of [
      "media:/marketing:create",
      "media:/marketing/2026:delete",
      "media:/Brand Assets/v1.0:replace",
      "media:/a/b/c/d/e/f/g/h/i/j/k/l/m/n/o/p:create",
    ]) {
      expect(Claims.isValid(claim)).toBe(true);
      expect(Claims.parse(claim).kind).toBe("media");
    }
  });

  test("parses the folder and the permission", () => {
    const parsed = Claims.parse("media:/marketing/2026:delete");
    expect(parsed.folder).toBe("/marketing/2026");
    expect(parsed.mediaPermission).toBe("delete");
    expect(parsed.raw).toBe("media:/marketing/2026:delete");
  });

  test("refuses every spelling that is not the normalized one", () => {
    for (const claim of [
      "media:/:create", // the root has no folder spelling; it is media:create
      "media::create",
      "media:marketing:create", // no leading slash
      "media:/marketing/:create", // trailing slash
      "media://marketing:create", // empty segment
      "media:/../etc:create",
      "media:/.hidden:create",
      "media:/-x:create",
      "media:/a:b:create", // a segment cannot hold ":"
      "media:/a*:create", // no patterns over folders
      "media:/a:purge", // purge is library-wide only
      "media:/a:configure",
      "media:/a:read", // reads need no claim (D58)
      `media:/${"x".repeat(65)}:create`,
      "media:/a/b/c/d/e/f/g/h/i/j/k/l/m/n/o/p/q:create", // 17 levels
    ]) {
      expect(Claims.isValid(claim)).toBe(false);
      expect(() => Claims.parse(claim)).toThrow();
    }
  });

  test("a segment may be as long as a folder name may", () => {
    expect(Claims.isValid(`media:/${"x".repeat(64)}:create`)).toBe(true);
  });

  test("normalize keeps folder claims and still refuses bad ones", () => {
    expect(Claims.normalize(["media:/b:create", "media:/a:create", "media:/a:create"])).toEqual([
      "media:/a:create",
      "media:/b:create",
    ]);
    expect(() => Claims.normalize(["media:/a/:create"])).toThrow();
  });

  test("the claim for a write at the root is the library-wide one", () => {
    expect(Claims.media("", "create")).toBe("media:create");
    expect(Claims.media("", "delete")).toBe("media:delete");
    expect(Claims.media("", "replace")).toBe("media:replace");
    expect(Claims.media("/a/b", "create")).toBe("media:/a/b:create");
  });
});

describe("media folder claims: checks", () => {
  test("a folder grant covers the folder and everything beneath it", () => {
    const held = ["media:/marketing:create"];
    expect(Claims.canWriteMedia(held, "/marketing", "create")).toBe(true);
    expect(Claims.canWriteMedia(held, "/marketing/2026", "create")).toBe(true);
    expect(Claims.canWriteMedia(held, "/marketing/2026/q1", "create")).toBe(true);
  });

  test("a folder grant stops at the segment boundary", () => {
    const held = ["media:/market:create"];
    expect(Claims.canWriteMedia(held, "/marketing", "create")).toBe(false);
    expect(Claims.canWriteMedia(held, "/market x", "create")).toBe(false);
  });

  test("a folder grant reaches neither its parent, a sibling, nor the root", () => {
    const held = ["media:/marketing/2026:create"];
    expect(Claims.canWriteMedia(held, "/marketing", "create")).toBe(false);
    expect(Claims.canWriteMedia(held, "/marketing/2025", "create")).toBe(false);
    expect(Claims.canWriteMedia(held, "", "create")).toBe(false);
    expect(Claims.has(held, Claims.MediaCreate)).toBe(false);
  });

  test("a folder grant is one permission, like the library-wide claims", () => {
    const held = ["media:/marketing:create"];
    expect(Claims.canWriteMedia(held, "/marketing", "delete")).toBe(false);
    expect(Claims.canWriteMedia(held, "/marketing", "replace")).toBe(false);
  });

  test("folder names compare case-sensitively, as the library stores them", () => {
    expect(Claims.canWriteMedia(["media:/Marketing:create"], "/marketing", "create")).toBe(false);
  });

  test("the library-wide claim covers every folder of its permission, and only that", () => {
    expect(Claims.canWriteMedia([Claims.MediaCreate], "/any/where", "create")).toBe(true);
    expect(Claims.canWriteMedia([Claims.MediaCreate], "", "create")).toBe(true);
    expect(Claims.canWriteMedia([Claims.MediaCreate], "/a", "delete")).toBe(false);
    expect(Claims.canWriteMedia([Claims.MediaPurge], "/a", "delete")).toBe(false);
  });

  test("the library-wide claim covers a folder string that is not normalized", () => {
    expect(Claims.canWriteMedia([Claims.MediaCreate], "/", "create")).toBe(true);
    expect(Claims.canWriteMedia([Claims.MediaCreate], "a/b/", "create")).toBe(true);
    expect(Claims.canWriteMedia(["media:/a:create"], "/", "create")).toBe(false);
  });

  test("root covers every folder claim", () => {
    expect(Claims.canWriteMedia([Claims.Root], "/a/b", "replace")).toBe(true);
  });

  test("a folder claim satisfies no other kind of claim", () => {
    const held = ["media:/a:create"];
    expect(Claims.has(held, Claims.collection("*", "*", "*", Claims.CollectionEntriesCreate))).toBe(false);
    expect(Claims.has(held, Claims.KeysCreate)).toBe(false);
  });

  test("hasAnyMediaPermission sees the library-wide claim and folder claims alike", () => {
    expect(Claims.hasAnyMediaPermission(["media:/a:create"], "create")).toBe(true);
    expect(Claims.hasAnyMediaPermission([Claims.MediaCreate], "create")).toBe(true);
    expect(Claims.hasAnyMediaPermission([Claims.Root], "delete")).toBe(true);
    expect(Claims.hasAnyMediaPermission(["media:/a:create"], "delete")).toBe(false);
    expect(Claims.hasAnyMediaPermission([], "create")).toBe(false);
  });
});

describe("media folder claims: delegation", () => {
  test("a folder grant delegates itself and anything beneath it", () => {
    const own = ["media:/marketing:create"];
    expect(Claims.canDelegate(own, ["media:/marketing:create"])).toBe(true);
    expect(Claims.canDelegate(own, ["media:/marketing/social:create"])).toBe(true);
  });

  test("a folder grant never delegates wider than itself", () => {
    const own = ["media:/marketing/social:create"];
    expect(Claims.canDelegate(own, ["media:/marketing:create"])).toBe(false);
    expect(Claims.canDelegate(own, [Claims.MediaCreate])).toBe(false);
    expect(Claims.canDelegate(own, ["media:/marketing/socialx:create"])).toBe(false);
    expect(Claims.canDelegate(own, ["media:/marketing/social:delete"])).toBe(false);
  });

  test("the library-wide claim delegates any folder of its permission", () => {
    expect(Claims.canDelegate([Claims.MediaDelete], ["media:/a/b:delete"])).toBe(true);
    expect(Claims.canDelegate([Claims.MediaDelete], ["media:/a/b:create"])).toBe(false);
  });
});

describe("MediaFolderPath.isWithin", () => {
  test("whole segments only, and the root contains everything", () => {
    expect(MediaFolderPath.isWithin("/a/b", "/a")).toBe(true);
    expect(MediaFolderPath.isWithin("/a", "/a")).toBe(true);
    expect(MediaFolderPath.isWithin("/ab", "/a")).toBe(false);
    expect(MediaFolderPath.isWithin("/a", "/a/b")).toBe(false);
    expect(MediaFolderPath.isWithin("/a", "")).toBe(true);
    expect(MediaFolderPath.isWithin("", "/a")).toBe(false);
  });
});

describe("MediaFolderClaimReach", () => {
  const changed = (claim: string, from: string, to: string) =>
    MediaFolderClaimReach.changedBy(claim, from, to);

  test("a claim on the moved folder or inside it loses its files", () => {
    expect(changed("media:/a:create", "/a", "/b")).toBe(true);
    expect(changed("media:/a/x:delete", "/a", "/b")).toBe(true);
  });

  test("a claim on the destination or inside it gains files", () => {
    expect(changed("media:/b:create", "/a", "/b")).toBe(true);
    expect(changed("media:/b/a:create", "/a", "/b/a")).toBe(true);
    expect(changed("media:/b/a/x:create", "/a", "/b/a")).toBe(true);
  });

  test("an ancestor of exactly one end is affected", () => {
    expect(changed("media:/m:create", "/m/a", "/n/a")).toBe(true); // the files leave /m
    expect(changed("media:/n:create", "/m/a", "/n/a")).toBe(true); // and arrive in /n
  });

  test("an ancestor of both ends still covers every moved file", () => {
    expect(changed("media:/m:create", "/m/a", "/m/b")).toBe(false);
  });

  test("merging a folder into its ancestor leaves the ancestor's claim alone", () => {
    expect(changed("media:/a:delete", "/a/x", "/a")).toBe(false);
    expect(changed("media:/a/x:delete", "/a/x", "/a")).toBe(true); // its files left
    expect(changed("media:/a/y:delete", "/a/x", "/a")).toBe(true); // may gain /a/x/y
  });

  test("an unrelated folder, a near-miss name, and every other claim are unaffected", () => {
    expect(changed("media:/c:create", "/a", "/b")).toBe(false);
    expect(changed("media:/ab:create", "/a", "/b")).toBe(false);
    expect(changed(Claims.MediaCreate, "/a", "/b")).toBe(false);
    expect(changed(Claims.Root, "/a", "/b")).toBe(false);
    expect(changed("collections:*/*/*:entries:read", "/a", "/b")).toBe(false);
    expect(changed("not a claim", "/a", "/b")).toBe(false);
  });

  test("affected filters a list", () => {
    expect(
      MediaFolderClaimReach.affected(["media:/a:create", "media:/c:create", "media:create"], "/a", "/b"),
    ).toEqual(["media:/a:create"]);
  });
});
