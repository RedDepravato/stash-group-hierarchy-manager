# Development

```sh
npm ci
npm run build    # type check, unit tests, plugin/group-manager.js and dist/
npm run e2e      # build and end-to-end tests
```
The end-to-end tests need Docker. They start a temporary Stash with the plugin installed, click through every function and check the result. Run `npx playwright install chromium` first if you don't have Chromium.

GitHub Actions runs all of this on every pull request and when merging to `main`. Commit `plugin/group-manager.js` and `dist/` together with your changes.

`dist/` is what Stash installs from: a list (`index.yml`) and the zipped plugin. Stash reads it from the `main` branch, so a merge to `main` is a release. Raise `version` in `plugin/group-manager.yml` for a new release.

To try a change in your own Stash, put the `plugin/` folder in Stash's plugins folder and choose Settings → Plugins → Reload plugins.

## What it saves in Stash
- A sub-group is saved as `Main/Sub`, with the main group as its containing group.
- Each main group with sub-groups gets a saved scene filter called `<Main> – all`. Stash's own UI settings hold the IDs of the filters the plugin made (`groupManagerFilters`, `groupManagerMainFilter`), and only those are changed or deleted. `groupManagerMainFilter` also holds the Groups page default that the plugin replaced.
- Scenes marked for moving are saved in Stash's own settings, so you see the same list in every browser.
- Your own icons and the built-in ones you turned off are in Stash's UI settings (`groupManagerIcons`). A group keeps a copy of its icon.
- Icons and colours are saved in the group's custom fields, `gm_icon`, `gm_colour`, `gm_shade`, `gm_cover` and `gm_cover_hash`. The hash tells a cover the plugin drew from one that was set in Stash later.
- A group can be in several main groups in Stash. The plugin shows it under the one its name starts with, and a move only changes that one.

## Change log
Without `python3` nothing is logged, and deleting, merging or replacing every cover asks first. Otherwise every save adds one line to `log/changes.jsonl` in the plugin's folder, with everything it changed before and after. There is no undo button, but you can use this file to undo a change by hand.

```json
{"time": "2026-01-01T12:00:00Z", "action": "mergeGroups", "inputs": {"aId": "100", "bId": "94"},
 "groups":  [{"id": "94", "before": {"name": "Music", "description": "", "parent": null, "picture": null, "cover": "data:image/jpeg;base64,...", "details": {"date": "2020-01-01", "director": "", "...": "..."}}, "after": null}],
 "scenes":  [{"id": "12", "before": {"title": "", "studio": {"id": "3", "name": "Studio"}, "groups": [{"id": "94", "name": "Music", "index": 3}]}, "after": {}}],
 "filters": [{"name": "Music – all", "before": {"id": "7", "groupId": "94"}, "after": null}]}
```
- `"before": null` means it was created, and `"after": null` means it was deleted.
- `details` has everything else Stash kept of a deleted group: dates, rating, people, studio, tags, URLs, back image and custom fields.
- `parents` is there for a group in several main groups, and `index` is the scene's number in the group.
- `replaceCover` lines hold a cover of your own, from just before something replaced it. `"cover": null` means it couldn't be read.
- A `deleteScene` line has the path of every deleted file, but the files themselves are gone.
- `error` is only there if something failed on the way.
- A deleted group gets a new id if you create it again, so use the names when undoing. Start with the newest line.
