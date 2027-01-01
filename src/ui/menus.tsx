// The plugin's Actions menus. Its own page: for all groups, or inside a main group Group Actions (Sub-group Actions with one picked) and Scene Actions. A scene's page: Scene Actions for that scene.
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dropdown } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { PluginApi } from "../shim/api";
import type { Library } from "../model/types";
import { PAGE, pageUrl } from "../actions/page";
import { groupScenes, markIn, markScene, scenesIn } from "../actions/scenes";
import { DeleteGroupsModal, EditGroupModal, MassEditGroupsModal, MergeGroupsModal, MoveGroupModal, NewGroupModal } from "./modals/groups";
import { client, countMarked, countScenes, errorText, looseFilter, sceneIds } from "./stash";
import { scenesMarked } from "../model/messages";
import { clearTicked, useShown, useTicked } from "./selection";
import { toast } from "./toast";
import { MarkScenesModal, MoveHereModal } from "./modals/marks";
import { MassEditScenesModal, MoveSceneModal, MoveScenesModal, ReviewQueue, SceneGroupsModal } from "./modals/scenes";

type Open = string | null;

/** Renders children into an element that Stash's page draws, once it's there (`after`: as the element's next sibling, `onPlaced`: each time it's put there). */
export const Mount: React.FC<{ selector: string; className: string; after?: boolean; onPlaced?: (host: HTMLElement) => void; children: React.ReactNode }> = ({ selector, className, after, onPlaced, children }) => {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const host = document.createElement("div");
    host.className = className;
    const attach = () => {
      const at = document.querySelector(selector);
      if (at && after && host.previousElementSibling !== at) {
        at.after(host);
        onPlaced?.(host);
      }
      else if (at && !after && host.parentElement !== at) at.appendChild(host);
      setEl(at ? host : null);
    };
    attach();
    const mo = new MutationObserver(attach);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      host.remove();
    };
  }, [selector, className, after]);
  // the first time, the children come after the element
  useEffect(() => {
    if (el) onPlaced?.(el);
  }, [el]);
  return el ? createPortal(children, el) : null;
};

function useGoTo() {
  const history = PluginApi.libraries.ReactRouterDOM.useHistory();
  return (path: string) => history.push(path);
}

/** After Move or Merge: the page shows where the group went. */
function useFollow() {
  const goTo = useGoTo();
  return (l: Library, info?: { movedTo?: string }) => {
    if (info?.movedTo && l.groups[info.movedTo]) goTo(pageUrl(info.movedTo));
  };
}

/** The plugin's buttons look the same everywhere: icon + text, the theme's info colour. */
const Label: React.FC<{ text: string }> = ({ text }) => (
  <>
    <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid.faLayerGroup} className="mr-2" />
    {text}
  </>
);

/** A scene count for a menu, fetched when the menu mounts and each time it opens, null until known. */
function useCount(filter: Record<string, unknown> | null): [number | null, () => void] {
  const [n, setN] = useState<number | null>(null);
  const key = JSON.stringify(filter);
  const load = () => {
    if (filter) countScenes(filter).then(setN, () => setN(null));
  };
  useEffect(load, [key]);
  return [n, load];
}

/** The scenes marked for moving, counted each time the menu opens. */
function useMarked(): [number | null, () => void] {
  const [n, setN] = useState<number | null>(null);
  return [n, () => void countMarked().then(setN, () => setN(null))];
}

/** "2 scenes" for the scenes ticked on the page, "scenes" without any. */
const some = (ids: string[]) => (!ids.length ? "scenes" : ids.length === 1 ? "1 scene" : `${ids.length} scenes`);

/** The group's scenes, or only these. */
const scenesOf = (groupId: string, ticked: string[], loose = false) => (l: Library) => scenesIn(l, groupId, loose).filter((id) => !ticked.length || ticked.includes(id));

