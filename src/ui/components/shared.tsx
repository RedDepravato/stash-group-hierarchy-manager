// Shared pieces of every modal: SavingOverlay, ConfirmButton, GroupSelect, GroupTree, GroupPicker, GroupPreview, SceneList.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Dropdown, Form, Overlay, Popover, ProgressBar, Spinner, Table } from "react-bootstrap";
import { pictureOf } from "../../actions/picture";
import { screenshot } from "../stash";
import { ConfirmModal } from "./ConfirmModal";
import type { Group, Library, Scene } from "../../model/types";
import { checkTypedName, findSibling, mains, sceneLabel, shortName, subsOf } from "../../model/names";
import { bestPick, pickList, sceneTotals, topKey, type PickOptions } from "../../model/pickList";
import { splitColumns, tileWeight } from "../columns";

// ---------- SavingOverlay ----------
export interface Progress {
  name: string;
  done: number;
  total: number;
}

export const SavingOverlay: React.FC<{ progress: Progress | null }> = ({ progress }) => (
  <div className="gm-saving">
    <Spinner animation="border" />
    {progress && progress.total > 1 && (
      <div className="gm-saving-steps">
        <div>{progress.name}</div>
        <ProgressBar now={(progress.done / progress.total) * 100} />
      </div>
    )}
  </div>
);

// ---------- ConfirmButton ----------
/** Escape closes only the open confirm: the capture listener runs before the modal's own Escape.
 *  Keyup is swallowed too: the overlay's rootClose would close a confirm the same Escape just opened. */
export function useEscape(active: boolean, close: () => void) {
  useEffect(() => {
    if (!active) return;
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    const up = (e: KeyboardEvent) => e.key === "Escape" && e.stopPropagation();
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
    };
  }, [active]);
}

export const ConfirmButton: React.FC<{
  label: string;
  confirm: string;
  /** a question before the button in the bubble */
  question?: string;
  onConfirm: () => void;
  /** a click on the button itself, instead of opening the bubble */
  onClick?: () => void;
  /** a second choice in the bubble, red */
  other?: { label: string; onConfirm: () => void };
  /** the confirm's button is red (the button itself stays grey) */
  danger?: boolean;
  disabled?: boolean;
  variant?: string;
  /** controlled: the modal opens it on Escape and × */
  show?: boolean;
  onShow?: (show: boolean) => void;
}> = ({ label, confirm, question, onClick, onConfirm, other, danger, disabled, variant, show: shown, onShow }) => {
  const [own, setOwn] = useState(false);
  const show = shown ?? own;
  const setShow = onShow ?? setOwn;
  const target = useRef<HTMLButtonElement>(null);
  useEscape(show, () => {
    setShow(false);
    target.current?.focus();
  });
  // the bubble takes the focus, so Enter and Tab reach it
  const first = useCallback((el: HTMLButtonElement | null) => el?.focus({ preventScroll: true }), []);
  return (
    <>
      <Button ref={target} variant={variant ?? "secondary"} disabled={disabled} onClick={onClick ?? (() => setShow(!show))}>
        {label}
      </Button>
      {/* inside the modal: it takes the focus back from anything outside */}
      <Overlay target={target.current} container={target.current?.closest(".modal") as HTMLElement | null} show={show} placement="top" rootClose onHide={() => setShow(false)} transition={false}>
        <Popover id="gm-confirm">
          <Popover.Content>
            {question && <span className="mr-2">{question}</span>}
            <Button
              ref={first}
              variant={danger ? "danger" : "primary"}
              size="sm"
              onClick={() => {
                setShow(false);
                onConfirm();
              }}
            >
              {confirm}
            </Button>
            {other && (
              <Button
                variant="danger"
                size="sm"
                className="ml-2"
                onClick={() => {
                  setShow(false);
                  other.onConfirm();
                }}
              >
                {other.label}
              </Button>
            )}
          </Popover.Content>
        </Popover>
      </Overlay>
    </>
  );
};

// ---------- GroupSelect: one group, with sub-groups by full name (a closed select doesn't show the main group) ----------
const NONE = "none", EXTRA = "extra";

