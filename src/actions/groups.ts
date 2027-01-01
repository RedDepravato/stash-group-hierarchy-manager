// Group functions from the Manage groups / Manage group / Manage sub-group dropdowns.
import type { Ctx, GroupWrite } from "../client/types";
import type { Group, Library, OwnPicture } from "../model/types";
import { checkTypedName, findSibling, fullName, mains, nameClashes, shortName, subsOf } from "../model/names";
import { checkParent, ClashError, isEmpty, mergeError, need, RuleError } from "../model/rules";
import { keepNumbers, mergePlan, mergeScenes } from "../model/merge";
import { runAction, type SaveResult } from "./run";
import { CUSTOM_COVER, iconLabel, samePicture } from "./picture";

const typed = (name: string): string => {
  const err = checkTypedName(name);
  if (err) throw new RuleError(err);
  return name.trim();
};

export interface NewGroup {
  name: string;
  parentId: string | null;
  description?: string;
  picture?: OwnPicture | null;
  /** an uploaded full cover (data URL): the plugin never draws over it */
  cover?: string;
}

/** For the change log: an uploaded cover as "uploaded" and an uploaded icon as a short label, not their data. */
const logged = <T extends { cover?: string | null; picture?: OwnPicture | null }>(x: T) => ({
  ...x,
  ...(typeof x.cover === "string" ? { cover: "uploaded" } : {}),
  ...(x.picture ? { picture: { ...x.picture, icon: x.picture.icon && iconLabel(x.picture.icon) } } : {}),
});

/** An uploaded full cover (string), or back to a drawn one (null) for a group whose cover the plugin didn't draw. */
async function writeCover(c: Ctx, id: string, cover: string | null): Promise<void> {
  if (cover !== null) {
    await c.client.setCover(id, cover);
    await c.client.updateGroup(id, { coverKey: CUSTOM_COVER, coverHash: null });
  } else await c.client.updateGroup(id, { coverKey: REDRAW, coverHash: null });
}
/** A cover key no picture has: the next save's cover pass redraws it. */
const REDRAW = "redraw";

export async function createGroup(ctx: Ctx, input: NewGroup): Promise<SaveResult & { value: string }> {
  return runAction(ctx, "createGroup", logged(input), async (lib, c) => {
    const id = await addGroup(lib, c, input);
    if (input.cover) await writeCover(c, id, input.cover);
    return id;
  });
}

/** Creates a group inside an action (New group, the queue's +, Move scenes to a new sub-group) and returns its id. */
export async function addGroup(lib: Library, c: Ctx, input: NewGroup): Promise<string> {
  const short = typed(input.name);
  checkParent(lib, null, input.parentId);
  const sib = findSibling(lib, input.parentId, short);
  if (sib) throw new ClashError(sib.id, short);
  const parentName = input.parentId ? lib.groups[input.parentId].name : null;
  return c.client.createGroup({
    name: fullName(parentName, short),
    description: input.description ?? "",
    parentId: input.parentId,
    picture: input.picture ?? null,
  });
}

export interface GroupEdit {
  id: string;
  name?: string; // short name
  description?: string;
  picture?: OwnPicture | null;
  /** an uploaded full cover (data URL), or null: drawn again */
  cover?: string | null;
}

