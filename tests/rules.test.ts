// Small checks where a mistake would break data.
import { describe, expect, it } from "vitest";
import { library } from "./library";
import { checkTypedName, findSibling, fullName, shortName } from "../src/model/names";
import { checkParent, isEmpty, mergeError, RuleError } from "../src/model/rules";
import { bestPick, pickList, sceneTotals, topKey } from "../src/model/pickList";
import { renamesFor } from "../src/actions/run";

describe("Main/Sub names", () => {
  const lib = library();
  it("short and full names", () => {
    expect(shortName(lib, lib.groups["2"])).toBe("Live");
    expect(shortName(lib, lib.groups["1"])).toBe("Music");
    expect(fullName("Music", "Live")).toBe("Music/Live");
    expect(fullName(null, "Live")).toBe("Live");
  });
  it("a sub-group still named without its prefix shows its bare name", () => {
    const l = library();
    l.groups["2"].name = "Live";
    expect(shortName(l, l.groups["2"])).toBe("Live");
  });
  it("typed names: not empty, no slash", () => {
    expect(checkTypedName("  ")).not.toBeNull();
    expect(checkTypedName("A/B")).not.toBeNull();
    expect(checkTypedName(" Live ")).toBeNull();
  });
  it("renames for a tree", () => {
    expect(renamesFor(lib, "1", "Sound", null)).toEqual({ "1": "Sound", "2": "Sound/Live", "3": "Sound/Covers", "4": "Sound/Podcasts" });
    expect(renamesFor(lib, "4", "Podcasts", "10")).toEqual({ "4": "Sports/Podcasts" });
  });
});

describe("clashes", () => {
  const lib = library();
  it("within one main group, case-insensitive", () => {
    expect(findSibling(lib, "1", "LIVE")?.id).toBe("2");
    expect(findSibling(lib, "1", "Live", "2")).toBeNull();
    expect(findSibling(lib, "30", "Live")).toBeNull();
    expect(findSibling(lib, null, "music")?.id).toBe("1");
  });
});

describe("two levels", () => {
  const lib = library();
  it("parent must be a main group, groups with sub-groups stay main", () => {
    expect(() => checkParent(lib, null, "2")).toThrow(RuleError);
    expect(() => checkParent(lib, lib.groups["1"], "30")).toThrow(RuleError);
    expect(() => checkParent(lib, lib.groups["30"], "30")).toThrow(RuleError);
    expect(() => checkParent(lib, lib.groups["40"], "30")).not.toThrow();
    expect(() => checkParent(lib, lib.groups["4"], null)).not.toThrow();
  });
});

describe("empty", () => {
  const lib = library();
  it("no scenes and no sub-groups", () => {
    expect(isEmpty(lib, "50")).toBe(true);
    expect(isEmpty(lib, "20")).toBe(false); // sub-groups, no own scenes
    expect(isEmpty(lib, "30")).toBe(false);
  });
});

describe("Merge: which group can go into which", () => {
  const lib = library();
  const ok = (from: string, into: string) => mergeError(lib, from, into) === null;
  it("every pair: only a main group with sub-groups into a sub-group (its own or another's), or a group into itself, is refused", () => {
    for (const f of Object.values(lib.groups))
      for (const i of Object.values(lib.groups)) expect(ok(f.id, i.id), `${f.name} into ${i.name}`).toBe(f.id !== i.id && !(f.subIds.length > 0 && i.parentId !== null));
  });
  it("swapped: a sub-group into a main group with sub-groups can't go the other way", () => {
    expect([ok("2", "1"), ok("1", "2")]).toEqual([true, false]);
    expect([ok("2", "10"), ok("10", "2")]).toEqual([true, false]);
    expect([ok("30", "2"), ok("2", "30")]).toEqual([true, true]); // Cooking has no sub-groups
  });
});

describe("Group dropdown", () => {
  const lib = library();
  const best = (q: string, o = {}) => bestPick(lib, pickList(lib, q, o).picks, q);
  it("a search highlights the first result, an exact name before it", () => {
    expect(best("mus")).toBe("1");
    expect(best("MUSIC/live")).toBe("2");
    expect(best("running")).toBe("12");
    expect(best("travel")).toBe("20");
    expect(best("live")).toBe("2"); // Music/Live is the first of the three
    expect(best("liv")).toBe("2"); // not Music, which is only its heading
    expect(best("nothing")).toBeNull();
    expect(best("")).toBeNull();
  });
  it("a group that can't be picked is listed, but never highlighted", () => {
    const off = (id: string) => (id === "1" ? "why" : null);
    const l = pickList(lib, "music", { off });
    expect(l.families.map((f) => f.main.id)).toEqual(["1"]);
    expect(l.picks.map((p) => p.key)).not.toContain("1");
    expect(best("music", { off })).toBe("3");
  });
  it("only mains lists no sub-groups, a group in `first` isn't listed twice", () => {
    expect(pickList(lib, "", { only: "mains" }).picks.every((p) => !p.group.parentId)).toBe(true);
    const l = pickList(lib, "live", { first: ["21"] });
    expect(l.picks.map((p) => p.key)).toEqual([topKey("21"), "1", "2", "10", "11"]);
  });
  it("scene counts: a main group's include its sub-groups', each scene once", () => {
    const n = sceneTotals(lib);
    expect([n["1"], n["2"], n["20"], n["22"], n["50"]]).toEqual([6, 2, 3, 2, undefined]); // Music: 100-104 and 122
  });
});
