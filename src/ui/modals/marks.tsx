// Mark for moving, and Move scenes here: scenes from any groups into one, with a confirm step.
import React, { useEffect, useMemo, useState } from "react";
import { Button, Form, Nav, Table } from "react-bootstrap";
import type { Library } from "../../model/types";
import { liveMarks, parentsIn, removeMarks, sortScenes, type Batch, type Pick } from "../../model/marks";
import { sceneLabel, shortName } from "../../model/names";
import { groupsInScope } from "../../actions/groups";
import { groupScenes, markScenes, moveScenesHere } from "../../actions/scenes";
import { CloseButton, GmModal, useLibrary, useSaver } from "../components/GmModal";
import { GroupSelect, SceneCheck, SceneList, SectionHeader } from "../components/shared";
import { client, errorText, sceneInfo, type SceneInfo } from "../stash";
import type { Done } from "./groups";

const has = (picks: Pick[], sceneId: string, from: string | null) => picks.some((p) => p.sceneId === sceneId && p.from === from);
const count = (n: number) => `${n} ${n === 1 ? "scene" : "scenes"}`;

// ---------- Mark for moving ----------
export const MarkScenesModal: React.FC<{ groupId: string; onHide: () => void }> = ({ groupId, onHide }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const scenes = useMemo(() => (lib ? sortScenes(lib, groupScenes(lib, groupId, true)) : []), [lib, groupId]);
  const save = () => {
    setBusy(true);
    saver.setError(null);
    markScenes(client, lib!, groupId, picked).then(onHide, (e) => {
      saver.setError(errorText(e));
      setBusy(false);
    });
  };
  return (
    <GmModal
      title={lib ? `Mark scenes in ${lib.groups[groupId]?.name} for moving` : "Mark for moving"}
      onHide={onHide}
      dirty={picked.length > 0}
      saver={saver}
      busy={busy || null}
      loading={!lib}
      loadError={error}
      footer={
        <>
          <CloseButton />
          <Button onClick={save} disabled={!picked.length}>
            Mark
          </Button>
        </>
      }
    >
      {lib && <MarkTable lib={lib} groupId={groupId} ids={scenes} picked={picked} onChange={setPicked} />}
    </GmModal>
  );
};

/** The scenes under a header per sub-group, the group's own first. One in several sub-groups is under each, with one tick. */
const MarkTable: React.FC<{ lib: Library; groupId: string; ids: string[]; picked: string[]; onChange: (ids: string[]) => void }> = ({ lib, groupId, ids, picked, onChange }) => {
  const [closed, setClosed] = useState<string[]>([]);
  const sections = groupsInScope(lib, groupId)
    .map((id) => ({ id, name: shortName(lib, lib.groups[id]), sub: !!lib.groups[id].parentId, scenes: ids.filter((s) => lib.scenes[s].groupIds.includes(id)) }))
    .filter((s) => s.scenes.length);
  const set = (among: string[], on: boolean) => onChange([...picked.filter((id) => !among.includes(id)), ...(on ? among : [])]);
  const all = ids.length > 0 && picked.length === ids.length;
  return (
    <>
      <Form.Check id="gm-all" type="checkbox" label="All" className="mb-2" disabled={!ids.length} checked={all} onChange={() => set(ids, !all)} />
      <div className="gm-mt gm-mark">
        <div className="gm-scene-row gm-mark-head">
          <div>Name</div>
          <div className="gm-scene-group">Sub-group</div>
        </div>
        {sections.map((s) => {
          const on = s.scenes.filter((id) => picked.includes(id)).length, open = !closed.includes(s.id);
          return (
            <React.Fragment key={s.id}>
              <SectionHeader
                title={`${s.name} (${s.scenes.length})`}
                open={open}
                onToggle={() => setClosed(open ? [...closed, s.id] : closed.filter((x) => x !== s.id))}
                check={{ checked: on === s.scenes.length, some: on > 0, onChange: (x) => set(s.scenes, x) }}
                many
              />
              {open &&
                s.scenes.map((id) => (
                  <SceneCheck key={id} id={`gm-s-${s.id}-${id}`} scene={lib.scenes[id]} group={s.sub ? s.name : ""} checked={picked.includes(id)} onToggle={() => set([id], !picked.includes(id))} />
                ))}
            </React.Fragment>
          );
        })}
      </div>
    </>
  );
};

