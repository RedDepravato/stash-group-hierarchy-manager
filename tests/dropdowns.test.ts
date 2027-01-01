// Every dropdown function, run against the mocked library through the fake Stash.
import { beforeEach, describe, expect, it } from "vitest";
import { FakeClient, ctxFor } from "./fake-client";
import { library } from "./library";
import { createGroup, deleteGroups, editGroups, groupsInScope, mergeGroups, moveGroup, renameGroup, TO_MAIN } from "../src/actions/groups";
import { deleteScene, editScenes, groupScenes, markScene, markScenes, moveScenes, moveScenesHere, scenesIn, setSceneGroups, ungroupedScenes } from "../src/actions/scenes";
import { ClashError, RuleError } from "../src/model/rules";
import { mergePlan } from "../src/model/merge";
import { groupMoved, groupsDeleted, join, scenesMoved, scenesSaved } from "../src/model/messages";
import { hereEdits, leaving, liveMarks, narrowPicks, parentsIn } from "../src/model/marks";
import { findSibling, nameClashes, nearby } from "../src/model/names";
import { Jobs } from "../src/ui/jobs";
import { drawAllCovers } from "../src/actions/run";
import { applyMainGroups, coversTurnedOn, isOurDefault, MAIN_GROUPS, mainGroupsFilter } from "../src/actions/settings";
import { LOOSE, pageUrl, parsePage, pickSub, resolvePage, shortName } from "../src/actions/page";
import { CUSTOM_COVER, pictureOf, shadeOf } from "../src/actions/picture";
import { splitColumns, tileWeight } from "../src/ui/columns";

let fake: FakeClient;
let ctx: ReturnType<typeof ctxFor>;
beforeEach(() => {
  fake = new FakeClient(library());
  ctx = ctxFor(fake);
});
const filters = () => fake.lib.filters.map((f) => `${f.name}=${f.groupId}`).sort();

