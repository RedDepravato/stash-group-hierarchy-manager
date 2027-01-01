// Modals for scenes: Mass-edit scenes, Move scenes, Manage group(s) and the review queue.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import type { Library, Scene } from "../../model/types";
import { leaving, narrowPicks, sortScenes, type Pick } from "../../model/marks";
import { badName, compare, findSibling, nearby, sceneLabel } from "../../model/names";
import { deleteScene, editScenes, moveScenes, scenesIn, setSceneGroups, ungroupedScenes, type SceneEdit } from "../../actions/scenes";
import { CloseButton, GmModal, useLibrary, useSaver } from "../components/GmModal";
import { ConfirmModal } from "../components/ConfirmModal";
import { GmTable, GroupPicker, GroupSelect, GroupTree, SubPick, useGrowing, type Among } from "../components/shared";
import { ChosenScenes, FindScenes } from "../components/FindScenes";
import { MoveConfirm } from "../components/MoveConfirm";
import { PluginApi } from "../../shim/api";
import { createGroup } from "../../actions/groups";
import { scenesMoved, scenesSaved } from "../../model/messages";
import { toastSaved } from "../toast";
import { errorText, makeCtx, refreshStash, screenshot } from "../stash";
import { Jobs, type SceneEdit as SceneEditInput } from "../jobs";
import { NewGroupModal, onEnter, type Done } from "./groups";

/** The scenes have different studios. */
const MIXED = "mixed";

const StudioSelect: React.FC<{ lib: Library; value: string | null; onChange: (id: string | null) => void; size?: "sm"; mixed?: boolean }> = ({ lib, value, onChange, size, mixed }) => (
  <Form.Control as="select" size={size} className="input-control" aria-label="Studio" value={mixed ? MIXED : (value ?? "")} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value || null)}>
    {mixed && <option value={MIXED} disabled hidden />}
    <option value="">{"<empty studio>"}</option>
    {Object.values(lib.studios)
      .sort((a, b) => compare(a.name, b.name))
      .map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
  </Form.Control>
);

/** Scenes ticked on the page. None: the window has all of the group's. */
interface Ticked {
  ticked?: string[];
  /** only the main group's scenes in none of its sub-groups */
  loose?: boolean;
  /** they're saved: the page's ticks can go */
  onUsed?: () => void;
}

// ---------- Mass-edit scenes ----------
interface SceneRow {
  title: string;
  studioId: string | null;
  /** first the scene's own groups, in their order (null: it leaves that one), then the added ones */
  groupIds: (string | null)[];
}

const groupsOf = (row: SceneRow) => [...new Set(row.groupIds.filter((id): id is string => id !== null))];

const rowOf = (s: Scene): SceneRow => ({ title: s.title, studioId: s.studioId, groupIds: s.groupIds });

/** Memo: a main group can have hundreds of rows, and typing changes one. */
const SceneEditRow = React.memo<{ lib: Library; scene: Scene; row: SceneRow; set: (id: string, row: SceneRow) => void; onKey: (e: React.KeyboardEvent) => void }>(({ lib, scene: s, row, set, onKey }) => {
  const [adding, setAdding] = useState(false);
  const groups = (groupIds: SceneRow["groupIds"]) => set(s.id, { ...row, groupIds });
  const put = (i: number, id: string | null) => groups(row.groupIds.map((g, n) => (n === i ? id : g)));
  /** the scene's other groups, before and after the change */
  const others = (...mine: (string | null | undefined)[]) => [...s.groupIds, ...groupsOf(row)].filter((g) => !mine.includes(g));
  return (
    <tr>
      <td className="gm-file">
        <div>
          <img className="gm-thumb" src={screenshot(s.id)} alt="" loading="lazy" />
          {s.file}
        </div>
      </td>
      <td>
        <Form.Control size="sm" className="text-input" aria-label="Title" value={row.title} onKeyDown={onKey} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(s.id, { ...row, title: e.target.value })} />
      </td>
      <td>
        <StudioSelect size="sm" lib={lib} value={row.studioId} onChange={(studioId) => set(s.id, { ...row, studioId })} />
      </td>
      <td className="gm-row-groups">
        <div>
          <div>
            {row.groupIds.map((id, i) => {
              const was: string | undefined = s.groupIds[i];
              const own = was ? { base: was, none: "Remove from this group", noneLabel: `Removed from ${lib.groups[was]?.name}`, onClear: () => put(i, was) } : { onClear: () => groups(row.groupIds.filter((_, n) => n !== i)) };
              return <GroupSelect key={was ?? `new-${i}`} lib={lib} value={id} onChange={(x) => put(i, x)} exclude={others(was, id)} first={was ? nearby(lib, was) : []} {...own} />;
            })}
            {adding && <GroupSelect lib={lib} value={null} startOpen onClosed={() => setAdding(false)} onChange={(x) => x && groups([...row.groupIds, x])} exclude={others()} />}
          </div>
          <Button size="sm" variant="secondary" className="gm-tile-add" title="Add a group" onClick={() => setAdding(true)}>
            +
          </Button>
        </div>
      </td>
    </tr>
  );
});

