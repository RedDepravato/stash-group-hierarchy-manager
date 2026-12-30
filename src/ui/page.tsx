// The plugin's own page and its top-menu item. Groups come through Stash's Apollo client, so they follow every save,
// the scenes are Stash's own scene list (sorting, filters, pagination), with the group as a fixed filter.
import React, { useEffect } from "react";
import { setCardSubs, useCardSubs } from "./cardSubs";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { PluginApi } from "../shim/api";
import { PAGE, pageUrl, parsePage, pickSub, resolvePage, shortName, type PageGroup } from "../actions/page";
import { ActionsMenu, GroupActionsMenu, GroupManagerMenu, Mount } from "./menus";
import { noScenes } from "../model/messages";
import { useSettings } from "./stash";

interface G extends PageGroup {
  front_image_path: string | null;
  scene_count: number;
}

const GROUPS = `{ findGroups(filter: { per_page: -1, sort: "name", direction: ASC }) { groups { id name front_image_path scene_count(depth: -1) containing_groups { group { id } } } } }`;

function useGroups(): G[] | null {
  const { gql, useQuery } = PluginApi.libraries.Apollo;
  const doc = React.useMemo(() => gql(GROUPS), []);
  const { data } = useQuery(doc, { fetchPolicy: "cache-and-network" }) as { data?: { findGroups: { groups: G[] } } };
  return data?.findGroups.groups ?? null;
}

const by = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const isMain = (g: G) => !g.containing_groups.length;
const subsOf = (all: G[], id: string) => all.filter((g) => g.containing_groups[0]?.group.id === id).sort(by);

export const GroupManagerPage: React.FC = () => {
  const { useLocation, useHistory, Link } = PluginApi.libraries.ReactRouterDOM;
  const { pathname, search } = useLocation();
  const history = useHistory();
  const at = parsePage(pathname);
  const all = useGroups();
  const view = all && at ? resolvePage(all, at) : null;
  // a sub-group's own address becomes its main group's, with it picked
  useEffect(() => {
    if (at && view && at.id !== view.main) history.replace(pageUrl(view.main, view.subs) + search);
  }, [at?.id, view?.main]);
  const { LoadingIndicator } = PluginApi.components;
  if (!all) return <LoadingIndicator />;
  const mains = all.filter(isMain).sort(by);
  const main = view && all.find((g) => g.id === view.main);
  const picked = view?.subs ?? [];
  const names = picked.map((id) => all.find((g) => g.id === id)).filter((g): g is G => !!g);
  return (
    <div className="gm-page">
      <div className="gm-page-bar">
        {main && (
          <h2>
            <Link to={PAGE}>All groups</Link> › {picked.length ? <Link to={pageUrl(main.id)}>{main.name}</Link> : main.name}
            {names.length > 0 && <> › {names.map((g) => shortName(main.name, g.name)).join(", ")}</>}
          </h2>
        )}
        <GroupManagerMenu />
        {main ? (
          <ActionsMenu main={main} sub={names.length === 1 ? names[0] : null} subs={subsOf(all, main.id).map((g) => g.id)} />
        ) : (
          !at && <GroupActionsMenu />
        )}
      </div>
      {at && !main && <p>No group with id {at.id}.</p>}
      {main ? <GroupView all={all} main={main} picked={picked} /> : !at && <MainTiles all={all} mains={mains} />}
    </div>
  );
};

const TOP_SUBS = 10;

