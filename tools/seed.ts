// Fills a test Stash with the demo library (tools/demo-library.json): clips, groups, studios and scene groups.
// Used by `npm run seed-test` and by the end-to-end tests before each test.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { applyMainGroups } from "../src/actions/settings";
import { GraphqlClient, type Exec } from "../src/client/graphql";
import type { Library } from "../src/model/types";

export interface Target {
  url: string;
  /** the Stash container: its ffmpeg makes the clips, in /videos */
  container: string;
}
export interface SeedOptions {
  /** covers: false = off and not asked, left out = not answered yet, so the plugin asks on the first page load */
  settings?: Record<string, unknown>;
  /** the Groups page's filter is set already, as after the plugin's first page load */
  loaded?: boolean;
}

const demo = JSON.parse(readFileSync("tools/demo-library.json", "utf8")) as { groups: Record<string, string[]>; scenes: Record<string, string[]> };
const CLIPS = Object.keys(demo.scenes);
export const STUDIOS = ["Test Studio A", "Test Studio B", "Test Studio C"];

export const connect = (url: string): Exec => async (query, variables) => {
  const r = await fetch(`${url}/graphql`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }) });
  const d = await r.json();
  if (d.errors) throw new Error(JSON.stringify(d.errors));
  return d.data;
};

/** Refuses a Stash that holds any video but the demo clips. */
async function onlyDemo(exec: Exec) {
  const { scenes } = (await exec("{ findScenes(filter: { per_page: -1 }) { scenes { files { basename } } } }")).findScenes as { scenes: { files: { basename: string }[] }[] };
  const other = scenes.flatMap((s) => s.files.map((f) => f.basename)).find((n) => !CLIPS.includes(n.replace(/\.mp4$/, "")));
  if (other) throw new Error(`Not a test Stash: it holds "${other}". Nothing was changed.`);
  return scenes.length;
}

/** Makes the missing clips (3 seconds each, all different) and scans them in. */
async function addClips(exec: Exec, container: string) {
  const script = CLIPS.map(
    (n, i) =>
      `[ -f "/videos/${n}.mp4" ] || ffmpeg -v error -f lavfi -i "testsrc2=s=320x180:r=10:d=3,hue=h=${(i * 47) % 360}:s=${1 + (i % 3) / 2}" -c:v libx264 -preset ultrafast -pix_fmt yuv420p -metadata title="clip ${i}" "/videos/${n}.mp4" </dev/null`,
  ).join("\n");
  await promisify(execFile)("docker", ["exec", container, "sh", "-ec", script]);
  await exec('mutation { metadataScan(input: { paths: ["/videos"], scanGenerateCovers: true }) }');
  while ((await exec("{ jobQueue { id } }")).jobQueue?.length) await new Promise((r) => setTimeout(r, 300));
}

export async function seed({ url, container }: Target, { settings = {}, loaded = false }: SeedOptions = {}): Promise<Library> {
  const exec = connect(url);
  const c = new GraphqlClient(exec);
  if ((await onlyDemo(exec)) < CLIPS.length) await addClips(exec, container);

  const old = await exec("{ findGroups(filter: { per_page: -1 }) { groups { id } } findStudios(filter: { per_page: -1 }) { studios { id } } a: findSavedFilters(mode: SCENES) { id } b: findSavedFilters(mode: GROUPS) { id } }");
  const ids = (l: { id: string }[]) => l.map((x) => x.id);
  await exec('mutation($s: Map!) { configurePlugin(plugin_id: "group-manager", input: $s) }', { s: settings });
  // the marker: covers that are on from the start weren't turned on just now
  await exec(`mutation {
    a: configureUISetting(key: "defaultFilters.groups", value: null)
    b: configureUISetting(key: "groupManagerCovers", value: ${settings.covers === true})
    c: configureUISetting(key: "lastNoteSeen", value: 99999999)
    d: configureUISetting(key: "groupManagerMarks", value: null)
    e: configureUISetting(key: "groupManagerFilters", value: null)
    f: configureUISetting(key: "groupManagerMainFilter", value: null)
    g: configureUISetting(key: "groupManagerIcons", value: null)
  }`);
  await c.deleteGroups(ids(old.findGroups.groups));
  if (old.findStudios.studios.length) await exec("mutation($ids: [ID!]!) { studiosDestroy(ids: $ids) }", { ids: ids(old.findStudios.studios) });
  for (const id of [...ids(old.a), ...ids(old.b)]) await c.deleteFilter(id);

  if (loaded) await applyMainGroups(c, true);

  const make = async (kind: string, inputs: Record<string, unknown>[]): Promise<string[]> => {
    const type = `${kind[0].toUpperCase()}${kind.slice(1)}CreateInput!`;
    const d = await exec(
      `mutation(${inputs.map((_, i) => `$i${i}: ${type}`).join(", ")}) { ${inputs.map((_, i) => `m${i}: ${kind}Create(input: $i${i}) { id }`).join(" ")} }`,
      Object.fromEntries(inputs.map((x, i) => [`i${i}`, x])),
    );
    return inputs.map((_, i) => d[`m${i}`].id);
  };
  const studios = await make("studio", STUDIOS.map((name) => ({ name })));
  const mains = Object.keys(demo.groups);
  const id: Record<string, string> = {};
  (await make("group", mains.map((name) => ({ name })))).forEach((x, i) => (id[mains[i]] = x));
  const subs = mains.flatMap((m) => demo.groups[m].map((s) => [m, `${m}/${s}`]));
  (await make("group", subs.map(([m, name]) => ({ name, containing_groups: [{ group_id: id[m] }] })))).forEach((x, i) => (id[subs[i][1]] = x));

  const scenes = Object.values((await c.loadLibrary()).scenes);
  await c.updateScenes(
    scenes.map((s) => {
      const name = s.file.replace(/\.mp4$/, ""), i = CLIPS.indexOf(name);
      return {
        id: s.id,
        title: "",
        studioId: i % 3 === 2 ? null : studios[i % 3],
        groupIds: demo.scenes[name].map((g) => {
          if (!id[g]) throw new Error(`${name}: no group "${g}" in demo-library.json`);
          return id[g];
        }),
      };
    }),
  );
  return c.loadLibrary();
}