export const MassEditScenesModal: React.FC<Done & Ticked & Among & { groupId: string }> = ({ onHide, onSaved, groupId: first, among, ticked, loose, onUsed }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [groupId, setGroupId] = useState(first);
  const [rows, setRows] = useState<Record<string, SceneRow>>({});
  const scenes = useMemo(() => (lib ? sortScenes(lib, scenesIn(lib, groupId, loose)).filter((id) => !ticked?.length || ticked.includes(id)).map((id) => lib.scenes[id]) : []), [lib, groupId]);
  useEffect(() => setRows(Object.fromEntries(scenes.map((s) => [s.id, rowOf(s)]))), [scenes]);
  const regrouped = (s: Scene) => groupsOf(rows[s.id]).join() !== s.groupIds.join();
  const edits: SceneEdit[] = scenes
    .filter((s) => rows[s.id] && (rows[s.id].title !== s.title || rows[s.id].studioId !== s.studioId || regrouped(s)))
    .map((s) => ({ id: s.id, title: rows[s.id].title, studioId: rows[s.id].studioId, groupIds: regrouped(s) ? groupsOf(rows[s.id]) : undefined }));
  const set = useCallback((id: string, row: SceneRow) => setRows((all) => ({ ...all, [id]: row })), []);
  const save = () =>
    saver.run(
      async (ctx) => {
        const r = await editScenes(ctx, edits);
        onUsed?.();
        return r;
      },
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      (r) => scenesSaved(r.log.scenes.length),
    );
  const { n, more } = useGrowing(scenes.length, groupId);
  const studios = new Set(scenes.map((s) => rows[s.id]?.studioId ?? null));
  const allStudios = (studioId: string | null) => setRows((all) => Object.fromEntries(Object.entries(all).map(([id, r]) => [id, { ...r, studioId }])));
  const enter = useRef<(e: React.KeyboardEvent) => void>(() => undefined);
  enter.current = onEnter(save, edits.length > 0);
  const onKey = useCallback((e: React.KeyboardEvent) => enter.current(e), []);
  return (
    <GmModal
      title={lib ? `Mass-edit scenes in ${lib.groups[groupId]?.name}` : "Mass-edit scenes"}
      size="xl"
      onHide={onHide}
      saver={saver}
      loading={!lib}
      loadError={error}
      dirty={edits.length > 0}
      footer={
        <>
          <CloseButton />
          <Button onClick={save} disabled={!edits.length}>
            Save
          </Button>
        </>
      }
    >
      {lib && !ticked?.length && <SubPick lib={lib} among={among} value={groupId} onChange={setGroupId} dirty={edits.length > 0} />}
      {lib && (
        <GmTable className="gm-mass-scenes">
          <thead>
            <tr>
              <th>File</th>
              <th>Title</th>
              <th>Studio</th>
              <th>Group</th>
            </tr>
            {scenes.length > 1 && (
              <tr className="gm-for-all">
                <th colSpan={2}>All {scenes.length} scenes</th>
                <th>
                  <StudioSelect size="sm" lib={lib} value={studios.size === 1 ? [...studios][0] : null} mixed={studios.size > 1} onChange={allStudios} />
                </th>
                <th />
              </tr>
            )}
          </thead>
          <tbody>
            {scenes.slice(0, n).map((s) => rows[s.id] && <SceneEditRow key={s.id} lib={lib} scene={s} row={rows[s.id]} set={set} onKey={onKey} />)}
          </tbody>
        </GmTable>
      )}
      {more}
    </GmModal>
  );
};