export const GroupSelect: React.FC<
  PickOptions & {
    lib: Library;
    value: string | null;
    onChange: (id: string | null) => void;
    none?: string;
    /** a choice that isn't a group, first in the list (Move scenes: New sub-group) */
    extra?: { value: string; label: string };
    /** words after a group's name in the list (Move: "(has <name>)") */
    mark?: (id: string) => string | null;
    /** the number of scenes after each name (a main group's with its sub-groups') */
    counts?: boolean;
    /** shows the group, but it can't be changed */
    disabled?: boolean;
    /** the group it starts on: no × while that one is picked */
    base?: string;
    /** shown when `none` was picked. × then goes back too */
    noneLabel?: string;
    /** what × does, if not picking nothing */
    onClear?: () => void;
    /** opens at once, and what happens when it closes */
    startOpen?: boolean;
    onClosed?: () => void;
  }
> = ({ lib, value, onChange, none, extra, mark, counts, disabled, base, noneLabel, onClear, startOpen, onClosed, ...options }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  /** where the arrow keys or the mouse went, null: the search's best match, or the picked group */
  const [moved, setMoved] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** the highlight scrolls into view after a key or a search, not after a mouse move */
  const follow = useRef(false);
  /** browsers also send a mouse move when the list scrolls under a still mouse: only a new position counts */
  const mouse = useRef("");
  const hover = (key: string) => (e: React.MouseEvent) => {
    const pos = `${e.clientX},${e.clientY}`, real = !!mouse.current && mouse.current !== pos;
    mouse.current = pos;
    if (real && key !== cur && keys.includes(key)) setMoved(key);
  };
  const { top, families, picks } = useMemo(
    () => (open ? pickList(lib, q, options) : { top: [], families: [], picks: [] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, lib, q, value],
  );
  const keys = [...(q ? [] : [...(none !== undefined ? [NONE] : []), ...(extra ? [EXTRA] : [])]), ...picks.map((p) => p.key)];
  const valueKey = extra && value === extra.value ? EXTRA : value;
  const start = q.trim() ? bestPick(lib, picks, q) : valueKey;
  const at = moved ?? start;
  const cur = at !== null && keys.includes(at) ? at : null;
  /** the menu goes above or below the button, wherever there is more room, and the list has to fit there */
  const [room, setRoom] = useState<number>();
  const show = (o: boolean) => {
    if (o && toggle.current) {
      const r = toggle.current.getBoundingClientRect();
      // 64px: the search field, the menu's padding and the space around it
      setRoom(Math.max(100, Math.min(window.innerHeight / 2, Math.max(r.top, window.innerHeight - r.bottom) - 64)));
    }
    setOpen(o);
    setQ("");
    setMoved(null);
    follow.current = o;
    mouse.current = "";
    if (!o) onClosed?.();
  };
  useEffect(() => {
    if (startOpen) show(true);
  }, []);
  const pick = (key: string) => {
    onChange(key === NONE ? null : key === EXTRA ? extra!.value : (picks.find((p) => p.key === key)?.group.id ?? null));
    show(false);
    toggle.current?.focus();
  };
  const search = (text: string) => {
    setQ(text);
    setMoved(null);
    if (list.current) list.current.scrollTop = 0;
    follow.current = true;
  };
  useLayoutEffect(() => {
    if (!follow.current || !list.current) return;
    follow.current = false;
    const el = list.current.querySelector<HTMLElement>(".gm-gs-cur");
    if (!el) return;
    const box = list.current.getBoundingClientRect(), r = el.getBoundingClientRect();
    // a sub-group stays clear of its main group's name, which sits at the top of the list
    const head = el.classList.contains("gm-gs-sub") ? (el.parentElement!.firstElementChild as HTMLElement).offsetHeight : 0;
    if (r.top < box.top + head) list.current.scrollTop -= box.top + head - r.top;
    else if (r.bottom > box.bottom) list.current.scrollTop += r.bottom - box.bottom;
  });
  // every time it opens: the menu stays mounted, so autoFocus would only work once
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      if (cur !== null) pick(cur);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!keys.length) return;
      const n = cur === null ? -1 : keys.indexOf(cur);
      setMoved(keys[e.key === "ArrowDown" ? Math.min(n + 1, keys.length - 1) : Math.max(n - 1, 0)]);
      follow.current = true;
    }
  };
  const colour = (g: Group) => pictureOf(lib, g).colour;
  const totals = useMemo(() => (counts ? sceneTotals(lib) : null), [lib, counts]);
  const count = (id: string) => totals && <span className="gm-gs-mark">&nbsp;({totals[id] ?? 0})</span>;
  const clearable = (value !== null || noneLabel !== undefined) && value !== base && !disabled;
  const label = value === null ? noneLabel ?? none ?? "" : extra && value === extra.value ? extra.label : lib.groups[value]?.name ?? "";
  const entry = (key: string, cls: string, text: React.ReactNode, on: boolean) => (
    <button
      type="button"
      key={key}
      tabIndex={-1}
      className={`gm-gs-item ${cls}${on ? " gm-gs-on" : ""}${key === cur ? " gm-gs-cur" : ""}`}
      disabled={!keys.includes(key)}
      onMouseMove={hover(key)}
      onClick={() => pick(key)}
    >
      {text}
    </button>
  );
  const item = (g: Group, cls: string, key = g.id) => {
    const why = options.off?.(g.id);
    return entry(
      key,
      cls,
      <>
        {cls === "gm-gs-sub" ? shortName(lib, g) : g.name}
        {count(g.id)}
        {mark?.(g.id) && <span className="gm-gs-mark">{mark(g.id)}</span>}
        {why && <span className="gm-gs-mark"> ({why})</span>}
      </>,
      g.id === value,
    );
  };
  return (
    <Dropdown className={clearable ? "gm-gs gm-gs-has-x" : "gm-gs"} show={open} onToggle={show}>
      <Dropdown.Toggle ref={toggle} variant="secondary" className="gm-gs-toggle input-control" disabled={disabled}>
        {value && lib.groups[value] && <span className="gm-gs-dot" style={{ background: colour(lib.groups[value]) }} />}
        <span className="gm-gs-label">
          <span>{label || "\u00a0"}</span>
          {value && lib.groups[value] && count(value)}
        </span>
      </Dropdown.Toggle>
      {clearable && (
        <button type="button" className="gm-gs-clear" title="Clear" aria-label="Clear" onClick={() => { (onClear ?? (() => onChange(null)))(); show(false); }}>
          ×
        </button>
      )}
      <Dropdown.Menu className="gm-gs-menu" popperConfig={{ strategy: "fixed", modifiers: [{ name: "offset", options: { offset: [0, 6] } }] }}>
        {/* closed it's empty: Mass-edit scenes has hundreds of these */}
        {open && (
          <>
            <Form.Control
              size="sm"
              className="text-input gm-gs-search"
              ref={field}
              placeholder="Search"
              value={q}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => search(e.target.value)}
              onKeyDown={onKey}
            />
            <div className="gm-gs-list" ref={list} style={{ maxHeight: room }}>
              {none !== undefined && !q && entry(NONE, "gm-gs-main", none || "\u00a0", false)}
              {extra && !q && entry(EXTRA, "gm-gs-main", extra.label, value === extra.value)}
              {top.length > 0 && <div className="gm-gs-family">{top.map((g) => item(g, "gm-gs-main", topKey(g.id)))}</div>}
              {families.map(({ main, subs }) => (
                <div key={main.id} className="gm-gs-family" style={{ borderLeftColor: colour(main) }}>
                  {item(main, "gm-gs-main gm-gs-head")}
                  {subs.map((x) => item(x, "gm-gs-sub"))}
                </div>
              ))}
            </div>
          </>
        )}
      </Dropdown.Menu>
    </Dropdown>
  );
};

