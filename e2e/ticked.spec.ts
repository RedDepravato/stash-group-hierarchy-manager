// Scenes ticked on the page with Stash's own checkboxes: the menu items about scenes use them.
import { button, choose, expect, expectToast, finish, menu, open, pick, test, tick } from "./helpers";

test("Move scenes: the ticked scenes are picked already, and more can be added", async ({ page, stash }) => {
  await open(page, stash, "Sports");
  await tick(page, ["Lake Swim", "Hill Climb"]);
  const d = await menu(page, "Scene Actions", "Move 2 scenes");
  const pills = d.locator(".gm-here-pills .gm-pill");
  await expect(pills).toHaveText([/Hill Climb/, /Lake Swim/]);
  await d.getByRole("button", { name: /^Remove Hill Climb/ }).click();
  await d.getByRole("checkbox", { name: "Gym Session" }).check();
  await expect(pills).toHaveText([/Gym Session/, /Lake Swim/]);
  await pick(d, 1, "Archive");
  await button(d, "Move").click();
  await button(d, "Move").click();
  await expect(d.getByText("2 scenes moved to Archive. Delete the empty group?")).toBeVisible();
  await finish(page, d, "Delete");
  await expectToast(page, "2 scenes moved to Archive, 1 group deleted");
  await expect(page.locator(".scene-card input:checked")).toHaveCount(0);
  await stash.load();
  expect(stash.groupsOf("Lake Swim")).toEqual(["Archive"]);
  expect(stash.groupsOf("Gym Session")).toEqual(["Archive"]);
  expect(stash.groupsOf("Hill Climb")).toEqual(["Sports/Cycling"]);
});

test("Scene Actions shows how many scenes are ticked", async ({ page, stash }) => {
  await open(page, stash, "Sports");
  await tick(page, ["Lake Swim", "Hill Climb"]);
  await expect(page.getByRole("button", { name: "Scene Actions (2)", exact: true })).toBeVisible();
});

test("Mark for moving: at once, without a window", async ({ page, stash }) => {
  await open(page, stash, "Sports");
  await tick(page, ["Trail Race", "Lake Swim"]);
  await choose(page, "Scene Actions", "Mark 2 scenes for moving");
  await expectToast(page, "2 scenes marked for moving");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".scene-card input:checked")).toHaveCount(0);
  expect(await stash.marked()).toEqual(["Sports: Lake Swim, Trail Race"]);
});

test("Mass-edit scenes: only the ticked ones", async ({ page, stash }) => {
  await open(page, stash, "Travel/Beach");
  await tick(page, ["Beach Day"]);
  const d = await menu(page, "Scene Actions", "Mass-edit 1 scene");
  await expect(d.locator("tbody tr")).toHaveCount(1);
  await d.locator("tbody input").fill("A day at the beach");
  await finish(page, d, "Save");
  await expectToast(page, "1 scene saved");
  await stash.load();
  expect(stash.scene("Beach Day").title).toBe("A day at the beach");
});

test("Mass-edit scenes in a main group: only the ticked ones, from its sub-groups", async ({ page, stash }) => {
  await open(page, stash, "Sports");
  await tick(page, ["Lake Swim", "Hill Climb"]);
  const d = await menu(page, "Scene Actions", "Mass-edit 2 scenes");
  await expect(d.locator("tbody tr")).toHaveCount(2);
  await d.locator("tbody tr", { hasText: "Lake Swim" }).locator("input").fill("Morning swim");
  await finish(page, d, "Save");
  await expectToast(page, "1 scene saved");
  await stash.load();
  expect(stash.scene("Lake Swim").title).toBe("Morning swim");
});

test("Review scenes: only the ticked ones, with a message at the end", async ({ page, stash }) => {
  await open(page, stash, "Sports");
  await tick(page, ["Lake Swim", "Hill Climb"]);
  const d = await menu(page, "Scene Actions", "Review 2 scenes");
  await expect(d.locator(".gm-queue-status")).toHaveText("1 of 2");
  await d.locator(".gm-scene-side input").first().fill("Reviewed");
  await button(d, "Save and next").click();
  await expect(d.locator(".gm-queue-status")).toHaveText("2 of 2 (1 saved)");
  await finish(page, d, "Skip");
  await expectToast(page, "1 scene saved");
});
