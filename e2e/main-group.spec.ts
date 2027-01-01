// Actions in a main group: the group itself and its sub-groups.
import { button, expect, expectAt, field, finish, menu, open, pick, test } from "./helpers";

test("Edit", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  const d = await menu(page, "Group Actions", "Edit group");
  await field(d, "Name").fill("Animals");
  await field(d, "Description").fill("All of them");
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.group("Animals").description).toBe("All of them");
  expect(stash.groupsOf("Sleeping Kitten")).toEqual(["Animals/Cats"]);
  await expect(page.locator(".gm-page-bar h2")).toHaveText("All groups › Animals");
});

test("New sub-group", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  const d = await menu(page, "Group Actions", "New sub-group");
  await field(d, "Name").fill("Birds");
  await finish(page, d, "Create");
  await stash.load();
  expect(stash.parent("Pets/Birds")).toBe("Pets");
  await expect(page.locator(".gm-band .gm-chip-on")).toHaveText("Birds (0)");
});

test("Mass-edit groups: only this group and its sub-groups", async ({ page, stash }) => {
  await open(page, stash, "Music");
  const d = await menu(page, "Group Actions", "Mass-edit groups");
  await expect(d.locator("tbody tr")).toHaveCount(6);
  await d.locator(`#gm-row-${stash.group("Music/Practice").id} input`).first().fill("Rehearsal");
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.groupsOf("Scale Practice")).toEqual(["Music/Rehearsal"]);
});

test("Mass-edit scenes: the group's and its sub-groups' scenes, another group for one", async ({ page, stash }) => {
  await open(page, stash, "Music");
  const d = await menu(page, "Scene Actions", "Mass-edit scenes");
  await expect(d.locator("tbody tr")).toHaveCount(8);
  const row = d.locator("tbody tr", { hasText: "Festival Recap" });
  await expect(row.locator(".gm-gs-toggle")).toHaveText("Music");
  await pick(row, 0, "Music/Live");
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.groupsOf("Festival Recap")).toEqual(["Music/Live"]);
});

test("Move: a sub-group to a main group that has one with that name", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  const d = await menu(page, "Group Actions", "Move a sub-group");
  await pick(d, 0, "Travel/Hiking");
  await pick(d, 1, "Sports");
  await button(d, "Move").click();
  await expect(d.getByText('"Sports/Hiking" already exists.')).toBeVisible();
  await finish(page, d, "Rename");
  await stash.load();
  expect(stash.groupsOf("Canyon Hike")).toEqual(["Sports/Hiking 2"]);
  expect(stash.groupsOf("Ridge Trail")).toEqual(["Sports/Hiking"]);
});

test("Merge: a sub-group into another, without a confirm step", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  const d = await menu(page, "Group Actions", "Merge sub-groups");
  await pick(d, 0, "Travel/Street Walks");
  await pick(d, 1, "Travel/City Trips");
  await finish(page, d, "Merge");
  await stash.load();
  expect(stash.find("Travel/Street Walks")).toBeUndefined();
  expect(stash.groupsOf("Street Walk")).toEqual(["Travel/City Trips"]);
  expect(stash.groupsOf("Old Town")).toEqual(["Travel/City Trips"]);
});

test("Review scenes in group", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  const d = await menu(page, "Scene Actions", "Review scenes in group");
  await expect(d.locator(".gm-queue-status")).toHaveText("1 of 1");
  await expect(d.locator(".modal-title")).toHaveText("Travel: World Map.mp4");
  await field(d, "Title").fill("The whole world");
  await finish(page, d, "Save last scene");
  await stash.load();
  expect(stash.scene("World Map").title).toBe("The whole world");
});

test("Review scenes in group and its sub-groups", async ({ page, stash }) => {
  await open(page, stash, "Music");
  const d = await menu(page, "Scene Actions", "Review scenes in group and its sub-groups");
  await expect(d.locator(".gm-queue-status")).toHaveText("1 of 8");
  await button(d, "Skip").click();
  await expect(d.locator(".gm-queue-status")).toHaveText("2 of 8 (1 skipped)");
  await finish(page, d, "Stop");
  expect(stash.log()).toEqual([]);
});

test("Review scenes without a sub-group", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  await page.locator(".gm-band .gm-chip").getByText("Scenes in main group only", { exact: true }).click();
  const d = await menu(page, "Scene Actions", "Review scenes without a sub-group");
  await expect(d.locator(".gm-queue-status")).toHaveText("1 of 1");
  await expect(d.locator(".modal-title")).toHaveText("Travel: World Map.mp4");
  await finish(page, d, "Stop");
  expect(stash.log()).toEqual([]);
});

test("Delete groups: this main group with its sub-groups, scenes end up without a group", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  const d = await menu(page, "Group Actions", "Delete groups");
  await expect(d.locator("tbody tr")).toHaveCount(3);
  await d.getByLabel("Pets", { exact: true }).check();
  await finish(page, d, "Delete");
  await stash.load();
  expect(stash.find("Pets")).toBeUndefined();
  expect(stash.find("Pets/Dogs")).toBeUndefined();
  expect(stash.groupsOf("Sleeping Kitten")).toEqual([]);
  expect(stash.groupsOf("Dog Beach")).toEqual(["Travel/Beach"]);
  await expect.poll(() => new URL(page.url()).pathname).toBe("/group-manager");
});