// ---------- GroupTree: selected groups by main group ----------
export const GroupTree: React.FC<{
  lib: Library;
  ids: string[];
  onRemove?: (id: string) => void;
  onRemoveAll?: () => void;
  mark?: Record<string, "add" | "remove">;
}> = ({ lib, ids, onRemove, onRemoveAll, mark = {} }) => {
  const rows: { main: Group; self: boolean; subs: Group[] }[] = [];
  for (const m of mains(lib)) {
    const subs = subsOf(lib, m.id).filter((s) => ids.includes(s.id));
    const self = ids.includes(m.id);
    if (self || subs.length) rows.push({ main: m, self, subs });
  }
  const cls = (id: string) => (mark[id] === "add" ? "text-success" : mark[id] === "remove" ? "text-danger gm-struck" : "");
  const sign = (id: string) => (mark[id] === "add" ? "+ " : mark[id] === "remove" ? "− " : "");
  const x = (id: string) =>
    onRemove &&
    mark[id] !== "remove" && (
      <Button variant="link" size="sm" className="gm-x text-danger" aria-label={`Remove ${lib.groups[id].name}`} onClick={() => onRemove(id)}>
        ×
      </Button>
    );
  return (
    <div className="gm-tree">
      {rows.map(({ main, self, subs }) => (
        <div key={main.id} className="gm-tree-main">
          <div className={self ? cls(main.id) : "text-muted"}>
            {self && sign(main.id)}
            <b>{main.name}</b>
            {self && x(main.id)}
          </div>
          {subs.map((s) => (
            <div key={s.id} className={`gm-tree-sub ${cls(s.id)}`}>
              {sign(s.id)}
              {shortName(lib, s)}
              {x(s.id)}
            </div>
          ))}
        </div>
      ))}
      {onRemoveAll && ids.some((id) => mark[id] !== "remove") && (
        <Button variant="link" size="sm" className="text-danger p-0" onClick={onRemoveAll}>
          Remove all
        </Button>
      )}
    </div>
  );
};

