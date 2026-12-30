// Modals for the group functions: New group, Mass-edit groups, Edit, Move, Merge.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Form, Table } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { Group, Library, Picture } from "../../model/types";
import { findSibling, mains, nameClashes, sceneLabel, shortName, subsOf } from "../../model/names";
import { ClashError, mergeError } from "../../model/rules";
import { mergePlan, type MergePlan } from "../../model/merge";
import { createGroup, editGroups, groupsInScope, mergeGroups, moveGroup, type GroupEdit, type OnClash } from "../../actions/groups";
import { CUSTOM_COVER, defaultPicture, freeColour, pictureOf, resolve, samePicture, shadeOf } from "../../actions/picture";
import { CloseButton, GmModal, useLibrary, useSaver } from "../components/GmModal";
import { PluginApi } from "../../shim/api";
import { currentSettings } from "../stash";
import { CoverFields, coverEdit, CoverPreview, coverReady, GroupForm, type CoverValue, type GroupFormValue } from "../components/GroupForm";
import { PillSelect } from "../components/PillSelect";
import { GroupSelect, MergePreview } from "../components/shared";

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
  const ok = !!v.name.trim() && !taken && coverReady(v, null);
  const save = () =>
    saver.run(
      (ctx) => createGroup(ctx, { name: v.name, parentId: parent, description: v.description, picture: !covers ? null : parent ? v.picture : resolve(v.picture, base), cover: (covers && coverEdit(v, null)) || undefined }),
      (r) => {
        onSaved?.(r.library, { created: (r as { value?: string }).value });
        onHide();
      },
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
          nameError={taken ? `"${taken.name}" already exists` : null}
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
const uploaded = (g: Group) => (g.hasCover && (!g.coverKey || g.coverKey === CUSTOM_COVER) ? g.coverUrl : null);

export const MassEditGroupsModal: React.FC<Done & { mainId?: string }> = ({ onHide, onSaved, mainId }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);
  const covers = currentSettings()?.covers === true;
  const order = useMemo(() => {
    if (!lib) return [];
    if (mainId) return groupsInScope(lib, mainId);
    return mains(lib).flatMap((m) => [m.id, ...subsOf(lib, m.id).map((s) => s.id)]);
  }, [lib, mainId]);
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
  const clashFor = (id: string) => {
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
      (e) => {
        if (!(e instanceof ClashError) || !e.forId || !rows[e.forId]) return false;
        setRowError({ id: e.forId, text: e.message });
        document.getElementById(`gm-row-${e.forId}`)?.scrollIntoView({ block: "center" });
        return true;
      },
    );
  const enter = onEnter(save, changed.length > 0 && !clashes.length && ready);
  return (
    <GmModal
      title={mainId && lib ? `Mass-edit ${lib.groups[mainId]?.name}` : "Mass-edit groups"}
      size="xl"
      onHide={onHide}
      saver={saver}
      loading={!lib}
      loadError={error}
      dirty={changed.length > 0}
      footer={
        <>
          <CloseButton />
          <Button onClick={save} disabled={!changed.length || clashes.length > 0 || !ready}>
            Save
          </Button>
        </>
      }
    >
      {lib && (
        <Table size="sm" className="gm-table gm-mass">
          <thead>
            <tr>
              <th>Name</th>
              <th>Description</th>
              {covers && <th>Cover</th>}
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
                    {covers && (
                      <td>
                        <Button size="sm" variant="secondary" className="gm-swatch" style={{ background: picture.colour }} onClick={() => setOpen(open === id ? null : id)}>
                          {redrawn ? <CoverPreview className="" name={r.name.trim() || g.name} picture={picture} cover={image} /> : g.coverUrl ? <img src={g.coverUrl} alt="" /> : "\u00a0"}
                        </Button>
                      </td>
                    )}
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
        </Table>
      )}
    </GmModal>
  );
};

