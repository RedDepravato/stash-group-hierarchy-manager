// Actions with one sub-group picked.
import { button, expect, expectAt, field, finish, menu, open, pick, test } from "./helpers";

test("Edit", async ({ page, stash }) => {
  await open(page, stash, "Music/Live");
  const d = await menu(page, "Sub-group Actions", "Edit sub-group");
  await field(d, "Name").fill("On stage");
  await field(d, "Description").fill("With an audience");
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.group("Music/On stage").description).toBe("With an audience");
  expect(stash.groupsOf("Rooftop")).toEqual(["Music/On stage"]);
});

test("Move: it becomes a main group", async ({ page, stash }) => {
  await open(page, stash, "Sports/Gym");
  const d = await menu(page, "Sub-group Actions", "Move sub-group");
  await d.locator(".gm-gs-toggle").nth(1).click();
  await d.locator(".gm-gs-menu.show").getByRole("button", { name: "Main group", exact: true }).click();
  await finish(page, d, "Move");
  await stash.load();
  expect(stash.group("Gym").parentId).toBeNull();
  expect(stash.groupsOf("Gym Warmup")).toEqual(["Gym", "Sports/Running"]);
  await expectAt(page, stash, "Gym");
});

test("Merge into: the sub-group with the same name is picked already", async ({ page, stash }) => {
  await open(page, stash, "Nature/Lakes");
  const d = await menu(page, "Sub-group Actions", "Merge sub-group");
  await expect(d.locator(".gm-gs-toggle").nth(1)).toContainText("Travel/Lakes");
  await finish(page, d, "Merge");
  await stash.load();
  expect(stash.find("Nature/Lakes")).toBeUndefined();
  expect(stash.groupsOf("Mirror Lake")).toEqual(["Travel/Lakes"]);
  await expectAt(page, stash, "Travel", "Travel/Lakes");
});

test("Mass-edit scenes", async ({ page, stash }) => {
  await open(page, stash, "Travel/Beach");
  const d = await menu(page, "Scene Actions", "Mass-edit scenes");
  await expect(d.locator("tbody tr")).toHaveCount(3);
  const row = (clip: string) => d.locator("tbody tr", { hasText: clip });
  await row("Beach Day").locator("input").fill("A day at the beach");
  await row("Dog Beach").locator("select").selectOption({ label: "Test Studio C" });
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.scene("Beach Day").title).toBe("A day at the beach");
  expect(stash.studioOf("Dog Beach")).toBe("Test Studio C");
});

test("Mass-edit scenes: another group for a scene", async ({ page, stash }) => {
  await open(page, stash, "Travel/Beach");
  const d = await menu(page, "Scene Actions", "Mass-edit scenes");
  const row = d.locator("tbody tr", { hasText: "Dog Beach" });
  await expect(row.locator(".gm-gs-toggle")).toHaveCount(2);
  const at = (await row.locator(".gm-gs-toggle").allTextContents()).findIndex((t) => t.includes("Travel/Beach"));
  await pick(row, at, "Travel/Islands");
  await finish(page, d, "Save");
  await stash.load();
  expect(stash.groupsOf("Dog Beach")).toEqual(["Pets/Dogs", "Travel/Islands"]);
});

test("Mass-edit scenes: one studio for all, and groups added and removed", async ({ page, stash }) => {
  await open(page, stash, "Travel/Beach");
  const d = await menu(page, "Scene Actions", "Mass-edit scenes");
  await d.locator("thead select").selectOption({ label: "Test Studio B" });
  const day = d.locator("tbody tr", { hasText: "Beach Day" });
  await day.getByRole("button", { name: "+" }).click();
  await d.locator(".gm-gs-menu.show .gm-gs-search").fill("Family/Holidays");
  await d.locator(".gm-gs-menu.show .gm-gs-search").press("Enter");
  await expect(day.locator(".gm-gs-toggle")).toHaveCount(2);
  const weekend = d.locator("tbody tr", { hasText: "Beach Weekend" });
  await weekend.locator(".gm-gs-toggle", { hasText: "Travel/Beach" }).click();
  await d.locator(".gm-gs-menu.show").getByRole("button", { name: "Remove from this group" }).click();
  await expect(weekend.getByText("Removed from Travel/Beach")).toBeVisible();
  await finish(page, d, "Save");
  await stash.load();
  for (const c of ["Beach Day", "Beach Weekend", "Dog Beach"]) expect(stash.studioOf(c)).toBe("Test Studio B");
  expect(stash.groupsOf("Beach Day")).toEqual(["Family/Holidays", "Travel/Beach"]);
  expect(stash.groupsOf("Beach Weekend")).toEqual(["Travel/Weekends"]);
  expect(stash.groupsOf("Dog Beach")).toEqual(["Pets/Dogs", "Travel/Beach"]);
});

test("Move scenes: all of them, and the emptied sub-group is deleted", async ({ page, stash }) => {
  await open(page, stash, "Travel/Snow");
  const d = await menu(page, "Scene Actions", "Move scenes");
  await pick(d, 1, "Nature/Forest");
  await d.getByLabel("All", { exact: true }).check();
  await button(d, "Move").click();
  await button(d, "Move").click();
  await expect(d.getByText(/Delete the empty group/)).toBeVisible();
  await expect(d.getByLabel("Travel/Snow")).toBeChecked();
  await finish(page, d, "Delete");
  await stash.load();
  expect(stash.find("Travel/Snow")).toBeUndefined();
  expect(stash.groupsOf("Ski Lift")).toEqual(["Nature/Forest"]);
  expect(stash.groupsOf("Snow Hike")).toEqual(["Nature/Forest", "Travel/Hiking"]);
});