/** Mark for moving with scenes ticked or filtered: at once, without a window. `subs`: the page shows only these sub-groups. */
async function markTicked(groupId: string, ticked: string[], subs: string[], loose: boolean) {
  try {
    const lib = await client.loadLibrary();
    const ids = scenesOf(groupId, ticked, loose)(lib);
    if (ids.length) await markIn(client, lib, subs.length ? subs.map((from) => ({ from, sceneIds: ids.filter((id) => lib.scenes[id].groupIds.includes(from)) })) : [{ from: groupId, sceneIds: ids }]);
    clearTicked();
    const text = scenesMarked(ids.length);
    if (text) toast(text);
  } catch (e) {
    toast(errorText(e), true);
  }
}

/** The scenes the page shows, when that isn't all of them. null: not known (yet). */
function useShownIds(filter: Record<string, unknown> | null, q: string): [string[] | null, () => void] {
  const [ids, setIds] = useState<string[] | null>(null);
  const key = JSON.stringify([filter, q]);
  const now = useRef(key);
  now.current = key;
  const load = () => {
    if (filter) sceneIds(filter, q).then((v) => now.current === key && setIds(v), () => now.current === key && setIds(null));
  };
  useEffect(() => {
    setIds(null);
    load();
  }, [key]);
  return [ids, load];
}

/** A click made by a script, not by the user: the Sticky theme clicks in the sidebar just after the page loads. */
const byScript = (e?: { isTrusted?: boolean }) => e?.isTrusted === false;

/** Fixed, so headers with overflow: hidden don't clip the menu. */
export const POPPER = { strategy: "fixed" as const };

const Menu: React.FC<{ id: string; text: string; variant?: string; disabled?: boolean; title?: string; onSelect: (k: string | null) => void; onOpen?: () => void; children: React.ReactNode }> = ({
  id,
  text,
  variant = "info",
  disabled,
  title,
  onSelect,
  onOpen,
  children,
}) => {
  const [show, setShow] = useState(false);
  return (
    <Dropdown
      title={title}
      show={show}
      onSelect={onSelect}
      onToggle={(o: boolean, e?: { isTrusted?: boolean }) => {
        if (!o && byScript(e)) return;
        if (o) onOpen?.();
        setShow(o);
      }}
    >
      <Dropdown.Toggle variant={variant} className="gm-entry" id={id} disabled={disabled}>
        <Label text={text} />
      </Dropdown.Toggle>
      <Dropdown.Menu className="gm-menu bg-secondary text-white" popperConfig={POPPER}>
        {children}
      </Dropdown.Menu>
    </Dropdown>
  );
};

const Item: React.FC<{ k: string; disabled?: boolean; children: React.ReactNode }> = ({ k, disabled, children }) => (
  <Dropdown.Item eventKey={k} className="text-white" disabled={disabled}>
    {children}
  </Dropdown.Item>
);

const NARROW = window.matchMedia("(max-width: 575px)");

/** A phone: the two menus don't fit beside each other. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(NARROW.matches);
  useEffect(() => {
    const l = () => setNarrow(NARROW.matches);
    NARROW.addEventListener("change", l);
    return () => NARROW.removeEventListener("change", l);
  }, []);
  return narrow;
}

/** Several menus behind one button: pick the menu first, then the item. */
const NestedMenu: React.FC<{ id: string; text: string; onSelect: (k: string | null) => void; onOpen: () => void; menus: [string, React.ReactNode][] }> = ({ id, text, onSelect, onOpen, menus }) => {
  const [show, setShow] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  /** going to another menu: that click would also close it */
  const going = useRef(false);
  const go = (to: number | null) => {
    going.current = true;
    setTimeout(() => (going.current = false));
    setAt(to);
  };
  return (
    <Dropdown
      show={show}
      onToggle={(o: boolean, e?: { isTrusted?: boolean }) => {
        if (going.current || (!o && byScript(e))) return;
        if (o) {
          setAt(null);
          onOpen();
        }
        setShow(o);
      }}
      onSelect={(k: string | null) => {
        if (k === "back") go(null);
        else if (k?.startsWith("menu-")) go(Number(k.slice(5)));
        else onSelect(k);
      }}
    >
      <Dropdown.Toggle variant="info" className="gm-entry" id={id}>
        <Label text={text} />
      </Dropdown.Toggle>
      <Dropdown.Menu className="gm-menu gm-nested bg-secondary text-white" popperConfig={POPPER}>
        {at === null ? (
          menus.map(([name], i) => (
            <Item key={name} k={`menu-${i}`}>
              {name}
            </Item>
          ))
        ) : (
          <>
            <Item k="back">← Back</Item>
            <Dropdown.Divider />
            {menus[at][1]}
          </>
        )}
      </Dropdown.Menu>
    </Dropdown>
  );
};

