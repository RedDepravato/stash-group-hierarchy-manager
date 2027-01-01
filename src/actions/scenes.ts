// Scene functions: Mass-edit scenes, Move scenes (Manage sub-group), Manage group(s) and the review queue.
import type { Ctx, SceneWrite, StashClient } from "../client/types";
import type { Library } from "../model/types";
import { addMarks, hereEdits, liveMarks, movedMarks, parentsIn, type Pick } from "../model/marks";
import { keepNumbers } from "../model/merge";
import { need, RuleError } from "../model/rules";
import { runAction, type SaveResult } from "./run";
import { addGroup } from "./groups";

const scene = (lib: Library, id: string) => {
  const s = lib.scenes[id];
  if (!s) throw new RuleError("Scene not found");
  return s;
};

export interface SceneEdit {
  id: string;
  title?: string;
  studioId?: string | null;
  /** all its groups after the save */
  groupIds?: string[];
}

export async function editScenes(ctx: Ctx, edits: SceneEdit[]): Promise<SaveResult> {
  return runAction(ctx, "editScenes", edits, async (lib, c) => {
    const writes: SceneWrite[] = [];
    for (const e of edits) {
      const s = scene(lib, e.id);
      if (e.studioId && !lib.studios[e.studioId]) throw new RuleError("Studio not found");
      for (const id of e.groupIds ?? []) need(lib, id);
      const w: SceneWrite = { id: s.id };
      if (e.title !== undefined && e.title !== s.title) w.title = e.title;
      if (e.studioId !== undefined && e.studioId !== s.studioId) w.studioId = e.studioId;
      if (e.groupIds && e.groupIds.join() !== s.groupIds.join()) w.groupIds = [...new Set(e.groupIds)];
      if (Object.keys(w).length > 1) writes.push(w);
    }
    if (writes.length) await c.client.updateScenes(writes);
  });
}

/** Move scenes to another group (an existing one, or a new sub-group made in the same save). Each leaves what it was picked from
 *  (`picks`, or all of them `fromId`: a main group means its sub-groups too), the other groups stay. Returns the target's id. */
export async function moveScenes(
  ctx: Ctx,
  input: ({ picks: Pick[] } | { sceneIds: string[]; fromId: string }) & { toId?: string; newGroup?: { name: string; parentId: string } },
): Promise<SaveResult & { value: string }> {
  return runAction(ctx, "moveScenes", input, async (lib, c) => {
    const picks = "picks" in input ? input.picks : input.sceneIds.map((sceneId) => ({ sceneId, from: input.fromId }));
    for (const p of picks) {
      scene(lib, p.sceneId);
      if (p.from) need(lib, p.from);
    }
    let to: string;
    if (input.newGroup) to = await addGroup(lib, c, input.newGroup);
    else if (input.toId) to = need(lib, input.toId).id;
    else throw new RuleError("Pick a group");
    if (picks.some((p) => p.from === to && lib.groups[to].parentId)) throw new RuleError("Pick another group");
    const writes = hereEdits(lib, to, picks);
    if (writes.length) await c.client.updateScenes(keepNumbers(lib, writes));
    return to;
  });
}

/** Mark for moving: no scene changes. `from`: the group they're marked in. */
export async function markScenes(client: StashClient, lib: Library, from: string, sceneIds: string[]): Promise<void> {
  await markIn(client, lib, [{ from, sceneIds }]);
}

/** The same from several groups at once: a batch for each. */
export async function markIn(client: StashClient, lib: Library, places: { from: string; sceneIds: string[] }[]): Promise<void> {
  const parent = parentsIn(lib), now = Date.now();
  const marks = places.reduce((m, p, n) => (p.sceneIds.length ? addMarks(m, { id: String(now + n), ...p }, parent) : m), liveMarks(await client.getMarks(), lib.scenes, parent));
  await client.setMarks(marks);
}

