// An in-memory Stash for the tests: the same calls as GraphqlClient, applied to a Library.
import type { Ctx, GroupWrite, MainFilter, SavedGroupFilter, SceneWrite, Settings, StashClient } from "../src/client/types";
import { NO_ICONS, type IconList } from "../src/model/icons";
import type { Batch } from "../src/model/marks";
import { mainParent } from "../src/model/names";
import type { Library, Parent } from "../src/model/types";

export class FakeClient implements StashClient {
  lib: Library;
  log: string[] = [];
  covers: Record<string, string> = {};
  private next = 1000;

  constructor(lib: Library) {
    this.lib = structuredClone(lib);
    for (const g of Object.values(this.lib.groups)) if (g.hasCover) this.covers[g.id] = `data:own/${g.id}`;
  }

  async loadLibrary(): Promise<Library> {
    return structuredClone(this.lib);
  }

  private setParent(id: string, parentId: string | null) {
    this.setParents(id, parentId ? [{ id: parentId, description: "" }] : []);
  }

  private setParents(id: string, parents: Parent[]) {
    const g = this.lib.groups[id];
    for (const p of g.parents) this.lib.groups[p.id].subIds = this.lib.groups[p.id].subIds.filter((x) => x !== id);
    g.parents = parents;
    g.parentId = mainParent(g.name, parents.map((p) => this.lib.groups[p.id]))?.id ?? null;
    for (const p of parents) this.lib.groups[p.id].subIds.push(id);
  }

  async createGroup(w: GroupWrite & { name: string }): Promise<string> {
    const id = String(this.next++);
    this.lib.groups[id] = {
      id, name: w.name, description: w.description ?? "", parentId: null, parents: [], subIds: [],
      picture: w.picture ?? null, coverKey: null, coverHash: null, hasCover: false, coverUrl: null,
    };
    if (w.parentId) this.setParent(id, w.parentId);
    return id;
  }

  async updateGroup(id: string, w: GroupWrite): Promise<void> {
    const g = this.lib.groups[id];
    if (!g) throw new Error(`no group ${id}`);
    if (w.name !== undefined) g.name = w.name;
    if (w.description !== undefined) g.description = w.description;
    if (w.picture !== undefined) g.picture = w.picture;
    if (w.coverKey !== undefined) g.coverKey = w.coverKey;
    if (w.coverHash !== undefined) g.coverHash = w.coverHash;
    if (w.parentId !== undefined) this.setParents(id, w.parentId ? [{ id: w.parentId, description: w.parentText ?? "" }, ...(w.others ?? [])] : []);
  }

  async deleteGroups(ids: string[]): Promise<void> {
    for (const id of ids) {
      const g = this.lib.groups[id];
      if (!g) throw new Error(`no group ${id}`);
      // Stash: sub-groups of a deleted group become main groups, scenes lose the group
      for (const s of [...g.subIds]) this.setParents(s, this.lib.groups[s].parents.filter((p) => p.id !== id));
      this.setParent(id, null);
      delete this.lib.groups[id];
      delete this.covers[id];
      for (const sc of Object.values(this.lib.scenes)) sc.groupIds = sc.groupIds.filter((x) => x !== id);
    }
  }

  async deleteScene(id: string): Promise<void> {
    if (!this.lib.scenes[id]) throw new Error(`no scene ${id}`);
    delete this.lib.scenes[id];
  }

  async updateScenes(edits: SceneWrite[]): Promise<void> {
    for (const e of edits) {
      const s = this.lib.scenes[e.id];
      if (!s) throw new Error(`no scene ${e.id}`);
      if (e.title !== undefined) s.title = e.title;
      if (e.studioId !== undefined) s.studioId = e.studioId;
      if (e.groupIds !== undefined) {
        for (const g of e.groupIds) if (!this.lib.groups[g]) throw new Error(`no group ${g}`);
        const index = e.groupIds.flatMap((g) => { const n = s.indexes?.[g] ?? e.indexes?.[g]; return n === undefined ? [] : [[g, n] as const]; });
        s.groupIds = [...e.groupIds];
        if (index.length) s.indexes = Object.fromEntries(index);
        else delete s.indexes;
      }
    }
  }

