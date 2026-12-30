// What a group dropdown lists for a search, and which entry Enter picks.
import type { Group, Library } from "./types";
import { mains, shortName, subsOf } from "./names";

export interface PickOptions {
  only?: "mains";
  /** left out of the list */
  exclude?: string[];
  ids?: string[];
  /** listed above the rest */
  first?: string[];
  /** shown but not pickable: the words after its name ("" = none), null = pickable */
  off?: (id: string) => string | null;
}

export interface PickList {
  top: Group[];
  families: { main: Group; subs: Group[] }[];
  /** the pickable entries in the order shown, `key` tells a group in `top` from the same one below */
  picks: { key: string; group: Group }[];
}

export const topKey = (id: string) => "first-" + id;
const low = (s: string) => s.trim().toLocaleLowerCase();

export function pickList(lib: Library, search: string, o: PickOptions = {}): PickList {
  const q = low(search);
  const listed = (g: Group) => !o.exclude?.includes(g.id) && (!o.ids || o.ids.includes(g.id));
  const ok = (g: Group) => listed(g) && (o.off?.(g.id) ?? null) === null;
  const hit = (g: Group) => g.name.toLocaleLowerCase().includes(q);
  const top = (o.first ?? []).map((id) => lib.groups[id]).filter((g) => g && ok(g) && hit(g));
  const families: PickList["families"] = [];
  for (const main of mains(lib)) {
    const subs = o.only ? [] : subsOf(lib, main.id).filter((x) => listed(x) && !top.includes(x) && (hit(x) || hit(main)));
    if ((listed(main) && hit(main)) || subs.length) families.push({ main, subs });
  }
  const picks = [
    ...top.map((group) => ({ key: topKey(group.id), group })),
    ...families.flatMap((f) => [f.main, ...f.subs]).filter(ok).map((group) => ({ key: group.id, group })),
  ];
  return { top, families, picks };
}

/** Scenes per group. A main group counts its sub-groups' too, each scene once. */
export function sceneTotals(lib: Library): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of Object.values(lib.scenes)) for (const id of new Set(s.groupIds.flatMap((g) => [g, lib.groups[g]?.parentId ?? g]))) out[id] = (out[id] ?? 0) + 1;
  return out;
}

/** The entry a search highlights: one with exactly that name (full, then short), else the first that matches
 *  (a main group can be listed only because a sub-group matches). */
export function bestPick(lib: Library, picks: PickList["picks"], search: string): string | null {
  const q = low(search);
  if (!q) return null;
  const hit = picks.find((p) => low(p.group.name) === q) ?? picks.find((p) => low(shortName(lib, p.group)) === q) ?? picks.find((p) => low(p.group.name).includes(q));
  return hit?.key ?? null;
}
