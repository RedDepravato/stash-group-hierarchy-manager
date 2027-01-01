import type { Page } from "@playwright/test";
import { button, expect, expectToast, field, finish, menu, open, openSettings, test, type Stash } from "./helpers";

const RED = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const setCover = (stash: Stash, name: string) => stash.exec("mutation($i: GroupUpdateInput!) { groupUpdate(input: $i) { id } }", { i: { id: stash.group(name).id, front_image: RED } });
const cover = async (page: Page, stash: Stash, name: string) => (await (await page.request.get(stash.group(name).coverUrl!)).body()).toString("base64");
const save = (stash: Stash, mode: string, name: string) => stash.exec("mutation($i: SaveFilterInput!) { saveFilter(input: $i) { id } }", { i: { mode, name, find_filter: { q: "mine" }, object_filter: {} } });
const filters = async (stash: Stash, mode: string) => ((await stash.exec(`{ findSavedFilters(mode: ${mode}) { name } }`)).findSavedFilters as { name: string }[]).map((f) => f.name);

test.describe("covers on", () => {
  test.use({ settings: { covers: true } });
  test("A cover set in Stash over a drawn one stays", async ({ page, stash }) => {
    await open(page, stash);
    let d = await menu(page, "Actions", "New group");
    await field(d, "Name").fill("Birds");
    await finish(page, d, "Create");
    await stash.load();
    await stash.exec("mutation($i: GroupUpdateInput!) { groupUpdate(input: $i) { id } }", { i: { id: stash.group("Birds").id, front_image: RED } });
    await open(page, stash, "Birds");
    d = await menu(page, "Group Actions", "Edit group");
    await field(d, "Name").fill("Wild birds");
    await finish(page, d, "Save");
    const g = (await stash.load()).group("Wild birds");
    const r = await page.request.get(g.coverUrl!);
    expect((await r.body()).toString("base64")).toBe(RED.split(",")[1]);
  });

  test("A cover set in Stash over a drawn one is a custom image in the edit windows, and can be drawn again", async ({ page, stash }) => {
    await open(page, stash);
    let d = await menu(page, "Actions", "New group");
    await field(d, "Name").fill("Birds");
    await finish(page, d, "Create");
    await stash.load();
    await setCover(stash, "Birds");
    await open(page, stash);
    d = await menu(page, "Actions", "Mass-edit groups");
    await d.getByRole("button", { name: "Cover of Birds", exact: true }).click();
    await expect(d.getByLabel("Custom cover image")).toBeChecked();
    await finish(page, d, "Cancel");
    await open(page, stash, "Birds");
    d = await menu(page, "Group Actions", "Edit group");
    await expect(d.getByLabel("Custom cover image")).toBeChecked();
    await expect(button(d, "Save")).toBeDisabled();
    await d.getByLabel("Custom cover image").uncheck();
    await d.getByRole("button", { name: "Plane", exact: true }).click();
    await finish(page, d, "Save");
    expect(await cover(page, await stash.load(), "Birds")).not.toBe(RED.split(",")[1]);
    expect(stash.log().map((l) => l.action)).toContain("replaceCover");
  });

  test("Without python3: Replace every cover asks first, also in Stash's own settings", async ({ page, stash }) => {
    await setCover(stash, "Cooking");
    stash.python(false);
    try {
      await page.goto("/settings?tab=plugins");
      await page.locator(".setting-group", { hasText: "Group Hierarchy Manager (" }).locator(".setting-group-collapse-button").click();
      const ask = page.locator(".gm-confirm-modal");
      const replace = async () => {
        await page.getByRole("button", { name: "Re-draw all cover images" }).click();
        await page.getByRole("button", { name: "Replace every cover" }).click();
        await expect(ask).toContainText("your old covers can't be kept");
      };
      await replace();
      await ask.getByRole("button", { name: "Cancel" }).click();
      await expect(ask).toHaveCount(0);
      expect(await cover(page, await stash.load(), "Cooking")).toBe(RED.split(",")[1]);
      await replace();
      await ask.getByRole("button", { name: "Continue" }).click();
      await expect(page.locator(".gm-toast")).toContainText("covers drawn", { timeout: 45_000 });
      expect(await cover(page, await stash.load(), "Cooking")).not.toBe(RED.split(",")[1]);
    } finally {
      stash.python(true);
    }
  });
});

test("Filters of the user's own stay", async ({ page, stash }) => {
  await save(stash, "SCENES", "Favourites – all");
  await stash.exec("mutation { configureUISetting(key: \"groupManagerMainFilter\", value: \"{}\") }");
  for (const f of (await stash.exec("{ findSavedFilters(mode: GROUPS) { id } }")).findSavedFilters) await stash.exec("mutation($i: DestroyFilterInput!) { destroySavedFilter(input: $i) }", { i: { id: f.id } });
  await save(stash, "GROUPS", "Main groups");
  await open(page, stash);
  let d = await menu(page, "Actions", "New group");
  await field(d, "Name").fill("Birds");
  await finish(page, d, "Create");
  await open(page, stash); // it went to the new group
  d = await openSettings(page);
  await d.getByLabel("Stash's Groups page shows only main groups").uncheck();
  await finish(page, d, "Save");
  expect(await filters(stash, "SCENES")).toContain("Favourites – all");
  expect(await filters(stash, "GROUPS")).toEqual(["Main groups"]);
});

test("Without python3: saves work, and a delete asks first", async ({ page, stash }) => {
  stash.python(false);
  try {
    await open(page, stash);
    let d = await menu(page, "Actions", "New group");
    await field(d, "Name").fill("Birds");
    await finish(page, d, "Create");
    await expectToast(page, "Birds created. Changes are not logged, because the change log needs python3");
    await open(page, stash);
    d = await menu(page, "Actions", "Delete groups");
    await d.getByLabel("Archive", { exact: true }).check();
    await d.locator(".modal-footer").getByRole("button", { name: "Delete", exact: true }).click();
    const ask = page.locator(".gm-confirm-modal");
    await expect(ask).toContainText("no record of what is deleted");
    await ask.getByRole("button", { name: "Cancel" }).click();
    expect((await stash.load()).find("Archive")).toBeDefined();
    await d.locator(".modal-footer").getByRole("button", { name: "Delete", exact: true }).click();
    await ask.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect((await stash.load()).find("Archive")).toBeUndefined();
    expect(stash.log()).toEqual([]);
  } finally {
    stash.python(true);
  }
});
