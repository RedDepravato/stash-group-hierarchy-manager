// The plugin's own page and its top-menu item. Groups come through Stash's Apollo client, so they follow every save,
// the scenes are Stash's own scene list (sorting, filters, pagination), with the group as a fixed filter.
import React, { useEffect, useState } from "react";
import { setCardSubs, useCardSubs } from "./cardSubs";
import { Dropdown } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { PluginApi } from "../shim/api";
import { LOOSE, PAGE, pageUrl, parsePage, pickSub, resolvePage, shortName, type PageGroup } from "../actions/page";
import { ActionsMenu, GroupActionsMenu, Mount, POPPER } from "./menus";
import { SubsList } from "./components/SubsList";
import { SetupModal } from "./modals/setup";
import { useCards } from "./useCards";
import { isOpen, saveOpen, savedOpen, toggleCard, type OpenCards } from "./openCards";
import { compare } from "../model/names";
import { noScenes } from "../model/messages";
import { NORMAL, savedSize, saveSize } from "./sizes";
import { looseFilter, useSettings } from "./stash";

interface G extends PageGroup {
  synopsis: string | null;
  front_image_path: string | null;
  scene_count: number;
}

const GROUPS = `{ findGroups(filter: { per_page: -1, sort: "name", direction: ASC }) { groups { id name synopsis front_image_path scene_count(depth: -1) containing_groups { group { id } } } } }`;

function useGroups(): G[] | null {
  const { gql, useQuery } = PluginApi.libraries.Apollo;
  const doc = React.useMemo(() => gql(GROUPS), []);
  const { data } = useQuery(doc, { fetchPolicy: "cache-and-network" }) as { data?: { findGroups: { groups: G[] } } };
  return data?.findGroups.groups ?? null;
}

const COUNT = "query($f: SceneFilterType) { findScenes(scene_filter: $f, filter: { per_page: 0 }) { count } }";

/** Follows every save, like the groups. null: not known (yet), or nothing to count. */
function useSceneCount(filter: Record<string, unknown> | null): number | null {
  const { gql, useQuery } = PluginApi.libraries.Apollo;
  const doc = React.useMemo(() => gql(COUNT), []);
  const { data } = useQuery(doc, { variables: { f: filter }, skip: !filter, fetchPolicy: "cache-and-network" }) as { data?: { findScenes: { count: number } } };
  return data?.findScenes.count ?? null;
}

const by = (a: { name: string }, b: { name: string }) => compare(a.name, b.name);
const isMain = (g: G) => !g.containing_groups.length;
const subsOf = (all: G[], id: string) => all.filter((g) => g.containing_groups[0]?.group.id === id).sort(by);