const MainTiles: React.FC<{ all: G[]; mains: G[] }> = ({ all, mains }) => {
  const { Link } = PluginApi.libraries.ReactRouterDOM;
  return (
    <div className="gm-mains">
      {mains.map((m) => {
        const n = subsOf(all, m.id).length;
        const subs = topSubs(subsOf(all, m.id));
        const more = n - subs.length;
        return (
          <div key={m.id} className="gm-main card group-card">
            <Link to={pageUrl(m.id)} className="gm-main-link">
              {m.front_image_path && <img src={m.front_image_path} alt="" />}
            </Link>
            <div className="gm-main-text">
              <Link to={pageUrl(m.id)} className="gm-main-link">
                <b>{m.name}</b>
                <span>
                  {m.scene_count} {m.scene_count === 1 ? "scene" : "scenes"}
                  {` • ${n === 0 ? "No sub-groups" : `${n} ${n === 1 ? "sub-group" : "sub-groups"}`}`}
                </span>
              </Link>
              {n > 0 && (
                <div className="gm-main-more">
                  <button type="button" className="btn btn-secondary btn-sm gm-main-caret">
                    <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid.faCaretDown} />
                  </button>
              <div className="gm-finder gm-main-subs">
                {subs.map((s) => (
                  <Link key={s.id} to={pageUrl(s.id)} className="gm-chip">
                    {shortName(m.name, s.name)}
                  </Link>
                ))}
                {more > 0 && (
                  <Link to={pageUrl(m.id)} className="gm-chip gm-chip-more">
                    +{more} more {more === 1 ? "sub-group" : "sub-groups"}
                  </Link>
                )}
              </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** The sub-groups with the most scenes, ties by name. */
const topSubs = (subs: G[]) => [...subs].sort((a, b) => b.scene_count - a.scene_count || by(a, b)).slice(0, TOP_SUBS);

const GroupView: React.FC<{ all: G[]; main: G; picked: string[] }> = ({ all, main, picked }) => {
  const history = PluginApi.libraries.ReactRouterDOM.useHistory();
  const subs = subsOf(all, main.id);
  const shown = picked.length ? all.filter((g) => picked.includes(g.id)) : [main];
  const allView = !picked.length && subs.length > 0;
  useEffect(() => {
    setCardSubs(allView ? { main: main.id, subs: new Map(subs.map((s) => [s.id, shortName(main.name, s.name)])) } : null);
    return () => setCardSubs(null);
  }, [main.id, allView, subs.map((s) => s.id + s.name).join()]);
  const go = (id: string | null) => (e: React.MouseEvent) => {
    e.preventDefault();
    history.push(pageUrl(main.id, pickSub(picked, id, e.shiftKey)));
  };
  const chip = (id: string | null, text: string, on: boolean) => (
    <a key={id ?? "all"} href={pageUrl(main.id, id ? [id] : [])} onClick={go(id)} onMouseDown={(e) => e.shiftKey && e.preventDefault()} className={on ? "gm-chip gm-chip-on" : "gm-chip"}>
      {text}
    </a>
  );
  return (
    <>
      {subs.length > 0 && (
        <Mount selector=".gm-page .pagination-index-container" className="gm-band-host" after>
          <div className="gm-finder gm-band">
            {chip(null, "All", !picked.length)}
            {subs.map((s) => chip(s.id, shortName(main.name, s.name), picked.includes(s.id)))}
          </div>
        </Mount>
      )}
      <Scenes key={shown.map((g) => g.id).join(",")} groups={shown} />
      {shown.every((g) => !g.scene_count) && <p className="gm-no-scenes">{picked.length > 1 ? "No scenes in these sub-groups" : noScenes(picked.length > 0)}</p>}
    </>
  );
};

interface Criterion {
  criterionOption: { type: string };
  modifier: string;
  value: unknown;
}
interface ListFilter {
  criteria: Criterion[];
  makeCriterion(type: string): Criterion;
}

export const SCENES_VIEW = "group_manager_scenes";

/** Stash's scene list. The groups (their sub-groups' scenes included) are added to every query, not shown as a filter tag.
 *  Its own view name: Stash keeps the sidebar's open/closed per view, closed by default. */
const Scenes: React.FC<{ groups: G[] }> = ({ groups }) => {
  const loading = PluginApi.hooks.useLoadComponents([PluginApi.loadableComponents.SceneList]);
  const { FilteredSceneList, LoadingIndicator } = PluginApi.components;
  const hook = React.useCallback(
    (f: ListFilter) => {
      const c = f.makeCriterion("groups");
      c.modifier = "INCLUDES";
      c.value = { items: groups.map((g) => ({ id: g.id, label: g.name })), excluded: [], depth: -1 };
      f.criteria = [...f.criteria.filter((x) => x.criterionOption.type !== "groups"), c];
      return f;
    },
    [groups.map((g) => g.id).join(",")],
  );
  if (loading) return <LoadingIndicator />;
  return <FilteredSceneList filterHook={hook} alterQuery view={SCENES_VIEW} />;
};

/** "Group Hierarchy" in Stash's top menu, after Groups, while the setting is on. */
export const MenuItem: React.FC = () => {
  const s = useSettings();
  const { NavLink } = PluginApi.libraries.ReactRouterDOM;
  if (s?.menuItem === false) return null;
  return (
    <div className="col-4 col-sm-3 col-md-2 col-lg-auto nav-link gm-nav">
      <NavLink
        to={PAGE}
        activeClassName="active"
        className="minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center btn btn-primary"
      >
        <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid.faLayerGroup} className="fa-icon nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0" />
        <span>Group Hierarchy</span>
      </NavLink>
    </div>
  );
};

/** Under a scene card's title in a main group's All view: the scene's sub-groups of that main group. */
export const CardSubs: React.FC<{ scene: { groups?: { group: { id: string } }[] } }> = ({ scene }) => {
  const v = useCardSubs();
  if (!v) return null;
  const names = (scene.groups ?? []).map((g) => v.subs.get(g.group.id)).filter((n): n is string => !!n);
  return names.length ? <div className="gm-card-subs">{names.join(" • ")}</div> : null;
};
