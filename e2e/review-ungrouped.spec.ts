import { button, chip, expect, finish, menu, open, test } from "./helpers";

test("Review ungrouped scenes: save and next, skip, delete, stop", async ({ page, stash }) => {
  await open(page, stash);
  let d = await menu(page, "Group Hierarchy", "Review ungrouped scenes");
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
  d = await menu(page, "Group Hierarchy", "Review ungrouped scenes");
  await expect(d.locator(".gm-queue-status")).toHaveText("1 of 3");
  expect(await clip()).not.toBe(second);
  await button(d, "Skip").click();
  await button(d, "Skip").click();
  await expect(d.locator(".gm-queue-status")).toHaveText("3 of 3 (2 skipped)");
  expect(await clip()).toBe(second);
  await finish(page, d, "Stop");
});