test("Move scenes: one scene to a new sub-group", async ({ page, stash }) => {
  await open(page, stash, "Travel/Beach");
  const d = await menu(page, "Scene Actions", "Move scenes");
  await d.locator(".gm-gs-toggle").nth(1).click();
  await d.locator(".gm-gs-menu.show").getByRole("button", { name: "New sub-group", exact: true }).click();
  await field(d, "Name").fill("Sunbathing");
  await d.getByLabel("Beach Day").check();
  await button(d, "Move").click();
  await finish(page, d, "Move");
  await stash.load();
  expect(stash.groupsOf("Beach Day")).toEqual(["Travel/Sunbathing"]);
  expect(stash.groupsOf("Dog Beach")).toEqual(["Pets/Dogs", "Travel/Beach"]);
});

test("Review scenes in sub-group", async ({ page, stash }) => {
  await open(page, stash, "Pets/Dogs");
  const d = await menu(page, "Scene Actions", "Review scenes in sub-group");
  await expect(d.locator(".gm-queue-status")).toHaveText("1 of 2");
  const clip = (await d.locator(".modal-title").innerText()).replace(/^.*: |\.mp4$/g, "");
  await field(d, "Studio").selectOption({ label: "Test Studio B" });
  await field(d, "Title").fill("Good dog");
  await button(d, "Save and next").click();
  await expect(d.locator(".gm-queue-status")).toHaveText("2 of 2 (1 saved)");
  await finish(page, d, "Stop");
  await stash.load();
  expect(stash.scene(clip).title).toBe("Good dog");
  expect(stash.studioOf(clip)).toBe("Test Studio B");
});

test("Delete: the scenes go to the main group", async ({ page, stash }) => {
  await open(page, stash, "Travel/Snow");
  const d = await menu(page, "Sub-group Actions", "Delete sub-group");
  await expect(d.locator(".gm-gs-toggle").nth(1)).toHaveText("Travel (main group)");
  await finish(page, d, "Delete");
  const snow = stash.group("Travel/Snow").id;
  const clips = Object.values(stash.lib.scenes).filter((s) => s.groupIds.includes(snow)).map((s) => s.file.replace(".mp4", ""));
  await stash.load();
  expect(stash.find("Travel/Snow")).toBeUndefined();
  expect(clips.length).toBeGreaterThan(0);
  for (const c of clips) expect(stash.groupsOf(c)).toContain("Travel");
  await expectAt(page, stash, "Travel");
});

test("Mark for moving", async ({ page, stash }) => {
  await open(page, stash, "Travel/Beach");
  const d = await menu(page, "Scene Actions", "Mark for moving");
  await d.getByLabel("All", { exact: true }).check();
  await finish(page, d, "Mark");
  expect(await stash.marked()).toEqual(["Travel/Beach: Beach Day, Beach Weekend, Dog Beach"]);
});

test("Bring scenes here: one of the marked scenes, the others stay marked", async ({ page, stash }) => {
  await stash.mark("Travel/Beach", ["Beach Day", "Beach Weekend", "Dog Beach"]);
  await open(page, stash, "Nature/Lakes");
  const d = await menu(page, "Scene Actions", "Bring scenes here");
  await d.getByRole("checkbox", { name: "Beach Day" }).check();
  await button(d, "Move").click();
  await finish(page, d, "Move");
  await stash.load();
  expect(stash.groupsOf("Beach Day")).toEqual(["Nature/Lakes"]);
  expect(stash.groupsOf("Dog Beach")).toEqual(["Pets/Dogs", "Travel/Beach"]);
  expect(await stash.marked()).toEqual(["Travel/Beach: Beach Weekend, Dog Beach"]);
});

test("New sub-group: next to the picked one, in the same main group", async ({ page, stash }) => {
  await open(page, stash, "Pets/Cats");
  const d = await menu(page, "Sub-group Actions", "New sub-group");
  await field(d, "Name").fill("Birds");
  await finish(page, d, "Create");
  await stash.load();
  expect(stash.parent("Pets/Birds")).toBe("Pets");
  await expectAt(page, stash, "Pets", "Pets/Birds");
});

test("Another sub-group can be picked in every window", async ({ page, stash }) => {
  await open(page, stash, "Pets/Cats");
  for (const item of ["Move sub-group", "Merge sub-group", "Delete sub-group", "Mass-edit scenes", "Move scenes", "Mark for moving", "Bring scenes here", "Edit sub-group"]) {
    const d = await menu(page, item.endsWith("sub-group") ? "Sub-group Actions" : "Scene Actions", item);
    await expect(d.locator(".gm-gs-toggle").first()).toContainText("Pets/Cats");
    await pick(d, 0, "Pets/Dogs");
    if (item === "Mass-edit scenes") await expect(d.locator("tbody tr")).toHaveCount(2);
    if (item !== "Edit sub-group") {
      await d.getByRole("button", { name: "Cancel", exact: true }).click();
      const discard = page.getByRole("button", { name: "Discard", exact: true });
      await expect(async () => {
        if (await discard.isVisible()) await discard.click();
        await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 500 });
      }).toPass();
      continue;
    }
    await field(d, "Description").fill("Good dogs");
    await finish(page, d, "Save");
  }
  await stash.load();
  expect(stash.group("Pets/Dogs").description).toBe("Good dogs");
  expect(stash.group("Pets/Cats").description).toBe("");
});