// ---------- Edit (one group) ----------
export const EditGroupModal: React.FC<Done & { groupId: string }> = ({ onHide, onSaved, groupId }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  const [v, setV] = useState<GroupFormValue | null>(null);
  const g = lib?.groups[groupId];
  useEffect(() => {
    if (lib && g && !v) setV({ name: shortName(lib, g), description: g.description, picture: g.picture, custom: !!uploaded(g) });
  }, [lib]);
  const covers = currentSettings()?.covers === true;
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
  const ok = !!v?.name.trim() && Object.keys(edit).length > 1 && !taken && coverReady(v, current);
  const save = () =>
    saver.run(
      (ctx) => editGroups(ctx, [edit]),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
    );
  return (
    <GmModal
      title={g ? `Edit ${g.name}` : "Edit"}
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
        <GroupForm
          value={v}
          onEnter={onEnter(save, ok)}
          nameError={taken ? `"${taken.name}" already exists` : null}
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

// ---------- Move ----------
/** Move one group (fixed as `groupId`, or picked from `from`) under a main group, or make it a main group. */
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
  const fits = (gid: string | null, t: string) => (!lib || !gid || !t ? true : t === "top" ? !!lib.groups[gid].parentId : t !== gid && t !== lib.groups[gid].parentId);
  const targets = lib ? mains(lib).filter((m) => !g || (m.id !== g.id && m.id !== g.parentId)).map((m) => m.id) : [];
  const subsError = g && !g.parentId && g.subIds.length > 0 ? "A main group with sub-groups can't be moved, as it can't become a sub-group" : null;
  const parentId = target === "top" ? null : target || undefined;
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
      (e) => {
        // a second clash (a typed name) keeps Merge on the first group
        if (!(e instanceof ClashError) || clash) return false;
        openClash(e.withId);
        return true;
      },
    );
  };
  const renameOk = !!rename.trim() && !taken;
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
      title={groupId && lib?.groups[groupId] ? `Move ${lib.groups[groupId].name} to…` : "Move"}
      onHide={onHide}
      dirty={id !== (groupId ?? null) || !!target}
      saver={saver}
      loading={!lib}
      loadError={error}
      footer={
        clash ? (
          <>
            <CloseButton label="Back" back={() => setClash(null)} />
            {edited ? mergeButton : renameButton}
            {edited ? renameButton : mergeButton}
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
          <p>
            Main groups can be moved into another main group (converting it to a sub-group), but only if it has no sub-groups of its own. Sub-groups can be moved from
            one main group to another, or converted to a main group.
          </p>
          {!groupId && (
            <Form.Group>
              <Form.Label>Group</Form.Label>
              <GroupSelect
                lib={lib}
                value={id}
                onChange={(v) => {
                  setId(v);
                  if (!fits(v, target)) setTarget("");
                }}
                ids={from}
                counts
              />
              {subsError && <div className="text-danger small mt-1">{subsError}</div>}
            </Form.Group>
          )}
          <Form.Group>
              <Form.Label>To</Form.Label>
              <GroupSelect
                lib={lib}
                value={target || null}
                onChange={(v) => setTarget(v ?? "")}
                only="mains"
                ids={targets}
                counts
                extra={!g || g.parentId ? { value: "top", label: `Main group${clashIn(null) ? ` (has ${shortName(lib, g!)})` : ""}` } : undefined}
                mark={(t) => (g && clashIn(t) ? ` (has ${shortName(lib, g)})` : null)}
              />
              {subsError && groupId && <div className="text-danger small mt-1">{subsError}</div>}
            </Form.Group>
        </>
      )}
      {lib && clash && g && (
        <>
          <p>"{lib.groups[clash].name}" already exists.</p>
          <MergePreview lib={lib} fromId={g.id} intoId={clash} left={<b>{g.name}</b>} right={<b>{lib.groups[clash].name}</b>} />
          <Form.Group className="mt-3">
            <Form.Label>New name</Form.Label>
            <Form.Control
              className="text-input"
              value={rename}
              isInvalid={!!taken}
              onKeyDown={onEnter(() => save({ rename }), edited && renameOk)}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRename(e.target.value)}
            />
            {taken && <Form.Control.Feedback type="invalid">"{taken.name}" already exists</Form.Control.Feedback>}
          </Form.Group>
        </>
      )}
    </GmModal>
  );
};

