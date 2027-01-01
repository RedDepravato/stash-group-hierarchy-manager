// Which main groups' cards show their sub-groups, kept in this browser. "all": also main groups made later.
const KEY = "gm-open-cards";

export type OpenCards = "all" | string[];

export function savedOpen(): OpenCards {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return v === "all" ? v : Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function saveOpen(v: OpenCards): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // storage is blocked: forgotten when the page is left
  }
}

export const isOpen = (v: OpenCards, id: string): boolean => v === "all" || v.includes(id);

/** Opens or closes one card. `ids`: every card that can be opened. */
export function toggleCard(v: OpenCards, id: string, ids: string[]): OpenCards {
  if (isOpen(v, id)) return ids.filter((x) => x !== id && isOpen(v, x));
  const next = ids.filter((x) => x === id || isOpen(v, x));
  return next.length === ids.length ? "all" : next;
}
