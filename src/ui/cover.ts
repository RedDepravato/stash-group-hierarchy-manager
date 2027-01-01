// Covers drawn in the browser: 1280x720, the group's colour, its icon (Font Awesome or emoji) and its own name.
import { PluginApi } from "../shim/api";
import type { CoverDrawer } from "../client/types";
import type { Picture } from "../model/types";
import { isSvg, isUpload } from "../actions/picture";

/** An uploaded icon (SVG code or an image data URL) as an image. SVG is sized from its viewBox when it has no width
 *  and height. Null if it can't be drawn. */
export function loadIcon(code: string): Promise<HTMLImageElement | null> {
  const url = isSvg(code) ? svgUrl(code) : code;
  return url ? img(url) : Promise.resolve(null);
}

/** SVG code as an image address, null when it isn't valid. */
export function svgUrl(code: string): string | null {
  const doc = new DOMParser().parseFromString(code, "image/svg+xml");
  const svg = doc.documentElement;
  if (svg.nodeName.toLowerCase() !== "svg" || doc.getElementsByTagName("parsererror").length) return null;
  if (!svg.getAttribute("xmlns")) svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const vb = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  // (a percentage is no size)
  const size = (k: string, n: number) => (/%/.test(svg.getAttribute(k) ?? "") ? 0 : parseFloat(svg.getAttribute(k) ?? "")) || vb[n] || 512;
  const w = size("width", 2), h = size("height", 3);
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
}

const plain = new Map<string, Promise<boolean>>();
/** An SVG in one colour: it is drawn white, as a black one can't be seen on a cover. */
export function isPlain(code: string): Promise<boolean> {
  let p = plain.get(code);
  if (!p) plain.set(code, (p = loadIcon(code).then((i) => !!i && oneColour(i)).catch(() => false)));
  return p;
}
function oneColour(image: HTMLImageElement): boolean {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const ctx = c.getContext("2d")!;
  const s = 96 / Math.max(image.naturalWidth, image.naturalHeight);
  ctx.drawImage(image, 0, 0, image.naturalWidth * s, image.naturalHeight * s);
  const d = ctx.getImageData(0, 0, 96, 96).data;
  let first = -1;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue; // an edge: its colour isn't exact
    if (first < 0) first = i;
    else if ([0, 1, 2].some((k) => Math.abs(d[i + k] - d[first + k]) > 24)) return false;
  }
  return first >= 0;
}

function img(url: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img.naturalWidth && img.naturalHeight ? img : null);
    img.onerror = () => res(null);
    img.src = url;
  });
}

export function faIcon(name: string): [number, number, unknown, unknown, string | string[]] | null {
  const def = PluginApi.libraries.FontAwesomeSolid[name];
  return def?.icon ?? null;
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
  return `rgb(${c.join(",")})`;
}

function lines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  if (ctx.measureText(text).width <= width) return [text];
  const w = text.split(" ");
  let best = [text], diff = Infinity;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(" "), b = w.slice(i).join(" ");
    const d = Math.abs(a.length - b.length);
    if (d < diff) [best, diff] = [[a, b], d];
  }
  return best;
}

export async function drawCanvas(canvas: HTMLCanvasElement, name: string, p: Picture): Promise<void> {
  const svg = isUpload(p.icon) ? await loadIcon(p.icon) : null;
  const W = 1280, H = 720;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, shade(p.colour, 0.1));
  bg.addColorStop(1, shade(p.colour, -0.75));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(350, 360, 0, 350, 360, 330);
  glow.addColorStop(0, shade(p.colour, 0.45));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // icon in a 450 box centred at (350, 360)
  const BOX = 450;
  const icon = faIcon(p.icon);
  ctx.fillStyle = "#fff";
  if (svg) {
    const s = BOX / Math.max(svg.naturalWidth, svg.naturalHeight);
    const w = svg.naturalWidth * s, h = svg.naturalHeight * s;
    if (isSvg(p.icon) && (await isPlain(p.icon))) {
      const white = document.createElement("canvas");
      white.width = white.height = BOX;
      const wc = white.getContext("2d")!;
      wc.drawImage(svg, (BOX - w) / 2, (BOX - h) / 2, w, h);
      wc.globalCompositeOperation = "source-in";
      wc.fillStyle = "#fff";
      wc.fillRect(0, 0, BOX, BOX);
      ctx.drawImage(white, 350 - BOX / 2, 360 - BOX / 2);
    } else ctx.drawImage(svg, 350 - w / 2, 360 - h / 2, w, h);
  } else if (isUpload(p.icon)) {
    // unreadable upload: no icon
  } else if (icon) {
    const [w, h, , , path] = icon;
    const s = BOX / Math.max(w, h);
    ctx.save();
    ctx.translate(350 - (w * s) / 2, 360 - (h * s) / 2);
    ctx.scale(s, s);
    for (const d of Array.isArray(path) ? path : [path]) ctx.fill(new Path2D(d));
    ctx.restore();
  } else {
    ctx.font = "300px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(p.icon, 350, 380);
  }

  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  let size = 120;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  let ls: string[] = [];
  for (; size > 40; size -= 4) {
    ctx.font = `900 ${size}px ${font}`;
    ls = lines(ctx, name, 560);
    if (ls.every((l) => ctx.measureText(l).width <= 560)) break;
  }
  const lh = size * 1.05;
  const top = 360 - (ls.length * lh + 40) / 2 + size * 0.82;
  ls.forEach((l, i) => ctx.fillText(l, 656, top + i * lh));
  ctx.fillStyle = shade(p.colour, 0.55);
  ctx.fillRect(660, top + (ls.length - 1) * lh + 34, 110, 7);
}

export const drawCover: CoverDrawer = async ({ name, picture }) => {
  const c = document.createElement("canvas");
  await drawCanvas(c, name, picture);
  return c.toDataURL("image/jpeg", 0.88);
};