export const GroupManagerPage: React.FC = () => {
  const { useLocation, useHistory, Link } = PluginApi.libraries.ReactRouterDOM;
  const { pathname, search } = useLocation();
  const history = useHistory();
  const at = parsePage(pathname);
  const all = useGroups();
  const [size, setSize] = useState(() => savedSize("groups"));
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(savedOpen);
  /** opened while searching, when a card shows only the sub-groups found: not saved */
  const [peek, setPeek] = useState<OpenCards>([]);
  const view = all && at ? resolvePage(all, at) : null;
  // a sub-group's own address becomes its main group's, with it picked
  useEffect(() => {
    if (at && view && at.id !== view.main) history.replace(pageUrl(view.main, view.subs) + search);
  }, [at?.id, view?.main]);
  const { LoadingIndicator } = PluginApi.components;
  if (!all) return <LoadingIndicator />;
  const mains = all.filter(isMain).sort(by);
  const withSubs = mains.filter((m) => subsOf(all, m.id).length).map((m) => m.id);
  const words = q.trim().toLocaleLowerCase();
  const main = view && all.find((g) => g.id === view.main);
  const picked = view?.subs ?? [];
  const loose = !!view?.loose;
  const names = picked.map((id) => all.find((g) => g.id === id)).filter((g): g is G => !!g);
  /** the description of the one group the page is about */
  const openCards = (v: OpenCards) => {
    setOpen(v);
    saveOpen(v);
  };
  const about = names.length === 1 ? names[0].synopsis : names.length || loose ? null : main?.synopsis;
  return (
    <div className="gm-page" onInput={keepSize}>
      <div className="gm-page-bar">
        {main && (
          <h2>
            <Link to={PAGE}>All groups</Link> › {picked.length || loose ? <Link to={pageUrl(main.id)}>{main.name}</Link> : main.name}
            {names.length > 0 && <> › {names.map((g) => shortName(main.name, g.name)).join(", ")}</>}
            {loose && <> › {MAIN_ONLY}</>}
          </h2>
        )}
        {!at && <input type="search" className="form-control text-input gm-search" placeholder="Search" aria-label="Search groups" value={q} onChange={(e) => {
          setQ(e.target.value);
          setPeek([]);
        }} />}
        {!at && withSubs.length > 0 && (
          <label className="gm-show-subs">
            <input type="checkbox" checked={withSubs.every((id) => isOpen(open, id))} onChange={(e) => {
              openCards(e.target.checked ? "all" : []);
              setPeek(e.target.checked ? "all" : []);
            }} /> Show sub-groups
          </label>
        )}
        {!at && <SizeSlider size={size} onChange={setSize} />}
        {main ? (
          <ActionsMenu main={main} sub={names.length === 1 ? names[0] : null} subs={subsOf(all, main.id).map((g) => g.id)} several={picked.length > 1 ? picked : []} loose={loose} />
        ) : (
          !at && <GroupActionsMenu />
        )}
      </div>
      {about && <p className="gm-about">{about}</p>}
      {at && !main && <p>No group with id {at.id}.</p>}
      {main ? <GroupView all={all} main={main} picked={loose ? [LOOSE] : picked} /> : !at && <MainTiles all={all} mains={mains} size={size} q={words} open={open} peek={peek} onToggle={(id, searching) => (searching ? setPeek(toggleCard(peek, id, withSubs)) : openCards(toggleCard(open, id, withSubs)))} />}
    </div>
  );
};

/** The pill and heading for the main group's scenes in none of its sub-groups. */
const MAIN_ONLY = "Scenes in main group only";

/** The slider in Stash's scene list: the size is kept for the next group. */
const keepSize = (e: React.FormEvent) => {
  const el = e.target as HTMLInputElement;
  if (el.matches(".gm-page input.zoom-slider:not(.gm-size)")) saveSize("scenes", Number(el.value));
};

/** Like the one in Stash's lists. */
const SizeSlider: React.FC<{ size: number; onChange: (size: number) => void }> = ({ size, onChange }) => (
  <div className="zoom-slider-container gm-size-box">
    <input
      type="range"
      className="zoom-slider form-control-range gm-size"
      aria-label="Card size"
      min={0}
      max={3}
      value={size}
      onChange={(e) => {
        onChange(Number(e.target.value));
        saveSize("groups", Number(e.target.value));
      }}
    />
  </div>
);

/** The least width of a main group's card per size, they grow to fill the row. */
const WIDTHS = ["11.5rem", "16rem", "21rem", "26.5rem"];

