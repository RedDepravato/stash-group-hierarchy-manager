// What a save must never do: touch what the user made, or lose something without a trace.
import { beforeEach, describe, expect, it } from "vitest";
import { FakeClient, ctxFor } from "./fake-client";
import { library } from "./library";
import { createGroup, deleteGroups, editGroups, mergeGroups, moveGroup, renameGroup } from "../src/actions/groups";
import { parentOf, resolvePage } from "../src/actions/page";
import { drawAllCovers, isReplaced } from "../src/actions/run";
import { coversDrawn } from "../src/model/messages";
import { deleteScene, moveScenes } from "../src/actions/scenes";
import { applyMainGroups, MAIN_GROUPS, mainGroupsFilter } from "../src/actions/settings";
import { GraphqlClient } from "../src/client/graphql";
import { imageHash } from "../src/model/hash";
import { RuleError } from "../src/model/rules";

let fake: FakeClient;
let ctx: ReturnType<typeof ctxFor>;
beforeEach(() => {
  fake = new FakeClient(library());
  ctx = ctxFor(fake);
});
const names = () => fake.lib.filters.map((f) => f.name).sort();
const lines = () => fake.log.map((l) => JSON.parse(l));

describe("Covers", () => {
  const drawn = async () => {
    await createGroup(ctx, { name: "Nature", parentId: null });
    return fake.byName("Nature").id;
  };

  it("one the user set in Stash over a drawn one stays, at a rename and at Keep covers from elsewhere", async () => {
    const id = await drawn();
    fake.covers[id] = "data:image/png;base64,MINE";
    await renameGroup(ctx, id, "Wild");
    expect(fake.covers[id]).toBe("data:image/png;base64,MINE");
    await editGroups(ctx, [{ id, picture: { icon: "faStar", colour: "#112233" } }]);
    await drawAllCovers(ctx, "drawn");
    expect(fake.covers[id]).toBe("data:image/png;base64,MINE");
    expect(fake.lib.groups[id]).toMatchObject({ coverKey: null, coverHash: null });
  });

  it("one that can't be read stays", async () => {
    const id = await drawn();
    const was = fake.covers[id];
    fake.getCover = async () => null;
    await renameGroup(ctx, id, "Wild");
    expect(fake.covers[id]).toBe(was);
  });

  it("Replace every cover: the user's are in the change log first, the plugin's own aren't", async () => {
    const id = await drawn();
    fake.log = [];
    await drawAllCovers(ctx, "all");
    const kept = lines().filter((l) => l.action === "replaceCover");
    expect(kept.find((l) => l.inputs.id === "30").groups[0].before.cover).toBe("data:own/30");
    expect(kept.some((l) => l.inputs.id === id)).toBe(false);
  });

  it("Replace every cover leaves one of the user's that can't be read, and says so", async () => {
    const id = await drawn();
    const get = fake.getCover.bind(fake);
    fake.getCover = async (x) => (x === "30" ? null : get(x));
    const r = await drawAllCovers(ctx, "all");
    expect(fake.covers["30"]).toBe("data:own/30");
    expect(fake.covers["40"]).toMatch(/^data:drawn/);
    expect(fake.covers[id]).toMatch(/^data:drawn/);
    expect(r.skipped).toBe(1);
    expect(coversDrawn(12, 2)).toBe("12 covers drawn, 2 skipped because they couldn't be read");
    expect(coversDrawn(0, 1)).toBe("1 cover skipped because it couldn't be read");
  });

  it("a new custom image over one that can't be read: saved, and the log says so", async () => {
    fake.getCover = async () => null;
    await editGroups(ctx, [{ id: "30", cover: "data:image/png;base64,NEW" }]);
    expect(fake.covers["30"]).toBe("data:image/png;base64,NEW");
    expect(lines().find((l) => l.action === "replaceCover").groups[0].before.cover).toBeNull();
  });

  it("the user's over a drawn one is seen, and drawn again when they ask, with theirs in the log", async () => {
    const id = await drawn();
    expect(await isReplaced(fake, fake.lib.groups[id])).toBe(false);
    fake.covers[id] = "data:image/png;base64,MINE";
    expect(await isReplaced(fake, fake.lib.groups[id])).toBe(true);
    await editGroups(ctx, [{ id, picture: { icon: "faStar", colour: null }, cover: null }]);
    expect(fake.covers[id]).toMatch(/^data:drawn\/Nature\/faStar/);
    expect(lines().find((l) => l.action === "replaceCover").groups[0].before.cover).toBe("data:image/png;base64,MINE");
  });

  it("the hash is about the image, not its type", () => {
    expect(imageHash("data:image/jpeg;base64,AAAB")).toBe(imageHash("data:image/png;base64,AAAB"));
    expect(imageHash("data:image/jpeg;base64,AAAB")).not.toBe(imageHash("data:image/jpeg;base64,AAAC"));
  });
});

