// On a phone the two menus are behind one button.
import { expect, field, open, test, tick } from "./helpers";

test.use({ viewport: { width: 390, height: 800 } });

test("Actions: pick the menu, go back, then pick an item", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  await expect(page.locator(".gm-page-bar .gm-entry")).toHaveText(["Actions"]);
  await tick(page, ["Sleeping Kitten"]);
  await page.locator(".gm-page-bar .gm-entry").click();
  const items = page.locator(".gm-menu.show .dropdown-item");
  await expect(items).toHaveText(["Group Actions", "Scene Actions (1)"]);
  await items.getByText("Scene Actions (1)").click();
  await expect(items.first()).toHaveText("← Back");
  await expect(items.getByText("Move 1 scene", { exact: true })).toBeVisible();
  await items.getByText("← Back").click();
  await items.getByText("Group Actions").click();
  await items.getByText("Edit group", { exact: true }).click();
  await expect(field(page.getByRole("dialog"), "Name")).toHaveValue("Pets");
  await expect(items).toHaveCount(0);
});