// ---------- Move scenes, and Move scene on a scene's page ----------
const NEW = "new";

/** Where scenes go: a group, or a new sub-group with a name. */
function useDestination(lib: Library | null, near: string | null) {
  const [to, setTo] = useState<string | null>(null);
  const [main, setMain] = useState<string | null>(null);
  const [name, setName] = useState("");
  useEffect(() => {
    if (lib && near && !main) setMain(lib.groups[near]?.parentId ?? near);
  }, [lib, near]);
  const isNew = to === NEW;
  const taken = lib && isNew && main && name.trim() ? findSibling(lib, main, name) : null;
  const nameError = badName(name) ?? (taken && `"${taken.name}" already exists`);
  return {
    to,
    setTo,
    main,
    setMain,
    name,
    setName,
    isNew,
    nameError,
    ready: isNew ? !!main && !!name.trim() && !nameError : !!to,
    /** for the action */
    input: () => (isNew ? { newGroup: { name, parentId: main! } } : { toId: to! }),
    /** its full name, "" until it has one */
    label: !lib ? "" : isNew ? (main && name.trim() ? `${lib.groups[main].name}/${name.trim()}` : "") : to ? lib.groups[to].name : "",
  };
}

const Fixed: React.FC<{ text: string }> = ({ text }) => (
  <div className="form-control-plaintext">
    <b>{text}</b>
  </div>
);

/** From (the children) → To, and a new sub-group's fields under them. `near`: the group whose sub-groups are listed first. */
const FromTo: React.FC<{ lib: Library; to: ReturnType<typeof useDestination>; near: string | null; exclude?: string[]; onKey: (e: React.KeyboardEvent) => void; children: React.ReactNode }> = ({ lib, to: d, near, exclude, onKey, children }) => (
  <>
    <div className="gm-from-to">
      <div>
        <Form.Label>From</Form.Label>
        {children}
      </div>
      <div className="gm-mt-arrow">→</div>
      <div>
        <Form.Label>To</Form.Label>
        <GroupSelect
          lib={lib}
          value={d.to}
          onChange={d.setTo}
          exclude={exclude ?? [near].filter((id): id is string => !!id && !!lib.groups[id].parentId)}
          extra={{ value: NEW, label: "New sub-group" }}
          first={near ? nearby(lib, near).filter((id) => !exclude?.includes(id)) : []}
          counts
        />
      </div>
    </div>
    {d.isNew && (
      <div className="gm-ab-pick">
        <Form.Group>
          <Form.Label>Main group</Form.Label>
          <GroupSelect lib={lib} value={d.main} onChange={d.setMain} only="mains" counts />
        </Form.Group>
        <Form.Group>
          <Form.Label>Name</Form.Label>
          <Form.Control className="text-input" autoFocus value={d.name} isInvalid={!!d.nameError} onKeyDown={onKey} onChange={(e: React.ChangeEvent<HTMLInputElement>) => d.setName(e.target.value)} />
          {d.nameError && <Form.Control.Feedback type="invalid">{d.nameError}</Form.Control.Feedback>}
        </Form.Group>
      </div>
    )}
  </>
);