describe("Manage groups (groups list)", () => {
  it("Draw covers: main groups without a picture get colours spread apart (no near-twins), stored", async () => {
    for (let i = 0; i < 12; i++) await createGroup(ctx, { name: `Main ${i}`, parentId: null });
    await drawAllCovers({ ...ctx, covers: true });
    const hues = Object.values(fake.lib.groups)
      .filter((g) => !g.parentId)
      .map((g) => {
        expect(g.picture).not.toBeNull();
        const n = parseInt(g.picture!.colour!.slice(1), 16);
        const [r, gg, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        return Math.round((Math.atan2(Math.sqrt(3) * (gg - b), 2 * r - gg - b) * 180) / Math.PI + 360) % 360;
      })
      .sort((a, b) => a - b);
    const gaps = hues.map((h, i) => (i ? h - hues[i - 1] : h + 360 - hues[hues.length - 1]));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(Math.floor(360 / hues.length / 2) - 2);
  });

  it("Custom cover image: the group keeps it, whatever is redrawn, unticked, it is drawn again", async () => {
    await createGroup(ctx, { name: "Nature", parentId: null, cover: "data:image/png;base64,AAA" });
    const g = fake.byName("Nature");
    expect(fake.covers[g.id]).toBe("data:image/png;base64,AAA");
    expect(g.coverKey).toBe(CUSTOM_COVER);
    await drawAllCovers({ ...ctx, covers: true }, "all");
    expect(fake.covers[g.id]).toBe("data:image/png;base64,AAA"); // Replace every cover leaves it too
    const r = await editGroups(ctx, [{ id: g.id, picture: { icon: "faStar", colour: "#112233" }, cover: null }]);
    expect(fake.covers[g.id]).toMatch(/^data:drawn\/Nature\//);
    expect(JSON.stringify(r.log.inputs)).not.toContain("base64");
  });

  it("Sub-group colour: with the main group's it follows it, a shade stays as it was made", async () => {
    await editGroups(ctx, [{ id: "30", picture: { icon: "faStar", colour: "#8a3a3a" } }]);
    const shade = shadeOf("#8a3a3a");
    await createGroup(ctx, { name: "Baking", parentId: "30", picture: { icon: "🍞", colour: null } });
    await createGroup(ctx, { name: "Frying", parentId: "30", picture: { icon: null, colour: shade, shade: true } });
    await editGroups(ctx, [{ id: "30", picture: { icon: "faFire", colour: "#3a8a3a" } }]);
    expect(pictureOf(fake.lib, fake.byName("Cooking/Baking"))).toEqual({ icon: "🍞", colour: "#3a8a3a" });
    expect(pictureOf(fake.lib, fake.byName("Cooking/Frying"))).toEqual({ icon: "faFire", colour: shade });
    expect(fake.covers[fake.byName("Cooking/Baking").id]).toContain("#3a8a3a");
  });

  it("A shade differs from the main colour, keeps its hue and stays dark enough for white text", () => {
    for (const main of ["#8a3a3a", "#284f8a", "#000000", "#ffffff", "#ffcc00"])
      for (let i = 0; i < 50; i++) {
        const c = shadeOf(main, ["#331111"]);
        expect(c).toMatch(/^#[0-9a-f]{6}$/);
        expect(c).not.toBe(main);
        const v = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
        expect((Math.max(...v) + Math.min(...v)) / 510).toBeLessThan(0.57);
      }
  });

  it("An uploaded icon: the change log keeps a short label, not the image", async () => {
    const icon = "data:image/png;base64," + "A".repeat(5000);
    const r = await createGroup(ctx, { name: "Nature", parentId: null, picture: { icon, colour: "#112233" } });
    expect(fake.byName("Nature").picture?.icon).toBe(icon);
    expect(JSON.stringify(r.log)).not.toContain("AAAA");
  });

  it("New group: a main group gets a drawn cover and no filter while it has no sub-groups", async () => {
    const r = await createGroup(ctx, { name: "Nature", parentId: null, description: "Green" });
    const g = fake.byName("Nature");
    expect(r.value).toBe(g.id);
    expect(g.description).toBe("Green");
    expect(fake.covers[g.id]).toMatch(/^data:drawn\/Nature\//);
    expect(filters()).not.toContain(`Nature – all=${g.id}`);
    const log = fake.lastLog();
    expect(log.action).toBe("createGroup");
    expect(log.groups).toEqual([expect.objectContaining({ id: g.id, before: null })]);
  });

  it("New group: a sub-group is stored as Main/Sub and its main group gets a – all filter", async () => {
    await createGroup(ctx, { name: "Baking", parentId: "30" });
    const g = fake.byName("Cooking/Baking");
    expect(g.parentId).toBe("30");
    expect(fake.lib.groups["30"].subIds).toContain(g.id);
    expect(filters()).toContain("Cooking – all=30");
    expect(fake.covers[g.id]).toMatch(/^data:drawn\/Baking\//); // the cover shows the short name only
  });

  it("New group: same name in the same main group clashes, in another main group it doesn't", async () => {
    await expect(createGroup(ctx, { name: "live", parentId: "1" })).rejects.toBeInstanceOf(ClashError);
    await createGroup(ctx, { name: "Live", parentId: "30" });
    expect(fake.byName("Cooking/Live").parentId).toBe("30");
  });

  it("New group: no sub-groups under a sub-group, no slash in names, nothing is written or logged", async () => {
    await expect(createGroup(ctx, { name: "Deep", parentId: "2" })).rejects.toBeInstanceOf(RuleError);
    await expect(createGroup(ctx, { name: "A/B", parentId: null })).rejects.toBeInstanceOf(RuleError);
    expect(fake.lib).toEqual(new FakeClient(library()).lib);
    expect(fake.log).toEqual([]);
  });

  it("Mass-edit groups: renaming a main group renames its sub-groups' prefix and its – all filter", async () => {
    await editGroups(ctx, [
      { id: "1", name: "Musical", description: "New text" },
      { id: "30", picture: { icon: "faStar", colour: "#112233" } },
    ]);
    expect(fake.names()).toEqual(expect.arrayContaining(["Musical", "Musical/Live", "Musical/Covers", "Musical/Podcasts"]));
    expect(fake.lib.groups["1"].description).toBe("New text");
    expect(fake.lib.groups["30"].picture).toEqual({ icon: "faStar", colour: "#112233" });
    expect(filters()).toContain("Musical – all=1");
    expect(filters()).not.toContain("Music – all=1");
    const log = fake.lastLog();
    expect(log.groups.map((g: { id: string }) => g.id).sort()).toEqual(["1", "2", "3", "30", "4"]);
    expect(log.groups.find((g: { id: string }) => g.id === "2").before.name).toBe("Music/Live");
    expect(log.filters).toEqual([{ name: "Music – all", before: { id: "f1", groupId: "1" }, after: null }, { name: "Musical – all", before: null, after: { groupId: "1" } }]);
  });

  it("Mass-edit groups: renaming a main group and one of its sub-groups in one save", async () => {
    await editGroups(ctx, [{ id: "1", name: "Sound" }, { id: "2", name: "Concerts" }]);
    expect(fake.lib.groups["2"].name).toBe("Sound/Concerts");
    expect(fake.lib.groups["3"].name).toBe("Sound/Covers");
  });

  it("Mass-edit groups: swapping two sub-group names in one save is allowed, a duplicate isn't", async () => {
    await editGroups(ctx, [{ id: "2", name: "Covers" }, { id: "3", name: "Live" }]);
    expect(fake.lib.groups["2"].name).toBe("Music/Covers");
    expect(fake.lib.groups["3"].name).toBe("Music/Live");
    await expect(editGroups(ctx, [{ id: "2", name: "Podcasts" }])).rejects.toBeInstanceOf(ClashError);
    await expect(editGroups(ctx, [{ id: "2", name: "Podcasts" }])).rejects.toMatchObject({ forId: "2" });
  });

  it("Mass-edit groups: a new picture redraws a cover the plugin drew, never one set by hand", async () => {
    await createGroup(ctx, { name: "Nature", parentId: null });
    const id = fake.byName("Nature").id;
    const first = fake.covers[id];
    await editGroups(ctx, [{ id, picture: { icon: "faTint", colour: "#ffcc00" } }, { id: "30", picture: { icon: "faStar", colour: "#000000" } }]);
    expect(fake.covers[id]).not.toBe(first);
    expect(fake.covers[id]).toContain("faTint");
    expect(fake.covers["30"]).toBe("data:own/30");
  });

  it("Move: a sub-group to another main group changes its prefix, empty groups are reported", async () => {
    const r = await moveGroup(ctx, { id: "4", parentId: "10" });
    expect(fake.lib.groups["4"].name).toBe("Sports/Podcasts");
    expect(fake.lib.groups["4"].parentId).toBe("10");
    expect(fake.lib.groups["1"].subIds).not.toContain("4");
    expect(fake.sceneGroups("103")).toEqual(["Sports/Podcasts"]);
    expect(r.emptied).toEqual([]);
  });

  it("Move: a sub-group up to a main group drops the prefix", async () => {
    await moveGroup(ctx, { id: "4", parentId: null });
    expect(fake.lib.groups["4"]).toMatchObject({ name: "Podcasts", parentId: null });
  });

  it("Move: a main group without sub-groups goes under another, one with sub-groups can't", async () => {
    await moveGroup(ctx, { id: "40", parentId: "30" });
    expect(fake.lib.groups["40"].name).toBe("Cooking/Family");
    expect(filters()).toContain("Cooking – all=30");
    await expect(moveGroup(ctx, { id: "1", parentId: "30" })).rejects.toBeInstanceOf(RuleError);
  });

  it("Move: a clash asks, Rename moves it under a new name", async () => {
    const err = await moveGroup(ctx, { id: "2", parentId: "10" }).catch((e) => e);
    expect(err).toBeInstanceOf(ClashError);
    expect(err.withId).toBe("11");
    await moveGroup(ctx, { id: "2", parentId: "10", onClash: { rename: "Live 2" } });
    expect(fake.lib.groups["2"]).toMatchObject({ name: "Sports/Live 2", parentId: "10" });
  });

  it("Move: a clash with Merge puts the scenes in the existing group and deletes the moved one", async () => {
    await moveGroup(ctx, { id: "2", parentId: "10", onClash: "merge" });
    expect(fake.lib.groups["2"]).toBeUndefined();
    expect(fake.sceneGroups("100")).toEqual(["Sports/Live"]);
    expect(fake.sceneGroups("101")).toEqual(["Sports/Live"]); // was in both: once
    const log = fake.lastLog();
    const deleted = log.groups.find((g: { id: string }) => g.id === "2");
    expect(deleted.after).toBeNull();
    expect(deleted.before).toMatchObject({ name: "Music/Live", parent: { id: "1", name: "Music" }, cover: "data:own/2" });
  });

  it("Merge groups: B's scenes and sub-groups go to A, same-name sub-groups become one, B is deleted", async () => {
    const r = await mergeGroups(ctx, { aId: "1", bId: "20" }); // Travel into Music
    expect(fake.lib.groups["20"]).toBeUndefined();
    expect(fake.lib.groups["21"]).toBeUndefined(); // Travel/Live -> Music/Live
    expect(fake.lib.groups["22"]).toBeUndefined(); // Travel/Covers -> Music/Covers
    expect(fake.sceneGroups("120")).toEqual(["Music/Live"]);
    expect(fake.sceneGroups("122")).toEqual(["Music/Covers"]); // was in both
    expect(fake.lib.groups["1"]).toMatchObject({ name: "Music", description: "About Music" });
    expect(filters()).toEqual(["Music – all=1", "Sports – all=10"]);
    expect(r.emptied).toEqual([]);
    expect(fake.lastLog().scenes.map((s: { id: string }) => s.id).sort()).toEqual(["120", "121", "122"]);
  });

  it("Merge groups: sub-groups with no twin move under A with A's prefix", async () => {
    await mergeGroups(ctx, { aId: "1", bId: "10" }); // Sports into Music
    expect(fake.lib.groups["12"]).toMatchObject({ name: "Music/Running", parentId: "1" });
    expect(fake.sceneGroups("112")).toEqual(["Cooking", "Music/Running"]);
  });

  it("Merge's confirm step: only with sub-groups in the merged group, lists new and merged ones, and scenes in several", () => {
    const lib = fake.lib;
    const names = (from: string, into: string) => {
      const p = mergePlan(lib, from, into);
      return { moved: p.moved.map((g) => g.name), merged: p.merged.map((g) => g.name), subs: p.subs.map((s) => s.name), dups: p.duplicates };
    };
    lib.scenes["103"].groupIds = ["4", "3"]; // already in two of Music's
    expect(names("10", "1")).toEqual({
      moved: ["Sports/Running"],
      merged: ["Sports/Live"],
      subs: ["Covers", "Live", "Podcasts", "Running"],
      dups: [{ sceneId: "103", subIds: ["3", "4"] }], // 101 is in both Lives: one after the merge
    });
    lib.scenes["120"].groupIds = ["21", "3"]; // Travel/Live and Music/Covers: several only after the merge
    expect(names("20", "1").dups.map((d) => d.sceneId)).toEqual(["103", "120"]);
    expect(names("2", "11").subs).toEqual([]); // sub-group into sub-group
    expect(names("30", "40").subs).toEqual([]); // no sub-groups on either side
    expect(names("2", "1").subs).toEqual(["Covers", "Podcasts"]); // into its own main group
  });

  it("Merge groups: corrected scenes get the picked sub-groups and keep their other groups", async () => {
    fake.lib.scenes["103"].groupIds = ["4", "3", "1", "40"];
    fake.lib.scenes["112"].groupIds = ["11", "12", "30"];
    fake.lib.scenes["110"].groupIds = ["11", "12"];
    await mergeGroups(ctx, { aId: "1", bId: "10", scenes: { "103": ["4"], "112": ["12", "3"], "110": [] } });
    expect([...fake.sceneGroups("103")].sort()).toEqual(["Family", "Music", "Music/Podcasts"]);
    expect([...fake.sceneGroups("112")].sort()).toEqual(["Cooking", "Music/Covers", "Music/Running"]);
    expect(fake.sceneGroups("110")).toEqual([]);
    expect(fake.sceneGroups("111")).toEqual(["Music/Running"]); // not corrected
  });

  it("Merge groups: a correction with a sub-group that isn't there stops it before any change", async () => {
    await expect(mergeGroups(ctx, { aId: "1", bId: "10", scenes: { "103": ["11"] } })).rejects.toBeInstanceOf(RuleError); // goes into Music/Live
    await expect(mergeGroups(ctx, { aId: "1", bId: "10", scenes: { "103": ["999"] } })).rejects.toBeInstanceOf(RuleError);
    expect(fake.lib.groups["10"]).toBeDefined();
    expect(fake.log).toEqual([]);
  });

  it("Merge groups: a main group with sub-groups can't merge into a sub-group", async () => {
    await expect(mergeGroups(ctx, { aId: "2", bId: "10" })).rejects.toBeInstanceOf(RuleError);
    expect(fake.log).toEqual([]);
  });

  it("Review ungrouped scenes: the queue lists scenes with no group", () => {
    expect(ungroupedScenes(fake.lib)).toEqual(["192", "191", "190"]);
  });

  it("Delete scene (review queues): the scene goes, the change log keeps its title, file and groups", async () => {
    const id = "112";
    const groups = fake.sceneGroups(id);
    const r = await deleteScene(ctx, fake.lib, id);
    expect(fake.lib.scenes[id]).toBeUndefined();
    expect(r.log.action).toBe("deleteScene");
    expect([...(r.log.inputs as { groups: string[] }).groups].sort()).toEqual([...groups].sort());
  });

  it("Review scenes in a group: its own scenes, or with its sub-groups' too, newest first", () => {
    const has = (ids: string[]) => (id: string) => fake.lib.scenes[id].groupIds.some((g) => ids.includes(g));
    const subs = Object.values(fake.lib.groups).filter((g) => g.parentId === "1").map((g) => g.id);
    const own = Object.keys(fake.lib.scenes).filter(has(["1"])).sort((a, b) => Number(b) - Number(a));
    const all = Object.keys(fake.lib.scenes).filter(has(["1", ...subs])).sort((a, b) => Number(b) - Number(a));
    expect(groupScenes(fake.lib, "1")).toEqual(own);
    expect(groupScenes(fake.lib, "1", true)).toEqual(all);
    expect(all.length).toBeGreaterThan(own.length);
    expect(groupScenes(fake.lib, "2")).toEqual(Object.keys(fake.lib.scenes).filter(has(["2"])).sort((a, b) => Number(b) - Number(a)));
  });
});

describe("Manage group (a main group's page)", () => {
  it("scope is the main group and its sub-groups", () => {
    expect(groupsInScope(fake.lib, "1").sort()).toEqual(["1", "2", "3", "4"]);
    expect(groupsInScope(fake.lib, "30")).toEqual(["30"]);
  });

  it("New sub-group and Mass-edit inside the scope", async () => {
    await createGroup(ctx, { name: "Piano", parentId: "1" });
    await editGroups(ctx, [{ id: "3", description: "Cover songs" }]);
    expect(fake.byName("Music/Piano").parentId).toBe("1");
    expect(fake.lib.groups["3"].description).toBe("Cover songs");
    expect(fake.log).toHaveLength(2);
  });

  it("Rename a main group: its sub-groups follow", async () => {
    await renameGroup(ctx, "10", "Sport");
    expect(fake.lib.groups["10"].name).toBe("Sport");
    expect(fake.lib.groups["11"].name).toBe("Sport/Live");
    expect(fake.lib.groups["12"].name).toBe("Sport/Running");
    expect(fake.log).toHaveLength(1);
  });
});

describe("Manage sub-group (a sub-group's page)", () => {
  it("Rename keeps the prefix and logs before and after", async () => {
    await renameGroup(ctx, "2", "Concerts");
    expect(fake.lib.groups["2"].name).toBe("Music/Concerts");
    expect(fake.lastLog()).toMatchObject({ action: "renameGroup", groups: [{ id: "2", before: { name: "Music/Live" }, after: { name: "Music/Concerts" } }] });
  });

  it("Rename to a sibling's name clashes, same name in another main group is fine", async () => {
    await expect(renameGroup(ctx, "2", "Podcasts")).rejects.toBeInstanceOf(ClashError);
    await renameGroup(ctx, "4", "Running");
    expect(fake.lib.groups["4"].name).toBe("Music/Running");
  });

  it("Merge (scenes only): B into A, B deleted", async () => {
    await mergeGroups(ctx, { aId: "2", bId: "3" });
    expect(fake.lib.groups["3"]).toBeUndefined();
    expect(fake.sceneGroups("102")).toEqual(["Music/Live"]);
    expect(fake.sceneGroups("122")).toEqual(["Music/Live", "Travel/Covers"]);
  });

  it("Mass-edit scenes: title and studio per row", async () => {
    await editScenes(ctx, [{ id: "100", title: "New title" }, { id: "101", studioId: "s2" }, { id: "102", studioId: null }, { id: "103" }]);
    expect(fake.lib.scenes["100"].title).toBe("New title");
    expect(fake.lib.scenes["101"].studioId).toBe("s2");
    expect(fake.lib.scenes["102"].studioId).toBeNull();
    const log = fake.lastLog();
    expect(log.scenes.map((s: { id: string }) => s.id).sort()).toEqual(["100", "101"]);
    expect(log.scenes.find((s: { id: string }) => s.id === "101")).toMatchObject({ before: { studio: { name: "Studio One" } }, after: { studio: { name: "Studio Two" } } });
  });

  it("Mass-edit scenes: another group per row, the source left empty is offered for deletion", async () => {
    const r = await editScenes(ctx, [{ id: "111", groupIds: ["11"] }, { id: "112", groupIds: fake.lib.scenes["112"].groupIds.map((g) => (g === "12" ? "11" : g)) }]);
    expect(fake.sceneGroups("111")).toEqual(["Sports/Live"]);
    expect(fake.sceneGroups("112")).toEqual(["Cooking", "Sports/Live"]);
    expect(r.emptied).toEqual(["12"]);
  });

  it("Move scenes with some sub-groups on the page: a scene leaves those, not the others", () => {
    fake.lib.scenes["112"].groupIds = ["11", "12", "30"];
    const picks = [{ sceneId: "112", from: "10" }];
    expect(leaving(fake.lib, "50", picks)).toEqual({ "112": ["11", "12"] });
    expect(leaving(fake.lib, null, narrowPicks(fake.lib, picks, "10", ["12"]))).toEqual({ "112": ["12"] });
    expect(leaving(fake.lib, "11", picks)).toEqual({ "112": ["12"] });
  });

  it("Move scenes: other groups stay, the source left empty is offered for deletion", async () => {
    const r = await moveScenes(ctx, { sceneIds: ["111", "112"], fromId: "12", toId: "11" });
    expect(fake.sceneGroups("111")).toEqual(["Sports/Live"]);
    expect(fake.sceneGroups("112")).toEqual(["Cooking", "Sports/Live"]);
    expect(r.emptied).toEqual(["12"]);
    await deleteGroups(ctx, r.emptied);
    expect(fake.lib.groups["12"]).toBeUndefined();
    expect(fake.lastLog().action).toBe("deleteGroups");
  });

  it("Move scenes in a main group: each leaves what it was picked from, a main group with its sub-groups", async () => {
    await moveScenes(ctx, { picks: [{ sceneId: "112", from: "10" }, { sceneId: "101", from: "11" }], toId: "50" });
    expect(fake.sceneGroups("112")).toEqual(["Archive", "Cooking"]);
    expect(fake.sceneGroups("101")).not.toContain("Sports/Live");
    expect(fake.sceneGroups("101")).toContain("Archive");
    expect(fake.lastLog().action).toBe("moveScenes");
  });

  it("No sub-group: a main group's scenes that are in none of its sub-groups", async () => {
    fake.lib.scenes["112"].groupIds = ["10", "12"];
    fake.lib.scenes["190"].groupIds = ["10", "21"];
    const loose = scenesIn(fake.lib, "10", true);
    expect(loose).toContain("190");
    expect(loose).not.toContain("112");
    expect(scenesIn(fake.lib, "10")).toEqual(expect.arrayContaining(["112", "190"]));
  });

  it("Move scenes in a main group: into one of its own sub-groups", async () => {
    await moveScenes(ctx, { picks: [{ sceneId: "112", from: "10" }], toId: "11" });
    expect(fake.sceneGroups("112")).toEqual(["Cooking", "Sports/Live"]);
  });

  it("Move scenes to a new sub-group: created and moved in one save, one log line", async () => {
    const r = await moveScenes(ctx, { sceneIds: ["111"], fromId: "12", newGroup: { name: "Sprint", parentId: "10" } });
    expect(r.value).toBe(fake.byName("Sports/Sprint").id);
    expect(fake.sceneGroups("111")).toEqual(["Sports/Sprint"]);
    expect(fake.log).toHaveLength(1);
    expect(fake.lastLog().action).toBe("moveScenes");
  });

  it("Move scenes to a new sub-group whose name is taken: nothing is written", async () => {
    await expect(moveScenes(ctx, { sceneIds: ["111"], fromId: "12", newGroup: { name: "live", parentId: "10" } })).rejects.toBeInstanceOf(ClashError);
    expect(fake.sceneGroups("111")).toEqual(["Sports/Running"]);
    expect(fake.log).toEqual([]);
  });

  it("Delete: a sub-group's scenes go to its main group, a deleted main group's (and its sub-groups') to no group", async () => {
    await deleteGroups(ctx, ["10", "11", "12", "3"], TO_MAIN);
    expect(["3", "10", "11", "12"].filter((id) => fake.lib.groups[id])).toEqual([]);
    expect(fake.sceneGroups("102")).toEqual(["Music"]);
    expect(fake.sceneGroups("122").sort()).toEqual(["Music", "Travel/Covers"]);
    expect(fake.sceneGroups("111")).toEqual([]);
    expect(fake.sceneGroups("112")).toEqual(["Cooking"]); // its other group stays
    expect(filters()).toEqual(["Music – all=1", "Travel – all=20"]);
  });

  it("Delete: every scene to the picked group, or to none", async () => {
    await deleteGroups(ctx, ["10", "11", "12"], "30");
    expect(fake.sceneGroups("112")).toEqual(["Cooking"]);
    expect(fake.sceneGroups("101").sort()).toEqual(["Cooking", "Music/Live"]);
    await deleteGroups(ctx, ["21"], null);
    expect(fake.sceneGroups("120")).toEqual([]);
  });

  it("Delete: not to a deleted group, and not a main group without its sub-groups. Nothing is written", async () => {
    await expect(deleteGroups(ctx, ["11"], "11")).rejects.toBeInstanceOf(RuleError);
    await expect(deleteGroups(ctx, ["10", "11"], null)).rejects.toBeInstanceOf(RuleError);
    expect(fake.log).toEqual([]);
  });

  it("Delete empty groups refuses a group that has scenes", async () => {
    await expect(deleteGroups(ctx, ["2"])).rejects.toBeInstanceOf(RuleError);
  });
});

describe("Manage group(s) (a scene's page) and the queue", () => {
  it("Done replaces the scene's groups, title and studio", async () => {
    await setSceneGroups(ctx, { sceneId: "101", groupIds: ["21", "30"], title: "Renamed", studioId: "s2" });
    expect(fake.sceneGroups("101")).toEqual(["Cooking", "Travel/Live"]);
    expect(fake.lib.scenes["101"]).toMatchObject({ title: "Renamed", studioId: "s2" });
  });

  it("Removing a scene's last group leaves its group empty and offered", async () => {
    const r = await setSceneGroups(ctx, { sceneId: "140", groupIds: ["30"] });
    expect(r.emptied).toEqual(["40"]);
  });

  it("Queue Save takes the scene out of the queue", async () => {
    await setSceneGroups(ctx, { sceneId: "190", groupIds: ["50"] }, "queueSave");
    expect(ungroupedScenes(fake.lib)).toEqual(["192", "191"]);
    expect(fake.lastLog()).toMatchObject({ action: "queueSave", scenes: [{ id: "190", before: { groups: [] }, after: { groups: [{ id: "50", name: "Archive" }] } }] });
  });

  it("A scene saved with no groups goes back to the queue", async () => {
    await setSceneGroups(ctx, { sceneId: "102", groupIds: [] });
    expect(ungroupedScenes(fake.lib)).toContain("102");
  });

  it("A save that changes nothing writes no log line", async () => {
    await setSceneGroups(ctx, { sceneId: "100", groupIds: ["2"] });
    expect(fake.log).toEqual([]);
  });
});

describe("after every save", () => {
  it("the log line is valid JSON with a time", async () => {
    await renameGroup(ctx, "40", "Home videos");
    expect(fake.lastLog().time).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it("a failing write still logs what was done, with the error", async () => {
    const orig = fake.deleteGroups.bind(fake);
    fake.deleteGroups = async () => {
      throw new Error("stash down");
    };
    await expect(mergeGroups(ctx, { aId: "2", bId: "3" })).rejects.toThrow("stash down");
    const log = fake.lastLog();
    expect(log.error).toBe("stash down");
    expect(log.scenes.map((s: { id: string }) => s.id).sort()).toEqual(["102", "122"]);
    fake.deleteGroups = orig;
  });
});

describe("Second walkthrough", () => {
  it("Queue: skipped scenes go last, in the order they were skipped, unknown or grouped ids are ignored", () => {
    const lib = new FakeClient(library()).lib;
    expect(ungroupedScenes(lib)).toEqual(["192", "191", "190"]);
    expect(ungroupedScenes(lib, ["192"])).toEqual(["191", "190", "192"]);
    expect(ungroupedScenes(lib, ["190", "192", "100", "999"])).toEqual(["191", "190", "192"]);
  });

  it("Clash check while typing: a rename onto a sibling's name, case ignored, swapped names are fine", () => {
    const lib = new FakeClient(library()).lib;
    expect(nameClashes(lib, { "3": "live" })).toEqual([{ forId: "3", withId: "2", name: "live" }]);
    expect(nameClashes(lib, { "3": "Live", "2": "Covers" })).toEqual([]);
    expect(nameClashes(lib, { "11": "Covers" })).toEqual([]); // Covers lives under Music, not Sports
  });

  it("Queue +: a typed name that exists in the main group (case ignored) is that sub-group", () => {
    const lib = new FakeClient(library()).lib;
    expect(findSibling(lib, "1", " LIVE ")?.id).toBe("2");
    expect(findSibling(lib, "30", "live")).toBeNull();
  });

  it("Move scenes: the main group's other sub-groups are listed first", () => {
    const lib = new FakeClient(library()).lib;
    expect(nearby(lib, "2")).toEqual(["3", "4"]); // Covers, Podcasts (Live itself left out)
    expect(nearby(lib, "1")).toEqual(["3", "2", "4"]);
    expect(nearby(lib, "30")).toEqual([]);
  });

  it("Queue chain: one job at a time, in order, a failed save is handed back and the later ones still run", async () => {
    const order: string[] = [];
    const failed: string[] = [];
    let running = 0;
    const jobs = new Jobs({
      create: async () => ({ id: "x", library: library() }),
      save: async (e) => {
        running++;
        expect(running).toBe(1);
        await new Promise((r) => setTimeout(r, 5));
        order.push(e.sceneId);
        running--;
        if (e.sceneId === "2") throw new Error("Stash said no");
      },
      errorText: (e) => (e as Error).message,
      onFailed: (e, err) => failed.push(`${e.sceneId}:${err}`),
    });
    for (const id of ["1", "2", "3"]) jobs.save({ sceneId: id, groupIds: [], title: "", studioId: null });
    expect(jobs.saving).toBe(3);
    expect(jobs.has("2")).toBe(true);
    await jobs.idle();
    expect(order).toEqual(["1", "2", "3"]);
    expect(failed).toEqual(["2:Stash said no"]);
    expect(jobs.saving).toBe(0);
    expect(jobs.busy).toBe(false);
  });

  it("Queue chain: Save and next during + saves the scene with the new group's real id", async () => {
    const saved: string[][] = [];
    const jobs = new Jobs({
      create: async () => {
        await new Promise((r) => setTimeout(r, 10));
        return { id: "777", library: library() };
      },
      save: async (e) => void saved.push(e.groupIds),
      errorText: String,
    });
    const { placeholder, made } = jobs.create("1", "New");
    jobs.save({ sceneId: "190", groupIds: ["2", placeholder], title: "", studioId: null });
    expect((await made as { id: string }).id).toBe("777");
    await jobs.idle();
    expect(saved).toEqual([["2", "777"]]);
  });

  it("Queue chain: a failed + fails only the save that holds it, the scene comes back without it", async () => {
    const saved: string[] = [];
    const failed: { id: string; err: string; picks: string[] }[] = [];
    const jobs = new Jobs({
      create: async () => {
        throw new Error("clash");
      },
      save: async (e) => void saved.push(e.sceneId),
      errorText: (e) => (e as Error).message,
      onFailed: (e, err) => failed.push({ id: e.sceneId, err, picks: jobs.clean(e.groupIds) }),
    });
    const { placeholder, made } = jobs.create("1", "Live");
    jobs.save({ sceneId: "190", groupIds: ["3", placeholder], title: "", studioId: null });
    jobs.save({ sceneId: "191", groupIds: ["3"], title: "", studioId: null });
    expect(await made).toEqual({ error: "clash" });
    await jobs.idle();
    expect(saved).toEqual(["191"]);
    expect(failed).toEqual([{ id: "190", err: 'Could not create "Live": clash', picks: ["3"] }]);
  });
});

describe("Covers setting", () => {
  it("off: no save draws a cover, not even for a new group", async () => {
    const off = { ...ctx, covers: false };
    await createGroup(off, { name: "Nature", parentId: null });
    expect(fake.covers[fake.byName("Nature").id]).toBeUndefined();
  });

  it("on: a save draws covers only for groups it created or changed, other default pictures stay", async () => {
    for (const id of ["30", "40"]) {
      fake.lib.groups[id].hasCover = false;
      delete fake.covers[id];
    }
    await renameGroup(ctx, "40", "Home videos");
    expect(fake.covers["40"]).toMatch(/^data:drawn\/Home videos\//);
    expect(fake.covers["30"]).toBeUndefined();
  });

  it("Draw covers: every group on the default picture gets one, with a step per cover", async () => {
    for (const id of ["30", "40"]) {
      fake.lib.groups[id].hasCover = false;
      delete fake.covers[id];
    }
    const steps: string[] = [];
    await drawAllCovers({ ...ctx, step: (n) => steps.push(n) });
    expect(fake.covers["30"]).toMatch(/^data:drawn\/Cooking\//);
    expect(fake.covers["40"]).toMatch(/^data:drawn\/Family\//);
    expect(steps.filter((n) => n.startsWith("Covers "))).toEqual(expect.arrayContaining(["Covers 1 of 2", "Covers 2 of 2"]));
  });

  it("Re-draw all cover images: keeps covers from elsewhere, or replaces every cover", async () => {
    await createGroup(ctx, { name: "Nature", parentId: null });
    const id = fake.byName("Nature").id;
    fake.covers[id] = "data:old";
    fake.lib.groups[id].coverHash = null; // drawn by a version that kept no hash
    await drawAllCovers(ctx, "drawn");
    expect(fake.covers[id]).toMatch(/^data:drawn\/Nature\//);
    expect(fake.covers["30"]).toBe("data:own/30");
    await drawAllCovers(ctx, "all");
    expect(Object.values(fake.covers).every((c) => c.startsWith("data:drawn/"))).toBe(true);
    expect(Object.values(fake.lib.groups).every((g) => g.coverKey)).toBe(true);
  });
});

describe("Group picker columns", () => {
  it("keeps A–Z order down the columns and evens out their heights", () => {
    const cols = splitColumns([3, 3, 9, 3, 3, 3], 3);
    expect(cols.flat()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cols).toHaveLength(3);
    expect(cols).toEqual([[0, 1], [2], [3, 4, 5]]);
  });
  it("never more columns than tiles, one column holds all", () => {
    expect(splitColumns([2, 2], 4)).toEqual([[0], [1]]);
    expect(splitColumns([2, 2, 2], 1)).toEqual([[0, 1, 2]]);
    expect(splitColumns([], 3)).toEqual([]);
  });
  it("a tile's weight grows with its sub-group names", () => {
    expect(tileWeight([])).toBe(3);
    expect(tileWeight(Array(20).fill("Food"))).toBeGreaterThan(tileWeight(["Food"]));
  });
});

describe("Covers turned on in Stash's plugin settings", () => {
  it("asks until answered, and again after off and on", async () => {
    expect(await coversTurnedOn(fake, {})).toBe(false);
    expect(await coversTurnedOn(fake, { covers: true })).toBe(true);
    expect(await coversTurnedOn(fake, { covers: true })).toBe(true);
    await fake.setCoversSeen(true);
    expect(await coversTurnedOn(fake, { covers: true })).toBe(false);
    expect(await coversTurnedOn(fake, { covers: false })).toBe(false);
    expect(await coversTurnedOn(fake, { covers: true })).toBe(true);
  });
});

describe("Groups page: Main groups filter", () => {
  it("on: saves the filter and makes it the default, a second run changes nothing", async () => {
    expect(await applyMainGroups(fake, true)).toBe(true);
    expect(isOurDefault(fake.groupsDefault)).toBe(true);
    expect(fake.savedGroupFilters.map((f) => f.name)).toEqual([MAIN_GROUPS]);
    expect(await applyMainGroups(fake, true)).toBe(false);
  });

  it("on: a default of the user's own stays, unless they just ticked it", async () => {
    const mine = { ...mainGroupsFilter(), name: "My groups", object_filter: {} };
    fake.groupsDefault = mine;
    await applyMainGroups(fake, true);
    expect(fake.groupsDefault?.name).toBe("My groups");
    await applyMainGroups(fake, true, true);
    expect(isOurDefault(fake.groupsDefault)).toBe(true);
  });

  it("off: removes only the plugin's own default and saved filter", async () => {
    await applyMainGroups(fake, true);
    await applyMainGroups(fake, false);
    expect(fake.groupsDefault).toBeNull();
    expect(fake.savedGroupFilters).toEqual([]);
    fake.groupsDefault = { ...mainGroupsFilter(), name: "My groups" };
    expect(await applyMainGroups(fake, false)).toBe(false);
    expect(fake.groupsDefault?.name).toBe("My groups");
  });

});

describe("The plugin's page: /group-manager", () => {
  const g = (id: string, name: string, parent?: string) => ({ id, name, containing_groups: parent ? [{ group: { id: parent } }] : [] });
  const groups = [g("1", "Music"), g("2", "Music/Live", "1"), g("4", "Music/Piano", "1"), g("3", "Travel"), g("5", "Travel/Beach", "3")];

  it("the address: main groups view, a group, or a group with picked sub-groups, reloads and links keep them", () => {
    expect(parsePage("/group-manager")).toBeNull();
    expect(parsePage("/group-manager/")).toBeNull();
    expect(parsePage("/group-manager/2")).toEqual({ id: "2", subs: [] });
    expect(parsePage("/group-manager/1/2,4")).toEqual({ id: "1", subs: ["2", "4"] });
    expect(parsePage("/group-manager/1/2/x")).toBeNull();
    expect(pageUrl()).toBe("/group-manager");
    expect(pageUrl("1")).toBe("/group-manager/1");
    expect(pageUrl("1", ["2", "4"])).toBe("/group-manager/1/2,4");
  });

  it("a sub-group's id opens its main group with it picked, other groups' sub-groups are dropped", () => {
    expect(resolvePage(groups, { id: "1", subs: [] })).toEqual({ main: "1", subs: [] });
    expect(resolvePage(groups, { id: "2", subs: [] })).toEqual({ main: "1", subs: ["2"] });
    expect(resolvePage(groups, { id: "1", subs: ["2", "4", "5"] })).toEqual({ main: "1", subs: ["2", "4"] });
    expect(resolvePage(groups, { id: "9", subs: [] })).toBeNull();
    expect(resolvePage(groups, { id: "1", subs: [LOOSE] })).toEqual({ main: "1", subs: [], loose: true });
    expect(pageUrl("1", [LOOSE])).toBe("/group-manager/1/none");
    expect(pickSub(["2"], LOOSE, true)).toEqual([LOOSE]);
    expect(pickSub([LOOSE], "2", true)).toEqual(["2"]);
    expect(pickSub([LOOSE], LOOSE, false)).toEqual([]);
  });

  it("chips: a click picks one (again: All), shift adds or removes", () => {
    expect(pickSub([], "2", false)).toEqual(["2"]);
    expect(pickSub(["2"], "2", false)).toEqual([]);
    expect(pickSub(["2"], "4", false)).toEqual(["4"]);
    expect(pickSub(["2"], "4", true)).toEqual(["2", "4"]);
    expect(pickSub(["2", "4"], "2", true)).toEqual(["4"]);
    expect(pickSub(["2", "4"], null, false)).toEqual([]);
  });

  it("chips show the sub-group's own name", () => {
    expect(shortName("Music", "Music/Live")).toBe("Live");
    expect(shortName("Music", "Musicals")).toBe("Musicals");
  });
});

describe("The message after a save", () => {
  it("amounts, and nothing when nothing changed", () => {
    expect(scenesMoved(1, "Travel/Beach")).toBe("1 scene moved to Travel/Beach");
    expect(scenesMoved(3, "Archive")).toBe("3 scenes moved to Archive");
    expect(scenesSaved(0)).toBeNull();
    expect(join(scenesMoved(3, "Archive"), groupsDeleted(1))).toBe("3 scenes moved to Archive, 1 group deleted");
    expect(join(null, groupsDeleted(0))).toBeNull();
  });

  it("a moved group: under a main group, on its own, or merged", async () => {
    const before = structuredClone(fake.lib);
    await moveGroup(ctx, { id: "12", parentId: "50" });
    expect(groupMoved(before, fake.lib, "12")).toBe("Running moved to Archive");
    fake.lib.groups["12"].name += " 2";
    expect(groupMoved(before, fake.lib, "12")).toBe("Running moved to Archive as Running 2");
    fake.lib.groups["12"].name = fake.lib.groups["12"].name.replace(" 2", "");
    await moveGroup(ctx, { id: "12", parentId: null });
    expect(groupMoved(before, fake.lib, "12")).toBe("Running is now a main group");
    expect(groupMoved(before, fake.lib, "12", "21")).toBe("Running merged into Travel/Live");
  });
});

describe("Mark for moving and Move scenes here", () => {
  const live = () => liveMarks(fake.marks, fake.lib.scenes, parentsIn(fake.lib)).map((b) => [b.from, b.sceneIds]);

  it("marking changes no scene and writes no log, the newest batch is first, marked again = in the newest", async () => {
    await markScenes(fake, fake.lib, "12", ["111", "112"]);
    await markScenes(fake, fake.lib, "2", ["100", "101"]);
    await markScenes(fake, fake.lib, "12", ["112"]);
    expect(live()).toEqual([["12", ["112"]], ["2", ["100", "101"]], ["12", ["111"]]]);
    await markScenes(fake, fake.lib, "10", ["111"]); // the main group covers its sub-group
    expect(live()).toEqual([["10", ["111"]], ["12", ["112"]], ["2", ["100", "101"]]]);
    expect(fake.log).toEqual([]);
    expect(fake.sceneGroups("112")).toEqual(["Cooking", "Sports/Running"]);
  });

  it("moving: a scene leaves the group it was marked in, the others stay, only moved ones are unmarked", async () => {
    await markScenes(fake, fake.lib, "12", ["111", "112"]);
    await moveScenesHere(ctx, { toId: "21", picks: [{ sceneId: "112", from: "12" }] });
    expect(fake.sceneGroups("112")).toEqual(["Cooking", "Travel/Live"]);
    expect(live()).toEqual([["12", ["111"]]]);
    expect(fake.lastLog().action).toBe("moveScenesHere");
  });

  it("moving: from a main group a scene leaves its sub-groups too, from its own page all groups", async () => {
    await markScene(fake, "122");
    await moveScenesHere(ctx, { toId: "50", picks: [{ sceneId: "122", from: null }, { sceneId: "101", from: "1" }, { sceneId: "190", from: null }] });
    expect(fake.sceneGroups("122")).toEqual(["Archive"]);
    expect(fake.sceneGroups("101")).toEqual(["Archive", "Sports/Live"]);
    expect(fake.sceneGroups("190")).toEqual(["Archive"]);
    expect(fake.marks).toEqual([]);
  });

  it("a scene picked from two groups leaves both, in one edit", () => {
    expect(hereEdits(fake.lib, "50", [{ sceneId: "101", from: "2" }, { sceneId: "101", from: "11" }, { sceneId: "100", from: "1" }])).toEqual([
      { id: "101", groupIds: ["50"] },
      { id: "100", groupIds: ["50"] },
    ]);
  });

  it("deleted scenes, and scenes that left the group in another way, are no longer marked", async () => {
    await markScenes(fake, fake.lib, "12", ["111", "112"]);
    await markScenes(fake, fake.lib, "3", ["102"]);
    await deleteScene(ctx, fake.lib, "102");
    await setSceneGroups(ctx, { sceneId: "111", groupIds: ["30"] });
    expect(live()).toEqual([["12", ["112"]]]);
  });
});
