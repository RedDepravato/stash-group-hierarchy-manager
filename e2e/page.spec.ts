// The plugin's page itself: tiles, chips and addresses.
import { expect, expectAt, open, test } from "./helpers";

test("Main groups as tiles, with their sub-groups behind the caret", async ({ page, stash }) => {
  await page.goto("/");
  await page.locator(".gm-nav:visible").click();
  await expect(page.locator(".gm-main")).toHaveCount(10);
  const travel = page.locator(".gm-main", { hasText: "Travel" });
  await expect(travel).toContainText("27 scenes • 21 sub-groups");
  await expect(page.locator(".gm-main", { hasText: "Gaming" })).toContainText("2 scenes • No sub-groups");
  await travel.locator(".gm-main-caret").hover();
  await expect(travel.getByText("+11 more sub-groups")).toBeVisible();
  await travel.locator(".gm-main-text > .gm-main-link").click();
  await expectAt(page, stash, "Travel");
});

test("Chips pick sub-groups, and the address keeps them", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  const cards = page.locator(".scene-card");
  const chip = (name: string) => page.locator(".gm-band .gm-chip").getByText(name, { exact: true });
  const [pets, cats, dogs] = ["Pets", "Pets/Cats", "Pets/Dogs"].map((n) => stash.group(n).id);
  await expect(cards).toHaveCount(3);
  await expect(cards.filter({ hasText: "Sleeping Kitten" }).locator(".gm-card-subs")).toHaveText("Cats");
  await chip("Dogs").click();
  await expect(cards).toHaveCount(2);
  await expect(page).toHaveURL(new RegExp(`/group-manager/${pets}/${dogs}(\\?|$)`));
  await chip("Cats").click({ modifiers: ["Shift"] });
  await expect(cards).toHaveCount(3);
  await expect(page).toHaveURL(new RegExp(`/group-manager/${pets}/${dogs},${cats}(\\?|$)`));
  // two sub-groups: Actions is about the main group
  await page.locator(".gm-entry", { hasText: /Actions$/ }).click();
  await expect(page.locator(".gm-menu.show").getByText("Edit group", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator(".gm-band .gm-chip-on")).toHaveText(["Cats", "Dogs"]);
  // a sub-group's own address opens its main group with it picked
  await page.goto(`/group-manager/${cats}`);
  await expect(page).toHaveURL(new RegExp(`/group-manager/${pets}/${cats}(\\?|$)`));
});
