// The frame of every modal: loads the library, saves through an action with the SavingOverlay, shows errors,
// and after a save offers the groups it left empty for deletion.
import React, { useCallback, useContext, useEffect, useState } from "react";
import { Alert, Button, Form, Modal, Spinner } from "react-bootstrap";
import type { Library } from "../../model/types";
import type { Ctx } from "../../client/types";
import type { SaveResult } from "../../actions/run";
import { deleteGroups } from "../../actions/groups";
import { groupsDeleted, join } from "../../model/messages";
import { toastSaved } from "../toast";
import { ConfirmModal } from "./ConfirmModal";
import { client, errorText, makeCtx, refreshStash, takeNote } from "../stash";
import { ConfirmButton, SavingOverlay, type Progress } from "./shared";

/** Loads the library when the modal opens, unless the caller already has it (the queue reuses the last save's). */
export function useLibrary(initial?: Library | null): { lib: Library | null; error: string | null; reload: () => void; setLib: (l: Library) => void } {
  const [lib, setLib] = useState<Library | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (initial && n === 0) return;
    let live = true;
    client.loadLibrary().then(
      (l) => live && setLib(l),
      (e) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [n]);
  return { lib, error, reload: useCallback(() => setN((x) => x + 1), []), setLib };
}

export interface Saver {
  saving: boolean;
  progress: Progress | null;
  error: string | null;
  setError: (e: string | null) => void;
  emptied: { lib: Library; ids: string[]; text: string | null; then: (r?: SaveResult, deleted?: number) => void } | null;
  /** Runs a save. `done` closes the window, `say` is the message after it (from the save itself, null: none).
   *  `fail` gets the error first and returns true when it handled it. `destroys`: asks first when the change log doesn't work
   *  (a string: its own question). */
  run: <R extends SaveResult>(fn: (ctx: Ctx) => Promise<R>, done: (r: SaveResult) => void, say?: (r: R) => string | null, fail?: (e: unknown) => boolean, destroys?: boolean | string) => Promise<void>;
  /** the question that is open, drawn by NoLogQuestion */
  asking: { text: string; answer: (ok: boolean) => void } | null;
  deleteEmpty: (ids: string[]) => Promise<void>;
  keepEmpty: () => void;
}

const NOT_LOGGED = "The change log doesn't work, so there will be no record of what is deleted. Would you still like to continue?";

/** What `run` asks when the change log doesn't work. GmModal has it, a saver without a window draws it itself. */
export const NoLogQuestion: React.FC<{ saver: Saver }> = ({ saver: { asking } }) =>
  asking && <ConfirmModal text={asking.text} label="Continue" onConfirm={() => asking.answer(true)} onCancel={() => asking.answer(false)} />;

export function useSaver(): Saver {
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emptied, setEmptied] = useState<Saver["emptied"]>(null);

  const [asking, setAsking] = useState<Saver["asking"]>(null);

  const run: Saver["run"] = async (fn, done, say, fail, destroys) => {
    setSaving(true);
    setError(null);
    setProgress(null);
    if (destroys && !(await client.logWorks())) {
      setSaving(false);
      const ok = await new Promise<boolean>((res) => setAsking({ text: typeof destroys === "string" ? destroys : NOT_LOGGED, answer: res }));
      setAsking(null);
      if (!ok) return;
      setSaving(true);
    }
    try {
      const r = await fn(makeCtx((name, d, total) => setProgress({ name, done: d, total })));
      await refreshStash();
      const finish = (last: SaveResult, deleted = 0) => {
        done(last);
        const text = say?.(r);
        toastSaved(text ? join(text, groupsDeleted(deleted)) : null);
      };
      if (r.emptied.length) setEmptied({ lib: r.library, ids: r.emptied, text: say?.(r) ?? null, then: (r2, deleted) => finish(r2 ?? r, deleted) });
      else finish(r);
    } catch (e) {
      takeNote(); // about a save that failed: the error says enough
      if (!fail?.(e)) setError(errorText(e));
    } finally {
      setSaving(false);
      setProgress(null);
    }
  };

  const keepEmpty = () => {
    const t = emptied?.then;
    setEmptied(null);
    t?.();
  };

  const deleteEmpty = async (ids: string[]) => {
    if (!emptied) return;
    const then = emptied.then;
    await run(
      (ctx) => deleteGroups(ctx, ids),
      (r2) => {
        setEmptied((cur) => (cur && cur.then === then ? null : cur));
        then(r2, ids.length);
      },
      undefined,
      undefined,
      true,
    );
  };

  return { saving, progress, error, setError, emptied, asking, run, deleteEmpty, keepEmpty };
}

