// What a merge does: where every group's scenes go, and the scenes that end up in several sub-groups.
import type { Group, Library } from "./types";
import { compare, findSibling, shortName, subsOf } from "./names";
import { need, RuleError } from "./rules";

export interface MergePlan {
  /** group -> the group its scenes go to. These groups are deleted, sub-groups first */
  into: Record<string, string>;
  gone: string[];
  /** sub-groups that move over as they are */
  moved: Group[];
  /** sub-groups that go into one with the same name */
  merged: Group[];
  /** the merged group's sub-groups by name, none when the target is a sub-group itself */
  subs: { id: string; name: string }[];
  /** scenes in two or more of `subs` after the merge */
  duplicates: { sceneId: string; subIds: string[] }[];
}

/** A scene's groups after the merge, each once. */
export const groupsAfter = (groupIds: string[], into: Record<string, string>): string[] => [...new Set(groupIds.map((id) => into[id] ?? id))];

export function mergePlan(lib: Library, fromId: string, intoId: string): MergePlan {
  const target = need(lib, intoId);
  const into: Record<string, string> = { [fromId]: intoId };
  const gone = [fromId], moved: Group[] = [], merged: Group[] = [];
  for (const s of subsOf(lib, fromId)) {
    const twin = findSibling(lib, intoId, shortName(lib, s));
    if (twin) {
      into[s.id] = twin.id;
      gone.unshift(s.id);
      merged.push(s);
    } else moved.push(s);
  }
  const subs = target.parentId
    ? []
    : [...subsOf(lib, intoId).filter((s) => s.id !== fromId), ...moved].map((s) => ({ id: s.id, name: shortName(lib, s) })).sort((x, y) => compare(x.name, y.name));
  const duplicates = [];
  for (const sc of Object.values(lib.scenes)) {
    const after = groupsAfter(sc.groupIds, into);
    const subIds = subs.map((s) => s.id).filter((id) => after.includes(id));
    if (subIds.length > 1) duplicates.push({ sceneId: sc.id, subIds });
  }
  return { into, gone, moved, merged, subs, duplicates };
}

/** One of `plan.duplicates` that was in as many of the sub-groups before the merge, all in the same one of the two groups. */
export function wasInSeveral(lib: Library, plan: MergePlan, fromId: string, intoId: string, d: MergePlan["duplicates"][number]): boolean {
  const side = (main: string) => new Set(lib.scenes[d.sceneId].groupIds.filter((id) => lib.groups[id]?.parentId === main).map((id) => plan.into[id] ?? id)).size;
  return Math.max(side(fromId), side(intoId)) === d.subIds.length;
}

/** A scene that leaves groups for one new one takes its number along, unless it had several. */
export function keepNumbers<E extends { id: string; groupIds: string[] }>(lib: Library, edits: E[]): (E & { indexes?: Record<string, number> })[] {
  return edits.map((e) => {
    const s = lib.scenes[e.id];
    const added = e.groupIds.filter((g) => !s.groupIds.includes(g));
    const numbers = s.groupIds.filter((g) => !e.groupIds.includes(g)).flatMap((g) => s.indexes?.[g] ?? []);
    return added.length === 1 && numbers.length === 1 ? { ...e, indexes: { [added[0]]: numbers[0] } } : e;
  });
}

/** Every scene whose groups change. `fixes`: scene -> the merged group's sub-groups it should be in, instead of what the merge gives it. */
export function mergeScenes(lib: Library, plan: MergePlan, fixes: Record<string, string[]> = {}): { id: string; groupIds: string[] }[] {
  const subIds = plan.subs.map((s) => s.id);
  for (const [id, want] of Object.entries(fixes)) {
    if (!lib.scenes[id]) throw new RuleError("Scene not found");
    if (want.some((w) => !subIds.includes(w))) throw new RuleError("Sub-group not found");
  }
  const edits = [];
  for (const sc of Object.values(lib.scenes)) {
    let ids = groupsAfter(sc.groupIds, plan.into);
    const want = fixes[sc.id];
    if (want) ids = [...new Set([...ids.filter((id) => !subIds.includes(id) || want.includes(id)), ...want])];
    if (ids.join() !== sc.groupIds.join()) edits.push({ id: sc.id, groupIds: ids });
  }
  return edits;
}
