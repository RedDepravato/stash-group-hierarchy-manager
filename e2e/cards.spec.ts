// Cards that open with their sub-groups, where the cards go, and what the scene cards show.
import { expect, open, test } from "./helpers";
import type { Page } from "@playwright/test";

const card = (page: Page, name: string) => page.locator(".gm-main").filter({ has: page.getByText(name, { exact: true }).and(page.locator("b")) });
const arrow = (page: Page, name: string) => page.getByRole("button", { name: `Sub-groups of ${name}`, exact: true });
const pills = (page: Page, name: string) => card(page, name).locator(".gm-main-grow a:visible");
const at = async (page: Page, name: string) => {
  const b = (await card(page, name).boundingBox())!;
  return [Math.round(b.x), Math.round(b.y)];
};

test("The arrow opens and closes a card, and the page remembers it", async ({ page, stash }) => {
  await open(page, stash);
  await arrow(page, "Travel").click();
  await expect(pills(page, "Travel")).toHaveCount(21);
  await expect(card(page, "Travel").locator(".gm-main-subs")).toHaveCount(0);
  await page.reload();
  await expect(pills(page, "Travel")).toHaveCount(21);
  await expect(pills(page, "Pets")).toHaveCount(0);
  await arrow(page, "Travel").click();
  await expect(pills(page, "Travel")).toHaveCount(0);
  // the hover list comes back once the mouse has left
  await expect(card(page, "Travel").locator(".gm-main-subs")).toBeHidden();
  await page.getByLabel("Search groups").hover();
  await arrow(page, "Travel").hover();
  await expect(card(page, "Travel").locator(".gm-main-subs")).toBeVisible();
});

test("Show sub-groups opens all cards, and closing one unticks it", async ({ page, stash }) => {
  await open(page, stash);
  const box = page.getByLabel("Show sub-groups");
  await box.check();
  await expect(pills(page, "Travel")).toHaveCount(21);
  await expect(pills(page, "Pets")).toHaveCount(2);
  await arrow(page, "Travel").click();
  await expect(box).not.toBeChecked();
  await expect(pills(page, "Travel")).toHaveCount(0);
  await expect(pills(page, "Pets")).toHaveCount(2);
  await page.reload();
  await expect(pills(page, "Pets")).toHaveCount(2);
  await expect(box).not.toBeChecked();
  await arrow(page, "Travel").click();
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(pills(page, "Pets")).toHaveCount(0);
});

test("A card pushed below the screen moves to another column, the opened one stays", async ({ page, stash }) => {
  await open(page, stash);
  await expect(card(page, "Travel")).toBeVisible();
  // five columns, and just room for the two rows
  const end = await card(page, "Travel").evaluate((e) => Math.ceil(e.getBoundingClientRect().bottom));
  await page.setViewportSize({ width: page.viewportSize()!.width, height: end + 20 });
  const [cooking, family, nature] = [await at(page, "Cooking"), await at(page, "Family"), await at(page, "Nature")];
  expect(nature[0]).toBe(cooking[0]);
  await arrow(page, "Cooking").click();
  await expect.poll(() => at(page, "Nature")).toEqual([family[0], nature[1]]);
  expect(await at(page, "Cooking")).toEqual(cooking);
  await arrow(page, "Cooking").click();
  await expect.poll(() => at(page, "Nature")).toEqual(nature);
});

test("Scene cards: no group button, and with two sub-groups picked only those are named", async ({ page, stash }) => {
  await open(page, stash, "Travel");
  const scene = page.locator(".scene-card", { hasText: "Snow Hike" });
  await expect(scene.locator(".gm-card-subs .gm-chip")).toHaveText(["Hiking", "Snow"]);
  await expect(page.locator(".scene-card .group-count")).toHaveCount(0);
  const pill = (name: string) => page.locator(".gm-band .gm-chip").getByText(new RegExp(`^${name} \\(\\d+\\)$`));
  await pill("Snow").click();
  await expect(scene.locator(".gm-card-subs")).toHaveCount(0);
  await pill("Beach").click({ modifiers: ["Shift"] });
  await expect(scene.locator(".gm-card-subs .gm-chip")).toHaveText(["Snow"]);
});
