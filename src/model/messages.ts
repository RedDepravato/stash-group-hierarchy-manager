// What the message says after a save. null = nothing changed, so no message.
import type { Library } from "./types";
import { shortName } from "./names";

export const amount = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const some = (n: number, one: string, what: string) => (n ? `${amount(n, one)} ${what}` : null);

export const scenesMarked = (n: number) => some(n, "scene", "marked for moving");
export const scenesMoved = (n: number, to: string) => some(n, "scene", `moved to ${to}`);
export const scenesSaved = (n: number) => some(n, "scene", "saved");
export const groupsSaved = (n: number) => some(n, "group", "saved");
export const groupsDeleted = (n: number) => some(n, "group", "deleted");
/** `skipped`: covers that couldn't be read, so they were left alone */
export const coversDrawn = (n: number, skipped = 0) =>
  join(some(n, "cover", "drawn"), skipped && `${n ? skipped : amount(skipped, "cover")} skipped because ${skipped === 1 ? "it" : "they"} couldn't be read`);

/** Under what a Delete does with the scenes. */
export const noGroupLeft = (n: number) => some(n, "scene", "will have no group");

/** `before` and `after`: the library around the save. `into`: the group it was merged into, if its name was taken. */
export function groupMoved(before: Library, after: Library, id: string, into?: string): string {
  const name = shortName(before, before.groups[id]);
  if (into) return `${name} merged into ${after.groups[into].name}`;
  const parent = after.groups[id].parentId;
  const now = shortName(after, after.groups[id]);
  if (now !== name) return parent ? `${name} moved to ${after.groups[parent].name} as ${now}` : `${name} is now a main group, ${now}`;
  return parent ? `${name} moved to ${after.groups[parent].name}` : `${name} is now a main group`;
}

export const join = (...parts: (string | 0 | null | undefined)[]) => parts.filter(Boolean).join(", ") || null;

/** An empty list of a group's scenes. */
export const noScenes = (sub: boolean, loose = false) => (loose ? "No scenes without a sub-group" : `No scenes in this ${sub ? "sub-group" : "group"}`);
