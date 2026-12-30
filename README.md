# Group Hierarchy Manager

A Stash plugin to manage a hierarchy of groups. You get main groups with sub-groups, on their own page in Stash, and an easy way to give scenes without a group a group.

The plugin only changes groups and scene details. The one exception is the **Delete** button when reviewing scenes. It removes the scene from Stash and deletes its video file from disk, and it always asks first.

Made for Stash v0.32.1.

## Install
Put the `plugin/` folder in Stash's plugins folder. With Docker Compose:
```yaml
volumes:
  - ./group-hierarchy-manager/plugin:/root/.stash/plugins/group-manager
```
Change the last path if your Stash config is somewhere else. Then go to Settings → Plugins → Reload plugins.

Stash must be able to write to `plugin/log/`, and needs `python3` for the change log. The official Stash image already has it.

The first time you open Stash after this, the plugin asks if it should draw covers for your groups.

## The Group Hierarchy page
You find it in the top menu, right after Groups, or at `/group-manager`. Stash's own group pages are not changed.

- **All groups:** shows your main groups with the number of scenes and sub-groups. Hover the arrow next to the name to see the 10 biggest sub-groups.
- **A main group:** shows all scenes in the group, using Stash's own scene list. Click a sub-group at the top to only see scenes from that sub-group. Shift-click to pick more than one.
- **Group Actions:** new group, mass-edit, move, merge and delete. Inside a main group you can also edit the group, move scenes, mark scenes for moving, move scenes here and review its scenes, and the actions only show that group's sub-groups.
- **Sub-group Actions:** edit, move, merge, delete, mass-edit scenes, move scenes, mark for moving, move scenes here and review scenes. Pick one sub-group first.

## Scenes
On a scene's page, click **Manage group(s)** to change the title, studio and groups. Click a group to add or remove it. Use + to create a new sub-group.

**Review ungrouped scenes** goes through all scenes without a group, one by one. If you skip a scene, it will be shown last the next time.

## Moving scenes between groups
If you're in the group the scenes are in now, use **Move scenes**. Pick where they go, tick the scenes and click Move. In a main group you can choose all its scenes or only those in one sub-group.

You can also tick scenes on the page first, using the checkbox on their cards. **Move scenes** then opens with those scenes already picked, and **Mark for moving** marks them at once. **Mass-edit scenes** and **Review scenes** only show the scenes you ticked.

To collect scenes from several groups first:

1. Use **Mark for moving** in a main group or sub-group to pick scenes, or on a scene's page to mark that scene. This doesn't change any groups yet.
2. Go to the group you want them in and choose **Move scenes here**. Tick scenes from **Marked for moving**, or use **Find scenes** to pick scenes from any group.
3. Click Move, check the list and click Move again.

A scene leaves the group it was picked, marked or found in and keeps its other groups. If you picked it in a main group, it leaves that group and its sub-groups. A scene marked on its own page leaves all its groups. Marked scenes stay in the list until you move them or remove them with ×. They also disappear if they're no longer in the group they were marked in.

## Moving, merging and deleting
- There are two levels, main groups and sub-groups. A main group with sub-groups can't be moved into another group, but it can be merged into another main group.
- When merging A into B, B keeps its name, description and cover. All scenes and sub-groups from A go to B, and then A is deleted. Sub-groups with the same name become one.
- If A has sub-groups, you get a second step before anything is saved. Here you can change the sub-groups for scenes that end up in more than one.
- Deleting a main group also deletes its sub-groups. No scenes are deleted. You choose which group the scenes go to. If you don't, scenes from a sub-group go to its main group, and scenes from a deleted main group and its sub-groups end up without a group.
- If a group is empty after a change, the plugin asks if you want to delete it.
- Two sub-groups in the same main group can't have the same name. Names can't contain `/`.

## Settings
You can change these in Group Hierarchy → Settings, or in Stash under Settings → Plugins.

- **Group Hierarchy Manager handles cover images:** draws a cover for each group, based on name, icon and colour when a group is new or changed. Covers you upload yourself with **Custom cover image** are never replaced.
- **Add Group Hierarchy to menu:** shows the page in the top menu.
- **Stash's Groups page shows only main groups:** adds a filter to Stash's own Groups page that hides sub-groups.

## What it saves in Stash
- A sub-group is saved as `Main/Sub`, with the main group as its containing group.
- Each main group with sub-groups gets a saved scene filter called `<Main> – all`.
- Scenes marked for moving are saved in Stash's own settings, so you see the same list in every browser.
- Icons and colours are saved in the group's custom fields, `gm_icon`, `gm_colour`, `gm_shade` and `gm_cover`.

## Change log
Every save adds one line to `plugin/log/changes.jsonl`, with everything it changed before and after. There is no undo button, but you can use this file to undo a change by hand.

```json
{"time": "2026-01-01T12:00:00Z", "action": "mergeGroups", "inputs": {"aId": "100", "bId": "94"},
 "groups":  [{"id": "94", "before": {"name": "Music", "description": "", "parent": null, "picture": null, "cover": "data:image/jpeg;base64,..."}, "after": null}],
 "scenes":  [{"id": "12", "before": {"title": "", "studio": {"id": "3", "name": "Studio"}, "groups": [{"id": "94", "name": "Music"}]}, "after": {}}],
 "filters": [{"name": "Music – all", "before": {"id": "7", "groupId": "94"}, "after": null}]}
```
- `"before": null` means it was created, and `"after": null` means it was deleted.
- `error` is only there if something failed on the way.
- A deleted group gets a new id if you create it again, so use the names when undoing. Start with the newest line.

## Development
```sh
npm ci
npm run build    # type check, unit tests and plugin/group-manager.js
npm run e2e      # build and end-to-end tests
```
The end-to-end tests need Docker. They start a temporary Stash with the plugin installed, click through every function and check the result. Run `npx playwright install chromium` first if you don't have Chromium.

GitHub Actions runs all of this on every pull request and when merging to `main`. Commit `plugin/group-manager.js` together with your changes.