const EmptyGroups: React.FC<{ saver: Saver }> = ({ saver }) => {
  const e = saver.emptied!;
  const [pick, setPick] = useState<string[]>(e.ids);
  return (
    <>
      <Modal.Body>
        <h6>
          {e.text && `${e.text}. `}Delete the empty {e.ids.length === 1 ? "group" : "groups"}?
        </h6>
        {e.ids.map((id) => (
          <Form.Check
            key={id}
            id={`gm-empty-${id}`}
            type="checkbox"
            label={e.lib.groups[id]?.name ?? id}
            checked={pick.includes(id)}
            onChange={() => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id])}
          />
        ))}
        {saver.error && <Alert variant="danger">{saver.error}</Alert>}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={saver.keepEmpty} disabled={saver.saving}>
          Keep
        </Button>
        <Button variant="danger" onClick={() => saver.deleteEmpty(pick)} disabled={saver.saving || !pick.length}>
          Delete
        </Button>
      </Modal.Footer>
    </>
  );
};

// With unsaved changes, Escape, × and a click outside ask in a bubble at the footer's CloseButton.
const CloseCtx = React.createContext<{ dirty: boolean; ask: boolean; setAsk: (b: boolean) => void; onHide: () => void }>({
  dirty: false,
  ask: false,
  setAsk: () => undefined,
  onHide: () => undefined,
});

/** Cancel closes at once, the bubble it holds is for Escape, × and a click outside.
 *  `asks` (Stop in the review queue): the button itself asks too. `back`: it goes back a step instead. */
export const CloseButton: React.FC<{ label?: string; asks?: boolean; back?: () => void }> = ({ label = "Cancel", asks, back }) => {
  const c = useContext(CloseCtx);
  if (!c.dirty)
    return (
      <Button variant="secondary" onClick={back ?? c.onHide}>
        {label}
      </Button>
    );
  return (
    <ConfirmButton danger label={label} question="Discard unsaved changes?" confirm="Discard" onClick={asks ? undefined : back ?? c.onHide} onConfirm={c.onHide} show={c.ask} onShow={c.setAsk} />
  );
};

export const GmModal: React.FC<{
  title: React.ReactNode;
  onHide: () => void;
  saver: Saver;
  loading?: boolean;
  loadError?: string | null;
  footer?: React.ReactNode;
  size?: "sm" | "lg" | "xl";
  className?: string;
  /** unsaved changes: Escape, × and a click outside ask, through the footer's CloseButton */
  dirty?: boolean;
  /** Escape, × and a click outside do this instead (e.g. back from a confirm step) */
  onClose?: () => void;
  /** the full-window spinner for work that isn't this saver's (the queue closing while its saves finish) */
  busy?: Progress | true | null;
  children?: React.ReactNode;
}> = ({ title, onHide, saver, loading, loadError, footer, size = "lg", className, dirty = false, onClose, busy, children }) => {
  const [ask, setAsk] = useState(false);
  const hide = () => {
    if (saver.saving || saver.asking || busy) return;
    if (saver.emptied) saver.keepEmpty();
    else if (onClose) onClose();
    else if (dirty) setAsk(true);
    else onHide();
  };
  // a double-click on a button that makes the window smaller can end outside it: that second click doesn't close anything
  useEffect(() => {
    let inside: MouseEvent | null = null;
    const click = (e: MouseEvent) => {
      if (!(e.target instanceof Element)) return;
      if (e.target.closest(".modal-content")) inside = e;
      else if (e.target.classList.contains("modal") && inside && e.timeStamp - inside.timeStamp < 500 && Math.hypot(e.clientX - inside.clientX, e.clientY - inside.clientY) < 10) e.stopPropagation();
    };
    window.addEventListener("click", click, true);
    return () => window.removeEventListener("click", click, true);
  }, []);
  return (
    <CloseCtx.Provider value={{ dirty, ask: ask && dirty, setAsk, onHide }}>
      <Modal show onHide={hide} size={size} className={`gm-modal ${className ?? ""}`} scrollable>
        <Modal.Header closeButton={!saver.saving && !busy}>
          <Modal.Title>{title}</Modal.Title>
        </Modal.Header>
        {saver.emptied ? (
          <EmptyGroups saver={saver} />
        ) : (
          <>
            <Modal.Body>
              {loadError ? <Alert variant="danger">{loadError}</Alert> : loading ? <Spinner animation="border" /> : children}
              {saver.error && (
                <Alert variant="danger" className="mt-3 mb-0">
                  {saver.error}
                </Alert>
              )}
            </Modal.Body>
            {footer && !loading && <Modal.Footer>{footer}</Modal.Footer>}
          </>
        )}
        <NoLogQuestion saver={saver} />
        {(saver.saving || !!busy) && <SavingOverlay progress={saver.saving ? saver.progress : busy === true ? null : busy ?? null} />}
      </Modal>
    </CloseCtx.Provider>
  );
};
