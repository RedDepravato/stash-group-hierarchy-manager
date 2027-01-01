// StashClient over Stash's GraphQL API (v0.32.1), through the Apollo client the Stash UI itself uses.
import type { GroupWrite, MainFilter, SavedGroupFilter, SceneWrite, Settings, StashClient } from "./types";
import { NO_ICONS, type IconList } from "../model/icons";
import type { Batch } from "../model/marks";
import type { Group, Library } from "../model/types";
import { mainParent } from "../model/names";
import { FILTER_SUFFIX } from "../actions/run";

export type Exec = (query: string, variables?: Record<string, unknown>) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const PLUGIN_ID = "group-manager";

const LOAD = `{
  findGroups(filter: { per_page: -1 }) { groups { id name synopsis custom_fields front_image_path containing_groups { group { id name } description } sub_groups { group { id } } } }
  findScenes(filter: { per_page: -1 }) { scenes { id title files { basename } studio { id } groups { group { id } scene_index } } }
  findStudios(filter: { per_page: -1, sort: "name" }) { studios { id name } }
  findSavedFilters(mode: SCENES) { id name find_filter { q sort } object_filter }
  configuration { ui }
}`;

interface RawGroup {
  id: string;
  name: string;
  synopsis: string | null;
  custom_fields: Record<string, unknown> | null;
  front_image_path: string | null;
  containing_groups: { group: { id: string; name: string }; description: string | null }[];
  sub_groups: { group: { id: string } }[];
}

interface RawFilter {
  id: string;
  name: string;
  find_filter: { q: string | null; sort: string | null } | null;
  object_filter: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Still what saveFilter writes: one group with its sub-groups, and nothing else. */
function isPluginFilter(f: RawFilter): boolean {
  const g = f.object_filter?.groups, v = g?.value;
  return Object.keys(f.object_filter ?? {}).length === 1 && g?.modifier === "INCLUDES" && v?.items?.length === 1 && v.depth === -1 && !v.excluded?.length && !f.find_filter?.q;
}
/** From before the plugin wrote down its filters: also the name and sorting are what it writes. */
const looksMade = (f: RawFilter) => f.find_filter?.sort === "studio" && f.name === f.object_filter.groups.value.items[0].label + FILTER_SUFFIX;

/** A UI setting kept as text: Stash changes the keys of maps in its UI settings. */
function parsed<T>(v: unknown): T | null {
  try {
    return typeof v === "string" && v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export class GraphqlClient implements StashClient {
  /** scene -> group -> scene_index, so a save keeps the numbering a scene has in its groups */
  private index: Record<string, Record<string, number>> = {};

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
        parentId: mainParent(g.name, g.containing_groups.map((c) => c.group))?.id ?? null,
        parents: g.containing_groups.map((c) => ({ id: c.group.id, description: c.description ?? "" })),
        subIds: g.sub_groups.map((s) => s.group.id),
        picture: icon || colour ? { icon, colour, ...(colour && cf.gm_shade ? { shade: true } : {}) } : null,
        coverKey: str(cf.gm_cover),
        coverHash: str(cf.gm_cover_hash),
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
        ...(s.files.length > 1 ? { files: s.files.length } : {}),
      };
      const index: Record<string, number> = {};
      for (const x of s.groups as { group: { id: string }; scene_index: number | null }[]) if (x.scene_index !== null) index[x.group.id] = x.scene_index;
      this.index[s.id] = index;
      if (Object.keys(index).length) scenes[s.id].indexes = index;
    }
    const studios: Library["studios"] = {};
    for (const s of d.findStudios.studios) studios[s.id] = { id: s.id, name: s.name };
    const filterIds = parsed<string[]>(d.configuration?.ui?.groupManagerFilters) ?? undefined;
    const filters = (d.findSavedFilters as RawFilter[])
      .filter((f) => f.name.endsWith(FILTER_SUFFIX))
      .map((f) => ({ id: f.id, name: f.name, groupId: f.object_filter?.groups?.value?.items?.[0]?.id ?? null, own: isPluginFilter(f) && (filterIds ? filterIds.includes(f.id) : looksMade(f)) }));
    return { groups, scenes, studios, filters, ...(filterIds ? { filterIds } : {}) };
  }

