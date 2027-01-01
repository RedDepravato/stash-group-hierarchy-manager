// Rules every action checks before it writes anything.
import type { Group, Library } from "./types";

export class RuleError extends Error {}

/** Clash with a group of the same name where a group is going: the UI offers Merge or Rename. */
export class ClashError extends RuleError {
  /** forId: the edited group that clashes (Mass-edit points at its row) */
  constructor(public readonly withId: string, name: string, public readonly forId?: string) {
    super(`"${name}" already exists there`);
  }
}

export function sceneCount(lib: Library, id: string): number {
  let n = 0;
  for (const s of Object.values(lib.scenes)) if (s.groupIds.includes(id)) n++;
  return n;
}

/** Empty = no scenes and no sub-groups. */
export function isEmpty(lib: Library, id: string): boolean {
  const g = lib.groups[id];
  return !!g && g.subIds.length === 0 && sceneCount(lib, id) === 0;
}

/** Two levels only: a parent must be a main group, and a group with sub-groups can't become a sub-group. */
export function checkParent(lib: Library, g: Group | null, parentId: string | null): void {
  if (!parentId) return;
  const p = lib.groups[parentId];
  if (!p) throw new RuleError("Target group not found");
  if (p.parentId) throw new RuleError("Sub-groups can't have sub-groups");
  if (g && p.id === g.id) throw new RuleError("A group can't be moved into itself");
  if (g && g.subIds.length) throw new RuleError("A main group with sub-groups can't be moved, as it can't become a sub-group");
}

/** Why a group can't merge into another, null when it can. (Its sub-groups would go under the other one.) */
export function mergeError(lib: Library, fromId: string, intoId: string): string | null {
  if (fromId === intoId) return "Pick two different groups";
  if (lib.groups[fromId]?.subIds.length && lib.groups[intoId]?.parentId) return "Sub-groups can't have sub-groups";
  return null;
}

export function need(lib: Library, id: string): Group {
  const g = lib.groups[id];
  if (!g) throw new RuleError("Group not found");
  return g;
}