describe("Filters", () => {
  it("one of the user's own that ends in – all stays, and its name isn't taken", async () => {
    fake.lib.filters.push({ id: "u1", name: "Favourites – all", groupId: null, own: false }, { id: "u2", name: "Cooking – all", groupId: null, own: false });
    await createGroup(ctx, { name: "Baking", parentId: "30" });
    expect(fake.lib.filters.filter((f) => f.id.startsWith("u"))).toEqual([expect.objectContaining({ name: "Favourites – all", groupId: null }), expect.objectContaining({ name: "Cooking – all", groupId: null })]);
    expect(names()).toHaveLength(5);
    expect(fake.lib.filterIds).toEqual(["f1", "f2", "f3"]);
  });

  it("a save that fails halfway: the filters it made are still the plugin's", async () => {
    fake.lib.filters = [];
    fake.lib.filterIds = [];
    const save = fake.saveFilter.bind(fake);
    let n = 0;
    fake.saveFilter = async (f) => {
      if (++n === 2) throw new Error("offline");
      return save(f);
    };
    await expect(createGroup(ctx, { name: "Nature", parentId: null })).rejects.toThrow("offline");
    await renameGroup(ctx, "1", "Songs");
    expect(names()).toEqual(["Songs – all", "Sports – all", "Travel – all"]);
    expect(fake.lib.filters.every((f) => f.own)).toBe(true);
  });

  it("two main groups swap names: so do their filters", async () => {
    await editGroups(ctx, [{ id: "1", name: "Sports" }, { id: "10", name: "Music" }]);
    expect(fake.lib.filters.map((f) => `${f.name}=${f.groupId}`).sort()).toEqual(["Music – all=10", "Sports – all=1", "Travel – all=20"]);
  });

  it("which ones are the plugin's: by its list, before there is one only an exact match, and never one that was changed", async () => {
    const f = (id: string, name: string, more = {}, sort = "studio") => ({
      id, name, find_filter: { q: "", sort }, object_filter: { groups: { modifier: "INCLUDES", value: { depth: -1, excluded: null, items: [{ id: "1", label: "Music" }] } }, ...more },
    });
    const all = [f("1", "Music – all"), f("2", "Mine – all"), f("3", "Music – all", { tags: {} }), { ...f("4", "X – all"), object_filter: null }];
    const own = async (ui: object) => {
      const c = new GraphqlClient(async () => ({ findGroups: { groups: [] }, findScenes: { scenes: [] }, findStudios: { studios: [] }, findSavedFilters: all, configuration: { ui } }));
      return (await c.loadLibrary()).filters.filter((x) => x.own).map((x) => x.id);
    };
    expect(await own({})).toEqual(["1"]);
    expect(await own({ groupManagerFilters: '["2","3","4"]' })).toEqual(["2"]);
  });

  it("the Groups page: the user's own Main groups filter stays, on and off, and their default comes back", async () => {
    const mine = { ...mainGroupsFilter(), object_filter: { tags: {} } };
    fake.savedGroupFilters = [{ ...mine, id: "u1" }];
    fake.groupsDefault = { ...mine, name: "" };
    await applyMainGroups(fake, false);
    await applyMainGroups(fake, true, true);
    expect(fake.groupsDefault?.name).toBe(MAIN_GROUPS);
    await applyMainGroups(fake, false);
    expect(fake.savedGroupFilters.map((f) => f.id)).toEqual(["u1"]);
    expect(fake.groupsDefault).toEqual({ ...mine, name: "" });
  });
});

