// The group picker's columns: tiles stay in A–Z order down the columns, split so the columns end up about the same
// height. The split depends on the library only, so a tile that grows (the + input) never moves tiles to another column.

/** A tile's height in rows, guessed from its sub-group names (about CHARS characters of chips fit on one row). */
const CHARS = 26;
export function tileWeight(subNames: string[], extraChip = true): number {
  const chars = subNames.reduce((n, s) => n + s.length + 4, extraChip ? 3 : 0);
  return 2 + Math.ceil(chars / CHARS);
}

/** Splits weights, in order, into at most n columns and returns the index where each column starts. */
export function splitColumns(weights: number[], n: number): number[][] {
  const cols: number[][] = [];
  if (!weights.length) return cols;
  n = Math.max(1, Math.min(n, weights.length));
  let left = weights.reduce((a, b) => a + b, 0);
  let i = 0;
  for (let c = 0; c < n; c++) {
    const target = left / (n - c);
    const col: number[] = [];
    let h = 0;
    // keep at least one tile for each column still to come
    while (i < weights.length && weights.length - i > n - c - 1) {
      if (col.length && h + weights[i] / 2 > target) break;
      h += weights[i];
      col.push(i++);
    }
    left -= h;
    cols.push(col);
  }
  while (i < weights.length) cols[cols.length - 1].push(i++);
  return cols;
}
