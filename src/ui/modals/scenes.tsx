// Modals for scenes: Mass-edit scenes, Move scenes, Manage group(s) and the review queue.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Form, Spinner, Table } from "react-bootstrap";
import type { Library } from "../../model/types";
import { findSibling, nearby, sceneLabel } from "../../model/names";
import { deleteScene, editScenes, moveScenes, setSceneGroups, ungroupedScenes, type SceneEdit } from "../../actions/scenes";
import { CloseButton, ConfirmModal, GmModal, useLibrary, useSaver } from "../components/GmModal";
import { GroupPicker, GroupSelect, GroupTree } from "../components/shared";
import { PluginApi } from "../../shim/api";
import { createGroup } from "../../actions/groups";
import { errorText, makeCtx, refreshStash } from "../stash";
import { Jobs, type SceneEdit as SceneEditInput } from "../jobs";
import { NewGroupModal, onEnter, type Done } from "./groups";

const StudioSelect: React.FC<{ lib: Library; value: string | null; onChange: (id: string | null) => void; size?: "sm" }> = ({ lib, value, onChange, size }) => (
  <Form.Control as="select" size={size} className="input-control" value={value ?? ""} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value || null)}>
    <option value="">{"<empty studio>"}</option>
    {Object.values(lib.studios)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
  </Form.Control>
);

const inGroup = (lib: Library, id: string) =>
  Object.values(lib.scenes)
    .filter((s) => s.groupIds.includes(id))
    .sort((a, b) => sceneLabel(a).localeCompare(sceneLabel(b)));

