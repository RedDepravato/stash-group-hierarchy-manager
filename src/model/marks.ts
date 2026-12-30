// Scenes marked for moving: batches of scenes marked together, and what a move of picked scenes does.
import type { Library } from "./types";
import { sceneLabel } from "./names";

export interface Batch {
  id: string;
  /** the group they were marked in (a main group: its sub-groups too), null = on the scene's own page */
  from: string | null;
  sceneIds: string[];
}

/** A scene picked for moving, and what it leaves: `from` as in Batch. */
export interface Pick {
  sceneId: string;
  from: string | null;
}

/** group -> its main group */
type Parents = (id: string) => string | null | undefined;

const within = (id: string, from: string | null, parent: Parents) => from === null || id === from || parent(id) === from;

/** Batches without the scenes that are deleted, or no longer in the group they were marked in. Empty batches go. */
export function liveMarks(batches: Batch[], scenes: Record<string, { groupIds: string[] }>, parent: Parents): Batch[] {
  return batches
    .map((b) => ({ ...b, sceneIds: b.sceneIds.filter((id) => scenes[id] && (b.from === null || scenes[id].groupIds.some((g) => within(g, b.from, parent)))) }))
    .filter((b) => b.sceneIds.length);
}

export const parentsIn = (lib: Library): Parents => (id) => lib.groups[id]?.parentId;

/** The new batch first. The same scenes leave older batches that take them out of the same groups (or fewer). */
export function addMarks(batches: Batch[], batch: Batch, parent: Parents): Batch[] {
  const again = (b: Batch) => batch.from === null || (b.from !== null && within(b.from, batch.from, parent));
  return [batch, ...batches.map((b) => (again(b) ? { ...b, sceneIds: b.sceneIds.filter((id) => !batch.sceneIds.includes(id)) } : b)).filter((b) => b.sceneIds.length)];
}

export function removeMarks(batches: Batch[], batchId: string, sceneIds: string[]): Batch[] {
  return batches.map((b) => (b.id === batchId ? { ...b, sceneIds: b.sceneIds.filter((id) => !sceneIds.includes(id)) } : b)).filter((b) => b.sceneIds.length);
}

/** After a move: the marks that were picked are done, and so is a moved scene's mark from its own page. */
export function movedMarks(batches: Batch[], picks: Pick[]): Batch[] {
  const done = (b: Batch, id: string) => picks.some((p) => p.sceneId === id && (b.from === null || p.from === b.from));
  return batches.map((b) => ({ ...b, sceneIds: b.sceneIds.filter((id) => !done(b, id)) })).filter((b) => b.sceneIds.length);
}

export interface HerePlan {
  edits: { id: string; groupIds: string[] }[];
  /** the groups scenes leave (null: they were in none), with those scenes */
  sources: { groupId: string | null; sceneIds: string[] }[];
}

/** Picked scenes into one group: each leaves the groups it was picked from, the others stay. */
export function herePlan(lib: Library, toId: string, picks: Pick[]): HerePlan {
  const parent = parentsIn(lib);
  const leaves = new Map<string, Set<string>>();
  for (const p of picks) {
    const s = lib.scenes[p.sceneId];
    if (!s) continue;
    const set = leaves.get(s.id) ?? new Set<string>();
    for (const g of s.groupIds) if (g !== toId && within(g, p.from, parent)) set.add(g);
    leaves.set(s.id, set);
  }
  const edits: HerePlan["edits"] = [];
  const by = new Map<string | null, string[]>();
  for (const [id, gone] of leaves) {
    const kept = lib.scenes[id].groupIds.filter((g) => !gone.has(g));
    edits.push({ id, groupIds: kept.includes(toId) ? kept : [...kept, toId] });
    for (const g of gone.size ? gone : [null]) by.set(g, [...(by.get(g) ?? []), id]);
  }
  const name = (id: string | null) => (id ? lib.groups[id].name : "");
  const sources = [...by].map(([groupId, ids]) => ({ groupId, sceneIds: sortScenes(lib, ids) })).sort((a, b) => name(a.groupId).localeCompare(name(b.groupId)));
  return { edits, sources };
}

export const sortScenes = (lib: Library, ids: string[]): string[] => [...ids].sort((a, b) => sceneLabel(lib.scenes[a]).localeCompare(sceneLabel(lib.scenes[b])));