// ---------- Actions: the page with all groups ----------
export const GroupActionsMenu: React.FC = () => {
  const [open, setOpen] = useState<Open>(null);
  const [ungrouped, recount] = useCount({ groups: { modifier: "IS_NULL" } });
  const goTo = useGoTo();
  const follow = useFollow();
  const close = () => setOpen(null);
  const reviewed = () => {
    close();
    recount();
  };
  const created = (l: Library, info?: { created?: string }) => {
    if (info?.created && l.groups[info.created]) goTo(pageUrl(info.created));
  };
  return (
    <>
      <Menu id="gm-group-actions" text="Actions" onSelect={setOpen} onOpen={recount}>
        <Item k="new">New group</Item>
        <Item k="mass">Mass-edit groups</Item>
        <Item k="move">Move</Item>
        <Item k="merge">Merge</Item>
        <Item k="delete">Delete groups</Item>
        <Dropdown.Divider />
        <Item k="review" disabled={ungrouped === 0}>
          Review ungrouped scenes{ungrouped !== null ? ` (${ungrouped})` : ""}
        </Item>
      </Menu>
      {open === "new" && <NewGroupModal onHide={close} onSaved={created} />}
      {open === "mass" && <MassEditGroupsModal onHide={close} />}
      {open === "move" && <MoveGroupModal onHide={close} onSaved={follow} />}
      {open === "merge" && <MergeGroupsModal label="Group" onHide={close} onSaved={follow} />}
      {open === "delete" && <DeleteGroupsModal onHide={close} />}
      {open === "review" && <ReviewQueue onHide={reviewed} />}
    </>
  );
};

// ---------- Group Actions and Scene Actions: inside a main group ----------
interface Target {
  id: string;
  name: string;
  /** a sub-group, not the main group */
  sub: boolean;
  /** the main group's scenes in none of its sub-groups */
  loose: boolean;
}

/** Acts on the one picked sub-group (`sub`), or else on the main group. `subs`: all its sub-groups, `several`: the picked ones, when
 *  there are more than one. The scene items are about the ticked scenes, or else about what the page shows.
 *  `loose`: the page shows only the scenes in none of them, so the scene items are about those. */