test("Move scenes: from the whole group and from one sub-group", async ({ page, stash }) => {
  await open(page, stash, "Sports");
  const d = await menu(page, "Scene Actions", "Move scenes");
  await pick(d, 1, "Music/Live");
  await expect(d.getByRole("checkbox", { name: "Stadium Concert" })).toBeDisabled();
  await d.getByRole("checkbox", { name: "Lake Swim" }).check();
  await pick(d, 0, "Sports/Running");
  await d.getByRole("checkbox", { name: "Gym Warmup" }).check();
  await expect(d.locator(".gm-here-pills .gm-pill")).toHaveText([/Gym Warmup/, /Lake Swim/]);
  await button(d, "Move").click();
  await button(d, "Move").click();
  await expect(d.getByLabel("Sports/Swimming")).toBeChecked();
  await finish(page, d, "Keep");
  await stash.load();
  expect(stash.groupsOf("Lake Swim")).toEqual(["Music/Live"]);
  expect(stash.groupsOf("Gym Warmup")).toEqual(["Music/Live", "Sports/Gym"]);
  expect(stash.groupsOf("Stadium Concert")).toEqual(["Music/Live", "Sports/Live"]);
  await expectAt(page, stash, "Sports");
});

test("Move scenes: the sub-groups a scene leaves are crossed out, in the list and the confirm step", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  const d = await menu(page, "Scene Actions", "Move scenes");
  await pick(d, 1, "Travel/Asia");
  const row = d.locator(".gm-scene-row", { hasText: "Beach Weekend" });
  await expect(row.locator(".gm-chip")).toHaveCount(2);
  await expect(row.locator(".gm-struck")).toHaveCount(0);
  await row.getByRole("checkbox").check();
  await expect(row.locator(".gm-struck")).toHaveCount(2);
  await button(d, "Move").click();
  await expect(d.locator("tbody .gm-struck")).toHaveText(["Travel/Beach", "Travel/Weekends"]);
  await button(d, "Back").click();
  await expect(row.getByRole("checkbox")).toBeChecked();
});

test("Move: Rename and Merge stay in place when a new name is typed", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  const d = await menu(page, "Group Actions", "Move a sub-group");
  await pick(d, 0, "Travel/Hiking");
  await pick(d, 1, "Sports");
  await button(d, "Move").click();
  const buttons = d.locator(".modal-footer button");
  await expect(buttons).toHaveText(["Back", "Rename", "Merge"]);
  await d.locator(".modal-body input").fill("Long walks");
  await expect(buttons).toHaveText(["Back", "Rename", "Merge"]);
  await expect(button(d, "Rename")).toHaveClass(/btn-primary/);
});

test("Mark for moving", async ({ page, stash }) => {
  await open(page, stash, "Sports");
  const d = await menu(page, "Scene Actions", "Mark for moving");
  await d.getByRole("checkbox", { name: "Trail Race" }).check();
  await d.getByRole("checkbox", { name: "Lake Swim" }).check();
  await finish(page, d, "Mark");
  expect(await stash.marked()).toEqual(["Sports: Lake Swim, Trail Race"]);
  expect(stash.log()).toEqual([]);
});

test("Bring scenes here: marked and found scenes, with a confirm step", async ({ page, stash }) => {
  await stash.mark("Sports", ["Trail Race", "Lake Swim"]);
  await open(page, stash, "Nature");
  const d = await menu(page, "Scene Actions", "Bring scenes here");
  await d.getByLabel("Sports, 2 scenes", { exact: true }).check();
  await d.getByText("Find scenes").click();
  await pick(d, 0, "Pets");
  await d.getByRole("checkbox", { name: "Dog Beach" }).check();
  await expect(d.locator(".gm-here-pills .gm-pill")).toHaveText([/Dog Beach/, /Lake Swim/, /Trail Race/]);
  await button(d, "Move").click();
  await expect(d.locator("tbody td:last-child")).toHaveText(["Pets/Dogs, Travel/Beach", "Sports/Swimming", "Sports/Running, Travel/Mountains"]);
  expect(stash.log()).toEqual([]);
  await button(d, "Move").click();
  await expect(d.getByLabel("Sports/Swimming")).toBeChecked();
  await finish(page, d, "Keep");

  await stash.load();
  expect(stash.groupsOf("Dog Beach")).toEqual(["Nature", "Travel/Beach"]);
  expect(stash.groupsOf("Lake Swim")).toEqual(["Nature"]);
  expect(stash.groupsOf("Trail Race")).toEqual(["Nature", "Travel/Mountains"]);
  expect(await stash.marked()).toEqual([]);
});

test("A group without sub-groups: one Review item, and no sub-groups to move or merge", async ({ page, stash }) => {
  await open(page, stash, "Gaming");
  await page.getByRole("button", { name: "Scene Actions", exact: true }).click();
  const items = page.locator(".gm-menu.show .dropdown-item");
  await expect(items.filter({ hasText: "Review" })).toHaveText(["Review scenes in group (2)"]);
  await page.getByRole("button", { name: "Group Actions", exact: true }).click();
  for (const name of ["Move a sub-group", "Merge sub-groups"]) await expect(items.getByText(name, { exact: true })).toHaveClass(/disabled/);
});
