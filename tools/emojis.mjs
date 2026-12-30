// Writes src/ui/emojis.json for the emoji picker: [emoji, words to search], in the usual order. Emoji 16+ are left out: most devices can't show them.
import { readFileSync, writeFileSync } from "node:fs";
const all = JSON.parse(readFileSync(new URL("../node_modules/emojibase-data/en/data.json", import.meta.url)));
const out = all
  .filter((e) => e.group !== undefined && e.group !== 2 && e.version < 16)
  .sort((a, b) => a.order - b.order)
  .map((e) => [e.emoji, [...new Set([e.label, ...(e.tags ?? [])].join(" ").toLowerCase().split(" "))].join(" ")]);
writeFileSync(new URL("../src/ui/emojis.json", import.meta.url), "[\n" + out.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n");
console.log(out.length, "emojis");