/** Mark for moving on the scene's own page: it will leave all its groups. Needs no library. */
export async function markScene(client: StashClient, sceneId: string): Promise<void> {
  await client.setMarks(addMarks(await client.getMarks(), { id: String(Date.now()), from: null, sceneIds: [sceneId] }, () => null));
}

/** Bring scenes here: picked scenes from any groups into one. What was marked and moved is no longer marked. */
export async function moveScenesHere(ctx: Ctx, input: { toId: string; picks: Pick[] }): Promise<SaveResult> {
  const r = await runAction(ctx, "moveScenesHere", input, async (lib, c) => {
    need(lib, input.toId);
    for (const p of input.picks) scene(lib, p.sceneId);
    const edits = hereEdits(lib, input.toId, input.picks);
    if (edits.length) await c.client.updateScenes(keepNumbers(lib, edits));
  });
  try {
    await ctx.client.setMarks(liveMarks(movedMarks(await ctx.client.getMarks(), input.picks), r.library.scenes, parentsIn(r.library)));
  } catch {
    // the scenes are moved: a mark that stays can be removed by hand
  }
  return r;
}

/** Delete a scene and its video files. The change log keeps what it was (title, files, groups), from the caller's library. */
export async function deleteScene(ctx: Ctx, lib: Library, sceneId: string): Promise<SaveResult> {
  const s = scene(lib, sceneId);
  const was = { sceneId, title: s.title, file: s.file, files: await ctx.client.sceneFiles(sceneId), groups: s.groupIds.map((id) => lib.groups[id]?.name ?? id) };
  return runAction(ctx, "deleteScene", was, async (_lib, c) => {
    await c.client.deleteScene(sceneId);
  });
}

/** Manage group(s) and the queue's Save: replaces the scene's groups, with its title and studio. */
export async function setSceneGroups(
  ctx: Ctx,
  input: { sceneId: string; groupIds: string[]; title?: string; studioId?: string | null },
  action = "setSceneGroups",
): Promise<SaveResult> {
  return runAction(ctx, action, input, async (lib, c) => {
    const s = scene(lib, input.sceneId);
    for (const id of input.groupIds) need(lib, id);
    if (input.studioId && !lib.studios[input.studioId]) throw new RuleError("Studio not found");
    const w: SceneWrite = { id: s.id, groupIds: [...new Set(input.groupIds)] };
    if (input.title !== undefined && input.title !== s.title) w.title = input.title;
    if (input.studioId !== undefined && input.studioId !== s.studioId) w.studioId = input.studioId;
    await c.client.updateScenes([w]);
  });
}

/** A group's scenes for its review queue, newest first like the ungrouped queue. withSubs: its sub-groups' scenes too. */
export function groupScenes(lib: Library, groupId: string, withSubs = false): string[] {
  const ids = new Set([groupId, ...(withSubs ? Object.values(lib.groups).filter((g) => g.parentId === groupId).map((g) => g.id) : [])]);
  return Object.values(lib.scenes)
    .filter((s) => s.groupIds.some((g) => ids.has(g)))
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map((s) => s.id);
}

/** What a page or window lists: the group's scenes with its sub-groups', or (`loose`) only those in none of its sub-groups. */
export function scenesIn(lib: Library, groupId: string, loose = false): string[] {
  const inSub = (id: string) => lib.scenes[id].groupIds.some((g) => lib.groups[g]?.parentId === groupId);
  return loose ? groupScenes(lib, groupId).filter((id) => !inSub(id)) : groupScenes(lib, groupId, true);
}

/** The review queue: scenes with no group, newest first, and skipped ones last, in the order they were skipped. */
export function ungroupedScenes(lib: Library, skipped: string[] = []): string[] {
  const ids = Object.values(lib.scenes)
    .filter((s) => s.groupIds.length === 0)
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map((s) => s.id);
  const later = skipped.filter((id) => ids.includes(id));
  return [...ids.filter((id) => !later.includes(id)), ...later];
}
