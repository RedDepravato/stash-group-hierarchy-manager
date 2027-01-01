// Everything the actions read from and write to Stash. GraphqlClient talks to Stash, tests use FakeClient.
import type { IconList } from "../model/icons";
import type { Batch } from "../model/marks";
import type { Library, OwnPicture, Parent, Picture } from "../model/types";

export interface GroupWrite {
  name?: string;
  description?: string;
  parentId?: string | null;
  /** with parentId: the text of that link */
  parentText?: string;
  /** with parentId: the other main groups it stays in */
  others?: Parent[];
  picture?: OwnPicture | null;
  coverKey?: string | null;
  coverHash?: string | null;
}

export interface SceneWrite {
  id: string;
  title?: string;
  studioId?: string | null;
  groupIds?: string[];
  /** group -> the scene's number in a group that is new to it */
  indexes?: Record<string, number>;
}

export interface StashClient {
  loadLibrary(): Promise<Library>;
  createGroup(g: GroupWrite & { name: string }): Promise<string>;
  updateGroup(id: string, g: GroupWrite): Promise<void>;
  deleteGroups(ids: string[]): Promise<void>;
  updateScenes(edits: SceneWrite[]): Promise<void>;
  /** the scene and its video file (and Stash's generated files) */
  deleteScene(id: string): Promise<void>;
  /** the paths of its files */
  sceneFiles(id: string): Promise<string[]>;
  /** what the library leaves out of these groups, for the change log */
  groupDetails(ids: string[]): Promise<Record<string, Record<string, unknown>>>;
  /** data URL of the group's own cover, null while it has Stash's default picture, or if it can't be read */
  getCover(id: string): Promise<string | null>;
  setCover(id: string, dataUrl: string): Promise<void>;
  /** returns its id */
  saveFilter(f: { id?: string; name: string; groupId: string }): Promise<string>;
  /** the filters the plugin made */
  setFilterIds(ids: string[]): Promise<void>;
  deleteFilter(id: string): Promise<void>;
  appendLog(line: string): Promise<void>;
  /** false: no python3, or its folder can't be written to */
  logWorks(): Promise<boolean>;
  /** the plugin's settings in Stash (Settings → Plugins → Group Hierarchy Manager) */
  getSettings(): Promise<Settings>;
  /** writes the whole map: Stash's configurePlugin replaces it */
  saveSettings(s: Settings): Promise<void>;
  /** the Groups page's default filter (Stash's UI setting defaultFilters.groups), null when there is none */
  getGroupsDefault(): Promise<SavedGroupFilter | null>;
  setGroupsDefault(f: SavedGroupFilter | null): Promise<void>;
  /** saved filters on the Groups page */
  groupFilters(): Promise<(Partial<SavedGroupFilter> & { id: string; name: string })[]>;
  /** returns its id */
  saveGroupFilter(f: SavedGroupFilter, id?: string): Promise<string>;
  getMainFilter(): Promise<MainFilter | null>;
  setMainFilter(m: MainFilter): Promise<void>;
  /** the icons to choose from, as set in the settings window */
  getIcons(): Promise<IconList>;
  setIcons(l: IconList): Promise<void>;
  /** the plugin has dealt with the covers setting being on (off: false), see coversTurnedOn */
  getCoversSeen(): Promise<boolean>;
  setCoversSeen(seen: boolean): Promise<void>;
  /** scenes marked for moving, newest batch first */
  getMarks(): Promise<Batch[]>;
  setMarks(batches: Batch[]): Promise<void>;
}

/** A key that's missing = never set: the setup window hasn't been answered yet. */
export interface Settings {
  covers?: boolean;
  onlyMainGroups?: boolean;
  menuItem?: boolean;
  /** times the first-load covers question was closed without an answer (it stops after 3) */
  coversAsked?: number;
}

/** What the plugin did to the Groups page. null = never written down. */
export interface MainFilter {
  /** the "Main groups" filter it saved */
  id?: string;
  /** the user's default it replaced */
  before?: SavedGroupFilter;
}

export interface SavedGroupFilter {
  mode: "GROUPS";
  name: string;
  find_filter: { q: string; sort: string; direction: "ASC" | "DESC"; per_page: number };
  object_filter: Record<string, unknown>;
  ui_options: { display_mode: number; zoom_index: number };
}

/** Draws a cover in the browser (canvas), tests use a fake. */
export type CoverDrawer = (c: { name: string; picture: Picture }) => Promise<string>;

export interface Ctx {
  client: StashClient;
  drawCover: CoverDrawer;
  /** progress for the SavingOverlay */
  step?: (name: string, done: number, total: number) => void;
  /** something changed without a change log line. failed: the log worked when the save began */
  unlogged?: (failed: boolean) => void;
  /** draw covers on this save (the covers setting is "on") */
  covers?: boolean;
}
