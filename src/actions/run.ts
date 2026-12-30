// Every save goes through runAction: the action's own writes, then the "– all" filters, the covers,
// and one change-log line with the before and after of everything it touched.
import type { Ctx, StashClient } from "../client/types";
import type { Group, Library, Scene } from "../model/types";
import { isEmpty } from "../model/rules";
import { fullName, mains, shortName, subsOf } from "../model/names";
import { coverKey, CUSTOM_COVER, iconLabel, pictureOf, spreadPictures } from "./picture";

export const FILTER_SUFFIX = " – all";

export interface LogEntry {
  time: string;
  action: string;
  inputs: unknown;
  error?: string;
  groups: { id: string; before: GroupSnap | null; after: GroupSnap | null }[];
  scenes: { id: string; before: SceneSnap; after: SceneSnap }[];
  filters: { name: string; before: { id: string; groupId: string | null } | null; after: { groupId: string } | null }[];
}

interface Ref {
  id: string;
  name: string;
}
interface GroupSnap {
  name: string;
  description: string;
  parent: Ref | null;
  picture: Group["picture"];
  cover?: string | null; // only for deleted groups: their cover as a data URL
}
interface SceneSnap {
  title: string;
  studio: Ref | null;
  groups: Ref[];
}

export interface SaveResult {
  /** groups this save left with no scenes and no sub-groups */
  emptied: string[];
  log: LogEntry;
  /** for the caller: the library after the save */
  library: Library;
  created?: string;
}

export type Action<T> = (lib: Library, ctx: Ctx) => Promise<T>;

export async function runAction<T>(ctx: Ctx, action: string, inputs: unknown, fn: Action<T>): Promise<SaveResult & { value: T }> {
  const step = ctx.step ?? (() => {});
  step("Saving", 0, 4);
  const before = await ctx.client.loadLibrary();
  const deletedCovers: Record<string, string | null> = {};
  const c = ctx.client;
  const rec: StashClient = {
    loadLibrary: () => c.loadLibrary(),
    createGroup: (g) => c.createGroup(g),
    updateGroup: (id, g) => c.updateGroup(id, g),
    deleteGroups: async (ids) => {
      for (const id of ids) deletedCovers[id] = await c.getCover(id);
      await c.deleteGroups(ids);
    },
    updateScenes: (e) => c.updateScenes(e),
    deleteScene: (id) => c.deleteScene(id),
    getCover: (id) => c.getCover(id),
    setCover: (id, url) => c.setCover(id, url),
    saveFilter: (f) => c.saveFilter(f),
    deleteFilter: (id) => c.deleteFilter(id),
    appendLog: (l) => c.appendLog(l),
    getSettings: () => c.getSettings(),
    saveSettings: (s) => c.saveSettings(s),
    getGroupsDefault: () => c.getGroupsDefault(),
    setGroupsDefault: (f) => c.setGroupsDefault(f),
    groupFilters: () => c.groupFilters(),
    saveGroupFilter: (f, id) => c.saveGroupFilter(f, id),
    getCoversSeen: () => c.getCoversSeen(),
    setCoversSeen: (s) => c.setCoversSeen(s),
    getMarks: () => c.getMarks(),
    setMarks: (b) => c.setMarks(b),
  };
  const inner: Ctx = { ...ctx, client: rec };

  let value: T | undefined;
  let error: unknown = null;
  try {
    value = await fn(before, inner);
  } catch (e) {
    error = e;
  }
  let lib = await ctx.client.loadLibrary();
  if (sameLibrary(before, lib)) {
    if (error) throw error;
    return { emptied: [], log: emptyLog(action, inputs), library: lib, value: value as T };
  }
  if (!error) {
    step("Filters", 1, 4);
    await syncFilters(ctx.client, lib);
    if (ctx.covers) {
      step("Covers", 2, 4);
      await drawCovers(ctx, lib, touched(before, lib));
    }
    lib = await ctx.client.loadLibrary();
  }
  step("Change log", 3, 4);
  const log = diff(before, lib, deletedCovers);
  log.action = action;
  log.inputs = inputs;
  if (error) log.error = error instanceof Error ? error.message : String(error);
  await ctx.client.appendLog(JSON.stringify(log));
  if (error) throw error;
  const emptied = Object.keys(lib.groups).filter((id) => before.groups[id] && isEmpty(lib, id) && !isEmpty(before, id));
  step("Done", 4, 4);
  return { emptied, log, library: lib, value: value as T };
}

function emptyLog(action: string, inputs: unknown): LogEntry {
  return { time: new Date().toISOString(), action, inputs, groups: [], scenes: [], filters: [] };
}