// ---------- GroupPicker: tiles of main groups with their sub-groups. A click adds or removes, + makes a sub-group ----------
/** A name that already exists in this main group picks that sub-group instead of making one. */
const NewChip: React.FC<{
  onCreate: (name: string) => Promise<string | null>;
  existing: (name: string) => string | null;
  onPick: (id: string) => void;
  /** opened by the tile's + button */
  editing: boolean;
  setEditing: (on: boolean) => void;
}> = ({ onCreate, existing, onPick, editing, setEditing }) => {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** the name being made: a spinner chip, the rest of the window stays usable */
  const [making, setMaking] = useState<string | null>(null);
  const stop = () => {
    setEditing(false);
    setName("");
    setError(null);
  };
  const bad = name.trim() ? checkTypedName(name) : null;
  if (making)
    return (
      <span className="gm-chip gm-chip-making">
        <Spinner animation="border" size="sm" className="mr-1" />
        {making}
      </span>
    );
  if (!editing) return null;
  return (
    <span className="gm-chip-input">
      <Form.Control
        size="sm"
        className="text-input"
        autoFocus
        value={name}
        isInvalid={!!error || !!bad}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          setName(e.target.value);
          setError(null);
        }}
        onKeyDown={async (e: React.KeyboardEvent) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            stop();
          } else if (e.key === "Enter" && name.trim() && !bad) {
            e.preventDefault();
            const id = existing(name);
            const typed = name.trim();
            stop();
            if (id) return onPick(id);
            setMaking(typed);
            const err = await onCreate(typed);
            setMaking(null);
            if (err) {
              setEditing(true);
              setName(typed);
              setError(err);
            }
          }
        }}
        onBlur={() => !name.trim() && stop()}
      />
      {(error || bad) && <Form.Control.Feedback type="invalid">{error ?? bad}</Form.Control.Feedback>}
    </span>
  );
};

/** Columns that fit the picker's width (12rem each, as before), measured once and on resize. */
export function useColumnCount(el: React.RefObject<HTMLDivElement>): number {
  const [n, setN] = useState(4);
  useEffect(() => {
    if (!el.current) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const measure = () => el.current && setN(Math.max(1, Math.floor((el.current.clientWidth + 0.5 * rem) / (12.5 * rem))));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el.current);
    return () => ro.disconnect();
  }, []);
  return n;
}

