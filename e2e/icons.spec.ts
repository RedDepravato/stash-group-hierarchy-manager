import { expect, field, finish, menu, open, openSettings, test } from "./helpers";

test.use({ settings: { covers: true } });

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><path d="M0 0H20V10H0Z"/></svg>';
const file = (name: string, text: string) => ({ name, mimeType: "image/svg+xml", buffer: Buffer.from(text) });

test("Icons: upload an SVG, turn off a built-in one, and use the SVG on a new group", async ({ page, stash }) => {
  await open(page, stash);
  let d = await openSettings(page);
  const chooser = page.waitForEvent("filechooser");
  await d.getByRole("button", { name: "Upload SVG" }).click();
  await (await chooser).setFiles([file("box.svg", SVG), file("broken.svg", "no image")]);
  await expect(d.getByText("broken.svg is not an SVG image")).toBeVisible();
  await expect(d.getByRole("button", { name: "Delete icon box" })).toBeVisible();
  await d.getByRole("button", { name: "Star", exact: true }).click();
  await finish(page, d, "Save");

  await open(page, stash); // read from Stash again
  d = await menu(page, "Actions", "New group");
  await field(d, "Name").fill("Birds");
  await expect(d.getByRole("button", { name: "Heart", exact: true })).toBeVisible();
  await d.getByRole("button", { name: "box", exact: true }).click();
  await expect(d.getByRole("button", { name: "Star", exact: true })).toHaveCount(0);
  await finish(page, d, "Create");
  expect((await stash.load()).group("Birds")).toMatchObject({ hasCover: true, picture: { icon: SVG } });

  // deleted from the choices: the group keeps it
  await open(page, stash);
  d = await openSettings(page);
  await d.getByRole("button", { name: "Delete icon box" }).click();
  await finish(page, d, "Save");
  await open(page, stash, "Birds");
  d = await menu(page, "Group Actions", "Edit group");
  await expect(d.getByRole("button", { name: "Current icon" })).toHaveAttribute("aria-pressed", "true");
});