export const ActionsMenu: React.FC<{ main: { id: string; name: string }; sub: { id: string; name: string } | null; subs: string[]; several: string[]; loose: boolean }> = ({ main, sub, subs, several, loose }) => {
  const [open, setOpen] = useState<Open>(null);
  const at: Target = sub ? { ...sub, sub: true, loose: false } : { ...main, sub: false, loose };
  /** what a window was opened for: it stays when a save takes that group off the page */
  const [on, setOn] = useState<Target>(at);
  const goTo = useGoTo();
  const follow = useFollow();
  const count = (depth: number) => ({ groups: { value: [at.id], modifier: "INCLUDES", depth } });
  const [own, recountOwn] = useCount(sub || loose ? null : count(0));
  const [all, recountAll] = useCount(loose ? looseFilter(main.id, subs) : count(-1));
  const [marked, recountMarked] = useMarked();
  const ticked = useTicked();
  const narrow = useNarrow();
  const shown = useShown();
  const narrowed = several.length > 0 || !!shown;
  const place = loose ? looseFilter(main.id, subs) : { groups: { value: several.length ? several : [at.id], modifier: "INCLUDES", depth: -1 } };
  const [found, refind] = useShownIds(narrowed ? { ...shown?.filter, ...place } : null, shown?.q ?? "");
  /** what the scene items are about, [] = all of the group's */
  const chosen = ticked.length ? ticked : narrowed ? (found ?? []) : [];
  const nothing = narrowed && !ticked.length ? !found?.length : false;
  /** the same when the window was opened, and all that the page showed */
  const [use, setUse] = useState<string[]>([]);
  const [only, setOnly] = useState<string[] | undefined>();
  const close = () => setOpen(null);
  const select = (k: string | null) => {
    if (k === "mark" && chosen.length) return void markTicked(at.id, chosen, several, loose);
    setUse(chosen);
    setOnly(narrowed ? (found ?? undefined) : undefined);
    setOn(at);
    setOpen(k);
  };
  const n = (c: number | null) => (c !== null ? ` (${c})` : "");
  /** the group is gone, or the sub-group left this main group: the page shows what is still there */
  const saved = (l: Library) => {
    if (!l.groups[main.id]) goTo(PAGE);
    else if (on.sub && l.groups[on.id]?.parentId !== main.id) goTo(pageUrl(main.id));
  };
  const created = (l: Library, info?: { created?: string }) => {
    if (info?.created && l.groups[info.created]) goTo(pageUrl(main.id, [info.created]));
  };
  const among = on.sub ? subs : undefined;
  const scenes = { groupId: on.id, among, onHide: close, onSaved: saved };
  const withTicks = { ...scenes, loose: on.loose, ticked: use, onUsed: clearTicked };
  const none = nothing || all === 0;
  const review = { scope: on.name, onHide: close };
  const groupText = sub ? "Sub-group Actions" : "Group Actions";
  const sceneText = ticked.length ? `Scene Actions (${ticked.length})` : "Scene Actions";
  const recount = () => {
    recountOwn();
    recountAll();
    recountMarked();
    refind();
  };
  const groupItems = (
    <>
      <Item k="new">New sub-group</Item>
      <Item k="edit">{sub ? "Edit sub-group" : "Edit group"}</Item>
      {!sub && <Item k="mass">Mass-edit groups</Item>}
      <Item k="move" disabled={!subs.length}>{sub ? "Move sub-group" : "Move a sub-group"}</Item>
      <Item k="merge" disabled={!subs.length}>{sub ? "Merge sub-group" : "Merge sub-groups"}</Item>
      <Item k="delete">{sub ? "Delete sub-group" : "Delete groups"}</Item>
    </>
  );
  const sceneItems = (
    <>
      <Item k="scenes" disabled={none}>
        Mass-edit {some(chosen)}
      </Item>
      <Item k="movescenes" disabled={none}>
        Move {some(chosen)}
      </Item>
      <Item k="mark" disabled={none}>
        {chosen.length ? `Mark ${some(chosen)} for moving` : "Mark for moving"}
      </Item>
      <Item k="here">Bring scenes here{marked !== null ? ` (${marked} marked)` : ""}</Item>
      <Dropdown.Divider />
      {chosen.length || nothing ? (
        <Item k="reviewall" disabled={nothing}>
          Review {some(chosen)}
        </Item>
      ) : sub ? (
        <Item k="reviewall" disabled={all === 0}>
          Review scenes in sub-group{n(all)}
        </Item>
      ) : loose ? (
        <Item k="reviewall" disabled={all === 0}>
          Review scenes without a sub-group{n(all)}
        </Item>
      ) : !subs.length ? (
        <Item k="reviewall" disabled={all === 0}>
          Review scenes in group{n(all)}
        </Item>
      ) : (
        <>
          <Item k="review" disabled={own === 0}>
            Review scenes in group{n(own)}
          </Item>
          <Item k="reviewall" disabled={all === 0}>
            Review scenes in group and its sub-groups{n(all)}
          </Item>
        </>
      )}
    </>
  );
  return (
    <>
      {narrow ? (
        <NestedMenu id="gm-all-actions" text="Actions" onSelect={select} onOpen={recount} menus={[[groupText, groupItems], [sceneText, sceneItems]]} />
      ) : (
        <>
          <Menu id="gm-actions" text={groupText} onSelect={select}>
            {groupItems}
          </Menu>
          <Menu id="gm-view-actions" text={sceneText} onSelect={select} onOpen={recount}>
            {sceneItems}
          </Menu>
        </>
      )}
      {open === "new" && <NewGroupModal parentId={main.id} lockParent onHide={close} onSaved={created} />}
      {open === "edit" && <EditGroupModal groupId={on.id} among={among} onHide={close} onSaved={saved} />}
      {open === "mass" && <MassEditGroupsModal mainId={main.id} onHide={close} />}
      {open === "move" && <MoveGroupModal groupId={on.sub ? on.id : undefined} from={subs} onHide={close} onSaved={follow} />}
      {open === "merge" && <MergeGroupsModal groupId={on.sub ? on.id : undefined} from={subs} label="Sub-group" onHide={close} onSaved={follow} />}
      {open === "delete" && <DeleteGroupsModal {...(on.sub ? { groupId: on.id, among } : { mainId: on.id })} onHide={close} onSaved={saved} />}
      {open === "scenes" && <MassEditScenesModal {...withTicks} />}
      {open === "movescenes" && <MoveScenesModal {...withTicks} only={only} several={several} />}
      {open === "mark" && <MarkScenesModal groupId={on.id} among={among} loose={on.loose} onHide={close} />}
      {open === "here" && <MoveHereModal {...scenes} />}
      {open === "review" && <ReviewQueue title={`Review scenes in ${on.name}`} scenes={(l) => groupScenes(l, on.id)} {...review} />}
      {open === "reviewall" && (
        <ReviewQueue title={`Review scenes in ${on.name}${on.sub || use.length ? "" : on.loose ? " without a sub-group" : subs.length ? " and its sub-groups" : ""}`} scenes={scenesOf(on.id, use, on.loose)} onUsed={clearTicked} {...review} />
      )}
    </>
  );
};