/** `only`: the page shows just these of the group's scenes. `several`: it shows these sub-groups, which are what the scenes leave. */
export const MoveScenesModal: React.FC<Done & Ticked & Among & { groupId: string; only?: string[]; several?: string[] }> = ({ onHide, onSaved, groupId, among, ticked: preset = [], loose, only, several = [], onUsed }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [ticked, setTicked] = useState<Pick[]>(() => preset.map((sceneId) => ({ sceneId, from: groupId })));
  const [from, setFrom] = useState(groupId);
  const [confirm, setConfirm] = useState(false);
  const dest = useDestination(lib, groupId);
  const { to } = dest;
  useEffect(() => {
    if (!lib) return;
    // ticked on the page, but no longer in the group
    const own = new Set(scenesIn(lib, groupId, loose));
    setTicked((t) => t.filter((p) => own.has(p.sceneId)));
  }, [lib]);
  /** scenes in the picked group already */
  const there = (id: string) => !!lib && !!to && lib.scenes[id].groupIds.includes(to);
  const picks = ticked.filter((p) => lib?.scenes[p.sceneId] && !there(p.sceneId));
  const changed = ticked.map((p) => p.sceneId + p.from).sort().join() !== preset.map((id) => id + groupId).sort().join();
  const main = !!lib && !lib.groups[groupId]?.parentId;
  /** what From lists */
  const froms = !lib ? [] : main ? [groupId, ...lib.groups[groupId].subIds] : (among ?? []);
  const ready = picks.length > 0 && dest.ready;
  const narrow = (ps: Pick[]) => (lib ? narrowPicks(lib, ps, groupId, several) : ps);
  const chosen = lib ? sortScenes(lib, [...new Set(picks.map((p) => p.sceneId))]) : [];
  const pickFrom = (id: string | null) => {
    setFrom(id ?? groupId);
    if (!main && to === (id ?? groupId)) dest.setTo(null);
  };
  // the target's id from the move itself: after "Delete" on the emptied groups, the result is the delete's
  const target = useRef<string | null>(null);
  const save = () =>
    saver.run(
      async (ctx) => {
        const r = await moveScenes(ctx, { picks: narrow(picks), ...dest.input() });
        target.current = r.value;
        onUsed?.();
        return r;
      },
      (r) => {
        onSaved?.(r.library, { movedTo: target.current ?? undefined });
        onHide();
      },
      (r) => scenesMoved(r.log.scenes.length, r.library.groups[r.value].name),
    );
  return (
    <GmModal
      className="gm-pair gm-here"
      title={lib ? `Move scenes from ${lib.groups[from]?.name}` : "Move scenes"}
      onHide={onHide}
      dirty={changed || !!to}
      saver={saver}
      loading={!lib}
      loadError={error}
      footer={
        <>
          {confirm && (
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Back
            </Button>
          )}
          <CloseButton asks={confirm} />
          {/* detail: the second click of a double-click must not run through the confirm step */}
          <Button onClick={(e: React.MouseEvent) => (confirm ? e.detail < 2 && save() : setConfirm(true))} disabled={!ready}>
            Move
          </Button>
        </>
      }
    >
      {lib && confirm && <MoveConfirm lib={lib} to={dest.label} ids={chosen} leaves={leaving(lib, dest.isNew ? null : to, narrow(picks))} />}
      {lib && !confirm && (
        <>
          <FromTo lib={lib} to={dest} near={groupId} exclude={main ? [] : [from]} onKey={onEnter(() => setConfirm(true), ready)}>
            {froms.length > 1 && !loose && !only ? <GroupSelect lib={lib} value={from} onChange={pickFrom} ids={froms} base={groupId} counts /> : <Fixed text={several.length ? several.map((id) => lib.groups[id]?.name).join(", ") : lib.groups[groupId].name + (loose ? " (main group only)" : "")} />}
          </FromTo>
          <FindScenes lib={lib} from={from} loose={loose} only={only} to={dest.isNew ? null : to} narrow={narrow} picks={picks} onPicks={setTicked} off={there} />
          <ChosenScenes lib={lib} to={dest.label} picks={picks} onPicks={setTicked} />
        </>
      )}
    </GmModal>
  );
};

const ALL = "all";

