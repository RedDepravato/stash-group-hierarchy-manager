import { button, chip, expect, expectToast, field, finish, menu, open, test } from "./helpers";

test("Review ungrouped scenes: save and next, skip, delete, stop", async ({ page, stash }) => {
  await open(page, stash);
  let d = await menu(page, "Actions", "Review ungrouped scenes");
  const status = d.locator(".gm-queue-status");
  const clip = async () => (await d.locator(".modal-title").innerText()).replace(/\.mp4$/, "");

  await expect(status).toHaveText("1 of 5");
  const first = await clip();
  await chip(d, "Home", "DIY").click();
  await button(d, "Save and next").click();
  await expect(status).toHaveText("2 of 5 (1 saved)");

  const second = await clip();
  await button(d, "Skip").click();
  await expect(status).toHaveText("3 of 5 (1 saved, 1 skipped)");

  const third = await clip();
  await button(d, "Delete").click();
  const ask = page.locator(".gm-confirm-modal");
  await expect(ask).toContainText("delete its video file from disk");
  await ask.getByRole("button", { name: "Delete" }).click();
  await expect(status).toHaveText("4 of 5 (1 saved, 1 skipped)");
  await finish(page, d, "Stop");

  await stash.load();
  expect(stash.groupsOf(first)).toEqual(["Home/DIY"]);
  expect(stash.groupsOf(second)).toEqual([]);
  expect(() => stash.scene(third)).toThrow();
  expect(stash.files()).not.toContain(`${third}.mp4`);
  expect(stash.files()).toContain(`${second}.mp4`);

  // the skipped scene comes last next time
  d = await menu(page, "Actions", "Review ungrouped scenes");
  await expect(d.locator(".gm-queue-status")).toHaveText("1 of 3");
  expect(await clip()).not.toBe(second);
  await button(d, "Skip").click();
  await button(d, "Skip").click();
  await expect(d.locator(".gm-queue-status")).toHaveText("3 of 3 (2 skipped)");
  expect(await clip()).toBe(second);
  await finish(page, d, "Stop");
});

test("Skip and Delete questions: Enter is the button in the question, and never saves", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  const d = await menu(page, "Scene Actions", "Review scenes in group and its sub-groups");
  const status = d.locator(".gm-queue-status");
  await chip(d, "Home", "DIY").click();
  await button(d, "Skip").click();
  await expect(page.locator(".gm-confirm-modal")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("2 of 3 (1 skipped)");
  await chip(d, "Home", "DIY").click();
  const clip = (await d.locator(".modal-title").innerText()).replace(/^.*: |\.mp4$/g, "");
  await button(d, "Delete").click();
  await expect(page.locator(".gm-confirm-modal")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("3 of 3 (1 skipped)");
  await finish(page, d, "Stop");
  await stash.load();
  expect(() => stash.scene(clip)).toThrow();
  expect(Object.values(stash.lib.scenes).filter((s) => s.groupIds.includes(stash.group("Home/DIY").id))).toHaveLength(1);
});

test("Enter in Title is Save and next, and Stop says how many scenes were saved", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  const d = await menu(page, "Scene Actions", "Review scenes in group and its sub-groups");
  await field(d, "Title").fill("Reviewed");
  await field(d, "Title").press("Enter");
  await expect(d.locator(".gm-queue-status")).toHaveText("2 of 3 (1 saved)");
  await finish(page, d, "Stop");
  await expectToast(page, "1 scene saved");
});
