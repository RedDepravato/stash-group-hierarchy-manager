// StashClient over Stash's GraphQL API (v0.32.1), through the Apollo client the Stash UI itself uses.
import type { GroupWrite, SavedGroupFilter, SceneWrite, Settings, StashClient } from "./types";
import type { Batch } from "../model/marks";
import type { Group, Library } from "../model/types";
import { FILTER_SUFFIX } from "../actions/run";

export type Exec = (query: string, variables?: Record<string, unknown>) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const PLUGIN_ID = "group-manager";

const LOAD = `{
  findGroups(filter: { per_page: -1 }) { groups { id name synopsis custom_fields front_image_path containing_groups { group { id } } sub_groups { group { id } } } }
  findScenes(filter: { per_page: -1 }) { scenes { id title files { basename } studio { id } groups { group { id } scene_index } } }
  findStudios(filter: { per_page: -1, sort: "name" }) { studios { id name } }
  findSavedFilters(mode: SCENES) { id name object_filter }
}`;

interface RawGroup {
  id: string;
  name: string;
  synopsis: string | null;
  custom_fields: Record<string, unknown> | null;
  front_image_path: string | null;
  containing_groups: { group: { id: string } }[];
  sub_groups: { group: { id: string } }[];
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export class GraphqlClient implements StashClient {
  /** scene -> group -> scene_index, so a save keeps the numbering a scene has in its groups */
  private index: Record<string, Record<string, number | null>> = {};

  constructor(private exec: Exec) {}

  async loadLibrary(): Promise<Library> {
    const d = await this.exec(LOAD);
    const groups: Record<string, Group> = {};
    for (const g of d.findGroups.groups as RawGroup[]) {
      const cf = g.custom_fields ?? {};
      const icon = str(cf.gm_icon), colour = str(cf.gm_colour);
      groups[g.id] = {
        id: g.id,
        name: g.name,
        description: g.synopsis ?? "",
        parentId: g.containing_groups[0]?.group.id ?? null,
        subIds: g.sub_groups.map((s) => s.group.id),
        picture: icon || colour ? { icon, colour, ...(colour && cf.gm_shade ? { shade: true } : {}) } : null,
        coverKey: str(cf.gm_cover),
        hasCover: !!g.front_image_path && !g.front_image_path.includes("default=true"),
        coverUrl: g.front_image_path,
      };
    }
    const scenes: Library["scenes"] = {};
    this.index = {};
    for (const s of d.findScenes.scenes) {
      scenes[s.id] = {
        id: s.id,
        title: s.title ?? "",
        file: s.files[0]?.basename ?? "",
        studioId: s.studio?.id ?? null,
        groupIds: s.groups.map((x: { group: { id: string } }) => x.group.id),
      };
      this.index[s.id] = Object.fromEntries(s.groups.map((x: { group: { id: string }; scene_index: number | null }) => [x.group.id, x.scene_index]));
    }
    const studios: Library["studios"] = {};
    for (const s of d.findStudios.studios) studios[s.id] = { id: s.id, name: s.name };
    const filters = (d.findSavedFilters as { id: string; name: string; object_filter: any }[]) // eslint-disable-line @typescript-eslint/no-explicit-any
      .filter((f) => f.name.endsWith(FILTER_SUFFIX))
      .map((f) => ({ id: f.id, name: f.name, groupId: f.object_filter?.groups?.value?.items?.[0]?.id ?? null }));
    return { groups, scenes, studios, filters };
  }

  private fields(w: GroupWrite): Record<string, unknown> {
    const i: Record<string, unknown> = {};
    if (w.name !== undefined) i.name = w.name;
    if (w.description !== undefined) i.synopsis = w.description;
    if (w.parentId !== undefined) i.containing_groups = w.parentId ? [{ group_id: w.parentId }] : [];
    const partial: Record<string, string> = {};
    const remove: string[] = [];
    if (w.picture !== undefined) {
      const own = { gm_icon: w.picture?.icon, gm_colour: w.picture?.colour, gm_shade: w.picture?.shade ? "1" : null };
      for (const [k, v] of Object.entries(own)) {
        if (v) partial[k] = v;
        else remove.push(k);
      }
    }
    if (w.coverKey !== undefined) {
      if (w.coverKey) partial.gm_cover = w.coverKey;
      else remove.push("gm_cover");
    }
    if (Object.keys(partial).length || remove.length) i.custom_fields = { partial, remove };
    return i;
  }

  async createGroup(w: GroupWrite & { name: string }): Promise<string> {
    const i = this.fields(w);
    if (i.custom_fields) i.custom_fields = (i.custom_fields as { partial: Record<string, string> }).partial;
    const d = await this.exec("mutation($i: GroupCreateInput!) { groupCreate(input: $i) { id } }", { i });
    return d.groupCreate.id;
  }

  async updateGroup(id: string, w: GroupWrite): Promise<void> {
    await this.exec("mutation($i: GroupUpdateInput!) { groupUpdate(input: $i) { id } }", { i: { id, ...this.fields(w) } });
  }

  async deleteGroups(ids: string[]): Promise<void> {
    if (ids.length) await this.exec("mutation($ids: [ID!]!) { groupsDestroy(ids: $ids) }", { ids });
  }

  async deleteScene(id: string): Promise<void> {
    await this.exec("mutation($i: SceneDestroyInput!) { sceneDestroy(input: $i) }", { i: { id, delete_file: true, delete_generated: true } });
  }

  async updateScenes(edits: SceneWrite[]): Promise<void> {
    const input = edits.map((e) => {
      const i: Record<string, unknown> = { id: e.id };
      if (e.title !== undefined) i.title = e.title;
      if (e.studioId !== undefined) i.studio_id = e.studioId;
      if (e.groupIds !== undefined) i.groups = e.groupIds.map((g) => ({ group_id: g, scene_index: this.index[e.id]?.[g] ?? null }));
      return i;
    });
    for (let k = 0; k < input.length; k += 50) {
      await this.exec("mutation($i: [SceneUpdateInput!]!) { scenesUpdate(input: $i) { id } }", { i: input.slice(k, k + 50) });
    }
  }

  async getCover(id: string): Promise<string | null> {
    const d = await this.exec("query($id: ID!) { findGroup(id: $id) { front_image_path } }", { id });
    const url: string | null = d.findGroup?.front_image_path ?? null;
    if (!url || url.includes("default=true")) return null;
    const r = await fetch(url, { credentials: "same-origin" });
    if (!r.ok) return null;
    const blob = await r.blob();
    return new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => res(null);
      fr.readAsDataURL(blob);
    });
  }

  async setCover(id: string, dataUrl: string): Promise<void> {
    await this.exec("mutation($i: GroupUpdateInput!) { groupUpdate(input: $i) { id } }", { i: { id, front_image: dataUrl } });
  }

  async saveFilter(f: { id?: string; name: string; groupId: string }): Promise<void> {
    const i = {
      ...(f.id ? { id: f.id } : {}),
      mode: "SCENES",
      name: f.name,
      find_filter: { q: "", sort: "studio", direction: "ASC", per_page: 40 },
      object_filter: { groups: { modifier: "INCLUDES", value: { depth: -1, excluded: [], items: [{ id: f.groupId, label: f.name.slice(0, -FILTER_SUFFIX.length) }] } } },
      ui_options: { display_mode: 0, zoom_index: 1 },
    };
    await this.exec("mutation($i: SaveFilterInput!) { saveFilter(input: $i) { id } }", { i });
  }

  async deleteFilter(id: string): Promise<void> {
    await this.exec("mutation($i: DestroyFilterInput!) { destroySavedFilter(input: $i) }", { i: { id } });
  }

  async getSettings(): Promise<Settings> {
    const d = await this.exec(`{ configuration { plugins(include: ["${PLUGIN_ID}"]) } }`);
    const raw: Record<string, unknown> = d.configuration?.plugins?.[PLUGIN_ID] ?? {};
    const out: Settings = {};
    for (const k of ["covers", "onlyMainGroups", "menuItem"] as const) if (typeof raw[k] === "boolean") out[k] = raw[k] as boolean;
    if (typeof raw.coversAsked === "number") out.coversAsked = raw.coversAsked;
    return out;
  }

  async saveSettings(s: Settings): Promise<void> {
    await this.exec("mutation($p: ID!, $i: Map!) { configurePlugin(plugin_id: $p, input: $i) }", { p: PLUGIN_ID, i: s });
  }

  async getGroupsDefault(): Promise<SavedGroupFilter | null> {
    const d = await this.exec("{ configuration { ui } }");
    return d.configuration?.ui?.defaultFilters?.groups ?? null;
  }

  async setGroupsDefault(f: SavedGroupFilter | null): Promise<void> {
    await this.exec("mutation($v: Any) { configureUISetting(key: \"defaultFilters.groups\", value: $v) }", { v: f });
  }

  // a UI setting, not a plugin setting: Stash's settings page writes back its own copy of the plugin's settings
  async getCoversSeen(): Promise<boolean> {
    const d = await this.exec("{ configuration { ui } }");
    return d.configuration?.ui?.groupManagerCovers === true;
  }

  async setCoversSeen(seen: boolean): Promise<void> {
    await this.exec("mutation($v: Any) { configureUISetting(key: \"groupManagerCovers\", value: $v) }", { v: seen });
  }

  // as text: Stash changes the keys of maps in its UI settings
  async getMarks(): Promise<Batch[]> {
    const d = await this.exec("{ configuration { ui } }");
    const t = d.configuration?.ui?.groupManagerMarks;
    return typeof t === "string" && t ? JSON.parse(t) : [];
  }

  async setMarks(batches: Batch[]): Promise<void> {
    await this.exec("mutation($v: Any) { configureUISetting(key: \"groupManagerMarks\", value: $v) }", { v: JSON.stringify(batches) });
  }

  async groupFilters(): Promise<{ id: string; name: string }[]> {
    const d = await this.exec("{ findSavedFilters(mode: GROUPS) { id name } }");
    return d.findSavedFilters;
  }

  async saveGroupFilter(f: SavedGroupFilter, id?: string): Promise<void> {
    await this.exec("mutation($i: SaveFilterInput!) { saveFilter(input: $i) { id } }", { i: { ...(id ? { id } : {}), ...f } });
  }

  async appendLog(line: string): Promise<void> {
    await this.exec("mutation($p: ID!, $a: Map) { runPluginOperation(plugin_id: $p, args: $a) }", { p: PLUGIN_ID, a: { line } });
  }
}
