// An in-memory Stash for the tests: the same calls as GraphqlClient, applied to a Library.
import type { Ctx, GroupWrite, SavedGroupFilter, SceneWrite, Settings, StashClient } from "../src/client/types";
import type { Batch } from "../src/model/marks";
import type { Library } from "../src/model/types";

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
    const g = this.lib.groups[id];
    if (g.parentId) {
      const old = this.lib.groups[g.parentId];
      old.subIds = old.subIds.filter((x) => x !== id);
    }
    g.parentId = parentId;
    if (parentId) this.lib.groups[parentId].subIds.push(id);
  }

  async createGroup(w: GroupWrite & { name: string }): Promise<string> {
    const id = String(this.next++);
    this.lib.groups[id] = {
      id, name: w.name, description: w.description ?? "", parentId: null, subIds: [],
      picture: w.picture ?? null, coverKey: null, hasCover: false, coverUrl: null,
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
    if (w.parentId !== undefined) this.setParent(id, w.parentId);
  }

  async deleteGroups(ids: string[]): Promise<void> {
    for (const id of ids) {
      const g = this.lib.groups[id];
      if (!g) throw new Error(`no group ${id}`);
      // Stash: sub-groups of a deleted group become main groups, scenes lose the group
      for (const s of g.subIds) this.lib.groups[s].parentId = null;
      if (g.parentId) this.setParent(id, null);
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
        s.groupIds = [...e.groupIds];
      }
    }
  }

  async getCover(id: string): Promise<string | null> {
    return this.covers[id] ?? null;
  }

  async setCover(id: string, url: string): Promise<void> {
    this.covers[id] = url;
    this.lib.groups[id].hasCover = true;
  }

  async saveFilter(f: { id?: string; name: string; groupId: string }): Promise<void> {
    const cur = f.id ? this.lib.filters.find((x) => x.id === f.id) : undefined;
    if (cur) Object.assign(cur, { name: f.name, groupId: f.groupId });
    else this.lib.filters.push({ id: `f${this.next++}`, name: f.name, groupId: f.groupId });
  }

  async deleteFilter(id: string): Promise<void> {
    this.lib.filters = this.lib.filters.filter((f) => f.id !== id);
    this.savedGroupFilters = this.savedGroupFilters.filter((f) => f.id !== id);
  }

  async appendLog(line: string): Promise<void> {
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
    return this.savedGroupFilters.map((f) => ({ id: f.id, name: f.name }));
  }
  async saveGroupFilter(f: SavedGroupFilter, id?: string) {
    const cur = id ? this.savedGroupFilters.find((x) => x.id === id) : undefined;
    if (cur) Object.assign(cur, f);
    else this.savedGroupFilters.push({ ...structuredClone(f), id: `gf${this.next++}` });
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