  private fields(w: GroupWrite): Record<string, unknown> {
    const i: Record<string, unknown> = {};
    if (w.name !== undefined) i.name = w.name;
    if (w.description !== undefined) i.synopsis = w.description;
    if (w.parentId !== undefined) i.containing_groups = w.parentId ? [{ group_id: w.parentId, ...(w.parentText ? { description: w.parentText } : {}) }, ...(w.others ?? []).map((p) => ({ group_id: p.id, description: p.description }))] : [];
    const partial: Record<string, string> = {};
    const remove: string[] = [];
    if (w.picture !== undefined) {
      const own = { gm_icon: w.picture?.icon, gm_colour: w.picture?.colour, gm_shade: w.picture?.shade ? "1" : null };
      for (const [k, v] of Object.entries(own)) {
        if (v) partial[k] = v;
        else remove.push(k);
      }
    }
    for (const [k, v] of [["gm_cover", w.coverKey], ["gm_cover_hash", w.coverHash]] as const) {
      if (v) partial[k] = v;
      else if (v === null) remove.push(k);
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
      if (e.groupIds !== undefined) i.groups = e.groupIds.map((g) => ({ group_id: g, scene_index: this.index[e.id]?.[g] ?? e.indexes?.[g] ?? null }));
      return i;
    });
    for (let k = 0; k < input.length; k += 50) {
      await this.exec("mutation($i: [SceneUpdateInput!]!) { scenesUpdate(input: $i) { id } }", { i: input.slice(k, k + 50) });
    }
  }

  async sceneFiles(id: string): Promise<string[]> {
    const d = await this.exec("query($id: ID!) { findScene(id: $id) { files { path } } }", { id });
    return (d.findScene?.files ?? []).map((f: { path: string }) => f.path);
  }

  async groupDetails(ids: string[]): Promise<Record<string, Record<string, unknown>>> {
    const d = await this.exec(
      "query($ids: [ID!]) { findGroups(ids: $ids, filter: { per_page: -1 }) { groups { id aliases duration date rating100 director urls studio { id name } tags { id name } custom_fields back_image_path } } }",
      { ids },
    );
    const out: Record<string, Record<string, unknown>> = {};
    for (const { id, back_image_path, ...rest } of d.findGroups.groups) out[id] = { ...rest, back_image: await this.image(back_image_path) };
    return out;
  }

  async getCover(id: string): Promise<string | null> {
    const d = await this.exec("query($id: ID!) { findGroup(id: $id) { front_image_path } }", { id });
    return this.image(d.findGroup?.front_image_path ?? null);
  }

  private async image(url: string | null): Promise<string | null> {
    if (!url || url.includes("default=true")) return null;
    const r = await fetch(url, { credentials: "same-origin" }).catch(() => null);
    if (!r?.ok) return null;
    const blob = await r.blob();
    if (!blob.type.startsWith("image/")) return null; // a login page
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

  async saveFilter(f: { id?: string; name: string; groupId: string }): Promise<string> {
    const i = {
      ...(f.id ? { id: f.id } : {}),
      mode: "SCENES",
      name: f.name,
      find_filter: { q: "", sort: "studio", direction: "ASC", per_page: 40 },
      object_filter: { groups: { modifier: "INCLUDES", value: { depth: -1, excluded: [], items: [{ id: f.groupId, label: f.name.slice(0, -FILTER_SUFFIX.length) }] } } },
      ui_options: { display_mode: 0, zoom_index: 1 },
    };
    const d = await this.exec("mutation($i: SaveFilterInput!) { saveFilter(input: $i) { id } }", { i });
    return d.saveFilter.id;
  }

  async setFilterIds(ids: string[]): Promise<void> {
    await this.exec("mutation($v: Any) { configureUISetting(key: \"groupManagerFilters\", value: $v) }", { v: JSON.stringify(ids) });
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

  async getMarks(): Promise<Batch[]> {
    const d = await this.exec("{ configuration { ui } }");
    return parsed<Batch[]>(d.configuration?.ui?.groupManagerMarks) ?? [];
  }

  async setMarks(batches: Batch[]): Promise<void> {
    await this.exec("mutation($v: Any) { configureUISetting(key: \"groupManagerMarks\", value: $v) }", { v: JSON.stringify(batches) });
  }

  async groupFilters(): Promise<(Partial<SavedGroupFilter> & { id: string; name: string })[]> {
    const d = await this.exec("{ findSavedFilters(mode: GROUPS) { id name find_filter { q sort } object_filter } }");
    return d.findSavedFilters;
  }

  async saveGroupFilter(f: SavedGroupFilter, id?: string): Promise<string> {
    const d = await this.exec("mutation($i: SaveFilterInput!) { saveFilter(input: $i) { id } }", { i: { ...(id ? { id } : {}), ...f } });
    return d.saveFilter.id;
  }

  async getMainFilter(): Promise<MainFilter | null> {
    const d = await this.exec("{ configuration { ui } }");
    return parsed<MainFilter>(d.configuration?.ui?.groupManagerMainFilter);
  }

  async setMainFilter(m: MainFilter): Promise<void> {
    await this.exec("mutation($v: Any) { configureUISetting(key: \"groupManagerMainFilter\", value: $v) }", { v: JSON.stringify(m) });
  }

  async getIcons(): Promise<IconList> {
    const d = await this.exec("{ configuration { ui } }");
    return { ...NO_ICONS, ...parsed<IconList>(d.configuration?.ui?.groupManagerIcons) };
  }

  async setIcons(l: IconList): Promise<void> {
    await this.exec("mutation($v: Any) { configureUISetting(key: \"groupManagerIcons\", value: $v) }", { v: JSON.stringify(l) });
  }

  private logged = false;
  async logWorks(): Promise<boolean> {
    if (this.logged) return true;
    try {
      await this.exec("mutation($p: ID!, $a: Map) { runPluginOperation(plugin_id: $p, args: $a) }", { p: PLUGIN_ID, a: { check: true } });
      this.logged = true;
    } catch {
      // asked again at the next save
    }
    return this.logged;
  }

  async appendLog(line: string): Promise<void> {
    await this.exec("mutation($p: ID!, $a: Map) { runPluginOperation(plugin_id: $p, args: $a) }", { p: PLUGIN_ID, a: { line } });
  }
}
