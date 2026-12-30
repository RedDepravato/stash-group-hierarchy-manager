// Group Actions on the main groups view: across all groups.
import { button, expect, expectAt, field, finish, menu, open, pick, test } from "./helpers";

test("New group", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "New group");
  await field(d, "Name").fill("cooking");
  await expect(d.getByText('"Cooking" already exists')).toBeVisible();
  await expect(button(d, "Create")).toBeDisabled();
  await field(d, "Name").fill("Crafts");
  await field(d, "Description").fill("Things to make");
  await finish(page, d, "Create");
  await stash.load();
  expect(stash.group("Crafts")).toMatchObject({ parentId: null, description: "Things to make" });
  await expectAt(page, stash, "Crafts");
});

test("Mass-edit groups", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "Mass-edit groups");
  const row = (name: string) => d.locator(`#gm-row-${stash.group(name).id} input`);
  await row("Music").nth(0).fill("Concerts");
  await row("Pets/Dogs").nth(0).fill("Puppies");
  await row("Travel/Asia").nth(1).fill("Far away");
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.parent("Concerts/Live")).toBe("Concerts");
  expect(stash.find("Music/Live")).toBeUndefined();
  expect(stash.groupsOf("Puppy Training")).toEqual(["Pets/Puppies"]);
  expect(stash.group("Travel/Asia").description).toBe("Far away");
  expect(stash.lib.filters.map((f) => f.name)).toContain("Concerts – all");
});

test("Move", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "Move");
  await pick(d, 0, "Travel");
  await expect(d.getByText("A main group with sub-groups can't be moved")).toBeVisible();
  await pick(d, 0, "Gaming");
  await pick(d, 1, "Home");
  await expect(d.locator(".gm-mt-new")).toHaveText(["Gaming", "Puzzle Level.mp4", "Racing Final.mp4"]);
  await finish(page, d, "Move");
  await stash.load();
  expect(stash.parent("Home/Gaming")).toBe("Home");
  expect(stash.groupsOf("Puzzle Level")).toEqual(["Home/Gaming"]);
  await expectAt(page, stash, "Home", "Home/Gaming");
});

test("Merge: two main groups, with corrected scenes in the confirm step", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "Merge");
  await pick(d, 0, "Sports");
  await pick(d, 1, "Travel");
  await button(d, "Merge").click();
  await expect(d.getByText("You're now merging Sports into Travel")).toBeVisible();
  await expect(d.locator(".modal-title")).toHaveText("Merge Sports into Travel");
  await expect(d.locator(".gm-dups tbody td:first-child")).toHaveText(["Trail Race.mp4"]);
  await d.getByText("Already in several sub-groups (4)").click();
  await expect(d.locator(".gm-dups tbody td:first-child")).toHaveText(["Trail Race.mp4", "Beach Weekend.mp4", "Coast Road.mp4", "Gym Warmup.mp4", "Snow Hike.mp4"]);
  expect(stash.log()).toEqual([]);

  const subs = (clip: string) => d.locator(".gm-dups tr", { hasText: clip });
  await subs("Trail Race").getByRole("button", { name: "Remove Running" }).click();
  await subs("Gym Warmup").locator("input").fill("foot");
  await subs("Gym Warmup").locator("input").press("Enter");
  await page.keyboard.press("Escape"); // closes the list, not the window
  await finish(page, d, "Merge");

  await stash.load();
  expect(stash.find("Sports")).toBeUndefined();
  expect(stash.parent("Travel/Cycling")).toBe("Travel");
  expect(stash.groupsOf("Ridge Trail")).toEqual(["Travel/Hiking"]);
  expect(stash.groupsOf("Trail Race")).toEqual(["Travel/Mountains"]);
  expect(stash.groupsOf("Gym Warmup")).toEqual(["Travel/Football", "Travel/Gym", "Travel/Running"]);
  expect(stash.groupsOf("Stadium Concert")).toEqual(["Music/Live", "Travel/Live"]);
  expect(stash.log().map((l) => l.action)).toEqual(["mergeGroups"]);
  await expectAt(page, stash, "Travel");
});

test("Delete groups: says how many scenes will have no group", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "Delete groups");
  await d.getByLabel("Pets", { exact: true }).check();
  await expect(d.getByText("2 scenes will have no group")).toBeVisible();
  await pick(d, 0, "Archive");
  await expect(d.getByText(/will have no group/)).toHaveCount(0);
});

test("Delete groups: a main group takes its sub-groups with it, scenes go to the picked group", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "Delete groups");
  await expect(d.locator(".gm-gs-toggle")).toHaveText("<No group (ungrouped)>");
  await d.getByLabel("Pets", { exact: true }).check();
  await expect(d.getByLabel("Pets/Cats")).toBeChecked();
  await expect(d.locator(".gm-gs-toggle")).toHaveText("<No group (ungrouped)>");
  await d.getByLabel("Music/Piano").check();
  await expect(d.locator(".gm-gs-toggle")).toHaveText("Music (main group)");
  await pick(d, 0, "Archive");
  await finish(page, d, "Delete");
  await stash.load();
  for (const name of ["Pets", "Pets/Cats", "Pets/Dogs", "Music/Piano"]) expect(stash.find(name)).toBeUndefined();
  expect(stash.groupsOf("Sleeping Kitten")).toEqual(["Archive"]);
  expect(stash.groupsOf("Dog Beach")).toEqual(["Archive", "Travel/Beach"]);
  expect(stash.groupsOf("Piano Sonata")).toEqual(["Archive"]);
  expect(stash.log().map((l) => l.action)).toEqual(["deleteGroups"]);
});
