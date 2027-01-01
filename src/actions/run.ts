// Every save goes through runAction: the action's own writes, then the "– all" filters, the covers,
// and one change-log line with the before and after of everything it touched.
import type { Ctx, StashClient } from "../client/types";
import type { Group, Library, SavedFilter, Scene } from "../model/types";
import { isEmpty } from "../model/rules";
import { fullName, mains, shortName, subsOf } from "../model/names";
import { imageHash } from "../model/hash";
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
interface SceneRef extends Ref {
  /** the scene's number in the group */
  index?: number;
}
interface GroupSnap {
  name: string;
  description: string;
  parent: Ref | null;
  /** only with more than one, or with a text */
  parents?: (Ref & { description: string })[];
  picture: Group["picture"];
  cover?: string | null; // only for deleted groups and replaced covers: the cover as a data URL
  details?: Record<string, unknown>; // only for deleted groups: everything else Stash keeps
}
interface SceneSnap {
  title: string;
  studio: Ref | null;
  groups: SceneRef[];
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
  const deleted: Deleted = {};
  const c = ctx.client;
  const logs = await c.logWorks();
  /** read once per save: what is kept in the log is what was compared */
  const covers = new Map<string, string | null>();
  const getCover = async (id: string) => {
    if (!covers.has(id)) covers.set(id, await c.getCover(id));
    return covers.get(id)!;
  };
  /** a cover that isn't the plugin's is logged before something replaces it (null: it couldn't be read) */
  const keepCover = async (id: string) => {
    const g = before.groups[id];
    if (!logs || !g?.hasCover || (g.coverKey && g.coverKey !== CUSTOM_COVER && !g.coverHash)) return;
    const cover = await getCover(id);
    if (cover && imageHash(cover) === g.coverHash) return;
    const snap = groupSnap(before, g);
    await c.appendLog(JSON.stringify({ ...emptyLog("replaceCover", { id }), groups: [{ id, before: { ...snap, cover }, after: snap }] }));
  };
  const rec: StashClient = {
    loadLibrary: () => c.loadLibrary(),
    createGroup: (g) => c.createGroup(g),
    updateGroup: (id, g) => c.updateGroup(id, g),
    deleteGroups: async (ids) => {
      if (logs && ids.length) {
        const details = await c.groupDetails(ids);
        for (const id of ids) deleted[id] = { cover: await c.getCover(id), details: details[id] };
      }
      await c.deleteGroups(ids);
    },
    updateScenes: (e) => c.updateScenes(e),
    deleteScene: (id) => c.deleteScene(id),
    getCover,
    sceneFiles: (id) => c.sceneFiles(id),
    groupDetails: (ids) => c.groupDetails(ids),
    setCover: async (id, url) => {
      await keepCover(id);
      await c.setCover(id, url);
      covers.delete(id);
    },
    saveFilter: (f) => c.saveFilter(f),
    setFilterIds: (ids) => c.setFilterIds(ids),
    deleteFilter: (id) => c.deleteFilter(id),
    appendLog: (l) => c.appendLog(l),
    logWorks: () => c.logWorks(),
    getSettings: () => c.getSettings(),
    saveSettings: (s) => c.saveSettings(s),
    getGroupsDefault: () => c.getGroupsDefault(),
    setGroupsDefault: (f) => c.setGroupsDefault(f),
    groupFilters: () => c.groupFilters(),
    saveGroupFilter: (f, id) => c.saveGroupFilter(f, id),
    getMainFilter: () => c.getMainFilter(),
    setMainFilter: (m) => c.setMainFilter(m),
    getIcons: () => c.getIcons(),
    setIcons: (l) => c.setIcons(l),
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
    try {
      step("Filters", 1, 4);
      await syncFilters(rec, lib);
      if (ctx.covers) {
        step("Covers", 2, 4);
        await drawCovers(inner, lib, touched(before, lib));
      }
    } catch (e) {
      error = e; // the change itself is done: it's logged, with the error
    }
    lib = await ctx.client.loadLibrary();
  }
  step("Change log", 3, 4);
  const log = diff(before, lib, deleted);
  log.action = action;
  log.inputs = inputs;
  if (error) log.error = error instanceof Error ? error.message : String(error);
  // what is saved stays saved, so a log that fails is no failed save
  const logged = logs && (await c.appendLog(JSON.stringify(log)).then(() => true, () => false));
  if (!logged) ctx.unlogged?.(logs);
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

/** One "<Main> – all" filter per main group with sub-groups (its scenes plus all its sub-groups'). Only the plugin's own
 *  filters are changed or deleted: a name that one of the user's has is left to it. */
export async function syncFilters(client: StashClient, lib: Library): Promise<void> {
  const users = new Set(lib.filters.filter((f) => !f.own).map((f) => f.name));
  const want = new Map(mains(lib).filter((g) => g.subIds.length && !users.has(g.name + FILTER_SUFFIX)).map((g) => [g.id, g.name + FILTER_SUFFIX]));
  const rename: SavedFilter[] = [];
  const have = new Set<string>();
  const names = new Set(want.values());
  const ids = new Set(lib.filters.filter((f) => f.own).map((f) => f.id));
  let written = lib.filterIds;
  const write = () => client.setFilterIds((written = [...ids]));
  // first what goes, also one whose name another group gets now: Stash has each name once
  for (const f of lib.filters.filter((x) => x.own)) {
    const name = f.groupId && !have.has(f.groupId) ? want.get(f.groupId) : undefined;
    if (name && (f.name === name || !names.has(f.name))) {
      have.add(f.groupId!);
      if (f.name !== name) rename.push(f);
    } else {
      await client.deleteFilter(f.id);
      ids.delete(f.id);
    }
  }
  for (const f of rename) await client.saveFilter({ id: f.id, name: want.get(f.groupId!)!, groupId: f.groupId! });
  for (const [groupId, name] of want)
    if (!have.has(groupId)) {
      ids.add(await client.saveFilter({ name, groupId }));
      await write(); // at once: one that isn't written down counts as the user's
    }
  if (!written || [...ids].sort().join() !== [...written].sort().join()) await write();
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
 *  `redraw`: also every cover the plugin drew ("drawn"), or every cover but the custom ones ("all"). A cover the plugin drew and
 *  the user replaced in Stash is theirs: it stays, and from then on it counts as one from elsewhere. Returns how many it drew.
 *  `skipped`: "all" leaves a cover that may be the user's and can't be read. */
export async function drawCovers(ctx: Ctx, lib: Library, only?: Set<string>, progress = false, redraw?: Redraw, skipped?: (id: string) => void): Promise<number> {
  const todo = Object.values(lib.groups).filter((g) => {
    if (g.coverKey === CUSTOM_COVER && g.hasCover) return false;
    const stale = g.coverKey !== null && g.coverKey !== coverKey(lib, g);
    return redraw === "all" || (redraw === "drawn" && g.coverKey !== null) || stale || (!g.hasCover && (!only || only.has(g.id)));
  });
  let n = 0;
  let i = 0;
  for (const g of todo) {
    if (progress) ctx.step?.(`Covers ${i + 1} of ${todo.length}`, i, todo.length);
    i++;
    if (redraw !== "all" && g.hasCover && g.coverHash) {
      const now = await ctx.client.getCover(g.id);
      if (!now) continue; // it can't be read, so it may be the user's
      if (imageHash(now) !== g.coverHash) {
        await ctx.client.updateGroup(g.id, { coverKey: null, coverHash: null });
        continue;
      }
    }
    if (redraw === "all" && g.hasCover && (!g.coverKey || g.coverHash) && !(await ctx.client.getCover(g.id))) {
      skipped?.(g.id);
      continue;
    }
    const url = await ctx.drawCover({ name: shortName(lib, g), picture: pictureOf(lib, g) });
    await ctx.client.setCover(g.id, url);
    await ctx.client.updateGroup(g.id, { coverKey: coverKey(lib, g), coverHash: imageHash(url) });
    n++;
  }
  return n;
}

/** A cover the plugin drew that the user has replaced in Stash since. */
export async function isReplaced(client: Pick<StashClient, "getCover">, g: Group): Promise<boolean> {
  if (!g.hasCover || !g.coverHash) return false;
  const now = await client.getCover(g.id);
  return !!now && imageHash(now) !== g.coverHash;
}

export type Redraw = "drawn" | "all";

/** Settings: a cover for every group still on Stash's default picture. The Re-draw all cover images button also redraws. */
export async function drawAllCovers(ctx: Ctx, redraw?: Redraw): Promise<SaveResult & { value: number; skipped: number }> {
  let skipped = 0;
  const r = await runAction(ctx, "drawCovers", redraw ? { redraw } : null, async (lib, c) => {
    // main groups without a picture first get colours spread apart (a name hash alone gives near-twins)
    const spread = spreadPictures(lib);
    const groups = { ...lib.groups };
    for (const [id, picture] of Object.entries(spread)) {
      await c.client.updateGroup(id, { picture });
      groups[id] = { ...groups[id], picture };
    }
    return drawCovers({ ...ctx, client: c.client }, { ...lib, groups }, undefined, true, redraw, () => skipped++);
  });
  return { ...r, skipped };
}

const ref = (lib: Library, id: string | null): Ref | null => (id && lib.groups[id] ? { id, name: lib.groups[id].name } : null);

function groupSnap(lib: Library, g: Group): GroupSnap {
  const parents = g.parents.length > 1 || g.parents.some((p) => p.description) ? { parents: g.parents.map((p) => ({ id: p.id, name: lib.groups[p.id]?.name ?? "?", description: p.description })) } : {};
  return { name: g.name, description: g.description, parent: ref(lib, g.parentId), ...parents, picture: g.picture && { ...g.picture, icon: g.picture.icon && iconLabel(g.picture.icon) } };
}

function sceneSnap(lib: Library, s: Scene): SceneSnap {
  const st = s.studioId ? lib.studios[s.studioId] : null;
  return {
    title: s.title,
    studio: st ? { id: st.id, name: st.name } : null,
    groups: s.groupIds.map((id) => ({ id, name: lib.groups[id]?.name ?? "?", ...(s.indexes?.[id] !== undefined ? { index: s.indexes[id] } : {}) })),
  };
}

/** group -> what is gone with it */
type Deleted = Record<string, { cover: string | null; details?: Record<string, unknown> }>;

export function diff(before: Library, after: Library, deleted: Deleted = {}): LogEntry {
  const log = emptyLog("", null);
  const ids = new Set([...Object.keys(before.groups), ...Object.keys(after.groups)]);
  for (const id of ids) {
    const b = before.groups[id] ? groupSnap(before, before.groups[id]) : null;
    const a = after.groups[id] ? groupSnap(after, after.groups[id]) : null;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if (b && !a) Object.assign(b, deleted[id] ?? { cover: null });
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