describe("Groups in several main groups, and a third level", () => {
  const both = () => {
    fake.lib.groups["4"].parents.push({ id: "20", description: "note" });
    fake.lib.groups["20"].subIds.push("4");
  };

  it("a move leaves only the main group it is shown under, and the log has them all", async () => {
    both();
    const r = await moveGroup(ctx, { id: "4", parentId: "10" });
    expect(fake.lib.groups["4"]).toMatchObject({ name: "Sports/Podcasts", parentId: "10", parents: [{ id: "10" }, { id: "20", description: "note" }] });
    expect(r.log.groups.find((g) => g.id === "4")!.before!.parents).toEqual([{ id: "1", name: "Music", description: "" }, { id: "20", name: "Travel", description: "note" }]);
    await moveGroup(ctx, { id: "4", parentId: null });
    expect(fake.lib.groups["4"].parents).toEqual([]);
  });

  it("a merge of the other main group puts it in the new one, and its name stays", async () => {
    both();
    await mergeGroups(ctx, { aId: "10", bId: "20" });
    expect(fake.lib.groups["4"]).toMatchObject({ name: "Music/Podcasts", parentId: "1", parents: [{ id: "1" }, { id: "10" }] });
  });

  it("a merge keeps the texts of its links", async () => {
    both();
    fake.lib.groups["4"].parents[0].description = "shown";
    await mergeGroups(ctx, { aId: "10", bId: "20" });
    expect(fake.lib.groups["4"].parents).toEqual([{ id: "1", description: "shown" }, { id: "10", description: "note" }]);
    await mergeGroups(ctx, { aId: "1", bId: "10" });
    expect(fake.lib.groups["4"].parents).toEqual([{ id: "1", description: "shown" }]);
  });

  it("a main group's text goes to Stash only when there is one", async () => {
    const sent: unknown[] = [];
    const c = new GraphqlClient(async (_q, v) => sent.push(v));
    await c.updateGroup("4", { parentId: "1", parentText: "shown", others: [{ id: "2", description: "note" }] });
    expect(sent).toEqual([{ i: { id: "4", containing_groups: [{ group_id: "1", description: "shown" }, { group_id: "2", description: "note" }] } }]);
  });

  it("it is shown under the main group in its name, whatever order Stash gives", () => {
    const g = (id: string, name: string, ...parents: string[]) => ({ id, name, containing_groups: parents.map((p) => ({ group: { id: p, name: p } })) });
    const s = g("s", "B/S", "A", "B");
    expect(parentOf(s)).toBe("B");
    expect(resolvePage([g("A", "A"), g("B", "B"), s], { id: "s", subs: [] })).toEqual({ main: "B", subs: ["s"] });
  });

  it("a merge that would delete a sub-group with groups below it changes nothing", async () => {
    await fake.createGroup({ name: "Third", parentId: "11" });
    await expect(mergeGroups(ctx, { aId: "1", bId: "10" })).rejects.toBeInstanceOf(RuleError);
    expect(fake.lib.groups["10"]).toBeDefined();
    expect(fake.log).toEqual([]);
  });
});

describe("Change log", () => {
  it("a deleted group is logged with everything Stash has of it", async () => {
    await deleteGroups(ctx, ["50"]);
    expect(fake.lastLog().groups[0].before).toMatchObject({ cover: "data:own/50", details: { director: "Director 50" } });
  });

  it("scene numbers: logged, and kept in a move and a merge into one new group", async () => {
    fake.lib.scenes["111"].indexes = { "12": 7 };
    await moveScenes(ctx, { sceneIds: ["111"], fromId: "12", toId: "4" });
    expect(fake.lib.scenes["111"].indexes).toEqual({ "4": 7 });
    expect(fake.lastLog().scenes[0].before.groups).toEqual([{ id: "12", name: "Sports/Running", index: 7 }]);
    await mergeGroups(ctx, { aId: "3", bId: "4" });
    expect(fake.lib.scenes["111"].indexes).toEqual({ "3": 7 });
  });

  it("a deleted scene: the path of every file", async () => {
    await deleteScene(ctx, fake.lib, "112");
    expect(fake.lastLog().inputs.files).toEqual(["/videos/scene-112.mp4"]);
  });

  it("covers that fail after a save: the save is logged, with the error", async () => {
    ctx.drawCover = async () => {
      throw new Error("no canvas");
    };
    await expect(createGroup(ctx, { name: "Nature", parentId: null })).rejects.toThrow("no canvas");
    expect(fake.lastLog()).toMatchObject({ error: "no canvas", groups: [{ before: null }] });
  });
});

describe("Without python3", () => {
  it("a save works and says it isn't logged", async () => {
    fake.logs = false;
    const told: boolean[] = [];
    await renameGroup({ ...ctx, unlogged: (failed) => told.push(failed) }, "40", "Home videos");
    expect(fake.lib.groups["40"].name).toBe("Home videos");
    expect(told).toEqual([false]);
  });

  it("a log that fails after the save is no failed save", async () => {
    const told: boolean[] = [];
    fake.appendLog = async () => {
      throw new Error("disk full");
    };
    await renameGroup({ ...ctx, unlogged: (failed) => told.push(failed) }, "40", "Home videos");
    expect(told).toEqual([true]);
  });
});
