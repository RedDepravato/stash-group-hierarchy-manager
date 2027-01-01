# Group Hierarchy Manager

A Stash plugin that organises your groups into main groups and sub-groups, and makes it easy to move scenes between them.

![The Group Hierarchy page](docs/main-page.png)

## Features
- **Its own page** in the top menu, with all your main groups and their sub-groups.
- **Edit groups:** create, move, merge, delete, or edit many at once.
- **Edit many scenes at once:** title, studio and groups, in one table.
- **Move scenes:** tick them on the page and pick where they go. You can also mark scenes in several groups and bring them all to one.
- **Open the cards:** click the arrow on a card to see its sub-groups, or tick **Show sub-groups** for all of them.
- **Scene Actions:** these work on the scenes you see, after your search and filter.
- **Card size:** a slider for the group cards. The scenes remember their size too.
- **On a scene's page:** change its groups, move it or mark it, under **Scene Actions**.
- **Review ungrouped scenes:** go through scenes without a group, one by one, and give each a group.
- **Group covers:** drawn for you with an icon and a colour, if you want.

## Install
Made for Stash v0.32.1.

1. In Stash, go to **Settings → Plugins**.
2. Under **Available Plugins**, click **Add Source** and fill in:
   - **Name:** `Group Hierarchy Manager`
   - **Source URL:** `https://raw.githubusercontent.com/RedDepravato/stash-group-hierarchy-manager/main/dist/index.yml`
   - **Local path:** `group-hierarchy-manager`
3. Open the new source, tick **Group Hierarchy Manager** and click **Install**.
4. Reload the page. **Group Hierarchy** is now in the top menu.

For updates, use **Check for updates** in the same place.

If you don't use the official Docker image, Stash also needs `python3`. The plugin uses it to write its change log.

## Good to know
- There are two levels: main groups and sub-groups. A sub-group is a normal Stash group named `Main/Sub`.
- Deleting a group never deletes its scenes. You choose where they go.
- **Delete** in the review window is different. It deletes the scene and its video file, and always asks first.
- There is no undo button, but every change is saved in a [change log](DEVELOPMENT.md#change-log).
- You find the settings with the arrow beside **Group Hierarchy** in the top menu.

## Development
See [DEVELOPMENT.md](DEVELOPMENT.md).
