# Group Hierarchy Manager: Stash plugin

What it does and how to install it: `README.md`, short and for users only. Build, what it saves and the change log format: `DEVELOPMENT.md`. Ask the owner before changing what a dropdown does.

## Text
- No em dashes or semicolons in the UI and `README.md`.
- Write like a person: short, direct sentences and normal words. Good example: "If using the native Group page in Stash, this setting will add a filter to remove sub-groups. So you can only navigate to a sub-group via its main group."
- The repo is public. Never put real group names, addresses, server details or anything from `tools/local/` in tracked files or commit messages. Use neutral example names.
- **Privacy check before every commit, and over all unpushed commits before a push:** read the file list and the diff. No personal names, emails, addresses, real group names, secrets or stray files such as screenshots. The author is the GitHub noreply address and dates are in UTC (`TZ=UTC git commit`). Something found in an unpushed commit is taken out of the history, not deleted in a new commit.

## Layout
- `src/actions/`: one function per dropdown item, no React. Every save goes through `runAction` (`run.ts`), which also syncs filters, draws covers and writes the change log line. New dropdown item = new action + a test in `tests/dropdowns.test.ts`.
- `src/client/`: `StashClient` (what actions may call), `graphql.ts` (Stash), `tests/fake-client.ts` (in memory). A new write goes in all three.
- `src/ui/`: only modals and menus. They collect input and call an action.
- Every table uses `GmTable`, or `PreviewTable` and `SceneList` for the preview and scenes to pick (`src/ui/components/shared.tsx`). Their look (dark box, striped rows) is one CSS block.
- `plugin/`: what Stash loads. Only mount this folder, because Stash scans every `*.yml` under a plugin folder, including `node_modules`.
- `tools/local/`: private files, not in git.

## Build and test
- `npm run build` = typecheck + vitest + esbuild. Commit `plugin/group-manager.js` and `dist/` (what Stash installs from) with the source.
- Test Stash: a second Stash container called `stash-test` on port 9998, no key. `npm run seed-test` resets it to `tools/demo-library.json`, which the end-to-end tests also use. After a build, run `mutation{reloadPlugins}` on it and do a hard reload in the browser.
- **End-to-end tests (`e2e/`):** one test per item in each dropdown, because the same item in another dropdown is its own feature. A new item gets its test in the same change, no edge cases. When a change requires changing an existing test, ask the owner first with a yes/no question (`AskUserQuestion`), not in the reply text. Say which test and what changes.
- **After a change:** `npm run build` (it includes the unit tests), then only the end-to-end tests that are new, changed or about what you changed: `npx playwright test <file> -g "<name>"`. Never run all of them here. That happens in the pull request.
- **No screenshots** unless the owner asks for one.

## Stash plugin API (v0.32.1)
- React, react-bootstrap 1.x (Bootstrap 4), Apollo and Font Awesome 7 come from `window.PluginApi`. `src/shim/` maps the imports to them (esbuild `alias`). Never bundle a second React.
- Patched: `ScenePage`, `SceneCard.Details` and `MainNavBar.UtilityItems` (after), `MainNavBar.MenuItems` (before, its children are the menu items, keyed by `eventKey`). `register.route` adds the page. The scene header (`.scene-tabs > div:first-child`) and the chip band (after the list's `.pagination-index-container`) can't be patched, so `Mount` in `menus.tsx` portals into them.
- Ticked scenes: `FilteredSceneList` is patched too, and `ReadTicks` (`src/ui/selection.tsx`) reads the `listSelect` prop of the toolbar Stash draws in it. `onSelectNone` clears them. Its `filter` prop is the search and filter the user set, without the page's group (`useShown`): the scene items are about what the page shows.
- The main groups' cards are placed by `src/ui/masonry.ts` and `useCards.ts`, not by the CSS grid. The grid only gives the number of columns and their width. The card that was clicked must never move.
- Colours come from the `--gm-*` variables at the top of `group-manager.css`. They take the Sticky theme's variables when it is installed. No fixed colours elsewhere.
- Sticky clicks a sidebar button itself just after the page loads, so menus ignore clicks made by scripts (`byScript`).
- Long lists are drawn 100 rows at a time (`useGrowing`). Thousands of rows with dropdowns freeze the page.
- A click on a group in the picker leaves the focus where it was, so Enter still saves the scene.
- The message after a save is the `say` argument of `saver.run`, with its text from `src/model/messages.ts`.
- `MainNavBar.UtilityItems` is drawn twice (wide and narrow screens). Anything with state there must run once (`CoversQuestion`, `CoversTurnedOn`).
- The page's scenes are `PluginApi.components.FilteredSceneList` (after `useLoadComponents([loadableComponents.SceneList])`). Its `filterHook` adds the group through `filter.makeCriterion("groups")`. Its sidebar is `position: fixed`, so anything the page draws above the list moves over with it (CSS). Its `view` (`group_manager_scenes`) remembers if the sidebar is open. Without a view it opens on every load.
- Dropdown menus need `popperConfig={{ strategy: "fixed" }}`, otherwise modals and Stash's headers cut them off. Stash limits `.dropdown-menu` to 300px with its own scrollbar, so a menu with its own scrolling list removes that limit.
- `patch.after` gets `(props, ref, result)`. Take the result as the last argument.
- `PluginApi.utils.StashService.getClient()` is Stash's Apollo client. `resetStore()` after a save refreshes the pages behind the modal, but it also breaks queries that are still running. Never call it while a window can be opening.
- `runPluginOperation(plugin_id: "group-manager", args: {line})` runs `changelog.py` (exec + `interface: raw`, no task needed). It can be missing: `logWorks` is asked before the first write, and a save that `destroys` asks the user.
- A group's parents are `containing_groups`, in no fixed order. `mainParent` picks the one to show, never `[0]`. Setting it to `[]` makes it a main group. `custom_fields` on update takes `{partial, remove}`, on create a plain map.
- Default cover: `front_image_path` contains `default=true`.
- Stash lists a plugin's settings alphabetically by key, so the keys keep the same order as the settings window (names and texts match it too).
- A page's default filter is the UI setting `defaultFilters.<view>` (`configureUISetting`, the Groups page is `groups`). `configurePlugin` replaces the plugin's whole settings map.
- Saved filter names are unique per page (`mode`), so a rename can fail on another filter. Only touch filters with `own`.
- Stash allows duplicate group names. The plugin's clash check is the only guard.

## Traps
- Loading the library (every scene) is the slow part, and a save loads it three times. Don't add queries per scene.
- `+` and the queue's background saves run one at a time (`Jobs`, `src/ui/jobs.ts`). Two `runAction`s at once would mix their change log diffs.
- `npm run seed-test` clears the plugin settings, so the covers question shows again on the next load.
