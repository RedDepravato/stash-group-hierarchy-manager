// A scene's own page: Manage group(s), and the Group Hierarchy menu.
import { button, chip, dialog, expect, field, finish, menu, open, test, tile, type Stash } from "./helpers";
import type { Page } from "@playwright/test";

async function manage(page: Page, stash: Stash, clip: string) {
  await page.goto(`/scenes/${stash.scene(clip).id}`);
  await page.getByRole("button", { name: "Manage group(s)" }).click();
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

test("Group Hierarchy menu: the review queue opens from here too", async ({ page, stash }) => {
  await page.goto(`/scenes/${stash.scene("Beach Day").id}`);
  const d = await menu(page, "Group Hierarchy", "Review ungrouped scenes");
  await expect(d.locator(".gm-queue-status")).toHaveText("1 of 5");
  await finish(page, d, "Stop");
});

test("Mark for moving: the scene leaves all its groups when it's moved", async ({ page, stash }) => {
  await page.goto(`/scenes/${stash.scene("Gym Warmup").id}`);
  await page.getByRole("button", { name: "Mark for moving" }).click();
  await expect(page.getByRole("button", { name: "Marked for moving" })).toBeDisabled();
  await open(page, stash, "Archive");
  const d = await menu(page, "Group Actions", "Move scenes here");
  await d.getByRole("checkbox", { name: "Gym Warmup" }).check();
  await button(d, "Move").click();
  await finish(page, d, "Move");
  await stash.load();
  expect(stash.groupsOf("Gym Warmup")).toEqual(["Archive"]);
});
