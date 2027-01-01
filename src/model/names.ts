// Sub-groups are stored as "Main/Sub", but the plugin shows "Sub" inside a main group's tree.
import type { Group, Library } from "./types";

export const SEP = "/";

export function shortName(lib: Library, g: Group): string {
  const parent = g.parentId ? lib.groups[g.parentId] : null;
  if (!parent) return g.name;
  const prefix = parent.name + SEP;
  return g.name.startsWith(prefix) ? g.name.slice(prefix.length) : g.name;
}

/** The main group a group is shown under: the one its name starts with, as Stash gives several in no fixed order. */
export function mainParent<P extends { id: string; name?: string }>(name: string, parents: P[]): P | null {
  return parents.find((p) => p.name && name.startsWith(p.name + SEP)) ?? parents[0] ?? null;
}

export function fullName(mainName: string | null, short: string): string {
  return mainName ? mainName + SEP + short : short;
}

/** Returns an error in a few words, or null when the typed name is fine. */
export function checkTypedName(name: string): string | null {
  const n = name.trim();
  if (!n) return "Name is empty";
  if (n.includes(SEP)) return `No "${SEP}" in names`;
  return null;
}

/** A typed name that can't be, shown while typing. Nothing typed yet is no error. */
export const badName = (name: string): string | null => (name.trim() ? checkTypedName(name) : null);

/** Names in the order people expect: "Sub 2" before "Sub 10". */
export const compare = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** The group under parentId (null = main groups) with this short name, other than exceptId. */
export function findSibling(lib: Library, parentId: string | null, short: string, exceptId?: string): Group | null {
  for (const g of Object.values(lib.groups)) {
    if (g.id === exceptId || g.parentId !== parentId) continue;
    if (same(shortName(lib, g), short)) return g;
  }
  return null;
}

/** Renamed groups (id -> new short name) that would share a name with a sibling after the save, withId = the sibling. */
export function nameClashes(lib: Library, renames: Record<string, string>): { forId: string; withId: string; name: string }[] {
  const finalShort = (g: Group) => (renames[g.id] ?? shortName(lib, g)).trim();
  const out: { forId: string; withId: string; name: string }[] = [];
  for (const id of Object.keys(renames)) {
    const g = lib.groups[id];
    if (!g || !renames[id].trim()) continue;
    for (const o of Object.values(lib.groups)) {
      if (o.id === g.id || o.parentId !== g.parentId) continue;
      if (same(finalShort(o), renames[id])) {
        out.push({ forId: id, withId: o.id, name: renames[id].trim() });
        break;
      }
    }
  }
  return out;
}

export function mains(lib: Library): Group[] {
  return sortByName(Object.values(lib.groups).filter((g) => !g.parentId), lib);
}

export function subsOf(lib: Library, id: string): Group[] {
  return sortByName(Object.values(lib.groups).filter((g) => g.parentId === id), lib);
}

/** The usual targets for a group's scenes: the other sub-groups of its main group (a main group: its own sub-groups). */
export function nearby(lib: Library, id: string): string[] {
  const g = lib.groups[id];
  if (!g) return [];
  return subsOf(lib, g.parentId ?? g.id)
    .map((s) => s.id)
    .filter((s) => s !== id);
}

export function sortByName(list: Group[], lib: Library): Group[] {
  return [...list].sort((a, b) => compare(shortName(lib, a), shortName(lib, b)));
}

export function sceneLabel(s: { title: string; file: string }): string {
  return s.title || s.file;
}
