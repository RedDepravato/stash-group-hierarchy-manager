// Scene functions: Mass-edit scenes, Move scenes (Manage sub-group), Manage group(s) and the review queue.
import type { Ctx, SceneWrite } from "../client/types";
import type { Library } from "../model/types";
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
}

export async function editScenes(ctx: Ctx, edits: SceneEdit[]): Promise<SaveResult> {
  return runAction(ctx, "editScenes", edits, async (lib, c) => {
    const writes: SceneWrite[] = [];
    for (const e of edits) {
      const s = scene(lib, e.id);
      if (e.studioId && !lib.studios[e.studioId]) throw new RuleError("Studio not found");
      const w: SceneWrite = { id: s.id };
      if (e.title !== undefined && e.title !== s.title) w.title = e.title;
      if (e.studioId !== undefined && e.studioId !== s.studioId) w.studioId = e.studioId;
      if (Object.keys(w).length > 1) writes.push(w);
    }
    if (writes.length) await c.client.updateScenes(writes);
  });
}

/** Move scenes from one group to another (an existing one, or a new sub-group made in the same save). Their other groups stay.
 *  Returns the target's id. */
export async function moveScenes(
  ctx: Ctx,
  input: { sceneIds: string[]; fromId: string; toId?: string; newGroup?: { name: string; parentId: string } },
): Promise<SaveResult & { value: string }> {
  return runAction(ctx, "moveScenes", input, async (lib, c) => {
    need(lib, input.fromId);
    for (const id of input.sceneIds) scene(lib, id);
    let to: string;
    if (input.newGroup) to = await addGroup(lib, c, input.newGroup);
    else if (input.toId) to = need(lib, input.toId).id;
    else throw new RuleError("Pick a group");
    if (input.fromId === to) throw new RuleError("Pick another group");
    const writes = input.sceneIds.map((id) => {
      const s = lib.scenes[id];
      const ids = s.groupIds.filter((g) => g !== input.fromId);
      if (!ids.includes(to)) ids.push(to);
      return { id, groupIds: ids };
    });
    if (writes.length) await c.client.updateScenes(writes);
    return to;
  });
}

/** Manage group(s) and the queue's Save: replaces the scene's groups, with its title and studio. */
/** Delete a scene and its video file. The change log keeps what it was (title, file, groups), from the caller's library. */
export async function deleteScene(ctx: Ctx, lib: Library, sceneId: string): Promise<SaveResult> {
  const s = scene(lib, sceneId);
  const was = { sceneId, title: s.title, file: s.file, groups: s.groupIds.map((id) => lib.groups[id]?.name ?? id) };
  return runAction(ctx, "deleteScene", was, async (_lib, c) => {
    await c.client.deleteScene(sceneId);
  });
}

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

/** The review queue: scenes with no group, newest first, and skipped ones last, in the order they were skipped. */
/** A group's scenes for its review queue, newest first like the ungrouped queue. withSubs: its sub-groups' scenes too. */
export function groupScenes(lib: Library, groupId: string, withSubs = false): string[] {
  const ids = new Set([groupId, ...(withSubs ? Object.values(lib.groups).filter((g) => g.parentId === groupId).map((g) => g.id) : [])]);
  return Object.values(lib.scenes)
    .filter((s) => s.groupIds.some((g) => ids.has(g)))
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map((s) => s.id);
}

export function ungroupedScenes(lib: Library, skipped: string[] = []): string[] {
  const ids = Object.values(lib.scenes)
    .filter((s) => s.groupIds.length === 0)
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map((s) => s.id);
  const later = skipped.filter((id) => ids.includes(id));
  return [...ids.filter((id) => !later.includes(id)), ...later];
}
