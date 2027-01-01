// Modals for the group functions: New group, Mass-edit groups, Edit, Move, Merge, Delete.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { Group, Library, Picture } from "../../model/types";
import { badName, compare, findSibling, mains, nameClashes, sceneLabel, shortName, subsOf } from "../../model/names";
import { ClashError, mergeError } from "../../model/rules";
import { mergePlan, wasInSeveral, type MergePlan } from "../../model/merge";
import { afterDelete, createGroup, deleteGroups, editGroups, groupsInScope, mergeGroups, moveGroup, TO_MAIN, type GroupEdit, type OnClash, type ScenesTo } from "../../actions/groups";
import { CUSTOM_COVER, defaultPicture, freeColour, pictureOf, resolve, samePicture, shadeOf } from "../../actions/picture";
import { isReplaced } from "../../actions/run";
import { CloseButton, GmModal, useLibrary, useSaver } from "../components/GmModal";
import { PluginApi } from "../../shim/api";
import { client, currentSettings } from "../stash";
import { CoverFields, coverEdit, CoverPreview, coverReady, GroupForm, type CoverValue, type GroupFormValue } from "../components/GroupForm";
import { PillSelect } from "../components/PillSelect";
import { groupMoved, groupsDeleted, groupsSaved, noGroupLeft } from "../../model/messages";
import { GmTable, GroupPreview, GroupSelect, SectionHeader, SubPick, TOP, type Among } from "../components/shared";

export interface Done {
  onHide: () => void;
  /** after a save: movedTo = the group that now holds what this page showed (for pages whose group is gone), created = a new group */
  onSaved?: (lib: Library, info?: { movedTo?: string; created?: string }) => void;
}

/** Enter in a name field runs the modal's primary button. */
export const onEnter = (run: () => void, ok = true) => (e: React.KeyboardEvent) => {
  if (e.key === "Enter" && ok) {
    e.preventDefault();
    run();
  }
};

/** Where a group's icon and colour come from when it sets none: its main group, or a main group's own default. */
const baseFor = (lib: Library, parentId: string | null, name: string): Picture =>
  parentId ? pictureOf(lib, lib.groups[parentId]) : { ...defaultPicture(name), colour: freeColour(lib, name) };

/** The colours the sub-groups of a main group set themselves. */
const subColours = (lib: Library, mainId: string, skip?: string): string[] =>
  subsOf(lib, mainId).flatMap((s) => (s.id !== skip && s.picture?.colour ? [s.picture.colour] : []));

/** What an edit writes: a main group always stores both its icon and colour. */
const pictureEdit = (g: Group, v: CoverValue, base: Picture): GroupEdit["picture"] =>
  samePicture(v.picture, g.picture) ? undefined : g.parentId || !v.picture ? v.picture : resolve(v.picture, base);

// ---------- New group ----------
export const NewGroupModal: React.FC<Done & { parentId?: string | null; lockParent?: boolean; library?: Library | null }> = ({ onHide, onSaved, parentId = null, lockParent, library }) => {
  const { lib, error } = useLibrary(library);
  const saver = useSaver();
  const [parent, setParent] = useState<string | null>(parentId);
  const [v, setV] = useState<GroupFormValue>({ name: "", description: "", picture: null, custom: false });
  const base = useMemo(() => (lib ? baseFor(lib, parent, v.name) : defaultPicture("")), [lib, parent, v.name]);
  /** another main group: a shade is made anew from its colour */
  const changeParent = (id: string | null) => {
    setParent(id);
    if (!lib || !v.picture?.shade) return;
    const colour = id ? shadeOf(pictureOf(lib, lib.groups[id]).colour, subColours(lib, id)) : null;
    setV({ ...v, picture: colour || v.picture.icon ? { icon: v.picture.icon, colour, shade: !!colour } : null });
  };
  const covers = currentSettings()?.covers === true;
  const taken = lib && v.name.trim() ? findSibling(lib, parent, v.name) : null;
  const nameError = badName(v.name) ?? (taken && `"${taken.name}" already exists`);
  const ok = !!v.name.trim() && !nameError && coverReady(v, null);
  const save = () =>
    saver.run(
      (ctx) => createGroup(ctx, { name: v.name, parentId: parent, description: v.description, picture: !covers ? null : parent ? v.picture : resolve(v.picture, base), cover: (covers && coverEdit(v, null)) || undefined }),
      (r) => {
        onSaved?.(r.library, { created: (r as { value?: string }).value });
        onHide();
      },
      // made from inside another window: that one isn't finished yet
      (r) => (library ? null : `${r.library.groups[r.value].name} created`),
    );
  return (
    <GmModal
      title={lockParent && parent && lib ? `New sub-group in ${lib.groups[parent]?.name}` : "New group"}
      onHide={onHide}
      dirty={!!v.name || !!v.description || !!v.picture || v.custom || parent !== parentId}
      saver={saver}
      loading={!lib}
      loadError={error}
      footer={
        <>
          <CloseButton />
          <Button onClick={save} disabled={!ok}>
            Create
          </Button>
        </>
      }
    >
      {lib && (
        <GroupForm
          value={v}
          onEnter={onEnter(save, ok)}
          nameError={nameError}
          picture={covers}
          base={base}
          sub={!!parent}
          used={parent ? subColours(lib, parent) : undefined}
          onChange={setV}
        >
          {!lockParent && (
            <Form.Group>
              <Form.Label>Main group</Form.Label>
              <GroupSelect lib={lib} value={parent} onChange={changeParent} only="mains" none="No main group" />
            </Form.Group>
          )}
        </GroupForm>
      )}
    </GmModal>
  );
};

