// The mocked library: main groups, same-name sub-groups under different mains, scenes in several groups,
// ungrouped scenes, an empty group, filters and covers in the state the plugin leaves them.
import type { Group, Library } from "../src/model/types";

type G = [id: string, name: string, parent: string | null];
const GROUPS: G[] = [
  ["1", "Music", null],
  ["2", "Music/Live", "1"],
  ["3", "Music/Covers", "1"],
  ["4", "Music/Podcasts", "1"],
  ["10", "Sports", null],
  ["11", "Sports/Live", "10"],
  ["12", "Sports/Running", "10"],
  ["20", "Travel", null],
  ["21", "Travel/Live", "20"],
  ["22", "Travel/Covers", "20"],
  ["30", "Cooking", null],
  ["40", "Family", null],
  ["50", "Archive", null], // empty
];

// scene id -> group ids
const SCENES: Record<string, string[]> = {
  "100": ["2"],
  "101": ["2", "11"], // in two mains' Live
  "102": ["3"],
  "103": ["4"],
  "104": ["1"], // main group's own scene
  "110": ["11"],
  "111": ["12"],
  "112": ["12", "30"],
  "120": ["21"],
  "121": ["22"],
  "122": ["22", "3"],
  "130": ["30"],
  "131": ["30"],
  "140": ["40"],
  "190": [], // ungrouped
  "191": [],
  "192": [],
};

export function library(): Library {
  const groups: Record<string, Group> = {};
  for (const [id, name, parent] of GROUPS) {
    groups[id] = { id, name, description: `About ${name}`, parentId: parent, parents: parent ? [{ id: parent, description: "" }] : [], subIds: [], picture: null, coverKey: null, coverHash: null, hasCover: true, coverUrl: null };
  }
  for (const [id, , parent] of GROUPS) if (parent) groups[parent].subIds.push(id);
  const scenes: Library["scenes"] = {};
  for (const [id, gids] of Object.entries(SCENES)) {
    scenes[id] = { id, title: `Scene ${id}`, file: `scene-${id}.mp4`, studioId: Number(id) % 2 ? "s1" : null, groupIds: gids };
  }
  return {
    groups,
    scenes,
    studios: { s1: { id: "s1", name: "Studio One" }, s2: { id: "s2", name: "Studio Two" } },
    filters: [
      { id: "f1", name: "Music – all", groupId: "1", own: true },
      { id: "f2", name: "Sports – all", groupId: "10", own: true },
      { id: "f3", name: "Travel – all", groupId: "20", own: true },
    ],
  };
}
