// Scenes marked for moving: batches of scenes marked together, and what a move of picked scenes does.
import type { Library } from "./types";
import { compare, sceneLabel } from "./names";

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

/** Picked scenes into one group: each leaves the groups it was picked from, the others stay. */
export function hereEdits(lib: Library, toId: string, picks: Pick[]): { id: string; groupIds: string[] }[] {
  const parent = parentsIn(lib);
  return [...new Set(picks.map((p) => p.sceneId))]
    .filter((id) => lib.scenes[id])
    .map((id) => {
      const from = picks.filter((p) => p.sceneId === id).map((p) => p.from);
      const kept = lib.scenes[id].groupIds.filter((g) => g === toId || !from.some((f) => within(g, f, parent)));
      return { id, groupIds: kept.includes(toId) ? kept : [...kept, toId] };
    });
}

/** Picked in a main group while the page shows only some of its sub-groups (`subs`): each scene leaves those, not the others. */
export const narrowPicks = (lib: Library, picks: Pick[], mainId: string, subs: string[]): Pick[] =>
  !subs.length ? picks : picks.flatMap((p) => (p.from !== mainId ? [p] : subs.filter((s) => lib.scenes[p.sceneId].groupIds.includes(s)).map((from) => ({ sceneId: p.sceneId, from }))));

/** scene -> the groups it leaves when the picks go to `toId` (null: not picked yet) */
export function leaving(lib: Library, toId: string | null, picks: Pick[]): Record<string, string[]> {
  return Object.fromEntries(hereEdits(lib, toId ?? "", picks).map((e) => [e.id, lib.scenes[e.id].groupIds.filter((g) => !e.groupIds.includes(g))]));
}

export const sortScenes = (lib: Library, ids: string[]): string[] => [...ids].sort((a, b) => compare(sceneLabel(lib.scenes[a]), sceneLabel(lib.scenes[b])));