/** A click leaves the focus where it is, so Enter still saves. Tab and Enter pick. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

/** One main group's tile: its head (a click picks it), a + button top right for a new sub-group, and its sub-groups. */
const Tile: React.FC<{
  lib: Library;
  m: Group;
  subs: Group[];
  on: (id: string) => string;
  pick: (id: string) => void;
  onCreate?: (mainId: string, name: string) => Promise<string | null>;
  onPickNew: (id: string) => void;
}> = ({ lib, m, subs, on, pick, onCreate, onPickNew }) => {
  const [adding, setAdding] = useState(false);
  return (
    <div className="gm-tile">
      <div className="gm-tile-top">
        <button type="button" className={`gm-tile-head ${on(m.id)}`} aria-pressed={!!on(m.id)} onMouseDown={keepFocus} onClick={() => pick(m.id)}>
          {m.coverUrl && <img src={m.coverUrl} alt="" />}
          <span>{m.name}</span>
        </button>
        {onCreate && (
          <Button size="sm" variant="secondary" className="gm-tile-add" title="New sub-group" onClick={() => setAdding(true)}>
            +
          </Button>
        )}
      </div>
      <div className="gm-tile-subs">
        {subs.map((s) => (
          <button type="button" key={s.id} className={`gm-chip ${on(s.id)}`} aria-pressed={!!on(s.id)} onMouseDown={keepFocus} onClick={() => pick(s.id)}>
            {shortName(lib, s)}
          </button>
        ))}
        {onCreate && (
          <NewChip
            onCreate={(name) => onCreate(m.id, name)}
            existing={(name) => findSibling(lib, m.id, name)?.id ?? null}
            onPick={onPickNew}
            editing={adding}
            setEditing={setAdding}
          />
        )}
      </div>
    </div>
  );
};

export const GroupPicker: React.FC<{
  lib: Library;
  selected: string[];
  onChange: (ids: string[]) => void;
  /** makes a sub-group in mainId, resolves to an error, or null when it worked */
  onCreate?: (mainId: string, name: string) => Promise<string | null>;
  /** opens New group (a main group) */
  onNewMain?: () => void;
}> = ({ lib, selected, onChange, onCreate, onNewMain }) => {
  const pick = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const on = (id: string) => (selected.includes(id) ? "gm-on" : "");
  const box = useRef<HTMLDivElement>(null);
  const n = useColumnCount(box);
  const [q, setQ] = useState("");
  const hit = (g: Group) => shortName(lib, g).toLocaleLowerCase().includes(q.trim().toLocaleLowerCase());
  /** a main group's name brings all its sub-groups */
  const subs = (m: Group) => (hit(m) ? subsOf(lib, m.id) : subsOf(lib, m.id).filter(hit));
  const list = mains(lib).filter((m) => hit(m) || subs(m).length);
  const weights = list.map((m) => tileWeight(subs(m).map((s) => shortName(lib, s)), !!onCreate));
  if (onNewMain) weights.push(1);
  const cols = splitColumns(weights, n);
  const tile = (i: number) => {
    const m = list[i];
    if (!m)
      return (
        <button type="button" key="gm-new-main" className="gm-tile gm-tile-new" onMouseDown={keepFocus} onClick={onNewMain}>
          + New group
        </button>
      );
    return <Tile key={m.id} lib={lib} m={m} subs={subs(m)} on={on} pick={pick} onCreate={onCreate} onPickNew={(id) => !selected.includes(id) && onChange([...selected, id])} />;
  };
  return (
    <>
    <Form.Control
      className="text-input gm-picker-search"
      aria-label="Search groups"
      placeholder="Search"
      value={q}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key !== "Escape" || !q) return;
        e.stopPropagation();
        setQ("");
      }}
    />
    <div className="gm-picker" ref={box} onMouseDown={(e) => e.shiftKey && e.preventDefault()}>
      {cols.map((c, k) => (
        <div key={k} className="gm-col">
          {c.map(tile)}
        </div>
      ))}
    </div>
    </>
  );
};

// ---------- GmTable ----------
/** Every plain table: the same dark, striped box as the preview and the scene lists (`.gm-mt`). */
export const GmTable: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = "", children }) => (
  <div className="gm-table-box">
    <Table size="sm" className={`gm-table ${className}`}>
      {children}
    </Table>
  </div>
);

// ---------- GroupPreview ----------
/** The table in Merge and Move: `left` and `right` (the group names, or the dropdowns that pick them) on top, and under them what
 *  goes from one group into the other (with one picked: what that one has). Rows: an item of `from` → where it lands in `into`
 *  (green "+": new there, plain: already there), then what `into` has already. Sub-groups, then the group's own scenes.
 *  `move`: `from` itself becomes a sub-group of `into` (or a main group, TOP), and `into`'s scenes are all it has, its sub-groups' too. */
export const TOP = "top";

interface PreviewProps {
  lib: Library;
  fromId: string | null;
  intoId: string | null;
  move?: boolean;
  counts?: boolean;
}

