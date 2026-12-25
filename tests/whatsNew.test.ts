import { describe, expect, test } from "bun:test";
import { version } from "../package.json";
import { RELEASES } from "../src/client/features/menu/WhatsNew";

describe("What's New releases", () => {
  test("the newest release matches the package version", () => {
    expect(RELEASES[0].version).toBe(version);
  });

  test("releases are unique, newest first, and each has copy", () => {
    const versions = RELEASES.map((release) => release.version);
    expect(new Set(versions).size).toBe(versions.length);
    const sorted = [...versions].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    expect(versions).toEqual(sorted);
    for (const release of RELEASES) {
      expect(release.items.length).toBeGreaterThan(0);
      expect(release.items.every((item) => item().length > 0)).toBe(true);
      expect(release.note().length).toBeGreaterThan(0);
    }
  });
});