// ---------- Mass-edit groups ----------
interface Row extends GroupFormValue {
  id: string;
}

/** A cover the plugin didn't draw: a custom image, or set elsewhere. */
const byKey = (g: Group) => (g.hasCover && (!g.coverKey || g.coverKey === CUSTOM_COVER) ? g.coverUrl : null);

/** `uploaded`: the group's cover when the plugin didn't draw it. One that replaced a drawn cover in Stash is only known after
 *  `look`, which reads the image, so it runs before a group's cover fields open. */
function useUploaded(covers: boolean) {
  const [found, setFound] = useState<string[]>([]);
  const uploaded = (g: Group) => (found.includes(g.id) ? g.coverUrl : byKey(g));
  /** true: it is the user's */
  const look = async (g: Group): Promise<boolean> => {
    if (!covers || uploaded(g)) return !!uploaded(g);
    const mine = await isReplaced(client, g).catch(() => false);
    if (mine) setFound((f) => [...f, g.id]);
    return mine;
  };
  return { uploaded, look };
}

export const MassEditGroupsModal: React.FC<Done & { mainId?: string }> = ({ onHide, onSaved, mainId }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);
  const covers = currentSettings()?.covers === true;
  const { uploaded, look } = useUploaded(covers);
  const order = useMemo(() => (lib ? groupsInScope(lib, mainId) : []), [lib, mainId]);
  useEffect(() => {
    if (!lib) return;
    const r: Record<string, Row> = {};
    for (const id of order) {
      const g = lib.groups[id];
      r[id] = { id, name: shortName(lib, g), description: g.description, picture: g.picture, custom: !!uploaded(g) };
    }
    setRows(r);
  }, [lib, order]);
  const set = (id: string, p: Partial<Row>) => {
    if (rowError?.id === id) setRowError(null);
    setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }));
  };
  const toggle = async (g: Group) => {
    if (open === g.id) return setOpen(null);
    if (!uploaded(g) && (await look(g))) set(g.id, { custom: true });
    setOpen(g.id);
  };
  /** a main group's picture as edited here, for its sub-groups */
  const baseOf = (g: Group): Picture => (g.parentId ? now(lib!.groups[g.parentId]) : defaultPicture(g.name));
  const now = (g: Group): Picture => resolve(rows[g.id] ? rows[g.id].picture : g.picture, baseOf(g));
  const edits = (): GroupEdit[] => {
    if (!lib) return [];
    const out: GroupEdit[] = [];
    for (const id of order) {
      const g = lib.groups[id], r = rows[id];
      if (!r) continue;
      const e: GroupEdit = { id };
      if (r.name.trim() !== shortName(lib, g)) e.name = r.name;
      if (r.description !== g.description) e.description = r.description;
      const picture = pictureEdit(g, r, baseOf(g)), cover = coverEdit(r, uploaded(g));
      if (picture !== undefined) e.picture = picture;
      if (cover !== undefined) e.cover = cover;
      if (Object.keys(e).length > 1) out.push(e);
    }
    return out;
  };
  const changed = edits();
  const ready = !lib || Object.values(rows).every((r) => coverReady(r, uploaded(lib.groups[r.id])));
  const clashes = lib ? nameClashes(lib, Object.fromEntries(changed.filter((e) => e.name !== undefined).map((e) => [e.id, e.name!]))) : [];
  const slashed = changed.find((e) => e.name !== undefined && badName(e.name));
  const clashFor = (id: string) => {
    const bad = changed.find((e) => e.id === id)?.name;
    if (bad !== undefined && badName(bad)) return badName(bad);
    const c = clashes.find((x) => x.forId === id);
    return c && lib ? `"${shortName(lib, lib.groups[c.withId])}" already exists` : rowError?.id === id ? rowError.text : null;
  };
  const save = () =>
    saver.run(
      (ctx) => editGroups(ctx, changed),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      () => groupsSaved(changed.length),
      (e) => {
        if (!(e instanceof ClashError) || !e.forId || !rows[e.forId]) return false;
        setRowError({ id: e.forId, text: e.message });
        document.getElementById(`gm-row-${e.forId}`)?.scrollIntoView({ block: "center" });
        return true;
      },
    );
  const enter = onEnter(save, changed.length > 0 && !clashes.length && !slashed && ready);
  return (
    <GmModal
      title={mainId && lib ? `Mass-edit groups in ${lib.groups[mainId]?.name}` : "Mass-edit groups"}
      size="xl"
      onHide={onHide}
      saver={saver}
      loading={!lib}
      loadError={error}
      dirty={changed.length > 0}
      footer={
        <>
          <CloseButton />
          <Button onClick={save} disabled={!changed.length || clashes.length > 0 || !!slashed || !ready}>
            Save
          </Button>
        </>
      }
    >
      {lib && (
        <GmTable className={`gm-mass${covers ? " gm-covers" : ""}`}>
          <thead>
            <tr>
              {covers && <th>Cover</th>}
              <th>Name</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {order.map((id) => {
              const g = lib.groups[id], r = rows[id];
              if (!r) return null;
              const current = uploaded(g);
              const image = r.custom ? r.cover ?? current : null;
              const picture = now(g);
              const redrawn = !!r.cover || r.custom !== !!current || (!r.custom && !samePicture(picture, pictureOf(lib, g)));
              return (
                <React.Fragment key={id}>
                  <tr id={`gm-row-${id}`} className={g.parentId ? "gm-sub-row" : "gm-main-row"}>
                    {covers && (
                      <td>
                        <Button size="sm" variant="secondary" className="gm-swatch" aria-label={`Cover of ${g.name}`} style={{ background: picture.colour }} onClick={() => toggle(g)}>
                          {redrawn ? <CoverPreview className="" name={r.name.trim() || g.name} picture={picture} cover={image} /> : g.coverUrl ? <img src={g.coverUrl} alt="" /> : "\u00a0"}
                        </Button>
                      </td>
                    )}
                    <td>
                      <Form.Control
                        size="sm"
                        className="text-input"
                        value={r.name}
                        isInvalid={!!clashFor(id)}
                        onKeyDown={enter}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(id, { name: e.target.value })}
                      />
                      {clashFor(id) && <Form.Control.Feedback type="invalid">{clashFor(id)}</Form.Control.Feedback>}
                    </td>
                    <td>
                      <Form.Control size="sm" className="text-input" value={r.description} onKeyDown={enter} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(id, { description: e.target.value })} />
                    </td>
                  </tr>
                  {covers && open === id && (
                    <tr>
                      <td colSpan={3}>
                        <CoverFields
                          id={`gm-cover-${id}`}
                          value={r}
                          onChange={({ picture, cover, custom }) => set(id, { picture, cover, custom })}
                          base={baseOf(g)}
                          sub={!!g.parentId}
                          used={g.parentId ? subColours(lib, g.parentId, id) : undefined}
                        />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </GmTable>
      )}
    </GmModal>
  );
};

// ---------- Edit (one group) ----------
export const EditGroupModal: React.FC<Done & Among & { groupId: string }> = ({ onHide, onSaved, groupId: first, among }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [groupId, setGroupId] = useState(first);
  const [v, setV] = useState<GroupFormValue | null>(null);
  const g = lib?.groups[groupId];
  const covers = currentSettings()?.covers === true;
  const { uploaded, look } = useUploaded(covers);
  const asked = useRef(first);
  const show = async (l: Library, id: string) => {
    asked.current = id;
    const x = l.groups[id], custom = await look(x);
    if (asked.current !== id) return; // another one was picked meanwhile
    setGroupId(id);
    setV({ name: shortName(l, x), description: x.description, picture: x.picture, custom });
  };
  useEffect(() => {
    if (lib && g && !v) show(lib, groupId);
  }, [lib]);
  const current = g ? uploaded(g) : null;
  const base = lib && g?.parentId ? pictureOf(lib, lib.groups[g.parentId]) : defaultPicture(g?.name ?? "");
  const edit: GroupEdit = { id: groupId };
  if (lib && g && v) {
    if (v.name.trim() !== shortName(lib, g)) edit.name = v.name;
    if (v.description !== g.description) edit.description = v.description;
    const picture = pictureEdit(g, v, base), cover = coverEdit(v, current);
    if (picture !== undefined) edit.picture = picture;
    if (cover !== undefined) edit.cover = cover;
  }
  const taken = lib && g && v && edit.name !== undefined && v.name.trim() ? findSibling(lib, g.parentId, v.name, g.id) : null;
  const nameError = (edit.name !== undefined && badName(edit.name)) || (taken && `"${taken.name}" already exists`);
  const ok = !!v?.name.trim() && Object.keys(edit).length > 1 && !nameError && coverReady(v, current);
  const save = () =>
    saver.run(
      (ctx) => editGroups(ctx, [edit]),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      (r) => `${r.library.groups[edit.id].name} saved`,
    );
  return (
    <GmModal
      title={g ? `Edit ${g.parentId ? "sub-group" : "group"} ${g.name}` : "Edit"}
      onHide={onHide}
      saver={saver}
      loading={!lib || !v}
      loadError={error}
      dirty={Object.keys(edit).length > 1}
      footer={
        <>
          <CloseButton />
          <Button onClick={save} disabled={!ok}>
            Save
          </Button>
        </>
      }
    >
      {lib && v && (
        <SubPick
          lib={lib}
          among={among}
          value={groupId}
          dirty={Object.keys(edit).length > 1}
          onChange={(id) => show(lib, id)}
        />
      )}
      {lib && v && (
        <GroupForm
          key={groupId}
          value={v}
          onEnter={onEnter(save, ok)}
          nameError={nameError}
          picture={covers}
          current={current}
          base={base}
          sub={!!g?.parentId}
          used={g?.parentId ? subColours(lib, g.parentId, groupId) : undefined}
          onChange={setV}
        />
      )}
    </GmModal>
  );
};

/** The main group of the sub-groups a window picks from. */
const parentOf = (lib: Library | null, from?: string[]) => lib?.groups[lib.groups[from?.[0] ?? ""]?.parentId ?? ""]?.name;

// ---------- Move ----------
/** Move one group (picked from `from`, starting on `groupId`) under a main group, or make it a main group. */
export const MoveGroupModal: React.FC<Done & { groupId?: string; from?: string[] }> = ({ onHide, onSaved, groupId, from }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [id, setId] = useState<string | null>(groupId ?? null);
  const [target, setTarget] = useState<string>("");
  const [clash, setClash] = useState<string | null>(null);
  const [rename, setRename] = useState("");
  const [suggested, setSuggested] = useState("");
  const g = lib && id ? lib.groups[id] : null;
  // both fields stay open: either can be picked first, and a pick that no longer fits the other is cleared
  const fits = (gid: string | null, t: string) => (!lib || !gid || !t ? true : t === TOP ? !!lib.groups[gid].parentId : t !== gid && t !== lib.groups[gid].parentId);
  const targets = lib ? mains(lib).filter((m) => !g || (m.id !== g.id && m.id !== g.parentId)).map((m) => m.id) : [];
  const subsError = g && !g.parentId && g.subIds.length > 0 ? "A main group with sub-groups can't be moved, as it can't become a sub-group" : null;
  const parentId = target === TOP ? null : target || undefined;
  const edited = !!clash && rename !== suggested;
  const taken = lib && g && clash && rename.trim() ? findSibling(lib, parentId ?? null, rename, g.id) : null;
  /** the Merge / Rename step, with the first free "<name> N" suggested */
  const openClash = (withId: string) => {
    const base = shortName(lib!, g!);
    let n = 2;
    while (findSibling(lib!, parentId ?? null, `${base} ${n}`, g!.id)) n++;
    setClash(withId);
    setRename(`${base} ${n}`);
    setSuggested(`${base} ${n}`);
  };
  /** a group with this one's name already in the target */
  const clashIn = (p: string | null) => (lib && g ? findSibling(lib, p, shortName(lib, g), g.id) : null);
  const save = (onClash?: OnClash) => {
    const sib = !onClash && parentId !== undefined ? clashIn(parentId) : null;
    if (sib) return openClash(sib.id);
    return saver.run(
      (ctx) => moveGroup(ctx, { id: id!, parentId: parentId!, onClash }),
      (r) => {
        onSaved?.(r.library, { movedTo: onClash === "merge" ? clash! : id! });
        onHide();
      },
      (r) => groupMoved(lib!, r.library, id!, onClash === "merge" ? clash! : undefined),
      (e) => {
        // a second clash (a typed name) keeps Merge on the first group
        if (!(e instanceof ClashError) || clash) return false;
        openClash(e.withId);
        return true;
      },
      onClash === "merge",
    );
  };
  const renameError = badName(rename) ?? (taken && `"${taken.name}" already exists`);
  const renameOk = !!rename.trim() && !renameError;
  const renameButton = (
    <Button variant={edited ? "primary" : "secondary"} onClick={() => save({ rename })} disabled={!renameOk}>
      Rename
    </Button>
  );
  const mergeButton = (
    <Button variant={edited ? "secondary" : "primary"} onClick={() => save("merge")}>
      Merge
    </Button>
  );
  return (
    <GmModal
      className="gm-pair"
      title={groupId && g ? `Move sub-group ${g.name}` : parentOf(lib, from) ? `Move a sub-group in ${parentOf(lib, from)}` : "Move"}
      onHide={onHide}
      dirty={id !== (groupId ?? null) || !!target}
      saver={saver}
      loading={!lib}
      loadError={error}
      footer={
        clash ? (
          <>
            <CloseButton label="Back" back={() => setClash(null)} />
            {renameButton}
            {mergeButton}
          </>
        ) : (
          <>
            <CloseButton />
            <Button onClick={() => save()} disabled={!g || parentId === undefined || !!subsError}>
              Move
            </Button>
          </>
        )
      }
    >
      {lib && !clash && (
        <>
          <GroupPreview
            lib={lib}
            move
            fromId={subsError ? null : id}
            intoId={target || null}
            left={
              <>
                <Form.Label>Group</Form.Label>
                {groupId && !from ? (
                  <div className="form-control-plaintext">
                    <b>{g?.name}</b>
                  </div>
                ) : (
                  <GroupSelect
                    lib={lib}
                    value={id}
                    base={groupId}
                    onChange={(x) => {
                      const v = x ?? groupId ?? null;
                      setId(v);
                      if (!fits(v, target)) setTarget("");
                    }}
                    ids={from}
                    counts
                  />
                )}
                {subsError && <div className="text-danger small mt-1">{subsError}</div>}
              </>
            }
            right={
              <>
                <Form.Label>To</Form.Label>
                <GroupSelect
                  lib={lib}
                  value={target || null}
                  onChange={(v) => setTarget(v ?? "")}
                  only="mains"
                  ids={targets}
                  counts
                  extra={!g || g.parentId ? { value: TOP, label: `Main group${clashIn(null) ? ` (has ${shortName(lib, g!)})` : ""}` } : undefined}
                  mark={(t) => (g && clashIn(t) ? ` (has ${shortName(lib, g)})` : null)}
                />
              </>
            }
          />
        </>
      )}
      {lib && clash && g && (
        <>
          <p>"{lib.groups[clash].name}" already exists.</p>
          <GroupPreview lib={lib} fromId={g.id} intoId={clash} left={<b>{g.name}</b>} right={<b>{lib.groups[clash].name}</b>} />
          <Form.Group className="mt-3">
            <Form.Label>New name</Form.Label>
            <Form.Control
              className="text-input"
              value={rename}
              isInvalid={!!renameError}
              onKeyDown={onEnter(() => save({ rename }), edited && renameOk)}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRename(e.target.value)}
            />
            {renameError && <Form.Control.Feedback type="invalid">{renameError}</Form.Control.Feedback>}
          </Form.Group>
        </>
      )}
    </GmModal>
  );
};

// ---------- Merge ----------
/** Merge's second step: the sub-groups of scenes that end up in several. Those that already were are folded away. */
const MergeConfirm: React.FC<{ lib: Library; plan: MergePlan; fromId: string; intoId: string; fixes: Record<string, string[]>; onFix: (sceneId: string, subIds: string[]) => void }> = ({ lib, plan, fromId, intoId, fixes, onFix }) => {
  const top = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  // the window keeps the first step's scroll position
  useLayoutEffect(() => {
    const body = top.current?.closest(".modal-body");
    if (body) body.scrollTop = 0;
  }, []);
  const before = plan.duplicates.filter((d) => wasInSeveral(lib, plan, fromId, intoId, d));
  const table = (list: MergePlan["duplicates"]) => (
    <GmTable className="gm-dups">
      <thead>
        <tr>
          <th>Scene</th>
          <th>Sub-groups</th>
        </tr>
      </thead>
      <tbody>
        {list.map((d) => (
          <tr key={d.sceneId}>
            <td>{sceneLabel(lib.scenes[d.sceneId])}</td>
            <td>
              <PillSelect label={`Sub-groups of ${sceneLabel(lib.scenes[d.sceneId])}`} options={plan.subs} value={fixes[d.sceneId] ?? d.subIds} onChange={(ids) => onFix(d.sceneId, ids)} />
            </td>
          </tr>
        ))}
      </tbody>
    </GmTable>
  );
  const fresh = plan.duplicates.filter((d) => !before.includes(d));
  return (
    <>
      <p ref={top}>
        You're now merging <b>{lib.groups[fromId].name}</b> into <b>{lib.groups[intoId].name}</b>
      </p>
      {fresh.length > 0 && (
        <>
          <p>After the merge, these scenes will be in several sub-groups</p>
          {table(fresh)}
        </>
      )}
      {before.length > 0 && (
        <>
          <div className="gm-mt mb-3">
            <SectionHeader title={`Already in several sub-groups (${before.length})`} open={open} onToggle={() => setOpen(!open)} />
          </div>
          {open && table(before)}
        </>
      )}
    </>
  );
};

/** One group (the source: picked from `from`, starting on `groupId`) goes into another, any group. The source is deleted. */
export const MergeGroupsModal: React.FC<Done & { groupId?: string; from?: string[]; label?: string }> = ({ onHide, onSaved, groupId, from, label = "Group" }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  // own: picked from `from`, other: any group. Swapped: other goes into own, each keeping its own choices
  const [own, setOwn] = useState<string | null>(groupId ?? null);
  const [other, setOther] = useState<string | null>(null);
  const [swapped, setSwapped] = useState(false);
  const [b, a] = swapped ? [other, own] : [own, other];
  const swap = () => {
    if (groupId || from) return setSwapped(!swapped);
    setOwn(other);
    setOther(own);
  };
  /** sub-groups with the same name under other main groups: the usual merge */
  const twins = (id: string | null): string[] => {
    const me = lib && id ? lib.groups[id] : null;
    if (!lib || !me?.parentId) return [];
    const n = shortName(lib, me).toLocaleLowerCase();
    return Object.values(lib.groups)
      .filter((o) => o.id !== me.id && o.parentId && shortName(lib, o).toLocaleLowerCase() === n)
      .sort((x, y) => compare(x.name, y.name))
      .map((o) => o.id);
  };
  /** picked by itself: not a change of the user's */
  const onlyTwin = (id: string | null) => (twins(id).length === 1 ? twins(id)[0] : null);
  useEffect(() => {
    if (!lib || other || !own) return;
    setOther(onlyTwin(own));
  }, [lib, own]);
  const [counts, setCounts] = useState(false);
  const hasSubs = [a, b].some((id) => id && lib?.groups[id]?.subIds.length);
  const pickOwn = (x: string | null) => {
    const v = x ?? groupId ?? null;
    setOwn(v);
    if (!v) return setOther(other === onlyTwin(own) ? null : other);
    // the other pick stays, unless it was picked by itself or can't go with the new one
    const fits = lib && v && other && !(swapped ? mergeError(lib, other, v) : mergeError(lib, v, other));
    if (!fits || other === onlyTwin(own)) setOther(onlyTwin(v));
  };
  /** what each side may pick, given the other side */
  const intoSide = { only: b && lib?.groups[b]?.subIds.length ? ("mains" as const) : undefined, off: (id: string) => (id === b ? "" : null) };
  const fromSide = {
    off: (id: string) => (id === a ? "" : a && lib && mergeError(lib, id, a) ? "not mergable because it has sub-groups" : null),
  };
  const ownField = lib && <GroupSelect lib={lib} value={own} onChange={pickOwn} ids={from} base={groupId} counts {...(swapped ? intoSide : fromSide)} />;
  const otherField = lib && <GroupSelect lib={lib} value={other} onChange={setOther} first={twins(own)} counts {...(swapped ? fromSide : intoSide)} />;
  /** the confirm step, for a merged group with sub-groups */
  const [plan, setPlan] = useState<MergePlan | null>(null);
  // Back keeps the corrections, as long as the same two groups are picked
  const pair = `${b}>${a}`;
  const [fixed, setFixed] = useState<{ pair: string; scenes: Record<string, string[]> }>({ pair, scenes: {} });
  const fixes = fixed.pair === pair ? fixed.scenes : {};
  const next = () => {
    const p = mergePlan(lib!, b!, a!);
    if (p.subs.length) setPlan(p);
    else save();
  };
  const save = () =>
    saver.run(
      (ctx) => mergeGroups(ctx, { aId: a!, bId: b!, ...(Object.keys(fixes).length ? { scenes: fixes } : {}) }),
      (r) => {
        onSaved?.(r.library, { movedTo: a! });
        onHide();
      },
      (r) => `${shortName(lib!, lib!.groups[b!])} merged into ${r.library.groups[a!].name}`,
      undefined,
      true,
    );
  return (
    <GmModal
      className="gm-pair"
      title={plan && lib ? `Merge ${lib.groups[b!].name} into ${lib.groups[a!].name}` : groupId && own && lib ? `Merge sub-group ${lib.groups[own]?.name}` : parentOf(lib, from) ? `Merge sub-groups in ${parentOf(lib, from)}` : "Merge"}
      onHide={onHide}
      dirty={!!plan || Object.keys(fixes).length > 0 || swapped || own !== (groupId ?? null) || other !== onlyTwin(own)}
      saver={saver}
      loading={!lib}
      loadError={error}
      footer={
        <>
          {hasSubs && !plan && (
            <Form.Check id="gm-merge-counts" className="mr-auto" type="checkbox" label="Show scene count in sub-groups" checked={counts} onChange={() => setCounts(!counts)} />
          )}
          {plan && (
            <Button variant="secondary" onClick={() => setPlan(null)}>
              Back
            </Button>
          )}
          <CloseButton asks={!!plan} />
          {/* detail: the second click of a double-click must not run through the confirm step, whose button is in the same place */}
          <Button onClick={(e: React.MouseEvent) => (plan ? e.detail < 2 && save() : next())} disabled={!a || !b || a === b}>
            Merge
          </Button>
        </>
      }
    >
      {lib && plan && <MergeConfirm lib={lib} plan={plan} fromId={b!} intoId={a!} fixes={fixes} onFix={(id, subIds) => setFixed({ pair, scenes: { ...fixes, [id]: subIds } })} />}
      {lib && !plan && (
        <GroupPreview
          lib={lib}
          fromId={b}
          intoId={a}
          counts={counts}
          left={
            <>
              <Form.Label>{swapped ? "Group" : label}</Form.Label>
              {swapped ? otherField : ownField}
              {b && <div className="text-danger small mt-1">Will be deleted</div>}
            </>
          }
          middle={
            <Button variant="secondary" className="gm-swap" title="Swap" disabled={(!a && !b) || (!!a && !!b && !!mergeError(lib, a, b))} onClick={swap}>
              <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid.faRightLeft} />
            </Button>
          }
          right={
            <>
              <Form.Label>Merge into</Form.Label>
              {swapped ? ownField : otherField}
            </>
          }
        />
      )}
    </GmModal>
  );
};

// ---------- Delete ----------
/** Pick groups in the same tree as Mass-edit (all of them, or one main group's), or one of the sub-groups in `among`, starting on `groupId`. */
export const DeleteGroupsModal: React.FC<Done & Among & { mainId?: string; groupId?: string }> = ({ onHide, onSaved, mainId, groupId, among }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [ids, setIds] = useState<string[]>(groupId ? [groupId] : []);
  /** undefined: not picked, so it follows the groups */
  const [to, setTo] = useState<ScenesTo | undefined>(undefined);
  const covers = currentSettings()?.covers === true;
  const order = useMemo(() => (lib && !groupId ? groupsInScope(lib, mainId) : []), [lib, mainId, groupId]);
  /** the main groups that stay, of the deleted sub-groups */
  const keptMains = lib ? [...new Set(ids.map((id) => lib.groups[id]?.parentId).filter((id): id is string => !!id && !ids.includes(id)))] : [];
  const hasMain = keptMains.length > 0;
  const usable = to === undefined ? false : to === null || (to === TO_MAIN ? hasMain : !ids.includes(to));
  const target: ScenesTo = usable ? to! : hasMain ? TO_MAIN : null;
  const toggle = (g: Group) => {
    const own = [g.id, ...subsOf(lib!, g.id).map((s) => s.id)]; // not one that is shown under another main group
    // a main group can't go without its sub-groups: unticking one keeps the main group too
    setIds(ids.includes(g.id) ? ids.filter((id) => !own.includes(id) && id !== g.parentId) : [...new Set([...ids, ...own])]);
  };
  const save = () =>
    saver.run(
      (ctx) => deleteGroups(ctx, ids, target),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      () => groupsDeleted(ids.length),
      undefined,
      true,
    );
  // what is deleted, a main group's sub-groups counted with it
  const roots = lib ? ids.map((id) => lib.groups[id]).filter((g) => !g.parentId || !ids.includes(g.parentId)) : [];
  const withSubs = roots.some((g) => subsOf(lib!, g.id).length);
  const from =
    roots.length === 1 ? (
      <>
        from <b>{roots[0].name}</b> {withSubs && "and its sub-groups "}
      </>
    ) : roots.length ? (
      `from ${roots.length} groups ${withSubs ? "and their sub-groups " : ""}`
    ) : null;
  const left = lib && ids.length ? noGroupLeft(afterDelete(lib, ids, target).filter((s) => !s.groupIds.length).length) : null;
  const moveTo = lib && (
    <div className="gm-delete-to">
      <span>Move scenes {from}to</span>
      <GroupSelect
        lib={lib}
        value={target}
        onChange={setTo}
        ids={Object.keys(lib.groups).filter((id) => !ids.includes(id))}
        none="<No group (ungrouped)>"
        extra={hasMain ? { value: TO_MAIN, label: keptMains.length === 1 ? `${lib.groups[keptMains[0]].name} (main group)` : "<Their main group>" } : undefined}
        counts
      />
      {left && <div className="gm-delete-left text-danger">{left}</div>}
    </div>
  );
  const main = mainId && lib?.groups[mainId];
  return (
    <GmModal
      title={groupId && lib ? `Delete sub-group ${lib.groups[ids[0]]?.name}` : main ? `Delete groups in ${main.name}` : "Delete groups"}
      size={groupId ? "lg" : "xl"}
      className="gm-delete"
      onHide={onHide}
      saver={saver}
      loading={!lib}
      loadError={error}
      dirty={(!groupId && ids.length > 0) || to !== undefined}
      footer={
        <>
          {!groupId && moveTo}
          <CloseButton />
          <Button variant="danger" onClick={save} disabled={!ids.length}>
            Delete
          </Button>
        </>
      }
    >
      {groupId && lib && <SubPick lib={lib} among={among} value={ids[0]} onChange={(id) => setIds([id])} />}
      {groupId && moveTo}
      {order.length > 0 && lib && (
        <GmTable className={`gm-mass${covers ? " gm-covers" : ""}`}>
          <thead>
            <tr>
              <th />
              {covers && <th>Cover</th>}
              <th>Name</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {order.map((id) => {
              const g = lib.groups[id];
              return (
                <tr key={id} className={g.parentId ? "gm-sub-row" : "gm-main-row"} onClick={() => toggle(g)}>
                  <td>
                    <input type="checkbox" aria-label={g.name} checked={ids.includes(id)} onChange={() => toggle(g)} onClick={(e) => e.stopPropagation()} />
                  </td>
                  {covers && (
                    <td>
                      <span className="gm-swatch" style={{ background: pictureOf(lib, g).colour }}>
                        {g.coverUrl && <img src={g.coverUrl} alt="" />}
                      </span>
                    </td>
                  )}
                  <td>{shortName(lib, g)}</td>
                  <td>{g.description}</td>
                </tr>
              );
            })}
          </tbody>
        </GmTable>
      )}
    </GmModal>
  );
};