/** One scene, on its own page: out of one of its groups, or all of them, and into another. */
export const MoveSceneModal: React.FC<{ sceneId: string; onHide: () => void }> = ({ sceneId, onHide }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const own = lib?.scenes[sceneId]?.groupIds.filter((id) => lib.groups[id]) ?? [];
  /** a scene in several groups: which one it leaves is the user's pick */
  const [from, setFrom] = useState<string | null>(null);
  const only = own.length === 1 ? own[0] : from === ALL ? null : from;
  const dest = useDestination(lib, only ?? own[0] ?? null);
  // the group it leaves can't be where it goes
  const ready = dest.ready && dest.to !== only && (own.length < 2 || !!from);
  const save = () =>
    saver.run(
      (ctx) => moveScenes(ctx, { picks: [{ sceneId, from: only }], ...dest.input() }),
      onHide,
      (r) => scenesMoved(r.log.scenes.length, r.library.groups[r.value].name),
    );
  return (
    <GmModal
      className="gm-pair"
      title={lib?.scenes[sceneId] ? `Move scene ${sceneLabel(lib.scenes[sceneId])}` : "Move scene"}
      onHide={onHide}
      dirty={!!dest.to || !!from}
      saver={saver}
      loading={!lib}
      loadError={error}
      footer={
        <>
          <CloseButton />
          <Button onClick={save} disabled={!ready}>
            Move
          </Button>
        </>
      }
    >
      {lib && (
        <FromTo lib={lib} to={dest} near={only ?? own[0] ?? null} exclude={only ? [only] : []} onKey={onEnter(save, ready)}>
          {own.length > 1 ? (
            <GroupSelect lib={lib} value={from} onChange={setFrom} ids={own} extra={{ value: ALL, label: "All its groups" }} />
          ) : (
            <Fixed text={own.length ? lib.groups[own[0]].name : "No group"} />
          )}
        </FromTo>
      )}
    </GmModal>
  );
};

// ---------- Manage group(s): one scene, and the queue uses the same modal ----------
interface QueueProps {
  ids: string[];
  index: number;
  /** the queue's chain: + and Save and next run in it, one at a time */
  jobs: Jobs;
  /** Save and next (Save last scene too): the queue saves in the background */
  onSave: (edit: SceneEditInput) => void;
  onSkip: () => void;
  /** scenes this run has saved (in Stash by now) and skipped, for the footer */
  saved: number;
  skipped: number;
  /** the scene was deleted: the queue goes on with the next one */
  onDelete: () => void;
  /** a scoped review: the group's name, before the scene's in the title */
  scope?: string;
  /** a group made with + or New group: the queue keeps the new library for the next scenes */
  onLibrary: (lib: Library) => void;
  /** a background save of this scene failed: its picks and the error */
  failed?: { edit: SceneEditInput; error: string } | null;
  /** Stop or the last scene: the full-window spinner until the saves are done */
  closing: boolean;
  /** the tiles' scroll position, kept from one scene to the next */
  scroll: { current: number };
}

const SceneVideo: React.FC<{ sceneId: string }> = ({ sceneId }) => {
  const [src, setSrc] = useState<{ stream: string; screenshot: string } | null>(null);
  useEffect(() => {
    let live = true;
    PluginApi.utils.StashService.getClient()
      .query({ query: PluginApi.libraries.Apollo.gql`query($id: ID!) { findScene(id: $id) { paths { stream screenshot } } }`, variables: { id: sceneId }, fetchPolicy: "no-cache" })
      .then((r: { data: { findScene: { paths: { stream: string; screenshot: string } } } }) => live && setSrc(r.data.findScene.paths));
    return () => {
      live = false;
    };
  }, [sceneId]);
  return src ? <video key={sceneId} className="gm-video" src={src.stream} poster={src.screenshot} controls autoPlay muted /> : <div className="gm-video" />;
};

const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, textarea, select, button, a");

const newJobs = () =>
  new Jobs({
    create: async (mainId, name, step) => {
      const r = await createGroup(makeCtx(step), { name, parentId: mainId });
      return { id: r.value, library: r.library };
    },
    save: async () => undefined,
    errorText,
  });