/** The table's frame: `left` and `right` on top, the sections under them. */
export const PreviewTable: React.FC<{ left: React.ReactNode; right: React.ReactNode; middle?: React.ReactNode; children?: React.ReactNode }> = ({ left, right, middle = "→", children }) => (
  <div className="gm-mt">
    <div className="gm-mt-row gm-mt-head">
      <div>{left}</div>
      <div className="gm-mt-arrow">{middle}</div>
      <div>{right}</div>
    </div>
    {children}
  </div>
);

/** A header that opens and closes what's under it, and stays in view while scrolling. `children`: rows inside it. */
export const SectionHeader: React.FC<{
  title: string;
  open: boolean;
  onToggle: () => void;
  check?: { checked: boolean; some: boolean; disabled?: boolean; onChange: (all: boolean) => void };
  onRemove?: () => void;
  /** the second of two: it waits at the bottom edge, then sits under the first */
  second?: boolean;
  /** any number of them: each takes the place of the one before */
  many?: boolean;
  children?: React.ReactNode;
}> = ({ title, open, onToggle, check, onRemove, second, many, children }) => (
  <div className={`gm-mt-section${second ? " gm-mt-second" : ""}${many ? " gm-mt-many" : ""}`}>
    {check && (
      <input
        type="checkbox"
        aria-label={title}
        checked={check.checked}
        disabled={check.disabled}
        ref={(el) => {
          if (el) el.indeterminate = check.some && !check.checked;
        }}
        onChange={() => check.onChange(!check.checked)}
      />
    )}
    <button type="button" className="gm-mt-toggle" aria-expanded={open} onClick={onToggle}>
      <div className="gm-mt-title">
        <span className="gm-mt-caret" />
        {title}
      </div>
      {children}
    </button>
    {onRemove && <RemoveMark name={title} onClick={onRemove} />}
  </div>
);

const RemoveMark: React.FC<{ name: string; onClick: () => void }> = ({ name, onClick }) => (
  <button type="button" className="gm-unmark" title="Remove" aria-label={`Remove ${name}`} onClick={onClick}>
    ×
  </button>
);

export interface PreviewRow {
  k: string;
  left: string | null;
  right: React.ReactNode;
  isNew: boolean;
}

/** One section of the table. Rows: `left` → `right` (green when new there), or only `right`. */
export const PreviewSection: React.FC<{ title: string; rows: PreviewRow[]; arrows?: boolean; second?: boolean; children?: React.ReactNode }> = ({
  title,
  rows,
  arrows = true,
  second,
  children,
}) => {
  const [open, setOpen] = useState(true);
  return (
    <>
      <SectionHeader title={title} open={open} onToggle={() => setOpen(!open)} second={second}>
        {children}
      </SectionHeader>
      {open &&
        rows.map((r, n) => (
          <div key={r.k} className={`gm-mt-row${n % 2 ? " gm-mt-alt" : ""}`}>
            <div>{r.left}</div>
            <div className="gm-mt-arrow">{arrows && r.left !== null && "→"}</div>
            <div className={arrows && r.isNew ? "gm-mt-new text-success" : ""}>{r.right}</div>
          </div>
        ))}
    </>
  );
};

export const GroupPreview: React.FC<PreviewProps & { left: React.ReactNode; right: React.ReactNode; middle?: React.ReactNode }> = ({ left, right, middle, ...p }) => (
  <PreviewTable left={left} right={right} middle={middle}>
    {(p.fromId || p.intoId) && p.fromId !== p.intoId && <PreviewRows {...p} />}
  </PreviewTable>
);

