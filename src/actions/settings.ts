// The Groups page's "Main groups" filter: a saved filter, and the page's default while the setting is on,
// and whether covers were turned on in Stash's own plugin settings.
import type { SavedGroupFilter, Settings, StashClient } from "../client/types";

export const MAIN_GROUPS = "Main groups";

export const mainGroupsFilter = (): SavedGroupFilter => ({
  mode: "GROUPS",
  name: MAIN_GROUPS,
  find_filter: { q: "", sort: "name", direction: "ASC", per_page: 40 },
  object_filter: { containing_groups: { modifier: "IS_NULL", value: { items: [], excluded: [], depth: 0 } } },
  ui_options: { display_mode: 0, zoom_index: 1 },
});

/** The default the plugin set: our name and "containing groups: none". */
export function isOurDefault(f: SavedGroupFilter | null): boolean {
  const c = f?.object_filter?.containing_groups as { modifier?: string } | undefined;
  return !!f && f.name === MAIN_GROUPS && c?.modifier === "IS_NULL";
}

/** On: the saved filter exists and is the Groups page's default (a default of the user's own is replaced only when
 *  `replace`, i.e. they just ticked it). Off: the plugin's own default and saved filter are removed, nothing else.
 *  Returns true when it changed something. */
export async function applyMainGroups(client: StashClient, on: boolean, replace = false): Promise<boolean> {
  let changed = false;
  const cur = await client.getGroupsDefault();
  const saved = (await client.groupFilters()).filter((f) => f.name === MAIN_GROUPS);
  if (on) {
    if (!cur || (replace && !isOurDefault(cur))) {
      await client.setGroupsDefault(mainGroupsFilter());
      changed = true;
    }
    if (!saved.length) {
      await client.saveGroupFilter(mainGroupsFilter());
      changed = true;
    }
  } else {
    if (isOurDefault(cur)) {
      await client.setGroupsDefault(null);
      changed = true;
    }
    for (const f of saved) {
      await client.deleteFilter(f.id);
      changed = true;
    }
  }
  return changed;
}

/** Covers are on, but the plugin's own windows didn't turn them on: ask about re-drawing. Off: the next time counts again. */
export async function coversTurnedOn(client: StashClient, s: Settings): Promise<boolean> {
  const seen = await client.getCoversSeen();
  if (s.covers === true) return !seen;
  if (seen) await client.setCoversSeen(false);
  return false;
}