export const SceneGroupsModal: React.FC<Done & { sceneId: string; queue?: QueueProps; library?: Library | null }> = ({ onHide, onSaved, sceneId, queue, library }) => {
  const { lib, error, setLib } = useLibrary(library);
  const saver = useSaver();
  const scene = lib?.scenes[sceneId];
  const [title, setTitle] = useState("");
  const [studio, setStudio] = useState<string | null>(null);
  const [tree, setTree] = useState<string[]>([]);
  const [newMain, setNewMain] = useState(false);
  const [askSkip, setAskSkip] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  // the scene page has its own chain for +, the queue shares one across its scenes
  const own = useRef<Jobs | null>(null);
  if (!queue && !own.current) own.current = newJobs();
  const jobs = queue?.jobs ?? own.current!;
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  // a group made while an earlier scene was open reaches this one through the queue's library
  useEffect(() => {
    if (queue && library) setLib(library);
  }, [library]);
  // only when the scene first loads: a group made with + replaces the library but keeps the edits
  useEffect(() => {
    if (!scene) return;
    const f = queue?.failed;
    setTitle(f ? f.edit.title : scene.title);
    setStudio(f ? f.edit.studioId : scene.studioId);
    setTree(f ? jobs.clean(f.edit.groupIds).filter((id) => lib!.groups[id]) : scene.groupIds);
    if (f) saver.setError(f.error);
  }, [sceneId, !!scene]);
  // the tiles keep their scroll position between the queue's scenes
  useEffect(() => {
    const el = body.current?.closest(".modal-body") as HTMLElement | null;
    if (!el || !queue) return;
    el.scrollTop = queue.scroll.current;
    const h = () => (queue.scroll.current = el.scrollTop);
    el.addEventListener("scroll", h);
    return () => el.removeEventListener("scroll", h);
  }, [!!scene]);
  const dirty = !!scene && (title !== scene.title || studio !== scene.studioId || [...tree].sort().join() !== [...scene.groupIds].sort().join());
  const save = () => {
    if (queue) return queue.onSave({ sceneId, groupIds: tree, title, studioId: studio });
    saver.run(
      async (ctx) => {
        await jobs.idle();
        return setSceneGroups(ctx, { sceneId, groupIds: jobs.resolve(tree), title, studioId: studio });
      },
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      (r) => (r.log.scenes.length ? "Scene saved" : null),
    );
  };
  // Delete (the queue): the chain's saves finish first, then the scene and its video file are deleted and the next scene shows
  const del = () => {
    setAskDelete(false);
    saver.run(
      async (ctx) => {
        await jobs.idle();
        return deleteScene(ctx, lib!, sceneId);
      },
      (r) => {
        queue?.onLibrary(r.library);
        queue?.onDelete();
      },
      undefined,
      undefined,
      true,
    );
  };
  // the queue: Enter = Save and next, unless a field or button has the focus
  const enter = useRef(() => {});
  enter.current = () => dirty && !saver.saving && !newMain && !askSkip && !askDelete && !queue?.closing && save();
  useEffect(() => {
    if (!queue) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented || typing(e.target)) return;
      e.preventDefault();
      enter.current();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  if (lib && !scene) return null;
  // + : a spinner chip in the tile, and the picks hold a placeholder until the group exists
  const create = async (mainId: string, name: string): Promise<string | null> => {
    const { placeholder, made } = jobs.create(mainId, name);
    setTree((t) => [...t, placeholder]);
    const r = await made;
    if ("error" in r) {
      if (live.current) setTree((t) => t.filter((x) => x !== placeholder));
      return r.error;
    }
    if (live.current) {
      setTree((t) => t.map((x) => (x === placeholder ? r.id : x)));
      setLib(r.library);
    }
    // the queue keeps it for the next scenes, also when this one is already behind
    queue?.onLibrary(r.library);
    return null;
  };
  // New group: the chain finishes first, so its save never overlaps another
  const openNewMain = async () => {
    await jobs.idle();
    setNewMain(true);
  };
  const created = (l: Library, info?: { created?: string }) => {
    setLib(l);
    queue?.onLibrary(l);
    const id = info?.created;
    if (id) setTree((t) => [...t, id]);
  };
  const mark: Record<string, "add" | "remove"> = {};
  if (scene) {
    for (const g of tree) if (!scene.groupIds.includes(g)) mark[g] = "add";
    for (const g of scene.groupIds) if (!tree.includes(g)) mark[g] = "remove";
  }
  const last = !!queue && queue.index === queue.ids.length - 1;

  const counts = queue && [queue.saved && `${queue.saved} saved`, queue.skipped && `${queue.skipped} skipped`].filter(Boolean).join(", ");
  const saving = jobs.current ? lib?.scenes[jobs.current] : null;
  const footer = queue ? (
    <>
      <span className="mr-auto gm-queue-status">
        {queue.index + 1} of {queue.ids.length}
        {counts && ` (${counts})`}
        {saving && (
          <>
            <Spinner animation="border" size="sm" className="mx-2" />
            <span className="gm-queue-file">saving {saving.file || sceneLabel(saving)}</span>
          </>
        )}
      </span>
      <Button variant="danger" onClick={() => setAskDelete(true)}>
        Delete
      </Button>
      {askDelete && (
        <ConfirmModal
          text={`Deleting will remove this scene from Stash and delete ${scene?.files ? `all ${scene.files} of its video files` : "its video file"} from disk. Would you still like to delete?`}
          label="Delete"
          onConfirm={del}
          onCancel={() => setAskDelete(false)}
        />
      )}
      <CloseButton label="Stop" asks />
      <Button variant="secondary" onClick={() => (dirty ? setAskSkip(true) : queue.onSkip())}>
        Skip
      </Button>
      {askSkip && (
        <ConfirmModal
          text="Skipping will discard any changes to the current scene. Would you still like to skip?"
          label="Skip"
          onConfirm={queue.onSkip}
          onCancel={() => setAskSkip(false)}
        />
      )}
      <Button onClick={save} disabled={!dirty}>
        {last ? "Save last scene" : "Save and next"}
      </Button>
    </>
  ) : (
    <>
      <CloseButton />
      <Button onClick={save} disabled={!dirty}>
        Save
      </Button>
    </>
  );

  return (
    <GmModal
      title={!scene ? "" : !queue ? `Manage group(s): ${sceneLabel(scene)}` : queue.scope ? `${queue.scope}: ${sceneLabel(scene)}` : sceneLabel(scene)}
      size="xl"
      className="gm-scene-modal"
      onHide={onHide}
      saver={saver}
      loading={!lib}
      loadError={error}
      footer={footer}
      dirty={dirty}
      busy={queue?.closing ? jobs.progress ?? true : null}
    >
      {lib && scene && (
        <div className="gm-scene" ref={body}>
          <div className="gm-scene-side">
            {queue && <SceneVideo sceneId={sceneId} />}
            <Form.Group>
              <Form.Label>Title</Form.Label>
              <Form.Control className="text-input" value={title} onKeyDown={onEnter(() => enter.current())} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />
            </Form.Group>
            <Form.Group>
              <Form.Label>Studio</Form.Label>
              <StudioSelect lib={lib} value={studio} onChange={setStudio} />
            </Form.Group>
            <Form.Label>Group(s)</Form.Label>
            {!tree.length && !scene.groupIds.length && <div className="text-muted">0 groups</div>}
            <GroupTree lib={lib} ids={[...new Set([...tree, ...scene.groupIds])]} mark={mark} onRemove={(id) => setTree(tree.filter((x) => x !== id))} onRemoveAll={() => setTree([])} />
          </div>
          <div className="gm-scene-main">
            <h5 className="gm-scene-head">Assign group(s) to scene</h5>
            <GroupPicker lib={lib} selected={tree} onChange={setTree} onCreate={create} onNewMain={openNewMain} />
          </div>
        </div>
      )}
      {newMain && <NewGroupModal library={lib} onHide={() => setNewMain(false)} onSaved={created} />}
    </GmModal>
  );
};

// ---------- Review ungrouped scenes ----------
/** Skipped scenes, kept in the browser: the queue shows them last. */
const SKIPPED = "gm-skipped";
const skipped = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(SKIPPED) ?? "[]");
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};
const setSkipped = (ids: string[]) => localStorage.setItem(SKIPPED, JSON.stringify(ids));