const MainTiles: React.FC<{ all: G[]; mains: G[]; size: number; q: string; open: OpenCards; peek: OpenCards; onToggle: (id: string, searching: boolean) => void }> = ({ all, mains, size, q, open, peek, onToggle }) => {
  const { Link } = PluginApi.libraries.ReactRouterDOM;
  const found = (m: G) => (q ? subsOf(all, m.id).filter((s) => shortName(m.name, s.name).toLocaleLowerCase().includes(q)) : []);
  const list = mains.filter((m) => !q || m.name.toLocaleLowerCase().includes(q) || found(m).length);
  const { ref, clicked } = useCards();
  return (
    <>
      {!list.length && q && <p className="gm-no-scenes">No groups</p>}
      <div ref={ref} className="gm-mains" style={{ "--gm-size": WIDTHS[size] } as React.CSSProperties}>
        {list.map((m) => {
          const subs = topSubs(subsOf(all, m.id));
          const n = subs.length;
          const hits = found(m);
          const full = n > 0 && isOpen(hits.length ? peek : open, m.id);
          const pills = (gs: G[]) =>
            gs.map((s) => (
              <Link key={s.id} to={pageUrl(s.id)} className="gm-chip">
                {shortName(m.name, s.name)}
              </Link>
            ));
          return (
            <div key={m.id} data-id={m.id} className="gm-main card group-card">
              <div className="gm-main-head">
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
                    <SubsList
                      off={full}
                      toggle={
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm gm-main-caret"
                          aria-label={`Sub-groups of ${m.name}`}
                          aria-expanded={full}
                          onClick={() => {
                            clicked(m.id);
                            onToggle(m.id, hits.length > 0);
                          }}
                        >
                          <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid[full ? "faCaretUp" : "faCaretDown"]} />
                        </button>
                      }
                    >
                      {pills(subs)}
                    </SubsList>
                  )}
                </div>
              </div>
              {n > 0 && (
                <div className={full || hits.length ? "gm-main-grow gm-main-open" : "gm-main-grow"}>
                  <div className={full || !hits.length ? "gm-finder gm-main-all" : "gm-finder gm-found"}>{pills(full || !hits.length ? subs : hits)}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
};

/** The sub-groups with the most scenes first, ties by name. */
const topSubs = (subs: G[]) => [...subs].sort((a, b) => b.scene_count - a.scene_count || by(a, b));

/** The pill that was picked with the keyboard keeps the focus. */
let refocus: { pill: string; until: number } | null = null;
const focusPill = (host: HTMLElement) => {
  if (!refocus || Date.now() > refocus.until || document.activeElement !== document.body) return;
  host.querySelector<HTMLElement>(`[data-pill="${CSS.escape(refocus.pill)}"]`)?.focus({ preventScroll: true });
};

const GroupView: React.FC<{ all: G[]; main: G; picked: string[] }> = ({ all, main, picked }) => {
  const history = PluginApi.libraries.ReactRouterDOM.useHistory();
  const subs = subsOf(all, main.id);
  const loose = picked.includes(LOOSE);
  const looseCount = useSceneCount(loose ? looseFilter(main.id, subs.map((s) => s.id)) : null);
  const shown = picked.length && !loose ? all.filter((g) => picked.includes(g.id)) : [main];
  /** the sub-groups to name on the scene cards: with one picked it's obvious */
  const named = loose || picked.length === 1 ? [] : subs.filter((s) => !picked.length || picked.includes(s.id));
  useEffect(() => {
    setCardSubs(named.length ? { main: main.id, subs: new Map(named.map((s) => [s.id, shortName(main.name, s.name)])) } : null);
    return () => setCardSubs(null);
  }, [main.id, named.map((s) => s.id + s.name).join()]);
  const go = (id: string | null) => (e: React.MouseEvent) => {
    e.preventDefault();
    // detail 0: with the keyboard. Stash draws its list anew, and the pills with it
    refocus = e.detail === 0 ? { pill: id ?? "all", until: Date.now() + 3000 } : null;
    history.push(pageUrl(main.id, pickSub(picked, id, e.shiftKey)));
  };
  const chip = (id: string | null, text: string, on: boolean, title?: string) => (
    <a key={id ?? "all"} title={title} data-pill={id ?? "all"} href={pageUrl(main.id, id ? [id] : [])} onClick={go(id)} onMouseDown={(e) => e.shiftKey && e.preventDefault()} className={on ? "gm-chip gm-chip-on" : "gm-chip"}>
      {text}
    </a>
  );
  return (
    <>
      {subs.length > 0 && (
        <Mount selector=".gm-page .pagination-index-container" className="gm-band-host" after onPlaced={focusPill}>
          <div className="gm-finder gm-band">
            {chip(null, "All scenes", !picked.length)}
            {chip(LOOSE, MAIN_ONLY, loose)}
            <div className="gm-band-break" />
            {subs.map((s) => chip(s.id, `${shortName(main.name, s.name)} (${s.scene_count})`, picked.includes(s.id), "Shift-click to pick several"))}
          </div>
        </Mount>
      )}
      <Scenes key={shown.map((g) => g.id).join(",") + (loose ? LOOSE : "")} groups={shown} without={loose ? subs : []} />
      {(loose ? looseCount === 0 : shown.every((g) => !g.scene_count)) && <p className="gm-no-scenes">{picked.length > 1 ? "No scenes in these sub-groups" : noScenes(picked.length > 0, loose)}</p>}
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
const Scenes: React.FC<{ groups: G[]; without: G[] }> = ({ groups, without }) => {
  const { useLocation, useHistory } = PluginApi.libraries.ReactRouterDOM;
  const { pathname, search } = useLocation();
  const history = useHistory();
  // Stash keeps the card size only in the address: once it has written its own there, the saved size is added
  useEffect(() => {
    const size = savedSize("scenes");
    if (search && size !== NORMAL && !new URLSearchParams(search).has("z")) history.replace(`${pathname}${search}&z=${size}`);
  }, [search]);
  const loading = PluginApi.hooks.useLoadComponents([PluginApi.loadableComponents.SceneList]);
  const { FilteredSceneList, LoadingIndicator } = PluginApi.components;
  const hook = React.useCallback(
    (f: ListFilter) => {
      const c = f.makeCriterion("groups");
      c.modifier = "INCLUDES";
      c.value = { items: groups.map((g) => ({ id: g.id, label: g.name })), excluded: without.map((g) => ({ id: g.id, label: g.name })), depth: without.length ? 0 : -1 };
      f.criteria = [...f.criteria.filter((x) => x.criterionOption.type !== "groups"), c];
      return f;
    },
    [[...groups, ...without].map((g) => g.id).join(",")],
  );
  if (loading) return <LoadingIndicator />;
  return <FilteredSceneList filterHook={hook} alterQuery view={SCENES_VIEW} />;
};

/** "Group Hierarchy" in Stash's top menu, after Groups, while the setting is on. The arrow beside it: Settings. */
export const MenuItem: React.FC = () => {
  const s = useSettings();
  const { NavLink } = PluginApi.libraries.ReactRouterDOM;
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // the window stays when saving it takes the menu item away
  const settings = open && <SetupModal onHide={close} onDone={close} />;
  if (s?.menuItem === false) return <>{settings}</>;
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
      <Dropdown onSelect={() => setOpen(true)}>
        <Dropdown.Toggle id="gm-nav-more" className="minimal gm-nav-more" aria-label="Group Hierarchy menu">
          <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid.faCaretDown} />
        </Dropdown.Toggle>
        <Dropdown.Menu className="gm-menu bg-secondary text-white" popperConfig={POPPER}>
          <Dropdown.Item eventKey="settings" className="text-white">
            Settings
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown>
      {settings}
    </div>
  );
};

/** Under a scene card's title in a main group's All view: the scene's sub-groups of that main group. */
export const CardSubs: React.FC<{ scene: { groups?: { group: { id: string } }[] } }> = ({ scene }) => {
  const v = useCardSubs();
  if (!v) return null;
  const names = (scene.groups ?? []).map((g) => v.subs.get(g.group.id)).filter((n): n is string => !!n);
  return names.length ? (
    <div className="gm-card-subs">
      {names.map((n) => (
        <span key={n} className="gm-chip">
          {n}
        </span>
      ))}
    </div>
  ) : null;
};