function sameLibrary(a: Library, b: Library): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** One "<Main> – all" filter per main group with sub-groups (its scenes plus all its sub-groups'). */
export async function syncFilters(client: StashClient, lib: Library): Promise<void> {
  const want = mains(lib).filter((g) => g.subIds.length);
  for (const g of want) {
    const name = g.name + FILTER_SUFFIX;
    const cur = lib.filters.find((f) => f.groupId === g.id) ?? lib.filters.find((f) => f.name === name);
    if (cur && cur.name === name && cur.groupId === g.id) continue;
    await client.saveFilter({ id: cur?.id, name, groupId: g.id });
  }
  const keep = new Set(want.map((g) => g.id));
  const taken = new Set(want.map((g) => g.name + FILTER_SUFFIX));
  for (const f of lib.filters) {
    if (f.groupId && keep.has(f.groupId)) continue;
    if (!f.groupId && taken.has(f.name)) continue;
    await client.deleteFilter(f.id);
  }
}

/** Groups a save created or changed (name, description, parent, picture). */
export function touched(before: Library, after: Library): Set<string> {
  const out = new Set<string>();
  for (const g of Object.values(after.groups)) {
    const b = before.groups[g.id];
    if (!b || JSON.stringify(groupSnap(before, b)) !== JSON.stringify(groupSnap(after, g))) out.add(g.id);
  }
  return out;
}

/** Covers for groups on Stash's default picture (only those in `only`, when given), and redraws of covers the
 *  plugin drew whose name or picture changed. `progress`: one step per cover (Draw covers).
 *  `redraw`: also every cover the plugin drew ("drawn"), or every cover but the custom ones ("all"). Returns how many it drew. */
export async function drawCovers(ctx: Ctx, lib: Library, only?: Set<string>, progress = false, redraw?: Redraw): Promise<number> {
  const todo = Object.values(lib.groups).filter((g) => {
    if (g.coverKey === CUSTOM_COVER && g.hasCover) return false;
    const stale = g.coverKey !== null && g.coverKey !== coverKey(lib, g);
    return redraw === "all" || (redraw === "drawn" && g.coverKey !== null) || stale || (!g.hasCover && (!only || only.has(g.id)));
  });
  let n = 0;
  for (const g of todo) {
    if (progress) ctx.step?.(`Covers ${n + 1} of ${todo.length}`, n, todo.length);
    const url = await ctx.drawCover({ name: shortName(lib, g), picture: pictureOf(lib, g) });
    await ctx.client.setCover(g.id, url);
    await ctx.client.updateGroup(g.id, { coverKey: coverKey(lib, g) });
    n++;
  }
  return n;
}

export type Redraw = "drawn" | "all";

/** Settings: a cover for every group still on Stash's default picture. The Re-draw all cover images button also redraws. */
export function drawAllCovers(ctx: Ctx, redraw?: Redraw): Promise<SaveResult & { value: number }> {
  return runAction(ctx, "drawCovers", redraw ? { redraw } : null, async (lib, c) => {
    // main groups without a picture first get colours spread apart (a name hash alone gives near-twins)
    const spread = spreadPictures(lib);
    const groups = { ...lib.groups };
    for (const [id, picture] of Object.entries(spread)) {
      await c.client.updateGroup(id, { picture });
      groups[id] = { ...groups[id], picture };
    }
    return drawCovers({ ...ctx, client: c.client }, { ...lib, groups }, undefined, true, redraw);
  });
}

const ref = (lib: Library, id: string | null): Ref | null => (id && lib.groups[id] ? { id, name: lib.groups[id].name } : null);

function groupSnap(lib: Library, g: Group): GroupSnap {
  return { name: g.name, description: g.description, parent: ref(lib, g.parentId), picture: g.picture && { ...g.picture, icon: g.picture.icon && iconLabel(g.picture.icon) } };
}

function sceneSnap(lib: Library, s: Scene): SceneSnap {
  const st = s.studioId ? lib.studios[s.studioId] : null;
  return {
    title: s.title,
    studio: st ? { id: st.id, name: st.name } : null,
    groups: s.groupIds.map((id) => ({ id, name: lib.groups[id]?.name ?? "?" })),
  };
}

export function diff(before: Library, after: Library, deletedCovers: Record<string, string | null> = {}): LogEntry {
  const log = emptyLog("", null);
  const ids = new Set([...Object.keys(before.groups), ...Object.keys(after.groups)]);
  for (const id of ids) {
    const b = before.groups[id] ? groupSnap(before, before.groups[id]) : null;
    const a = after.groups[id] ? groupSnap(after, after.groups[id]) : null;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if (b && !a) b.cover = deletedCovers[id] ?? null;
    log.groups.push({ id, before: b, after: a });
  }
  for (const id of Object.keys(after.scenes)) {
    const sb = before.scenes[id];
    if (!sb) continue;
    const b = sceneSnap(before, sb);
    const a = sceneSnap(after, after.scenes[id]);
    if (JSON.stringify(a) !== JSON.stringify(b)) log.scenes.push({ id, before: b, after: a });
  }
  const names = new Set([...before.filters.map((f) => f.name), ...after.filters.map((f) => f.name)]);
  for (const name of names) {
    const b = before.filters.find((f) => f.name === name) ?? null;
    const a = after.filters.find((f) => f.name === name) ?? null;
    if (JSON.stringify(b && { g: b.groupId }) === JSON.stringify(a && { g: a.groupId })) continue;
    log.filters.push({ name, before: b && { id: b.id, groupId: b.groupId }, after: a && a.groupId ? { groupId: a.groupId } : null });
  }
  return log;
}

/** Names a whole tree would get: a main group's name plus "Main/Sub" for each sub-group. */
export function renamesFor(lib: Library, id: string, newShort: string, newParentId: string | null): Record<string, string> {
  const g = lib.groups[id];
  const parentName = newParentId ? lib.groups[newParentId].name : null;
  const name = fullName(parentName, newShort);
  const out: Record<string, string> = {};
  if (name !== g.name) out[id] = name;
  if (!newParentId) {
    for (const s of subsOf(lib, id)) {
      const n = fullName(name, shortName(lib, s));
      if (n !== s.name) out[s.id] = n;
    }
  }
  return out;
}
