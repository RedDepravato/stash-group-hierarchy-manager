// A group's picture: icon and colour each its own, else its main group's, else a colour from its name and the layer icon.
import type { Group, Library, OwnPicture, Picture } from "../model/types";
import { shortName } from "../model/names";

export const DEFAULT_ICON = "faLayerGroup";

/** gm_cover of a group with an uploaded custom cover: the plugin never draws over it. */
export const CUSTOM_COVER = "custom";

export const isSvg = (icon: string): boolean => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(icon);
/** An uploaded icon: SVG code or an image data URL. */
export const isUpload = (icon: string): boolean => isSvg(icon) || icon.startsWith("data:image/");
/** What the cover key and the change log keep of an icon: uploads as a short digest. */
export const iconLabel = (icon: string): string => (isUpload(icon) ? digest(icon) : icon);

/** A short stand-in for long SVG code in the cover key. */
function digest(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return `upload:${(h >>> 0).toString(36)}:${s.length}`;
}

export function hueOf(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) % 360;
  return h;
}

function hex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function defaultPicture(name: string): Picture {
  return { icon: DEFAULT_ICON, colour: hex(hueOf(name), 55, 35) };
}

function hueOfHex(c: string): number {
  const n = parseInt(c.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** The hue farthest from every hue in `used` (an even spread as groups are added one by one). */
function farthest(used: number[], seed: number): number {
  if (!used.length) return seed;
  let best = seed, gap = -1;
  for (let k = 0; k < 360; k++) {
    const h = (seed + k) % 360;
    const d = Math.min(...used.map((u) => Math.min(Math.abs(h - u), 360 - Math.abs(h - u))));
    if (d > gap) [best, gap] = [h, d];
  }
  return best;
}

/** A colour for a new main group: as far as possible from the other main groups' colours. */
export function freeColour(lib: Library, name: string, skip: string[] = []): string {
  const used = Object.values(lib.groups).filter((g) => !g.parentId && !skip.includes(g.id)).map((g) => hueOfHex(pictureOf(lib, g).colour));
  return hex(farthest(used, hueOf(name)), 55, 35);
}

/** Pictures for the main groups without a colour: the default icon, colours spread around the wheel (stored, so
 *  they stay put when groups come and go). Returns group id → picture. */
export function spreadPictures(lib: Library): Record<string, Picture> {
  const mainsAll = Object.values(lib.groups).filter((g) => !g.parentId);
  const used = mainsAll.filter((g) => g.picture?.colour).map((g) => hueOfHex(g.picture!.colour!));
  const out: Record<string, Picture> = {};
  for (const g of mainsAll.filter((x) => !x.picture?.colour).sort((a, b) => a.name.localeCompare(b.name))) {
    const h = farthest(used, hueOf(g.name));
    used.push(h);
    out[g.id] = { icon: g.picture?.icon ?? DEFAULT_ICON, colour: hex(h, 55, 35) };
  }
  return out;
}

export function pictureOf(lib: Library, g: Group): Picture {
  const parent = g.parentId ? lib.groups[g.parentId] : null;
  return resolve(g.picture, parent ? pictureOf(lib, parent) : defaultPicture(g.name));
}

/** A stored picture with its missing parts from `base`. */
export const resolve = (own: OwnPicture | null, base: Picture): Picture => ({ icon: own?.icon ?? base.icon, colour: own?.colour ?? base.colour });

export const samePicture = (a: OwnPicture | null, b: OwnPicture | null): boolean =>
  (a?.icon ?? null) === (b?.icon ?? null) && (a?.colour ?? null) === (b?.colour ?? null) && !!a?.shade === !!b?.shade;

const lightness = (c: string): number => {
  const n = parseInt(c.slice(1), 16);
  const v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return ((Math.max(...v) + Math.min(...v)) / 510) * 100;
};
const saturation = (c: string): number => {
  const n = parseInt(c.slice(1), 16);
  const v = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255);
  const max = Math.max(...v), min = Math.min(...v);
  return max === min ? 0 : ((max - min) / (1 - Math.abs(max + min - 1))) * 100;
};

/** A random shade of a main group's colour: the same hue, lighter or darker, apart from the main colour and from `used`
 *  (the other sub-groups' colours) as far as a few tries allow. */
export function shadeOf(main: string, used: string[] = []): string {
  const taken = [main, ...used].map(lightness);
  let best = 0, gap = -1;
  for (let k = 0; k < 8; k++) {
    const l = 16 + Math.random() * 40;
    if (Math.abs(l - taken[0]) < 8) continue;
    const d = Math.min(...taken.map((t) => Math.abs(t - l)));
    if (d > gap) [best, gap] = [l, d];
  }
  if (gap < 0) best = taken[0] > 36 ? taken[0] - 14 : taken[0] + 14;
  return hex(hueOfHex(main), saturation(main), best);
}

/** What a drawn cover shows, so a change means the plugin redraws a cover it drew. */
export function coverKey(lib: Library, g: Group): string {
  const p = pictureOf(lib, g);
  return [shortName(lib, g), iconLabel(p.icon), p.colour].join("|");
}