  async sceneFiles(id: string): Promise<string[]> {
    return [`/videos/${this.lib.scenes[id].file}`];
  }
  async groupDetails(ids: string[]) {
    return Object.fromEntries(ids.map((id) => [id, { director: `Director ${id}` }]));
  }

  async getCover(id: string): Promise<string | null> {
    return this.covers[id] ?? null;
  }

  async setCover(id: string, url: string): Promise<void> {
    this.covers[id] = url;
    this.lib.groups[id].hasCover = true;
  }

  async saveFilter(f: { id?: string; name: string; groupId: string }): Promise<string> {
    if (this.lib.filters.some((x) => x.name === f.name && x.id !== f.id)) throw new Error(`UNIQUE ${f.name}`);
    const cur = f.id ? this.lib.filters.find((x) => x.id === f.id) : undefined;
    if (cur) return Object.assign(cur, { name: f.name, groupId: f.groupId }).id;
    const id = `f${this.next++}`;
    this.lib.filters.push({ id, name: f.name, groupId: f.groupId, own: false });
    return id;
  }

  async setFilterIds(ids: string[]) {
    this.lib.filterIds = ids;
    for (const f of this.lib.filters) f.own = ids.includes(f.id);
  }

  async deleteFilter(id: string): Promise<void> {
    this.lib.filters = this.lib.filters.filter((f) => f.id !== id);
    this.savedGroupFilters = this.savedGroupFilters.filter((f) => f.id !== id);
  }

  logs = true;
  async logWorks() {
    return this.logs;
  }
  async appendLog(line: string): Promise<void> {
    if (!this.logs) throw new Error("no python3");
    this.log.push(line);
  }

  settings: Settings = {};
  groupsDefault: SavedGroupFilter | null = null;
  savedGroupFilters: (SavedGroupFilter & { id: string })[] = [];
  async getSettings() {
    return { ...this.settings };
  }
  async saveSettings(s: Settings) {
    this.settings = { ...s };
  }
  async getGroupsDefault() {
    return this.groupsDefault && structuredClone(this.groupsDefault);
  }
  async setGroupsDefault(f: SavedGroupFilter | null) {
    this.groupsDefault = f && structuredClone(f);
  }
  coversSeen = false;
  async getCoversSeen() {
    return this.coversSeen;
  }
  async setCoversSeen(seen: boolean) {
    this.coversSeen = seen;
  }
  marks: Batch[] = [];
  async getMarks() {
    return structuredClone(this.marks);
  }
  async setMarks(b: Batch[]) {
    this.marks = structuredClone(b);
  }
  async groupFilters() {
    return structuredClone(this.savedGroupFilters);
  }
  mainFilter: MainFilter | null = null;
  async getMainFilter() {
    return structuredClone(this.mainFilter);
  }
  async setMainFilter(m: MainFilter) {
    this.mainFilter = structuredClone(m);
  }
  icons: IconList = NO_ICONS;
  async getIcons() {
    return structuredClone(this.icons);
  }
  async setIcons(l: IconList) {
    this.icons = structuredClone(l);
  }
  async saveGroupFilter(f: SavedGroupFilter, id?: string) {
    const cur = id ? this.savedGroupFilters.find((x) => x.id === id) : undefined;
    if (cur) return Object.assign(cur, f).id;
    const made = `gf${this.next++}`;
    this.savedGroupFilters.push({ ...structuredClone(f), id: made });
    return made;
  }

  // ---- for the tests ----
  byName(name: string) {
    const g = Object.values(this.lib.groups).filter((x) => x.name === name);
    if (g.length !== 1) throw new Error(`${g.length} groups named ${name}`);
    return g[0];
  }
  names(): string[] {
    return Object.values(this.lib.groups).map((g) => g.name).sort();
  }
  sceneGroups(sceneId: string): string[] {
    return this.lib.scenes[sceneId].groupIds.map((id) => this.lib.groups[id].name).sort();
  }
  lastLog() {
    return JSON.parse(this.log[this.log.length - 1]);
  }
}

export function ctxFor(client: FakeClient): Ctx {
  return { client, covers: true, drawCover: async ({ name, picture }) => `data:drawn/${name}/${picture.icon}/${picture.colour}` };
}
