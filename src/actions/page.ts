// The plugin's own page: /group-manager (main groups), /group-manager/<main> (its scenes) and
// /group-manager/<main>/<sub>,<sub> (the picked sub-groups). A path, not ?sub=: Stash's scene list owns the query string.
import { mainParent } from "../model/names";

export const PAGE = "/group-manager";

/** In the address instead of sub-groups: the main group's scenes that are in none of them. */
export const LOOSE = "none";

export interface PageGroup {
  id: string;
  name: string;
  containing_groups: { group: { id: string; name?: string } }[];
}

/** The id of the main group it is shown under. */
export const parentOf = (g: PageGroup): string | undefined => mainParent(g.name, g.containing_groups.map((c) => c.group))?.id;

export interface PageAddress {
  id: string;
  subs: string[];
}

/** The group and picked sub-groups in the address, or null on the main groups view. */
export function parsePage(pathname: string): PageAddress | null {
  const m = pathname.match(/^\/group-manager\/([^/]+)(?:\/([^/]*))?\/?$/);
  if (!m) return null;
  const subs = (m[2] ? decodeURIComponent(m[2]).split(",") : []).filter(Boolean);
  return { id: decodeURIComponent(m[1]), subs: [...new Set(subs)] };
}

export const pageUrl = (id?: string, subs: string[] = []) =>
  !id ? PAGE : subs.length ? `${PAGE}/${encodeURIComponent(id)}/${subs.map(encodeURIComponent).join(",")}` : `${PAGE}/${encodeURIComponent(id)}`;

/** The main group the page shows and the picked sub-groups (only its own), null if the id isn't a group.
 *  A sub-group's id stands for its main group with that sub-group picked. */
export function resolvePage(groups: PageGroup[], at: PageAddress): { main: string; subs: string[]; loose?: true } | null {
  const by = new Map(groups.map((g) => [g.id, g]));
  let g = by.get(at.id);
  if (!g) return null;
  const seen = new Set<string>();
  while (g.containing_groups.length && !seen.has(g.id)) {
    seen.add(g.id);
    const up = by.get(parentOf(g)!);
    if (!up) break;
    g = up;
  }
  const main = g.id;
  if (at.id === main && at.subs.join() === LOOSE && groups.some((x) => parentOf(x) === main)) return { main, subs: [], loose: true };
  const own = (id: string) => by.has(id) && parentOf(by.get(id)!) === main;
  const subs = [...(main === at.id ? [] : [at.id]), ...at.subs].filter(own);
  return { main, subs: [...new Set(subs)] };
}

/** A chip click: on its own it picks just that sub-group (again: all of them), with shift it adds or removes it.
 *  LOOSE is always on its own. */
export function pickSub(picked: string[], id: string | null, shift: boolean): string[] {
  if (id === null) return [];
  if (!shift || id === LOOSE || picked.includes(LOOSE)) return picked.length === 1 && picked[0] === id ? [] : [id];
  return picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
}

export const shortName = (main: string, name: string) => (name.startsWith(main + "/") ? name.slice(main.length + 1) : name);
