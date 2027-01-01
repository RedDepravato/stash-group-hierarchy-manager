// Where the main groups' cards go. Each stays in its own column if it ends above the bottom of the screen, otherwise it goes to
// the column where it ends highest.
export interface Card {
  id: string;
  /** closed */
  height: number;
  /** its open part, 0 when closed */
  extra: number;
}
export interface Place {
  column: number;
  y: number;
}

/** `bottom`: the screen's, from the top of the cards. `keep`: the columns of cards that stay where they are. */
export function placeCards(cards: Card[], columns: number, gap: number, bottom: number, keep: Map<string, number> = new Map()): { places: Place[]; height: number } {
  const ends = Array<number>(columns).fill(0);
  const places = cards.map((c, i) => {
    const own = i % columns;
    // closed cards in a row are as high as the highest, like in a grid
    const row = cards.slice(i - own, i - own + columns);
    const height = Math.max(...row.map((x) => x.height)) + c.extra;
    let column = keep.get(c.id) ?? own;
    if (!keep.has(c.id) && ends[own] + height > bottom) {
      const best = Math.min(...ends);
      if (ends[own] - best > 1) column = ends.indexOf(best);
    }
    const y = ends[column];
    ends[column] = y + height + gap;
    return { column, y };
  });
  return { places, height: Math.max(0, ...ends.map((e) => e - gap)) };
}
