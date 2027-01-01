// What every end-to-end test starts from: a freshly seeded Stash, and short words for the plugin's windows.
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { GraphqlClient, type Exec } from "../src/client/graphql";
import { markScenes } from "../src/actions/scenes";
import type { Group, Library } from "../src/model/types";
import { connect, seed, type Target } from "../tools/seed";
import { docker, PLUGIN, target } from "./stash";

export { expect };

const LOG = `${PLUGIN}/log/changes.jsonl`;

/** The Stash behind the page, read through its API. */
export class Stash {
  exec: Exec;
  constructor(
    public lib: Library,
    private at: Target,
  ) {
    this.exec = connect(at.url);
  }
  async load(): Promise<this> {
    this.lib = await new GraphqlClient(this.exec).loadLibrary();
    return this;
  }
  find(name: string): Group | undefined {
    return Object.values(this.lib.groups).find((g) => g.name === name);
  }
  group(name: string): Group {
    const g = this.find(name);
    if (!g) throw new Error(`No group "${name}"`);
    return g;
  }
  parent(name: string): string | null {
    const p = this.group(name).parentId;
    return p && this.lib.groups[p].name;
  }
  scene(clip: string) {
    const s = Object.values(this.lib.scenes).find((x) => x.file === `${clip}.mp4`);
    if (!s) throw new Error(`No scene "${clip}"`);
    return s;
  }
  /** the names of the groups a scene is in */
  groupsOf(clip: string): string[] {
    return this.scene(clip).groupIds.map((id) => this.lib.groups[id].name).sort();
  }
  studioOf(clip: string): string | null {
    const id = this.scene(clip).studioId;
    return id && this.lib.studios[id].name;
  }
  /** the change log's lines since the test began */
  log(): { action: string; groups: unknown[]; scenes: unknown[]; error?: string }[] {
    const t = docker("exec", this.at.container, "sh", "-c", `cat ${LOG} 2>/dev/null || true`);
    return t.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  }
  /** scenes marked for moving, as "group: clips", newest first */
  async marked(): Promise<string[]> {
    const clip = (id: string) => this.lib.scenes[id].file.replace(".mp4", "");
    return (await new GraphqlClient(this.exec).getMarks()).map((b) => `${b.from ? this.lib.groups[b.from].name : "scene page"}: ${b.sceneIds.map(clip).sort().join(", ")}`);
  }
  async mark(group: string, clips: string[]) {
    await markScenes(new GraphqlClient(this.exec), this.lib, this.group(group).id, clips.map((c) => this.scene(c).id));
  }
  /** moves python3 away (and back), which the change log needs */
  python(there: boolean) {
    docker("exec", this.at.container, "sh", "-c", there ? "[ ! -e /python3.off ] || mv /python3.off /usr/bin/python3" : "mv /usr/bin/python3 /python3.off");
  }
  files(): string[] {
    return docker("exec", this.at.container, "ls", "/videos").split("\n");
  }
}

export const test = base.extend<{ settings: Record<string, unknown>; stash: Stash }>({
  /** the plugin's settings at the start, {} = nothing answered yet */
  settings: [{ covers: false }, { option: true }],
  baseURL: async ({}, use, info) => use(target(info.parallelIndex).url),
  stash: [
    async ({ page, settings }, use, info) => {
      const at = target(info.parallelIndex);
      const lib = await seed(at, { settings, loaded: Object.keys(settings).length > 0 });
      docker("exec", at.container, "rm", "-f", LOG);
      await page.route((u) => u.origin !== at.url && u.protocol.startsWith("http"), (r) => r.abort());
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.stack ?? String(e)));
      await use(new Stash(lib, at));
      expect(errors.filter((e) => e.includes("group-manager"))).toEqual([]);
    },
    { auto: true },
  ],
});

/** Opens the plugin's page: all groups, a main group, or a main group with one sub-group picked. */
export async function open(page: Page, stash: Stash, group?: string) {
  await page.goto(`/group-manager${group ? `/${stash.group(group).id}` : ""}`);
  await expect(page.getByRole("button", { name: /^(Group |Sub-group )?Actions$/ })).toBeVisible();
}

/** Ticks scenes on the page with Stash's own checkbox on their cards. */
export async function tick(page: Page, clips: string[]) {
  for (const c of clips) {
    const box = page.locator(".scene-card", { hasText: c }).locator("input.card-check");
    // an event, not a mouse click: the list can still be moving, and a click beside the box opens the scene
    await box.dispatchEvent("click");
    await expect(box).toBeChecked();
  }
}

/** Clicks an item in one of the plugin's menus that opens no window. */
export async function choose(page: Page, button: string, item: string) {
  await page.locator(".gm-entry", { hasText: new RegExp(`^${button}( \\(\\d+\\))?$`) }).click();
  await page.locator(".gm-menu.show .dropdown-item").getByText(item, { exact: true }).click();
}

/** The message at the top of the page. */
export const expectToast = (page: Page, text: string) => expect(page.locator(".gm-toast")).toHaveText(text);

/** Picks an item in one of the plugin's menus and returns the window it opens, once loaded. */
export async function menu(page: Page, button: "Actions" | "Group Actions" | "Sub-group Actions" | "Scene Actions", item: string): Promise<Locator> {
  await page.locator(".gm-entry", { hasText: new RegExp(`^${button}( \\(\\d+\\))?$`) }).click();
  await page.locator(".gm-menu.show .dropdown-item", { hasText: new RegExp(`^${item}( \\(\\d+( marked)?\\))?$`) }).click();
  return dialog(page);
}

/** The settings window, from the cog on the start page. */
export async function openSettings(page: Page): Promise<Locator> {
  await page.locator(".gm-page-bar").getByRole("button", { name: "Settings", exact: true }).click();
  return dialog(page);
}

/** The page's address: a group, or a main group with this sub-group picked. Stash's scene list adds its own query. */
export async function expectAt(page: Page, stash: Stash, main: string, sub?: string) {
  const path = `/group-manager/${stash.group(main).id}${sub ? `/${stash.group(sub).id}` : ""}`;
  await expect.poll(() => new URL(page.url()).pathname).toBe(path);
}

export async function dialog(page: Page): Promise<Locator> {
  const d = page.getByRole("dialog");
  await expect(d.locator(".modal-footer")).toBeVisible();
  return d;
}

export const button = (d: Locator, name: string) => d.locator(".modal-footer").getByRole("button", { name, exact: true });

/** The window's last click: it closes when everything is saved. */
export async function finish(page: Page, d: Locator, name: string) {
  await button(d, name).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Picks a group in the window's nth group dropdown by typing its name. */
export async function pick(d: Locator, n: number, group: string) {
  await d.locator(".gm-gs-toggle").nth(n).click();
  const search = d.locator(".gm-gs-menu.show .gm-gs-search");
  await search.fill(group);
  await search.press("Enter");
  await expect(d.locator(".gm-gs-toggle").nth(n)).toContainText(group);
}

/** A text field by its label. */
export const field = (d: Locator, label: string) => d.locator(".form-group", { has: d.page().getByText(label, { exact: true }) }).locator("input, textarea, select");

/** A main group's tile in Manage group(s) and the review queues. */
export const tile = (d: Locator, main: string) => d.locator(".gm-tile", { has: d.page().locator(".gm-tile-head").getByText(main, { exact: true }) });
export const chip = (d: Locator, main: string, sub: string) => tile(d, main).locator(".gm-chip").getByText(sub, { exact: true });
