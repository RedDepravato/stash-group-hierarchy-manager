// The icons to choose from for a group.
import { describe, expect, it } from "vitest";
import * as solid from "@fortawesome/free-solid-svg-icons";
import { GraphqlClient } from "../src/client/graphql";
import { addIcons, BUILT_IN, iconChoices, NO_ICONS, removeIcon, toggleIcon } from "../src/model/icons";

const A = { name: "a", svg: "<svg>a</svg>" }, B = { name: "b", svg: "<svg>b</svg>" };
const labels = (...x: Parameters<typeof iconChoices>) => iconChoices(...x).map((c) => c.label);

describe("Icons", () => {
  it("the built-in ones exist, each once", () => {
    expect(BUILT_IN.filter((b) => !(b.icon in solid))).toEqual([]);
    expect(new Set(BUILT_IN.map((b) => b.icon)).size).toBe(BUILT_IN.length);
    expect(new Set(BUILT_IN.map((b) => b.label)).size).toBe(BUILT_IN.length);
  });

  it("the user's own come first, and the same file is added once", () => {
    const l = addIcons(addIcons(NO_ICONS, [A, B]), [A]);
    expect(labels(l).slice(0, 3)).toEqual(["a", "b", "Layers"]);
    expect(NO_ICONS.own).toEqual([]);
  });

  it("one that is turned off is no choice, until it's turned on again", () => {
    const off = toggleIcon(NO_ICONS, "faStar");
    expect(labels(off)).not.toContain("Star");
    expect(labels(toggleIcon(off, "faStar"))).toContain("Star");
  });

  it("a group keeps an icon that is turned off or deleted", () => {
    const l = removeIcon(toggleIcon(addIcons(NO_ICONS, [A, B]), "faStar"), A.svg);
    expect(labels(l, ["faStar"])).toContain("Star");
    expect(iconChoices(l, [A.svg, A.svg])[0]).toEqual({ icon: A.svg, label: "Current icon" });
    expect(labels(l, [A.svg])[1]).toBe("b");
    expect(labels(l)).not.toContain("a");
  });

  it("saved as text, and read back. Nothing saved: no changes to the list", async () => {
    let ui: Record<string, unknown> = {};
    const c = new GraphqlClient(async (q, v) => (q.startsWith("mutation") ? (ui = { groupManagerIcons: v!.v }) : { configuration: { ui } }));
    expect(await c.getIcons()).toEqual(NO_ICONS);
    const l = { own: [A], off: ["faStar"] };
    await c.setIcons(l);
    expect(typeof ui.groupManagerIcons).toBe("string");
    expect(await c.getIcons()).toEqual(l);
  });
});