const PreviewRows: React.FC<PreviewProps> = ({ lib, fromId, intoId, move, counts }) => {
  const key = (g: Group) => shortName(lib, g).toLocaleLowerCase();
  const both = !!fromId && !!intoId;
  const intoSubs = intoId ? subsOf(lib, intoId) : [];
  const fromSubs = !fromId ? [] : !move ? subsOf(lib, fromId) : intoId && intoId !== TOP ? [lib.groups[fromId]] : [];
  const scenesOf = (ids: (string | null)[]) => Object.values(lib.scenes).filter((s) => s.groupIds.some((id) => ids.includes(id)));
  const fromScenes = scenesOf([fromId]), intoScenes = scenesOf([intoId, ...(move ? intoSubs.map((s) => s.id) : [])]);
  const intoSceneIds = new Set(intoScenes.map((s) => s.id));
  const rows = (left: { k: string; name: string; right?: React.ReactNode; there: boolean }[], rest: { k: string; name: string }[]): PreviewRow[] => [
    ...left.map((x) => ({ left: x.name, right: x.right ?? x.name, isNew: !x.there, k: x.k })),
    ...rest.map((x) => ({ left: null, right: x.name, isNew: false, k: x.k })),
  ];
  const fromSubKeys = new Set(fromSubs.map(key));
  const sceneIds: Record<string, string[]> = {};
  for (const s of Object.values(lib.scenes)) for (const g of s.groupIds) (sceneIds[g] ??= []).push(s.id);
  const inSub = (g: Group) => sceneIds[g.id] ?? [];
  const named = (g: Group) => shortName(lib, g) + (counts ? ` (${inSub(g).length})` : "");
  /** "x → y" with y green, or just x when the save doesn't change it */
  const grows = (had: number, after: number) =>
    !both || after === had ? (
      had
    ) : (
      <>
        {had} → <span className="text-success">{after}</span>
      </>
    );
  /** a merge or move is about all of a group's scenes, those in none of its sub-groups too */
  const own = (id: string | null, subs: Group[]) => (id && id !== TOP && !subs.some((s) => s.id === id) ? [lib.groups[id], ...subs] : subs);
  const fromAll = own(fromId, fromSubs), intoAll = own(intoId, intoSubs);
  /** the scenes in these groups, one in several counts once */
  const inSubs = (gs: Group[]) => new Set(gs.flatMap(inSub)).size;
  const subRows = rows(
    fromSubs.map((s) => {
      const twin = intoSubs.find((x) => key(x) === key(s));
      return { k: "g" + s.id, name: named(s), right: twin && (counts ? <>{shortName(lib, twin)} ({grows(inSub(twin).length, inSubs([twin, s]))})</> : named(twin)), there: !!twin };
    }),
    intoSubs.filter((s) => !fromSubKeys.has(key(s))).map((s) => ({ k: "g" + s.id, name: named(s) })),
  );
  const fromSceneIds = new Set(fromScenes.map((s) => s.id));
  const sceneRows = rows(
    fromScenes.map((s) => ({ k: "s" + s.id, name: sceneLabel(s), there: intoSceneIds.has(s.id) })),
    intoScenes.filter((s) => !fromSceneIds.has(s.id)).map((s) => ({ k: "s" + s.id, name: sceneLabel(s) })),
  );
  // headers and rows side by side, not in a box per section: a sticky header can't leave its own box
  const section = (title: string, rs: PreviewRow[], totals: { left: React.ReactNode; right: React.ReactNode }[], second = false) =>
    rs.length > 0 && (
      <PreviewSection key={title} title={title} rows={intoId ? rs : rs.map((x) => ({ ...x, right: null }))} arrows={both} second={second}>
        {totals.map((t, n) => (
          <div key={n} className="gm-mt-row gm-mt-count">
            <div>{fromId && t.left}</div>
            <div />
            <div>{intoId && t.right}</div>
          </div>
        ))}
      </PreviewSection>
    );
  if (both && !move && !subRows.length && !sceneRows.length) return <div className="gm-mt-empty">Both groups are empty, merging will delete {lib.groups[fromId].name}</div>;
  /** a count row: what each side has, the right one before → after the save */
  const total = (left: number, had: number, after: number, unit: string) => ({
    left: `${left} ${unit}${left === 1 ? "" : "s"}`,
    right: (
      <>
        {grows(had, after)} {unit}
        {after === 1 ? "" : "s"}
      </>
    ),
  });
  const added = (rs: PreviewRow[]) => (both ? rs.filter((r) => r.isNew).length : 0);
  return (
    <>
      {section("Sub-groups", subRows, [
        total(fromSubs.length, intoSubs.length, intoSubs.length + added(subRows), "sub-group"),
        total(inSubs(fromAll), inSubs(intoAll), inSubs([...intoAll, ...fromAll]), "unique scene"),
      ])}
      {section("Scenes", sceneRows, [total(fromScenes.length, intoScenes.length, intoScenes.length + added(sceneRows), "scene")], subRows.length > 0)}
    </>
  );
};