// ---------- Move scenes here ----------
const groupNames = (lib: Library, sceneId: string) => lib.scenes[sceneId].groupIds.map((id) => lib.groups[id]?.name).filter(Boolean).sort().join(", ");

/** Where a batch was marked. On a scene's own page: the groups it's in. */
const batchName = (lib: Library, b: Batch) =>
  b.from ? lib.groups[b.from].name : groupNames(lib, b.sceneIds[0]) || "No group";

export const MoveHereModal: React.FC<Done & { groupId: string }> = ({ groupId, onHide, onSaved }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [marks, setMarks] = useState<Batch[] | null>(null);
  const [tab, setTab] = useState<"marked" | "find">("marked");
  const [find, setFind] = useState<string | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [closed, setClosed] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    if (!lib) return;
    client.getMarks().then(
      (m) => {
        const live = liveMarks(m, lib.scenes, parentsIn(lib));
        setMarks(live);
        if (!live.length) setTab("find");
      },
      (e) => setLoadError(errorText(e)),
    );
  }, [lib]);

  /** scenes in this group already */
  const here = (id: string) => !!lib && lib.scenes[id].groupIds.includes(groupId);
  /** sets the picks from one place to exactly `ids` of `among` */
  const setFrom = (from: string | null, among: string[], ids: string[]) =>
    setPicks((ps) => [...ps.filter((p) => p.from !== from || !among.includes(p.sceneId)), ...ids.map((sceneId) => ({ sceneId, from }))]);
  const pickedOf = (from: string | null, among: string[]) => among.filter((id) => has(picks, id, from));
  const free = (b: Batch) => b.sceneIds.filter((id) => !here(id));

  const unmark = async (b: Batch, ids: string[]) => {
    saver.setError(null);
    try {
      await client.setMarks(removeMarks(await client.getMarks(), b.id, ids));
    } catch (e) {
      return saver.setError(errorText(e));
    }
    setMarks((m) => m && removeMarks(m, b.id, ids));
    setFrom(b.from, ids, []);
  };
  const save = () =>
    saver.run(
      (ctx) => moveScenesHere(ctx, { toId: groupId, picks }),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
    );

  const target = lib?.groups[groupId]?.name ?? "";
  const chosen = lib ? sortScenes(lib, [...new Set(picks.map((p) => p.sceneId))]) : [];
  const allFree = (marks ?? []).flatMap((b) => free(b).map((sceneId) => ({ sceneId, from: b.from })));
  const allPicked = allFree.length > 0 && allFree.every((p) => has(picks, p.sceneId, p.from));
  const found = useMemo(() => (lib && find ? sortScenes(lib, groupScenes(lib, find, true)) : []), [lib, find]);
  return (
    <GmModal
      className="gm-pair gm-here"
      title={`Move scenes into ${target}`}
      onHide={onHide}
      dirty={picks.length > 0}
      saver={saver}
      loading={!lib || !marks}
      loadError={error ?? loadError}
      footer={
        <>
          {confirm && (
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Back
            </Button>
          )}
          <CloseButton asks={confirm} />
          {/* detail: the second click of a double-click must not run through the confirm step */}
          <Button onClick={(e: React.MouseEvent) => (confirm ? e.detail < 2 && save() : setConfirm(true))} disabled={!picks.length}>
            Move
          </Button>
        </>
      }
    >
      {lib && marks && !confirm && (
        <>
          <Nav variant="tabs" className="mb-3" activeKey={tab} onSelect={(k: string | null) => setTab(k as "marked" | "find")}>
            <Nav.Item>
              <Nav.Link eventKey="marked">Marked for moving</Nav.Link>
            </Nav.Item>
            <Nav.Item>
              <Nav.Link eventKey="find">Find scenes</Nav.Link>
            </Nav.Item>
          </Nav>
          {tab === "marked" &&
            (marks.length ? (
              <>
                <Form.Check
                  id="gm-marked-all"
                  type="checkbox"
                  label="All"
                  className="mb-2"
                  disabled={!allFree.length}
                  checked={allPicked}
                  onChange={() => marks.forEach((b) => setFrom(b.from, b.sceneIds, allPicked ? [] : free(b)))}
                />
                <div className="gm-mt gm-here-list">
                  {marks.map((b) => {
                    const on = pickedOf(b.from, free(b)), open = !closed.includes(b.id);
                    const name = `${batchName(lib, b)}, ${count(b.sceneIds.length)}`;
                    return (
                      <React.Fragment key={b.id}>
                        <SectionHeader
                          title={name}
                          open={open}
                          onToggle={() => setClosed(open ? [...closed, b.id] : closed.filter((x) => x !== b.id))}
                          check={{ checked: on.length > 0 && on.length === free(b).length, some: on.length > 0, disabled: !free(b).length, onChange: (all) => setFrom(b.from, b.sceneIds, all ? free(b) : []) }}
                          onRemove={() => unmark(b, b.sceneIds)}
                          many
                        />
                        {open &&
                          b.sceneIds.map((id) => (
                            <SceneCheck
                              key={id}
                              id={`gm-m-${b.id}-${id}`}
                              scene={lib.scenes[id]}
                              disabled={here(id)}
                              checked={on.includes(id)}
                              onToggle={() => setFrom(b.from, [id], on.includes(id) ? [] : [id])}
                              onRemove={() => unmark(b, [id])}
                            />
                          ))}
                      </React.Fragment>
                    );
                  })}
                </div>
              </>
            ) : (
              <p>No scenes are marked for moving</p>
            ))}
          {tab === "find" && (
            <>
              <Form.Group>
                <Form.Label>Group</Form.Label>
                <GroupSelect lib={lib} value={find} onChange={setFind} exclude={[groupId].filter((id) => lib.groups[id].parentId)} counts />
              </Form.Group>
              {find && (
                <div className="gm-here-list">
                  <SceneList lib={lib} ids={found} off={here} picked={pickedOf(find, found)} onChange={(ids) => setFrom(find, found, ids)} />
                </div>
              )}
            </>
          )}
          {chosen.length > 0 && (
            <div className="gm-here-chosen">
              <h6>
                To move into {target} ({chosen.length})
              </h6>
              <div className="gm-here-pills">
                {chosen.map((id) => (
                  <span key={id} className="gm-chip gm-pill">
                    {sceneLabel(lib.scenes[id])}
                    <button type="button" aria-label={`Remove ${sceneLabel(lib.scenes[id])}`} onClick={() => setPicks(picks.filter((p) => p.sceneId !== id))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {lib && confirm && <HereConfirm lib={lib} toId={groupId} ids={chosen} />}
    </GmModal>
  );
};

const length = (sec: number) => {
  const t = Math.round(sec), two = (n: number) => String(n).padStart(2, "0");
  return t >= 3600 ? `${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}` : `${Math.floor(t / 60)}:${two(t % 60)}`;
};

/** The confirm step: the picked scenes, with every group they're in now. */
const HereConfirm: React.FC<{ lib: Library; toId: string; ids: string[] }> = ({ lib, toId, ids }) => {
  const [info, setInfo] = useState<Record<string, SceneInfo>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    sceneInfo(ids).then(setInfo, (e) => setError(errorText(e)));
  }, []);
  return (
    <>
      <Table size="sm" className="gm-table gm-here-confirm">
        <thead>
          <tr>
            <th>Name</th>
            <th>Length</th>
            <th>Description</th>
            <th>Current group</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => (
            <tr key={id}>
              <td>{sceneLabel(lib.scenes[id])}</td>
              <td>{info[id] && length(info[id].seconds)}</td>
              <td>
                <div className="gm-here-text">{info[id]?.description}</div>
              </td>
              <td>{groupNames(lib, id)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {error && <p className="text-danger">{error}</p>}
      <p className="mb-0">
        Move {ids.length === 1 ? "this scene" : "these scenes"} into <b>{lib.groups[toId].name}</b>?
      </p>
    </>
  );
};
