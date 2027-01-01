import { describe, expect, test } from "vitest";
import { placeCards, type Card } from "../src/ui/masonry";
import { toggleCard } from "../src/ui/openCards";

const cards = (n: number, open: Record<number, number> = {}): Card[] => Array.from({ length: n }, (_, i) => ({ id: String(i), height: 100, extra: open[i] ?? 0 }));
const columns = (c: Card[], bottom: number, keep?: Map<string, number>) => placeCards(c, 3, 10, bottom, keep).places.map((p) => p.column);

describe("where the cards go", () => {
  test("all closed: a grid, also when the page scrolls", () => {
    expect(placeCards(cards(9), 3, 10, 250).places.map((p) => [p.column, p.y])).toEqual([0, 110, 220].flatMap((y) => [0, 1, 2].map((c) => [c, y])));
  });
  test("the card below an open one stays while it fits, otherwise it goes to the next column", () => {
    expect(columns(cards(4, { 0: 100 }), 400)).toEqual([0, 1, 2, 0]);
    expect(columns(cards(4, { 0: 250 }), 400)).toEqual([0, 1, 2, 1]);
  });
  test("a card that keeps its column stays there", () => {
    expect(columns(cards(4, { 0: 250, 3: 50 }), 400, new Map([["0", 0], ["3", 0]]))).toEqual([0, 1, 2, 0]);
  });
});

describe("which cards are open", () => {
  const ids = ["1", "2", "3"];
  test("closing one of all leaves the others open, and opening the last is all", () => {
    expect(toggleCard("all", "2", ids)).toEqual(["1", "3"]);
    expect(toggleCard(["1", "3"], "2", ids)).toBe("all");
    expect(toggleCard([], "1", ids)).toEqual(["1"]);
  });
});
