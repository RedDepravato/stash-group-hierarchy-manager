// The plugin's page itself: tiles, chips and addresses.
import { button, choose, expect, expectAt, expectToast, finish, menu, open, pick, test } from "./helpers";
import type { Page } from "@playwright/test";

test("Main groups as tiles, with their sub-groups behind the caret", async ({ page, stash }) => {
  await page.goto("/");
  await page.locator(".gm-nav:visible").click();
  await expect(page.locator(".gm-main")).toHaveCount(10);
  const travel = page.locator(".gm-main", { hasText: "Travel" });
  await expect(travel).toContainText("27 scenes • 21 sub-groups");
  await expect(page.locator(".gm-main", { hasText: "Gaming" })).toContainText("2 scenes • No sub-groups");
  await travel.locator(".gm-main-caret").hover();
  await expect(travel.locator(".gm-main-subs a:visible")).toHaveCount(21);
  await travel.locator(".gm-main-text > .gm-main-link").click();
  await expectAt(page, stash, "Travel");
});

test("The caret's list shows what fits, and the rest after a click", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 300 });
  await page.goto("/group-manager");
  const travel = page.locator(".gm-main", { hasText: "Travel" });
  await travel.locator(".gm-main-caret").hover();
  const pills = travel.locator(".gm-main-subs a:visible");
  const more = travel.getByRole("button", { name: /^Show \d+ remaining sub-groups$/ });
  await expect(more).toBeVisible();
  expect(await pills.count()).toBeLessThan(21);
  await more.click();
  await expect(pills).toHaveCount(21);
  await expect(more).toBeHidden();
});

test("Chips pick sub-groups, and the address keeps them", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  const cards = page.locator(".scene-card");
  const chip = (name: string) => page.locator(".gm-band .gm-chip").getByText(name, { exact: true });
  const [pets, cats, dogs] = ["Pets", "Pets/Cats", "Pets/Dogs"].map((n) => stash.group(n).id);
  await expect(cards).toHaveCount(3);
  await expect(cards.filter({ hasText: "Sleeping Kitten" }).locator(".gm-card-subs")).toHaveText("Cats");
  await chip("Dogs (2)").click();
  await expect(cards).toHaveCount(2);
  await expect(page).toHaveURL(new RegExp(`/group-manager/${pets}/${dogs}(\\?|$)`));
  await chip("Cats (1)").click({ modifiers: ["Shift"] });
  await expect(cards).toHaveCount(3);
  await expect(page).toHaveURL(new RegExp(`/group-manager/${pets}/${dogs},${cats}(\\?|$)`));
  // two sub-groups: Group Actions is about the main group
  await page.locator(".gm-entry", { hasText: /^Group Actions$/ }).click();
  await expect(page.locator(".gm-menu.show").getByText("Edit group (Pets)", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator(".gm-band .gm-chip-on")).toHaveText(["Cats (1)", "Dogs (2)"]);
  // a sub-group's own address opens its main group with it picked
  await page.goto(`/group-manager/${cats}`);
  await expect(page).toHaveURL(new RegExp(`/group-manager/${pets}/${cats}(\\?|$)`));
});

test("Card size: the main groups and the scenes each remember theirs", async ({ page, stash }) => {
  const width = (sel: string) => page.locator(sel).first().evaluate((e) => e.getBoundingClientRect().width);
  await open(page, stash);
  const tile = await width(".gm-main");
  await page.getByLabel("Card size").fill("3");
  await expect.poll(() => width(".gm-main")).toBeGreaterThan(tile + 100);
  await page.reload();
  await expect(page.getByLabel("Card size")).toHaveValue("3");
  await expect.poll(() => width(".gm-main")).toBeGreaterThan(tile + 100);

  await open(page, stash, "Pets");
  const slider = page.locator("input.zoom-slider");
  await expect(slider).toHaveValue("1");
  await slider.fill("0");
  await expect(page).toHaveURL(/[?&]z=0/);
  await page.locator(".gm-band .gm-chip").getByText("Dogs (2)", { exact: true }).click();
  await expect(page).toHaveURL(/[?&]z=0/);
  await expect(slider).toHaveValue("0");
  await open(page, stash, "Travel");
  await expect(slider).toHaveValue("0");
});

