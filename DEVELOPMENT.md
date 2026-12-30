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
- Each main group with sub-groups gets a saved scene filter called `<Main> – all`.
- Scenes marked for moving are saved in Stash's own settings, so you see the same list in every browser.
- Icons and colours are saved in the group's custom fields, `gm_icon`, `gm_colour`, `gm_shade` and `gm_cover`.

## Change log
Every save adds one line to `log/changes.jsonl` in the plugin's folder, with everything it changed before and after. There is no undo button, but you can use this file to undo a change by hand.

```json
{"time": "2026-01-01T12:00:00Z", "action": "mergeGroups", "inputs": {"aId": "100", "bId": "94"},
 "groups":  [{"id": "94", "before": {"name": "Music", "description": "", "parent": null, "picture": null, "cover": "data:image/jpeg;base64,..."}, "after": null}],
 "scenes":  [{"id": "12", "before": {"title": "", "studio": {"id": "3", "name": "Studio"}, "groups": [{"id": "94", "name": "Music"}]}, "after": {}}],
 "filters": [{"name": "Music – all", "before": {"id": "7", "groupId": "94"}, "after": null}]}
```
- `"before": null` means it was created, and `"after": null` means it was deleted.
- `error` is only there if something failed on the way.
- A deleted group gets a new id if you create it again, so use the names when undoing. Start with the newest line.
