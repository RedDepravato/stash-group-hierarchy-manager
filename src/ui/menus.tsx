// The plugin's buttons. Its own page: Group Hierarchy, Group Actions (all groups, or scoped to the main group shown)
// and Sub-group Actions (the one picked sub-group). A scene's page: Group Hierarchy and Manage group(s).
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Dropdown } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { PluginApi } from "../shim/api";
import type { Library } from "../model/types";
import { PAGE, pageUrl } from "../actions/page";
import { groupScenes, markScene, markScenes } from "../actions/scenes";
import { DeleteGroupsModal, EditGroupModal, MassEditGroupsModal, MergeGroupsModal, MoveGroupModal, NewGroupModal } from "./modals/groups";
import { client, countMarked, countScenes, errorText } from "./stash";
import { scenesMarked } from "../model/messages";
import { clearTicked, useTicked } from "./selection";
import { toast } from "./toast";
import { SetupModal } from "./modals/setup";
import { MarkScenesModal, MoveHereModal } from "./modals/marks";
import { MassEditScenesModal, MoveScenesModal, ReviewQueue, SceneGroupsModal } from "./modals/scenes";

type Open = string | null;

/** Renders children into an element that Stash's page draws, once it's there (`after`: as the element's next sibling). */
export const Mount: React.FC<{ selector: string; className: string; after?: boolean; children: React.ReactNode }> = ({ selector, className, after, children }) => {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const host = document.createElement("div");
    host.className = className;
    const attach = () => {
      const at = document.querySelector(selector);
      if (at && after && host.previousElementSibling !== at) at.after(host);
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

const selected = (ids: string[]) => (ids.length ? ` (${ids.length} selected)` : "");

/** The group's scenes, or only the ones ticked on the page. */
const scenesOf = (groupId: string, ticked: string[]) => (l: Library) => groupScenes(l, groupId, true).filter((id) => !ticked.length || ticked.includes(id));

/** Mark for moving with scenes ticked: at once, without a window. */
async function markTicked(groupId: string, ticked: string[]) {
  try {
    const lib = await client.loadLibrary();
    const ids = scenesOf(groupId, ticked)(lib);
    if (ids.length) await markScenes(client, lib, groupId, ids);
    clearTicked();
    const text = scenesMarked(ids.length);
    if (text) toast(text);
  } catch (e) {
    toast(errorText(e), true);
  }
}

/** Fixed, so headers with overflow: hidden don't clip the menu. */
const POPPER = { strategy: "fixed" as const };

const Menu: React.FC<{ id: string; text: string; variant?: string; disabled?: boolean; title?: string; onSelect: (k: string | null) => void; onOpen?: () => void; children: React.ReactNode }> = ({
  id,
  text,
  variant = "info",
  disabled,
  title,
  onSelect,
  onOpen,
  children,
}) => (
  <Dropdown title={title} onSelect={onSelect} onToggle={(o: boolean) => o && onOpen?.()}>
    <Dropdown.Toggle variant={variant} className="gm-entry" id={id} disabled={disabled}>
      <Label text={text} />
    </Dropdown.Toggle>
    <Dropdown.Menu className="gm-menu bg-secondary text-white" popperConfig={POPPER}>
      {children}
    </Dropdown.Menu>
  </Dropdown>
);

const Item: React.FC<{ k: string; disabled?: boolean; children: React.ReactNode }> = ({ k, disabled, children }) => (
  <Dropdown.Item eventKey={k} className="text-white" disabled={disabled}>
    {children}
  </Dropdown.Item>
);

// ---------- Group Hierarchy: settings and the review queue ----------
/** `settings`: false on a scene's page */
export const GroupManagerMenu: React.FC<{ settings?: boolean }> = ({ settings = true }) => {
  const [open, setOpen] = useState<Open>(null);
  const [ungrouped, recount] = useCount({ groups: { modifier: "IS_NULL" } });
  const close = () => {
    setOpen(null);
    recount();
  };
  return (
    <>
      <Menu id="gm-manager" text="Group Hierarchy" onSelect={setOpen} onOpen={recount}>
        {settings && <Item k="settings">Settings</Item>}
        <Item k="review" disabled={ungrouped === 0}>
          Review ungrouped scenes{ungrouped !== null ? ` (${ungrouped})` : ""}
        </Item>
      </Menu>
      {open === "settings" && <SetupModal onHide={close} onDone={close} />}
      {open === "review" && <ReviewQueue onHide={close} />}
    </>
  );
};

// ---------- Group Actions: all groups, or one main group and its sub-groups ----------
export const GroupActionsMenu: React.FC<{ mainId?: string; mainName?: string; subs?: string[] }> = ({ mainId, mainName, subs }) => {
  const [open, setOpen] = useState<Open>(null);
  const goTo = useGoTo();
  const follow = useFollow();
  const [own, recountOwn] = useCount(mainId ? { groups: { value: [mainId], modifier: "INCLUDES", depth: 0 } } : null);
  const [all, recountAll] = useCount(mainId ? { groups: { value: [mainId], modifier: "INCLUDES", depth: -1 } } : null);
  const [marked, recountMarked] = useMarked();
  const ticked = useTicked();
  /** the ticks when the window was opened */
  const [use, setUse] = useState<string[]>([]);
  const close = () => setOpen(null);
  const select = (k: string | null) => {
    if (mainId && k === "mark" && ticked.length) return void markTicked(mainId, ticked);
    setUse(ticked);
    setOpen(k);
  };
  const n = (c: number | null) => (c !== null ? ` (${c})` : "");
  /** this main group was deleted: the page with all groups */
  const stay = (l: Library) => {
    if (mainId && !l.groups[mainId]) goTo(PAGE);
  };
  const saved = (l: Library, info?: { created?: string }) => {
    if (!info?.created || !l.groups[info.created]) return;
    goTo(mainId ? pageUrl(mainId, [info.created]) : pageUrl(info.created));
  };
  return (
    <>
      <Menu
        id="gm-group-actions"
        text="Group Actions"
        onSelect={select}
        onOpen={() => {
          if (!mainId) return;
          recountOwn();
          recountAll();
          recountMarked();
        }}
      >
        <Item k="new">{mainId ? "New sub-group" : "New group"}</Item>
        {mainId && <Item k="edit">Edit</Item>}
        <Item k="mass">Mass-edit groups</Item>
        <Item k="move">Move</Item>
        <Item k="merge">Merge</Item>
        <Item k="delete">Delete groups</Item>
        {mainId && (
          <>
            <Dropdown.Divider />
            <Item k="movescenes" disabled={all === 0}>
              Move scenes{selected(ticked)}
            </Item>
            <Item k="mark" disabled={all === 0}>
              Mark for moving{selected(ticked)}
            </Item>
            <Item k="here">Move scenes here{marked !== null ? ` (${marked} marked)` : ""}</Item>
            <Dropdown.Divider />
            {ticked.length ? (
              <Item k="reviewticked">Review scenes{selected(ticked)}</Item>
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
        )}
      </Menu>
      {mainId && open === "review" && <ReviewQueue title={`Review scenes in ${mainName ?? "group"}`} scope={mainName} scenes={(l) => groupScenes(l, mainId)} onHide={close} />}
      {mainId && open === "reviewall" && (
        <ReviewQueue title={`Review scenes in ${mainName ?? "group"} and its sub-groups`} scope={mainName} scenes={(l) => groupScenes(l, mainId, true)} onHide={close} />
      )}
      {mainId && open === "reviewticked" && <ReviewQueue title={`Review scenes in ${mainName ?? "group"}`} scope={mainName} scenes={scenesOf(mainId, use)} onHide={close} onUsed={clearTicked} />}
      {mainId && open === "movescenes" && <MoveScenesModal groupId={mainId} ticked={use} onUsed={clearTicked} onHide={close} onSaved={stay} />}
      {mainId && open === "mark" && <MarkScenesModal groupId={mainId} onHide={close} />}
      {mainId && open === "here" && <MoveHereModal groupId={mainId} onHide={close} />}
      {mainId && open === "edit" && <EditGroupModal groupId={mainId} onHide={close} />}
      {open === "mass" && <MassEditGroupsModal mainId={mainId} onHide={close} />}
      {open === "new" && (mainId ? <NewGroupModal parentId={mainId} lockParent onHide={close} onSaved={saved} /> : <NewGroupModal onHide={close} onSaved={saved} />)}
      {open === "move" && <MoveGroupModal from={subs} onHide={close} onSaved={follow} />}
      {open === "merge" && <MergeGroupsModal from={subs} label={mainId ? "Sub-group" : "Group"} onHide={close} onSaved={follow} />}
      {open === "delete" && <DeleteGroupsModal mainId={mainId} onHide={close} onSaved={stay} />}
    </>
  );
};

// ---------- Sub-group Actions: the one picked sub-group ----------
export const SubGroupActionsMenu: React.FC<{ subId: string | null; subName?: string; mainId: string }> = ({ subId, subName, mainId }) => {
  const [open, setOpen] = useState<Open>(null);
  /** the sub-group a window was opened for: it stays when a save takes the sub-group off the page */
  const [on, setOn] = useState<{ id: string; name?: string } | null>(null);
  const goTo = useGoTo();
  const follow = useFollow();
  const [scenes, recount] = useCount(subId ? { groups: { value: [subId], modifier: "INCLUDES", depth: 0 } } : null);
  const [marked, recountMarked] = useMarked();
  const ticked = useTicked();
  /** the ticks when the window was opened */
  const [use, setUse] = useState<string[]>([]);
  const close = () => setOpen(null);
  /** the sub-group left this main group (moved, merged): the page shows the main group again */
  const saved = (l: Library) => {
    if (on && l.groups[on.id]?.parentId !== mainId) goTo(l.groups[mainId] ? pageUrl(mainId) : PAGE);
  };
  const select = (k: string | null) => {
    if (subId && k === "mark" && ticked.length) return void markTicked(subId, ticked);
    setUse(ticked);
    setOn(subId ? { id: subId, name: subName } : null);
    setOpen(k);
  };
  return (
    <>
      <Menu id="gm-sub-actions" text="Sub-group Actions" disabled={!subId} title={subId ? undefined : "Pick one sub-group"} onSelect={select} onOpen={() => { recount(); recountMarked(); }}>
        <Item k="edit">Edit</Item>
        <Item k="move">Move</Item>
        <Item k="merge">Merge into</Item>
        <Item k="delete">Delete</Item>
        <Dropdown.Divider />
        <Item k="scenes" disabled={scenes === 0}>
          Mass-edit scenes{selected(ticked)}
        </Item>
        <Item k="movescenes" disabled={scenes === 0}>
          Move scenes{selected(ticked)}
        </Item>
        <Item k="mark" disabled={scenes === 0}>
          Mark for moving{selected(ticked)}
        </Item>
        <Item k="here">Move scenes here{marked !== null ? ` (${marked} marked)` : ""}</Item>
        <Dropdown.Divider />
        <Item k="review" disabled={scenes === 0}>
          {ticked.length ? `Review scenes${selected(ticked)}` : `Review scenes in sub-group${scenes !== null ? ` (${scenes})` : ""}`}
        </Item>
      </Menu>
      {on && open === "review" && <ReviewQueue title={`Review scenes in ${on.name ?? "sub-group"}`} scope={on.name} scenes={scenesOf(on.id, use)} onHide={close} onUsed={clearTicked} />}
      {on && open === "edit" && <EditGroupModal groupId={on.id} onHide={close} onSaved={saved} />}
      {on && open === "move" && <MoveGroupModal groupId={on.id} onHide={close} onSaved={follow} />}
      {on && open === "merge" && <MergeGroupsModal groupId={on.id} label="Sub-group" onHide={close} onSaved={follow} />}
      {on && open === "delete" && <DeleteGroupsModal groupId={on.id} onHide={close} onSaved={saved} />}
      {on && open === "scenes" && <MassEditScenesModal groupId={on.id} ticked={use} onUsed={clearTicked} onHide={close} onSaved={saved} />}
      {on && open === "mark" && <MarkScenesModal groupId={on.id} onHide={close} />}
      {on && open === "here" && <MoveHereModal groupId={on.id} onHide={close} />}
      {on && open === "movescenes" && <MoveScenesModal groupId={on.id} ticked={use} onUsed={clearTicked} onHide={close} onSaved={saved} />}
    </>
  );
};

// ---------- scene page ----------
/** Marks the scene at once. Already marked here: it says so. */
const MarkButton: React.FC<{ sceneId: string }> = ({ sceneId }) => {
  const [marked, setMarked] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    client.getMarks().then((m) => setMarked(m.some((b) => b.from === null && b.sceneIds.includes(sceneId))), () => setMarked(false));
  }, [sceneId]);
  const mark = async () => {
    setMarked(true);
    setError(null);
    try {
      await markScene(client, sceneId);
      toast(scenesMarked(1)!);
    } catch (e) {
      setMarked(false);
      setError(errorText(e));
    }
  };
  return (
    <>
      <Button variant="info" className="gm-entry" disabled={marked !== false} onClick={mark}>
        <Label text={marked ? "Marked for moving" : "Mark for moving"} />
      </Button>
      {error && <span className="text-danger align-self-center">{error}</span>}
    </>
  );
};

export const SceneButton: React.FC<{ scene: { id: string } }> = ({ scene }) => {
  const [open, setOpen] = useState(false);
  return (
    <Mount selector=".scene-tabs > div:first-child" className="gm-scene-button">
      <GroupManagerMenu settings={false} />
      <Button variant="info" className="gm-entry" onClick={() => setOpen(true)}>
        <Label text="Manage group(s)" />
      </Button>
      <MarkButton sceneId={scene.id} />
      {open && <SceneGroupsModal sceneId={scene.id} onHide={() => setOpen(false)} />}
    </Mount>
  );
};