/** Mass-edit groups (and Rename): names, descriptions, pictures in one save. Sub-group prefixes follow their main group. */
export async function editGroups(ctx: Ctx, edits: GroupEdit[], action = "editGroups"): Promise<SaveResult> {
  return runAction(ctx, action, edits.map(logged), async (lib, c) => {
    const short: Record<string, string> = {};
    for (const e of edits) {
      const g = need(lib, e.id);
      short[g.id] = e.name !== undefined ? typed(e.name) : shortName(lib, g);
    }
    const finalShort = (id: string) => short[id] ?? shortName(lib, lib.groups[id]);
    // clashes in the final state, among the siblings of every renamed group
    const renamed = Object.fromEntries(edits.filter((e) => e.name !== undefined).map((e) => [e.id, short[e.id]]));
    const clash = nameClashes(lib, renamed)[0];
    if (clash) throw new ClashError(clash.withId, clash.name, clash.forId);
    const touched = new Set(edits.map((e) => e.id));
    for (const e of edits) if (e.name !== undefined && !lib.groups[e.id].parentId) for (const s of subsOf(lib, e.id)) touched.add(s.id);
    for (const id of touched) {
      const g = lib.groups[id];
      const e = edits.find((x) => x.id === id);
      const name = fullName(g.parentId ? finalShort(g.parentId) : null, finalShort(id));
      const write: Parameters<typeof c.client.updateGroup>[1] = {};
      if (name !== g.name) write.name = name;
      if (e?.description !== undefined && e.description !== g.description) write.description = e.description;
      if (e?.picture !== undefined && !samePicture(e.picture, g.picture)) write.picture = e.picture;
      if (Object.keys(write).length) await c.client.updateGroup(id, write);
      if (e?.cover !== undefined) await writeCover(c, id, e.cover);
    }
  });
}

export function renameGroup(ctx: Ctx, id: string, name: string): Promise<SaveResult> {
  return editGroups(ctx, [{ id, name }], "renameGroup");
}

export type OnClash = "merge" | { rename: string };

export interface MoveGroup {
  id: string;
  /** null = up to a main group */
  parentId: string | null;
  onClash?: OnClash;
}

/** A sub-group to another main group or up to main, or a main group without sub-groups under another. */
export async function moveGroup(ctx: Ctx, input: MoveGroup): Promise<SaveResult> {
  return runAction(ctx, "moveGroup", input, async (lib, c) => {
    const g = need(lib, input.id);
    checkParent(lib, g, input.parentId);
    if (g.parentId === input.parentId) throw new RuleError("The group is already there");
    const short = typeof input.onClash === "object" ? typed(input.onClash.rename) : shortName(lib, g);
    const sib = findSibling(lib, input.parentId, short, g.id);
    if (sib) {
      if (input.onClash !== "merge") throw new ClashError(sib.id, short);
      await mergeInto(lib, c, sib.id, g.id);
      return;
    }
    const parentName = input.parentId ? lib.groups[input.parentId].name : null;
    await c.client.updateGroup(g.id, { ...parentsAfter(g, g.parentId, input.parentId), name: fullName(parentName, short) });
  });
}

/** The text Stash keeps with a group's place in a main group. */
const linkText = (g: Group, parentId: string | null): string => g.parents.find((p) => p.id === parentId)?.description ?? "";

/** Out of `from` and into `to`: a group in several main groups stays in the others. Up to a main group (null): out of all of them. */
const parentsAfter = (g: Group, from: string | null, to: string | null): Pick<GroupWrite, "parentId" | "parentText" | "others"> => ({
  parentId: to,
  parentText: linkText(g, to),
  ...(to ? { others: g.parents.filter((p) => p.id !== from && p.id !== to) } : {}),
});

/** Merge B into A: A keeps its name, description and cover, and same-name sub-groups become one. */
export async function mergeGroups(ctx: Ctx, input: { aId: string; bId: string; scenes?: Record<string, string[]> }): Promise<SaveResult> {
  return runAction(ctx, "mergeGroups", input, (lib, c) => mergeInto(lib, c, input.aId, input.bId, input.scenes));
}

