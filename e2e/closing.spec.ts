// Closing a window with unsaved changes, and what happens after a save that empties a group.
import { button, chip, choose, dialog, expect, expectToast, field, finish, menu, open, pick, test } from "./helpers";

test("Unsaved changes: ×, Escape and a click outside ask first, Cancel doesn't", async ({ page, stash }) => {
  await open(page, stash);
  const ask = page.getByText("Discard unsaved changes?");
  let d = await menu(page, "Actions", "New group");
  await field(d, "Name").fill("Crafts");
  for (const close of [() => d.locator(".modal-header .close").click(), () => page.keyboard.press("Escape"), () => page.mouse.click(5, 500)]) {
    await close();
    await expect(ask).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ask).toHaveCount(0);
    await expect(d).toBeVisible();
  }
  await finish(page, d, "Cancel");

  d = await menu(page, "Actions", "New group");
  await field(d, "Name").fill("Crafts");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(d).toHaveCount(0);
  expect((await stash.load()).find("Crafts")).toBeUndefined();
});

test("Another sub-group after a change: asks first", async ({ page, stash }) => {
  await open(page, stash, "Pets/Cats");
  const d = await menu(page, "Sub-group Actions", "Edit sub-group");
  await field(d, "Description").fill("Purrs");
  const other = async () => {
    await d.locator(".gm-gs-toggle").first().click();
    await d.locator(".gm-gs-menu.show .gm-gs-search").fill("Dogs");
    await d.locator(".gm-gs-menu.show .gm-gs-search").press("Enter");
  };
  const ask = page.locator(".gm-confirm-modal");
  await other();
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(field(d, "Description")).toHaveValue("Purrs");
  await other();
  await ask.getByRole("button", { name: "Discard" }).click();
  await expect(field(d, "Name")).toHaveValue("Dogs");
  await expect(field(d, "Description")).toHaveValue("");
});

test("Discard unsaved changes: with the keyboard", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "New group");
  await field(d, "Name").fill("A/B");
  await expect(d.getByText('No "/" in names')).toBeVisible();
  await expect(button(d, "Create")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Discard" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(d).toHaveCount(0);
});

test("Merge's confirm step: Cancel asks too, and nothing is saved", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "Merge");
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

test("Merge's confirm step: Back, and the corrected scenes are kept", async ({ page, stash }) => {
  await open(page, stash);
  const d = await menu(page, "Actions", "Merge");
  await pick(d, 0, "Sports");
  await pick(d, 1, "Travel");
  await button(d, "Merge").click();
  await expect(d.locator(".modal-title")).toHaveText("Merge Sports into Travel");
  const remove = d.locator(".gm-dups tr", { hasText: "Trail Race" }).getByRole("button", { name: "Remove Running" });
  await remove.click();
  await button(d, "Back").click();
  await expect(d.locator(".gm-gs-toggle").nth(0)).toContainText("Sports");
  await expect(d.locator(".gm-gs-toggle").nth(1)).toContainText("Travel");
  await button(d, "Merge").click();
  await expect(d.locator(".gm-dups tr", { hasText: "Trail Race" })).toBeVisible();
  await expect(remove).toHaveCount(0);
  expect(stash.log()).toEqual([]);
});

test("Escape at the empty groups keeps them, and the message still comes", async ({ page, stash }) => {
  await open(page, stash, "Home/DIY");
  const d = await menu(page, "Scene Actions", "Move scenes");
  await d.getByRole("checkbox", { name: "Shelf Build" }).check();
  await pick(d, 1, "Archive");
  await button(d, "Move").click();
  await button(d, "Move").click();
  await expect(d.getByText("1 scene moved to Archive. Delete the empty group?")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectToast(page, "1 scene moved to Archive");
  expect((await stash.load()).find("Home/DIY")).toBeTruthy();
});

test("A group left empty is offered for deletion, and Keep keeps it", async ({ page, stash }) => {
  await page.goto(`/scenes/${stash.scene("Shelf Build").id}`);
  await choose(page, "Scene Actions", "Manage group(s)");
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
