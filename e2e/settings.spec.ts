import { button, dialog, expect, field, finish, menu, open, openSettings, test, type Stash } from "./helpers";

const uncovered = (stash: Stash) => Object.values(stash.lib.groups).filter((g) => !g.hasCover).map((g) => g.name);
const RED = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const setCover = (stash: Stash, name: string) => stash.exec("mutation($i: GroupUpdateInput!) { groupUpdate(input: $i) { id } }", { i: { id: stash.group(name).id, front_image: RED } });

test.describe("nothing answered yet", () => {
  test.use({ settings: {} });
  test("First page load asks about covers, and draws one for every group", async ({ page, stash }) => {
    await page.goto("/");
    const d = await dialog(page);
    await expect(d.locator(".modal-title")).toHaveText("Group Hierarchy Manager: draw group covers?");
    await finish(page, d, "Draw covers");
    expect(uncovered(await stash.load())).toEqual([]);
    await open(page, stash);
    await expect(page.locator(".gm-main")).toHaveCount(10);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("No thanks to covers: nothing is drawn, and it isn't asked again", async ({ page, stash }) => {
    await page.goto("/");
    await finish(page, await dialog(page), "No thanks");
    await open(page, stash);
    await expect(page.locator(".gm-main")).toHaveCount(10);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(uncovered(await stash.load())).toHaveLength(Object.keys(stash.lib.groups).length);
  });
});

test("Settings: the menu item and the Groups page's filter", async ({ page, stash }) => {
  const nav = page.locator(".gm-nav:visible");
  const cards = page.locator(".group-card");
  await page.goto("/groups");
  await expect(nav).toHaveCount(1);
  await expect(cards).toHaveCount(10);

  await open(page, stash);
  const d = await openSettings(page);
  await d.getByLabel("Add Group Hierarchy to menu").uncheck();
  await d.getByLabel("Stash's Groups page shows only main groups").uncheck();
  await finish(page, d, "Save");
  await expect(nav).toHaveCount(0);
  await page.goto("/groups");
  await expect(cards).toHaveCount(40);
});

test.describe("covers on", () => {
  test.use({ settings: { covers: true } });

  test("A new sub-group gets a cover, a custom one stays", async ({ page, stash }) => {
    await open(page, stash, "Pets");
    let d = await menu(page, "Group Actions", "New sub-group");
    await field(d, "Name").fill("Birds");
    await finish(page, d, "Create");
    await stash.load();
    expect(stash.group("Pets/Birds")).toMatchObject({ hasCover: true });

    d = await menu(page, "Sub-group Actions", "Edit sub-group");
    await d.getByLabel("Custom cover image").check();
    const chooser = page.waitForEvent("filechooser");
    await d.getByRole("button", { name: "Upload image" }).click();
    await (await chooser).setFiles({ name: "red.png", mimeType: "image/png", buffer: Buffer.from(RED.split(",")[1], "base64") });
    await finish(page, d, "Save");
    expect((await stash.load()).group("Pets/Birds").coverKey).toBe("custom");
  });

  test("Re-draw all cover images: replaces covers from elsewhere", async ({ page, stash }) => {
    await setCover(stash, "Cooking");
    const before = (await stash.load()).group("Cooking").coverUrl;
    await open(page, stash);
    const d = await openSettings(page);
    await d.getByRole("button", { name: "Re-draw all cover images" }).click();
    await page.getByRole("button", { name: "Replace every cover" }).click();
    await expect(d.locator(".gm-saving")).toBeVisible();
    await expect(d.locator(".gm-saving")).toHaveCount(0, { timeout: 45_000 });
    await finish(page, d, "Cancel");
    await stash.load();
    expect(uncovered(stash)).toEqual([]);
    expect(stash.group("Cooking").coverUrl).not.toBe(before);
    expect(stash.group("Cooking").coverKey).not.toBeNull();
  });
});

test("Covers turned on in Stash's own settings: asks about the groups there are", async ({ page, stash }) => {
  await page.goto("/settings?tab=plugins");
  await page.locator(".setting-group", { hasText: "Group Hierarchy Manager (" }).locator(".setting-group-collapse-button").click();
  await page.locator("#plugin-group-manager-covers").check({ force: true }); // the switch is drawn over its checkbox
  const d = await dialog(page);
  await expect(d.locator(".modal-title")).toHaveText("Re-draw cover images?");
  await button(d, "Re-draw").click();
  await page.getByRole("button", { name: "Keep covers from elsewhere" }).last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 45_000 });
  expect(uncovered(await stash.load())).toEqual([]);
});