// ---------- Scene Actions: a scene's page ----------
export const SceneButton: React.FC<{ scene: { id: string } }> = ({ scene }) => {
  const [open, setOpen] = useState<Open>(null);
  /** marked on this page: it will leave all its groups */
  const [marked, setMarked] = useState(false);
  const recount = () => void client.getMarks().then((m) => setMarked(m.some((b) => b.from === null && b.sceneIds.includes(scene.id))), () => undefined);
  const close = () => setOpen(null);
  const select = (k: string | null) => {
    if (k !== "mark") return setOpen(k);
    markScene(client, scene.id).then(
      () => toast(scenesMarked(1)!),
      (e) => toast(errorText(e), true),
    );
  };
  return (
    <Mount selector=".scene-tabs > div:first-child" className="gm-scene-button">
      <Menu id="gm-scene-actions" text="Scene Actions" onSelect={select} onOpen={recount}>
        <Item k="manage">Manage group(s)</Item>
        <Item k="move">Move scene</Item>
        <Item k="mark" disabled={marked}>
          {marked ? "Marked for moving" : "Mark for moving"}
        </Item>
      </Menu>
      {open === "manage" && <SceneGroupsModal sceneId={scene.id} onHide={close} />}
      {open === "move" && <MoveSceneModal sceneId={scene.id} onHide={close} />}
    </Mount>
  );
};