// ---------- scenes to pick ----------
export interface ScenePill {
  name: string;
  gone: boolean;
}

/** One scene with a checkbox and its picture. `group`: a second column, `pills`: its sub-groups, the ones it leaves crossed out. */
export const SceneCheck: React.FC<{ id: string; scene: Scene; checked: boolean; group?: string; pills?: ScenePill[]; disabled?: boolean; onToggle: () => void; onRemove?: () => void }> = ({ id, scene, checked, group, pills, disabled, onToggle, onRemove }) => (
  <div className={`gm-scene-row${disabled ? " gm-off" : ""}`}>
    <Form.Check
      id={id}
      type="checkbox"
      label={
        <>
          <img className="gm-thumb" src={screenshot(scene.id)} alt="" loading="lazy" />
          {sceneLabel(scene)}
        </>
      }
      disabled={disabled}
      checked={checked}
      onChange={onToggle}
    />
    {group !== undefined && <div className="gm-scene-group">{group}</div>}
    {!!pills?.length && (
      <div className="gm-scene-subs">
        {pills.map((p) => (
          <span key={p.name} className={`gm-chip${p.gone ? " text-danger gm-struck" : ""}`}>
            {p.name}
          </span>
        ))}
      </div>
    )}
    {onRemove && <RemoveMark name={sceneLabel(scene)} onClick={onRemove} />}
  </div>
);

/** Long lists are drawn 100 at a time: `n` of them, and `more` under the list, which adds the next ones when it comes near. */
export function useGrowing(total: number, of: string): { n: number; more: React.ReactNode } {
  const [at, setAt] = useState({ of, n: 100 });
  const n = at.of === of ? at.n : 100;
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setAt({ of, n: n + 100 }), { root: end.current.closest(".gm-here-list, .modal-body"), rootMargin: "1000px" });
    io.observe(end.current);
    return () => io.disconnect();
  }, [n, of, total]);
  return { n, more: n < total && <div ref={end} className="gm-more" /> };
}

/** Scenes to pick from, with All on top. `off`: shown, but can't be picked. */
export const SceneList: React.FC<{ lib: Library; ids: string[]; picked: string[]; onChange: (ids: string[]) => void; off?: (id: string) => boolean; pills?: (id: string) => ScenePill[] }> = ({ lib, ids, picked, onChange, off, pills }) => {
  const free = off ? ids.filter((id) => !off(id)) : ids;
  const all = free.length > 0 && picked.length === free.length;
  const { n, more } = useGrowing(ids.length, ids[0] ?? "");
  return (
    <>
      <Form.Check id="gm-all" type="checkbox" label="All" disabled={!free.length} checked={all} onChange={() => onChange(all ? [] : free)} />
      <div className="gm-mt mt-2">
        {ids.slice(0, n).map((id) => (
          <SceneCheck
            key={id}
            id={`gm-s-${id}`}
            scene={lib.scenes[id]}
            disabled={off?.(id)}
            pills={pills?.(id)}
            checked={picked.includes(id)}
            onToggle={() => onChange(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])}
          />
        ))}
      </div>
      {more}
    </>
  );
};

/** The sub-groups a window opened for one of them can change to. */
export interface Among {
  among?: string[];
}

/** The sub-group a window is about. Without others to pick there's no dropdown. */
export const SubPick: React.FC<Among & { lib: Library; value: string; onChange: (id: string) => void; dirty?: boolean; label?: string }> = ({ lib, among, value, onChange, dirty, label = "Sub-group" }) => {
  const [first] = useState(value);
  /** picked, but unsaved changes would be lost */
  const [asked, setAsked] = useState<string | null>(null);
  const pick = (id: string) => (id === value ? undefined : dirty ? setAsked(id) : onChange(id));
  if (!among || among.length < 2) return null;
  return (
    <Form.Group>
      <Form.Label>{label}</Form.Label>
      <GroupSelect lib={lib} value={value} onChange={(id) => pick(id ?? first)} ids={among} base={first} counts />
      {asked && (
        <ConfirmModal
          text="Discard unsaved changes?"
          label="Discard"
          onConfirm={() => {
            setAsked(null);
            onChange(asked);
          }}
          onCancel={() => setAsked(null)}
        />
      )}
    </Form.Group>
  );
};
