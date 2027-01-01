// The Groups page's "Main groups" filter: a saved filter, and the page's default while the setting is on,
// and whether covers were turned on in Stash's own plugin settings.
import type { MainFilter, SavedGroupFilter, Settings, StashClient } from "../client/types";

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

/** From before the plugin wrote down its filter: exactly what it saves. */
function looksMade(f: Partial<SavedGroupFilter>): boolean {
  const o = f.object_filter ?? {};
  return Object.keys(o).join() === "containing_groups" && (o.containing_groups as { modifier?: string })?.modifier === "IS_NULL" && f.find_filter?.sort === "name" && !f.find_filter.q;
}

/** On: the saved filter exists and is the Groups page's default (a default of the user's own is replaced only when
 *  `replace`, i.e. they just ticked it, and comes back when it's off). A filter of the user's own with that name is left alone,
 *  on or off. Off: the plugin's own default and saved filter are removed, nothing else.
 *  Returns true when it changed something. */
export async function applyMainGroups(client: StashClient, on: boolean, replace = false): Promise<boolean> {
  let changed = false;
  const cur = await client.getGroupsDefault();
  const saved = (await client.groupFilters()).filter((f) => f.name === MAIN_GROUPS);
  const was = await client.getMainFilter();
  const own = saved.filter((f) => (was ? f.id === was.id : looksMade(f)));
  const now: MainFilter = { ...was, id: own[0]?.id };
  if (on) {
    if (!cur || (replace && !isOurDefault(cur))) {
      if (cur) {
        now.before = cur;
        await client.setMainFilter(now); // first: a default that is replaced can always come back
      }
      await client.setGroupsDefault(mainGroupsFilter());
      changed = true;
    }
    if (!saved.length) {
      now.id = await client.saveGroupFilter(mainGroupsFilter());
      changed = true;
    }
  } else {
    if (isOurDefault(cur)) {
      await client.setGroupsDefault(was?.before ?? null);
      changed = true;
    }
    delete now.before;
    delete now.id;
    for (const f of own) {
      await client.deleteFilter(f.id);
      changed = true;
    }
  }
  if (JSON.stringify(now) !== JSON.stringify(was)) await client.setMainFilter(now);
  return changed;
}

/** Covers are on, but the plugin's own windows didn't turn them on: ask about re-drawing. Off: the next time counts again. */
export async function coversTurnedOn(client: StashClient, s: Settings): Promise<boolean> {
  const seen = await client.getCoversSeen();
  if (s.covers === true) return !seen;
  if (seen) await client.setCoversSeen(false);
  return false;
}