/** The scene queue. Without `scenes`: the ungrouped scenes, skipped ones last (remembered in the browser).
 *  With `scenes`: that list as it is when the queue opens, skips only for this run. */
export const ReviewQueue: React.FC<Done & { title?: string; scope?: string; scenes?: (lib: Library) => string[]; onUsed?: () => void }> = ({ onHide, onSaved, title = "Review ungrouped scenes", scope, scenes, onUsed }) => {
  const { lib: first, error } = useLibrary();
  const [lib, setLib] = useState<Library | null>(null);
  const [ids, setIds] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<{ edit: SceneEditInput; error: string } | null>(null);
  const [closing, setClosing] = useState(false);
  const [, redraw] = useState(0);
  const scroll = useRef(0);
  const done = useRef({ saved: new Set<string>(), skipped: new Set<string>() }).current;
  const idsRef = useRef<string[]>([]);
  const failedRef = useRef(failed);
  failedRef.current = failed;
  /** past the last scene, not stopped */
  const finished = useRef(false);
  const jobsRef = useRef<Jobs | null>(null);
  if (!jobsRef.current)
    jobsRef.current = new Jobs({
      create: async (mainId, name, step) => {
        const r = await createGroup(makeCtx(step), { name, parentId: mainId });
        return { id: r.value, library: r.library };
      },
      save: async (edit, step) => {
        const r = await setSceneGroups(makeCtx(step), edit, "queueSave");
        onSaved?.(r.library);
      },
      errorText,
      onSaved: (id) => {
        done.saved.add(id);
        done.skipped.delete(id);
        if (!scenes) setSkipped(skipped().filter((x) => x !== id));
      },
      onFailed: (edit, e) => {
        setFailed({ edit, error: e });
        setIndex(idsRef.current.indexOf(edit.sceneId));
        setClosing(false);
        finished.current = false;
      },
      onChange: () => redraw((n) => n + 1),
    });
  const jobs = jobsRef.current;
  useEffect(() => {
    if (first && !ids) {
      setLib(first);
      const order = scenes ? scenes(first) : ungroupedScenes(first, skipped());
      idsRef.current = order;
      setIds(order);
    }
  }, [first, ids]);
  // the next scene that isn't saved or saving (after a failed save, the ones the queue already got past)
  const next = () => {
    setFailed(null);
    let i = index + 1;
    while (i < idsRef.current.length && jobs.has(idsRef.current[i])) i++;
    if (i >= idsRef.current.length) {
      finished.current = true;
      setClosing(true);
    } else setIndex(i);
  };
  // closing waits for the saves under the full-window spinner, and a failed one brings its scene back instead
  useEffect(() => {
    if (!closing) return;
    let on = true;
    (async () => {
      while (jobs.busy) await jobs.idle();
      if (!on || failedRef.current) return;
      await refreshStash();
      if (!on) return;
      onHide();
      if (finished.current) onUsed?.();
      const text = scenesSaved(done.saved.size);
      toastSaved(text);
    })();
    return () => {
      on = false;
    };
  }, [closing]);
  useEffect(() => {
    if (ids && !ids.length) onHide();
  }, [ids]);
  const saver = useSaver();
  if (error || !ids) return <GmModal title={title} onHide={onHide} saver={saver} loading={!error} loadError={error} />;
  if (!ids.length) return null;
  return (
    <SceneGroupsModal
      key={ids[index] + (failed ? "-failed" : "")}
      sceneId={ids[index]}
      library={lib}
      onHide={() => setClosing(true)}
      queue={{
        ids,
        index,
        jobs,
        onSave: (edit) => {
          jobs.save(edit);
          next();
        },
        onDelete: () => {
          setSkipped(skipped().filter((x) => x !== ids[index]));
          next();
        },
        saved: done.saved.size,
        skipped: done.skipped.size,
        onSkip: () => {
          done.skipped.add(ids[index]);
          if (!scenes) setSkipped([...skipped().filter((x) => x !== ids[index]), ids[index]]);
          next();
        },
        onLibrary: setLib,
        scope,
        failed: failed && failed.edit.sceneId === ids[index] ? failed : null,
        closing,
        scroll,
      }}
    />
  );
};