// ---------- Merge ----------
/** One group (the source: picked from `from`, or fixed as `groupId`) goes into another, any group. The source is deleted. */
const NameTable: React.FC<{ title: string; names: string[] }> = ({ title, names }) =>
  names.length ? (
    <Table size="sm" striped className="gm-table">
      <thead>
        <tr>
          <th>{title}</th>
        </tr>
      </thead>
      <tbody>
        {names.map((n) => (
          <tr key={n}>
            <td>{n}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  ) : null;

/** Merge's second step: what happens to the sub-groups, and the sub-groups of scenes that end up in several. */
const MergeConfirm: React.FC<{ lib: Library; plan: MergePlan; from: string; into: string; fixes: Record<string, string[]>; onFix: (sceneId: string, subIds: string[]) => void }> = ({ lib, plan, from, into, fixes, onFix }) => {
  const top = useRef<HTMLParagraphElement>(null);
  // the window keeps the first step's scroll position
  useLayoutEffect(() => {
    const body = top.current?.closest(".modal-body");
    if (body) body.scrollTop = 0;
  }, []);
  return (
    <>
      <p ref={top}>
        You're now merging <b>{from}</b> into <b>{into}</b>
      </p>
      <NameTable title="New sub-groups" names={plan.moved.map((s) => shortName(lib, s))} />
      <NameTable title="Merged sub-groups" names={plan.merged.map((s) => shortName(lib, s))} />
      {plan.duplicates.length > 0 && (
        <>
          <p>Some scenes are duplicated in one or more sub-groups, either already before the merge or will be after the merge</p>
          <Table size="sm" className="gm-table gm-dups">
            <thead>
              <tr>
                <th>Scene</th>
                <th>Sub-groups</th>
              </tr>
            </thead>
            <tbody>
              {plan.duplicates.map((d) => (
                <tr key={d.sceneId}>
                  <td>{sceneLabel(lib.scenes[d.sceneId])}</td>
                  <td>
                    <PillSelect label={`Sub-groups of ${sceneLabel(lib.scenes[d.sceneId])}`} options={plan.subs} value={fixes[d.sceneId] ?? d.subIds} onChange={(ids) => onFix(d.sceneId, ids)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
    </>
  );
};

export const MergeGroupsModal: React.FC<Done & { groupId?: string; from?: string[]; label?: string }> = ({ onHide, onSaved, groupId, from, label = "Group" }) => {
  const { lib, error } = useLibrary();
  const saver = useSaver();
  // own: fixed or picked from `from`, other: any group. Swapped: other goes into own, each keeping its own choices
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
      .sort((x, y) => x.name.localeCompare(y.name))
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
  const pickOwn = (v: string | null) => {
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
  const ownField = groupId ? (
    lib && <GroupSelect lib={lib} value={own} onChange={pickOwn} counts disabled />
  ) : (
    lib && <GroupSelect lib={lib} value={own} onChange={pickOwn} ids={from} counts {...(swapped ? intoSide : fromSide)} />
  );
  const otherField = lib && <GroupSelect lib={lib} value={other} onChange={setOther} first={twins(own)} counts {...(swapped ? fromSide : intoSide)} />;
  /** the confirm step, for a merged group with sub-groups */
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [fixes, setFixes] = useState<Record<string, string[]>>({});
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
    );
  return (
    <GmModal
      className="gm-merge"
      title={b && lib?.groups[b] ? `Merge ${lib.groups[b].name} into…` : "Merge"}
      onHide={onHide}
      dirty={!!plan || swapped || own !== (groupId ?? null) || other !== onlyTwin(own)}
      saver={saver}
      loading={!lib}
      loadError={error}
      footer={
        <>
          {hasSubs && !plan && (
            <Form.Check id="gm-merge-counts" className="mr-auto" type="checkbox" label="Show scene count in sub-groups" checked={counts} onChange={() => setCounts(!counts)} />
          )}
          <CloseButton asks={!!plan} />
          {/* detail: the second click of a double-click must not run through the confirm step, whose button is in the same place */}
          <Button onClick={(e: React.MouseEvent) => (plan ? e.detail < 2 && save() : next())} disabled={!a || !b || a === b}>
            Merge
          </Button>
        </>
      }
    >
      {lib && plan && <MergeConfirm lib={lib} plan={plan} from={lib.groups[b!].name} into={lib.groups[a!].name} fixes={fixes} onFix={(id, subIds) => setFixes((f) => ({ ...f, [id]: subIds }))} />}
      {lib && !plan && (
        <MergePreview
          lib={lib}
          fromId={b}
          intoId={a}
          counts={counts}
          left={
            <>
              <Form.Label>{swapped ? "Group" : label}</Form.Label>
              {swapped ? otherField : ownField}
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