/** `scenes`: scene -> A's sub-groups it should end up in, where the user corrected them (see mergeScenes). */
async function mergeInto(lib: Library, c: Ctx, aId: string, bId: string, scenes?: Record<string, string[]>): Promise<void> {
  const a = need(lib, aId);
  const b = need(lib, bId);
  const err = mergeError(lib, b.id, a.id);
  if (err) throw new RuleError(err);
  const plan = mergePlan(lib, b.id, a.id);
  // (b's own sub-groups move to a)
  const deep = plan.gone.map((id) => lib.groups[id]).find((g) => g.id !== b.id && g.subIds.length);
  if (deep) throw new RuleError(`"${deep.name}" has sub-groups of its own`);
  const edits = mergeScenes(lib, plan, scenes); // checks the corrections: before any write
  for (const s of plan.moved) await c.client.updateGroup(s.id, { ...parentsAfter(s, b.id, a.id), parentText: linkText(s, a.id) || linkText(s, b.id), name: fullName(a.name, shortName(lib, s)) });
  // in b too, but shown under another main group: its name and place there stay
  for (const s of Object.values(lib.groups))
    if (s.parentId && s.parentId !== b.id && !plan.gone.includes(s.id) && s.id !== a.id && s.parents.some((p) => p.id === b.id)) {
      const text = linkText(s, a.id) || linkText(s, b.id);
      const others = s.parents.filter((p) => p.id !== s.parentId && p.id !== b.id && p.id !== a.id);
      if (s.parentId === a.id) await c.client.updateGroup(s.id, { parentId: a.id, parentText: text, others });
      else await c.client.updateGroup(s.id, { parentId: s.parentId, parentText: linkText(s, s.parentId), others: [...others, { id: a.id, description: text }] });
    }
  if (edits.length) await c.client.updateScenes(keepNumbers(lib, edits));
  await c.client.deleteGroups(plan.gone);
}

/** Where the scenes of deleted groups go: a group, null = no group, or TO_MAIN = a sub-group's scenes to its main group
 *  (no group when that one is deleted too). */
export type ScenesTo = string | null;
export const TO_MAIN = "main";

/** The scenes of deleted groups, with the groups they're in after it. */
export function afterDelete(lib: Library, ids: string[], scenesTo: ScenesTo): { id: string; groupIds: string[] }[] {
  const gone = new Set(ids);
  const target = (id: string): string | null => {
    const to = scenesTo === TO_MAIN ? lib.groups[id].parentId : scenesTo;
    return to && !gone.has(to) ? to : null;
  };
  return Object.values(lib.scenes)
    .filter((s) => s.groupIds.some((id) => gone.has(id)))
    .map((s) => ({ id: s.id, groupIds: [...new Set(s.groupIds.map((id) => (gone.has(id) ? target(id) : id)).filter((id): id is string => !!id))] }));
}

/** Delete groups. Without `scenesTo` (offered after a save) only empty ones. */
export async function deleteGroups(ctx: Ctx, ids: string[], scenesTo?: ScenesTo): Promise<SaveResult> {
  return runAction(ctx, "deleteGroups", scenesTo === undefined ? ids : { ids, scenesTo }, async (lib, c) => {
    const gone = new Set(ids);
    for (const id of ids) {
      const g = need(lib, id);
      if (scenesTo === undefined && !isEmpty(lib, id)) throw new RuleError(`"${g.name}" isn't empty`);
      const left = subsOf(lib, id).find((s) => !gone.has(s.id));
      if (left) throw new RuleError(`"${g.name}" still has "${shortName(lib, left)}"`);
    }
    if (scenesTo && scenesTo !== TO_MAIN) {
      need(lib, scenesTo);
      if (gone.has(scenesTo)) throw new RuleError("Scenes can't go to a deleted group");
    }
    const edits = afterDelete(lib, ids, scenesTo ?? null);
    if (edits.length) await c.client.updateScenes(edits);
    await c.client.deleteGroups([...ids].sort((x, y) => Number(!lib.groups[x].parentId) - Number(!lib.groups[y].parentId))); // sub-groups first
  });
}

/** A main group and its sub-groups, or every group, sub-groups under their main group. */
export function groupsInScope(lib: Library, mainId?: string): string[] {
  return (mainId ? [mainId] : mains(lib).map((m) => m.id)).flatMap((id) => [id, ...subsOf(lib, id).map((g) => g.id)]);
}
