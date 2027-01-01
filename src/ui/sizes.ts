// The card sizes picked with the sliders, 0 to 3, kept in this browser: the best size depends on the screen.
const KEYS = { groups: "gm-size-groups", scenes: "gm-size-scenes" };
/** Stash's own default */
export const NORMAL = 1;

export function savedSize(what: keyof typeof KEYS): number {
  try {
    const n = Number(localStorage.getItem(KEYS[what]) ?? NORMAL);
    return [0, 1, 2, 3].includes(n) ? n : NORMAL;
  } catch {
    return NORMAL;
  }
}

export function saveSize(what: keyof typeof KEYS, size: number): void {
  try {
    localStorage.setItem(KEYS[what], String(size));
  } catch {
    // storage is blocked: the size is forgotten when the page is left
  }
}
