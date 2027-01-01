// Group Hierarchy Manager: its own page (/group-manager, with a top-menu item) and Actions on a scene's page.
// Stash's own groups list and group pages are left alone.
import React from "react";
import { PluginApi } from "./shim/api";
import { SceneButton } from "./ui/menus";
import { CoversQuestion, CoversTurnedOn, RedrawInStash } from "./ui/modals/setup";
import { CardSubs, GroupManagerPage, MenuItem, SCENES_VIEW } from "./ui/page";
import { ReadTicks } from "./ui/selection";
import { PAGE } from "./actions/page";
import { applyMainGroups } from "./actions/settings";
import { client, loadSettings, refreshSettings } from "./ui/stash";

// Once per page load: the Groups page's default filter follows the setting (switched in Stash's plugin settings too).
loadSettings()
  .then(async (s) => {
    if (await applyMainGroups(client, s.onlyMainGroups !== false)) await refreshSettings();
  })
  .catch(() => undefined);

type Args = unknown[];
const { patch } = PluginApi;

PluginApi.register.route(PAGE, GroupManagerPage);

// Top menu: Group Hierarchy right after Groups
patch.before("MainNavBar.MenuItems", (props: { children: React.ReactNode }) => {
  const items = React.Children.toArray(props.children);
  const at = items.findIndex((c) => React.isValidElement(c) && (c.props as { eventKey?: string }).eventKey === "/groups");
  items.splice(at < 0 ? items.length : at + 1, 0, <MenuItem key="gm-menu-item" />);
  return [{ ...props, children: items }];
});

// The covers question on first page load: drawn next to the top menu's utility buttons (the window itself is a modal)
patch.after("MainNavBar.UtilityItems", (...args: Args) => {
  const result = args[args.length - 1] as React.ReactNode;
  return (
    <>
      {result}
      <CoversQuestion key="gm-covers-question" />
      <CoversTurnedOn key="gm-covers-turned-on" />
    </>
  );
});

// Stash's own plugin settings: the re-draw button under the covers setting, while that is on
interface PluginSettingsProps {
  pluginID: string;
  settings: { name: string }[];
}
patch.instead("PluginSettings", (props: PluginSettingsProps, ...rest: Args) => {
  const original = rest[rest.length - 1] as (p: PluginSettingsProps) => React.ReactNode;
  if (props.pluginID !== "group-manager") return original(props);
  return <StashSettings {...props} original={original} />;
});
const StashSettings: React.FC<PluginSettingsProps & { original: (p: PluginSettingsProps) => React.ReactNode }> = ({ original, ...props }) => {
  const { plugins } = PluginApi.hooks.useSettings();
  const isCovers = (s: { name: string }) => s.name === "covers";
  return (
    <>
      {original({ ...props, settings: props.settings.filter(isCovers) })}
      {plugins[props.pluginID]?.covers === true && <RedrawInStash />}
      {original({ ...props, settings: props.settings.filter((s) => !isCovers(s)) })}
    </>
  );
};

// Scene cards: the sub-groups under the title, in a main group's All view on the plugin's page
patch.after("SceneCard.Details", (...args: Args) => {
  const props = args[0] as { scene: { id: string; groups?: { group: { id: string } }[] } };
  const result = args[args.length - 1] as React.ReactNode;
  return (
    <>
      <CardSubs key="gm-card-subs" scene={props.scene} />
      {result}
    </>
  );
});

// No button with the scene's groups on the plugin's page: the sub-groups are under the title
patch.before("SceneCard.Popovers", (props: { scene: { groups?: unknown[] } }) => [
  window.location.pathname.includes(PAGE) ? { ...props, scene: { ...props.scene, groups: [] } } : props,
]);

// Stash's scene list on the plugin's page: which scenes are ticked
patch.after("FilteredSceneList", (...args: Args) => {
  const props = args[0] as { view?: string };
  const result = args[args.length - 1] as React.ReactNode;
  if (props.view !== SCENES_VIEW) return result;
  return (
    <>
      <ReadTicks key="gm-ticks" list={result} />
      {result}
    </>
  );
});

// Scene page: Actions
patch.after("ScenePage", (...args: Args) => {
  const props = args[0] as { scene: { id: string } };
  const result = args[args.length - 1] as React.ReactNode;
  return (
    <>
      {result}
      <SceneButton key={props.scene.id} scene={props.scene} />
    </>
  );
});
