// Closing a window with unsaved changes, and what happens after a save that empties a group.
import { button, chip, dialog, expect, field, finish, menu, open, pick, test } from "./helpers";

test("Unsaved changes: ×, Escape and a click outside ask first, Cancel doesn't", async ({ page, stash }) => {
  await open(page, stash);
  const ask = page.getByText("Discard unsaved changes?");
  let d = await menu(page, "Group Actions", "New group");
  await field(d, "Name").fill("Crafts");
  for (const close of [() => d.locator(".modal-header .close").click(), () => page.keyboard.press("Escape"), () => page.mouse.click(5, 500)]) {
    await close();
    await expect(ask).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ask).toHaveCount(0);
    await expect(d).toBeVisible();
  }
  await finish(page, d, "Cancel");

  d = await menu(page, "Group Actions", "New group");
  await field(d, "Name").fill("Crafts");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(d).toHaveCount(0);
  expect((await stash.load()).find("Crafts")).toBeUndefined();
});

test("Merge's confirm step: Cancel asks too, and nothing is saved", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Group Actions", "Merge");
  await pick(d, 0, "Pets");
  await pick(d, 1, "Nature");
  await button(d, "Merge").click();
  await expect(d.getByText("You're now merging Pets into Nature")).toBeVisible();
  await button(d, "Cancel").click();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(d).toHaveCount(0);
  expect(stash.log()).toEqual([]);
  expect((await stash.load()).find("Pets/Dogs")).toBeTruthy();
});

test("A group left empty is offered for deletion, and Keep keeps it", async ({ page, stash }) => {
  await page.goto(`/scenes/${stash.scene("Shelf Build").id}`);
  await page.getByRole("button", { name: "Manage group(s)" }).click();
  const d = await dialog(page);
  await chip(d, "Home", "DIY").click();
  await button(d, "Save").click();
  await expect(d.getByLabel("Home/DIY")).toBeChecked();
  await finish(page, d, "Keep");
  await stash.load();
  expect(stash.find("Home/DIY")).toBeTruthy();
  expect(stash.groupsOf("Shelf Build")).toEqual([]);
  expect(stash.log().map((l) => l.action)).toEqual(["setSceneGroups"]);
});
