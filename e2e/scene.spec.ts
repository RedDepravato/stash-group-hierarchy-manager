// Actions on a scene's own page.
import { button, chip, choose, dialog, expect, expectToast, field, finish, menu, open, pick, test, tile, type Stash } from "./helpers";
import type { Page } from "@playwright/test";

async function manage(page: Page, stash: Stash, clip: string) {
  await page.goto(`/scenes/${stash.scene(clip).id}`);
  await choose(page, "Scene Actions", "Manage group(s)");
  return dialog(page);
}

test("Manage group(s): move the scene to another group, with title and studio", async ({ page, stash }) => {
  const d = await manage(page, stash, "Beach Day");
  await chip(d, "Travel", "Beach").click();
  await chip(d, "Sports", "Swimming").click();
  await expect(d.locator(".gm-tree .text-danger", { hasText: "− Beach" })).toBeVisible();
  await expect(d.locator(".gm-tree .text-success", { hasText: "+ Swimming" })).toBeVisible();
  await field(d, "Title").fill("In the sea");
  await field(d, "Studio").selectOption({ label: "Test Studio C" });
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.groupsOf("Beach Day")).toEqual(["Sports/Swimming"]);
  expect(stash.scene("Beach Day").title).toBe("In the sea");
  expect(stash.studioOf("Beach Day")).toBe("Test Studio C");
});

test("Manage group(s): search, and pick with the keyboard", async ({ page, stash }) => {
  const d = await manage(page, stash, "Beach Day");
  await d.getByPlaceholder("Search").fill("swimm");
  await expect(d.locator(".gm-tile .gm-chip")).toHaveText(["Swimming"]);
  await chip(d, "Sports", "Swimming").focus();
  await page.keyboard.press("Enter");
  await expect(chip(d, "Sports", "Swimming")).toHaveAttribute("aria-pressed", "true");
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.groupsOf("Beach Day")).toEqual(["Sports/Swimming", "Travel/Beach"]);
});

test("Manage group(s): + makes a sub-group, + New group a main group", async ({ page, stash }) => {
  const d = await manage(page, stash, "Lake Swim");
  await tile(d, "Nature").getByRole("button", { name: "+" }).click();
  await tile(d, "Nature").locator("input").fill("Rivers");
  await tile(d, "Nature").locator("input").press("Enter");
  await expect(chip(d, "Nature", "Rivers")).toHaveClass(/gm-on/);
  await d.getByText("+ New group").click();
  const n = page.getByRole("dialog").filter({ has: page.locator(".modal-title", { hasText: "New group" }) });
  await field(n, "Name").fill("Summer");
  await n.getByRole("button", { name: "Create" }).click();
  await expect(n).toHaveCount(0);
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.groupsOf("Lake Swim")).toEqual(["Nature/Rivers", "Sports/Swimming", "Summer"]);
  expect(stash.group("Summer").parentId).toBeNull();
});

test("Move scene: out of one of its groups, and to a new sub-group", async ({ page, stash }) => {
  await page.goto(`/scenes/${stash.scene("Trail Race").id}`);
  let d = await menu(page, "Scene Actions", "Move scene");
  await expect(button(d, "Move")).toBeDisabled();
  await pick(d, 0, "Sports/Running");
  await pick(d, 1, "Nature");
  await finish(page, d, "Move");
  await expectToast(page, "1 scene moved to Nature");
  await stash.load();
  expect(stash.groupsOf("Trail Race")).toEqual(["Nature", "Travel/Mountains"]);

  d = await menu(page, "Scene Actions", "Move scene");
  await d.locator(".gm-gs-toggle").first().click();
  await d.locator(".gm-gs-menu.show").getByRole("button", { name: "All its groups", exact: true }).click();
  await d.locator(".gm-gs-toggle").nth(1).click();
  await d.locator(".gm-gs-menu.show").getByRole("button", { name: "New sub-group", exact: true }).click();
  await field(d, "Name").fill("Races");
  await finish(page, d, "Move");
  await stash.load();
  expect(stash.groupsOf("Trail Race")).toHaveLength(1);
  expect(stash.groupsOf("Trail Race")[0]).toMatch(/\/Races$/);
});

test("Mark for moving: the scene leaves all its groups when it's moved", async ({ page, stash }) => {
  await page.goto(`/scenes/${stash.scene("Gym Warmup").id}`);
  await choose(page, "Scene Actions", "Mark for moving");
  await expectToast(page, "1 scene marked for moving");
  await open(page, stash, "Archive");
  const d = await menu(page, "Scene Actions", "Bring scenes here");
  await d.getByRole("checkbox", { name: "Gym Warmup" }).check();
  await button(d, "Move").click();
  await finish(page, d, "Move");
  await stash.load();
  expect(stash.groupsOf("Gym Warmup")).toEqual(["Archive"]);
});