test("Scenes in main group only: just the main group's own scenes, on the page and in Move scenes", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  await page.locator(".gm-band .gm-chip").getByText("Scenes in main group only", { exact: true }).click();
  const cards = page.locator(".scene-card");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("World Map");
  const d = await menu(page, "Scene Actions", "Move scenes");
  await expect(d.locator(".gm-scene-row")).toHaveCount(1);
  await d.getByRole("checkbox", { name: "World Map" }).check();
  await pick(d, 0, "Travel/Museums");
  await button(d, "Move").click();
  await finish(page, d, "Move");
  await expect(page.getByText("No scenes without a sub-group")).toBeVisible();
  await stash.load();
  expect(stash.groupsOf("World Map")).toEqual(["Travel/Museums"]);
});

test("A group's description is on its page", async ({ page, stash }) => {
  await stash.exec("mutation($i: GroupUpdateInput!) { groupUpdate(input: $i) { id } }", { i: { id: stash.group("Pets").id, synopsis: "Furry friends" } });
  await open(page, stash, "Pets");
  await expect(page.getByText("Furry friends")).toBeVisible();
  await page.locator(".gm-band .gm-chip").getByText("Dogs (2)", { exact: true }).click();
  await expect(page.getByText("Furry friends")).toHaveCount(0);
});

test("A sub-group pill picked with Enter keeps the focus", async ({ page, stash }) => {
  await open(page, stash, "Pets");
  const dogs = page.locator(".gm-band .gm-chip").getByText("Dogs (2)", { exact: true });
  await dogs.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".scene-card")).toHaveCount(2);
  await expect(dogs).toBeFocused();
});

test("Search finds main groups and sub-groups", async ({ page, stash }) => {
  await open(page, stash);
  await page.getByLabel("Search groups").fill("lak");
  await expect(page.locator(".gm-main b")).toHaveText(["Nature", "Travel"]);
  await expect(page.locator(".gm-found")).toHaveText(["Lakes", "Lakes"]);
  await page.locator(".gm-main", { hasText: "Nature" }).locator(".gm-found a").click();
  await expectAt(page, stash, "Nature", "Nature/Lakes");
});

const item = async (page: Page, text: string) => {
  await page.locator(".gm-entry", { hasText: /^Scene Actions/ }).click();
  await expect(page.locator(".gm-menu.show").getByText(text, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
};

test("Actions follow the search: only the scenes the page shows", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  await page.locator(".gm-page .filtered-list-toolbar input").first().fill("beach");
  await expect(page.locator(".scene-card")).toHaveCount(3);
  await item(page, "Mass-edit 3 scenes");
  const d = await menu(page, "Scene Actions", "Move 3 scenes");
  await expect(d.locator(".gm-scene-row")).toHaveCount(3);
  await expect(d.locator(".gm-here-pills .gm-pill")).toHaveText([/Beach Day/, /Beach Weekend/, /Dog Beach/]);
});

test("Actions follow several sub-groups: scenes leave only those", async ({ page, stash }) => {
  const url = `/group-manager/${stash.group("Travel").id}/${stash.group("Travel/Beach").id},${stash.group("Travel/Hiking").id}`;
  await page.goto(url);
  const n = await page.locator(".scene-card").first().waitFor().then(() => page.locator(".scene-card").count());
  await choose(page, "Scene Actions", `Mark ${n} scenes for moving`);
  await expectToast(page, `${n} scenes marked for moving`);
  expect((await stash.marked()).map((m) => m.split(":")[0]).sort()).toEqual(["Travel/Beach", "Travel/Hiking"]);

  const d = await menu(page, "Scene Actions", `Move ${n} scenes`);
  await expect(d.locator(".gm-scene-row")).toHaveCount(n);
  await pick(d, 0, "Archive");
  await button(d, "Move").click();
  await button(d, "Move").click();
  await finish(page, d, "Keep");
  await stash.load();
  expect(stash.groupsOf("Beach Day")).toEqual(["Archive"]);
  expect(stash.groupsOf("Beach Weekend")).toEqual(["Archive", "Travel/Weekends"]);
});