// ---------- Mass-edit scenes ----------
export const MassEditScenesModal: React.FC<Done & { groupId: string }> = ({ onHide, onSaved, groupId }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [rows, setRows] = useState<Record<string, { title: string; studioId: string | null }>>({});
  const scenes = useMemo(() => (lib ? inGroup(lib, groupId) : []), [lib, groupId]);
  useEffect(() => setRows(Object.fromEntries(scenes.map((s) => [s.id, { title: s.title, studioId: s.studioId }]))), [scenes]);
  const edits: SceneEdit[] = scenes
    .filter((s) => rows[s.id] && (rows[s.id].title !== s.title || rows[s.id].studioId !== s.studioId))
    .map((s) => ({ id: s.id, title: rows[s.id].title, studioId: rows[s.id].studioId }));
  const save = () =>
    saver.run(
      (ctx) => editScenes(ctx, edits),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
    );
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
      {lib && (
        <Table size="sm" className="gm-table">
          <thead>
            <tr>
              <th>File</th>
              <th>Title</th>
              <th>Studio</th>
            </tr>
          </thead>
          <tbody>
            {scenes.map((s) => (
              <tr key={s.id}>
                <td className="gm-file">{s.file}</td>
                <td>
                  <Form.Control size="sm" className="text-input" value={rows[s.id]?.title ?? ""} onKeyDown={onEnter(save, edits.length > 0)} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRows({ ...rows, [s.id]: { ...rows[s.id], title: e.target.value } })} />
                </td>
                <td>
                  <StudioSelect size="sm" lib={lib} value={rows[s.id]?.studioId ?? null} onChange={(v) => setRows({ ...rows, [s.id]: { ...rows[s.id], studioId: v } })} />
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </GmModal>
  );
};

// ---------- Move scenes ----------
const NEW = "new";

export const MoveScenesModal: React.FC<Done & { groupId: string }> = ({ onHide, onSaved, groupId }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [picked, setPicked] = useState<string[]>([]);
  const [to, setTo] = useState<string | null>(null);
  const [main, setMain] = useState<string | null>(null);
  const [name, setName] = useState("");
  const scenes = useMemo(() => (lib ? inGroup(lib, groupId) : []), [lib, groupId]);
  useEffect(() => {
    if (lib && !main) setMain(lib.groups[groupId]?.parentId ?? groupId);
  }, [lib]);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const isNew = to === NEW;
  const taken = lib && isNew && main && name.trim() ? findSibling(lib, main, name) : null;
  const ready = picked.length > 0 && (isNew ? !!main && !!name.trim() && !taken : !!to);
  // the target's id from the move itself: after "Delete" on the emptied groups, the result is the delete's
  const target = useRef<string | null>(null);
  const save = () =>
    saver.run(
      async (ctx) => {
        const r = await moveScenes(ctx, isNew ? { sceneIds: picked, fromId: groupId, newGroup: { name, parentId: main! } } : { sceneIds: picked, fromId: groupId, toId: to! });
        target.current = r.value;
        return r;
      },
      (r) => {
        onSaved?.(r.library, { movedTo: target.current ?? undefined });
        onHide();
      },
    );
  return (
    <GmModal
      title="Move scenes"
      onHide={onHide}
      dirty={picked.length > 0 || !!to}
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
        <>
          <Form.Group>
            <Form.Label>To</Form.Label>
            <GroupSelect
              lib={lib}
              value={to}
              onChange={setTo}
              exclude={[groupId]}
              extra={{ value: NEW, label: "New sub-group" }}
              first={nearby(lib, groupId)}
              counts
            />
          </Form.Group>
          {isNew && (
            <div className="gm-ab-pick">
              <Form.Group>
                <Form.Label>Main group</Form.Label>
                <GroupSelect lib={lib} value={main} onChange={setMain} only="mains" counts />
              </Form.Group>
              <Form.Group>
                <Form.Label>Name</Form.Label>
                <Form.Control
                  className="text-input"
                  autoFocus
                  value={name}
                  isInvalid={!!taken}
                  onKeyDown={onEnter(save, ready)}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
                />
                {taken && <Form.Control.Feedback type="invalid">"{taken.name}" already exists</Form.Control.Feedback>}
              </Form.Group>
            </div>
          )}
          <Form.Check
            id="gm-all"
            type="checkbox"
            label="All"
            checked={picked.length === scenes.length && scenes.length > 0}
            onChange={() => setPicked(picked.length === scenes.length ? [] : scenes.map((s) => s.id))}
          />
          <hr className="my-2" />
          {scenes.map((s) => (
            <Form.Check
              key={s.id}
              id={`gm-s-${s.id}`}
              type="checkbox"
              className="gm-scene-row"
              label={
                <>
                  <img className="gm-thumb" src={`/scene/${s.id}/screenshot`} alt="" loading="lazy" />
                  {sceneLabel(s)}
                </>
              }
              checked={picked.includes(s.id)}
              onChange={() => toggle(s.id)}
            />
          ))}
        </>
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
    );
  };
  // the queue: Enter = Save and next, unless a field or button has the focus
  const enter = useRef(() => {});
  enter.current = () => dirty && !saver.saving && !newMain && !queue?.closing && save();
  useEffect(() => {
    if (!queue) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || typing(e.target)) return;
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
          text="Deleting will remove this scene from Stash and delete its video file from disk. Would you still like to delete?"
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
      title={scene ? (queue?.scope ? `${queue.scope}: ${sceneLabel(scene)}` : sceneLabel(scene)) : ""}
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
              <Form.Control className="text-input" value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />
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
export const ReviewQueue: React.FC<Done & { title?: string; scope?: string; scenes?: (lib: Library) => string[] }> = ({ onHide, onSaved, title = "Review ungrouped scenes", scope, scenes }) => {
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
    if (i >= idsRef.current.length) setClosing(true);
    else setIndex(i);
  };
  // closing waits for the saves under the full-window spinner, and a failed one brings its scene back instead
  useEffect(() => {
    if (!closing) return;
    let on = true;
    (async () => {
      while (jobs.busy) await jobs.idle();
      if (!on || failedRef.current) return;
      await refreshStash();
      if (on) onHide();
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
