// Group Hierarchy Manager settings (Group Hierarchy → Settings, and the same settings in Stash under Settings → Plugins → Group Hierarchy Manager),
// and the covers question on first page load.
import React, { useEffect, useState } from "react";
import { Alert, Button, Form, ProgressBar } from "react-bootstrap";
import type { Picture } from "../../model/types";
import { defaultPicture } from "../../actions/picture";
import { drawAllCovers, type Redraw, type SaveResult } from "../../actions/run";
import { drawCover } from "../cover";
import type { Settings } from "../../client/types";
import { applyMainGroups, coversTurnedOn } from "../../actions/settings";
import { IconSettings } from "../components/Icons";
import { type IconList } from "../../model/icons";
import { askCovers, client, currentSettings, errorText, loadIcons, loadSettings, refreshStash, storeIcons, storeSettings } from "../stash";
import { CloseButton, GmModal, NoLogQuestion, useSaver, type Saver } from "../components/GmModal";
import { coversDrawn, join } from "../../model/messages";
import { toast } from "../toast";
import { ConfirmButton } from "../components/shared";

/** The example tree: normal names, the covers the plugin would draw (a sub-group takes its main group's colour). */
const EXAMPLE: [string, string, string[]][] = [
  ["Music", "faMusic", ["Live", "Piano", "Covers"]],
  ["Travel", "faPlane", ["Beach", "Hiking"]],
];

const Cover: React.FC<{ name: string; picture: Picture; small?: boolean }> = ({ name, picture, small }) => {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    drawCover({ name, picture }).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [name]);
  return <img className={small ? "gm-ex-cover gm-ex-small" : "gm-ex-cover"} src={url || undefined} alt="" />;
};

const Example: React.FC = () => (
  <div className="gm-example">
    {EXAMPLE.map(([main, icon, subs]) => {
      const picture = { ...defaultPicture(main), icon };
      return (
        <div key={main} className="gm-ex-main">
          <div className="gm-ex-row">
            <Cover name={main} picture={picture} />
            <b>{main}</b>
          </div>
          {subs.map((s) => (
            <div key={s} className="gm-ex-row gm-ex-sub">
              <Cover name={s} picture={picture} small />
              {main}/{s}
            </div>
          ))}
        </div>
      );
    })}
  </div>
);

type Key = "covers" | "menuItem" | "onlyMainGroups";
const COVERS = "Group Hierarchy Manager handles cover images";
const ITEMS: { key: Key; label: string; text: string }[] = [
  { key: "covers", label: COVERS, text: "Draws a cover for each group, based on name, icon and colour when a group is new or changed." },
  { key: "menuItem", label: "Add Group Hierarchy to menu", text: "Add Group Hierarchy to the top menu in Stash" },
  { key: "onlyMainGroups", label: "Stash's Groups page shows only main groups", text: "If using the native Group page in Stash, this setting will add a filter to remove sub-groups. So you can only navigate to a sub-group via its main group." },
];

/** Covers is asked, but the menu item and the Groups page filter are on unless switched off. */
const initial = (s: Settings | null): Record<Key, boolean> => ({
  covers: s?.covers === true,
  menuItem: s?.menuItem !== false,
  onlyMainGroups: s?.onlyMainGroups !== false,
});

const drawn = (r: SaveResult & { value: number; skipped: number }) => coversDrawn(r.value, r.skipped);

/** The Re-draw buttons. "all" draws over the user's own covers, so it asks first when they can't be logged. */
const runRedraw = (saver: Saver, how: Redraw, done: () => void = () => undefined) =>
  saver.run((ctx) => drawAllCovers({ ...ctx, covers: true }, how), done, drawn, undefined, how === "all" && "The change log doesn't work, so your old covers can't be kept. Would you still like to continue?");

/** Stores the settings, sets or removes the Groups page default, and when covers is newly on, draws the missing covers and re-draws the plugin's own. */
function useApply(onDone: () => void) {
  const saver = useSaver();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const apply = async (v: Record<Key, boolean>, icons?: IconList) => {
    const before = currentSettings();
    setBusy(true);
    setErr(null);
    try {
      if (icons) await storeIcons(icons);
      await client.setCoversSeen(v.covers);
      await storeSettings({ ...before, ...v });
      // ticked just now: the plugin's default replaces one of the user's own
      if (await applyMainGroups(client, v.onlyMainGroups, before?.onlyMainGroups === false)) await refreshStash();
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (v.covers && before?.covers !== true) saver.run((ctx) => drawAllCovers({ ...ctx, covers: true }, "drawn"), () => onDone(), (r) => join("Settings saved", coversDrawn(r.value)));
    else {
      onDone();
      if (icons || JSON.stringify(initial(before)) !== JSON.stringify(v)) toast("Settings saved");
    }
  };
  /** the Re-draw all cover images button: at once, and the window stays open */
  const redraw = (how: Redraw) => runRedraw(saver, how);
  return { saver, busy, err, apply, redraw };
}

export const SetupModal: React.FC<{ onHide: () => void; onDone: () => void }> = ({ onHide, onDone }) => {
  const [opened] = useState(() => initial(currentSettings()));
  const [v, setV] = useState(opened);
  const [example, setExample] = useState(false);
  const { saver, busy, err, apply, redraw } = useApply(onDone);
  const [saved, setSaved] = useState<IconList | null>(null);
  const [icons, setIcons] = useState<IconList | null>(null);
  const [iconError, setIconError] = useState<string | null>(null);
  useEffect(() => {
    loadIcons().then(
      (l) => {
        setSaved(l);
        setIcons(l);
      },
      (e) => setIconError(errorText(e)),
    );
  }, []);
  const changed = JSON.stringify(icons) !== JSON.stringify(saved);
  return (
    <GmModal
      title="Group Hierarchy Manager settings"
      dirty={changed || ITEMS.some((it) => v[it.key] !== opened[it.key])}
      size="xl"
      onHide={onHide}
      saver={saver}
      busy={busy || null}
      footer={
        <>
          <CloseButton />
          <Button onClick={() => apply(v, changed && icons ? icons : undefined)}>Save</Button>
        </>
      }
    >
      {ITEMS.map((it) => (
        <div key={it.key} className="gm-setting">
          <Form.Check
            id={`gm-set-${it.key}`}
            type="checkbox"
            label={<b>{it.label}</b>}
            checked={v[it.key]}
            onChange={() => setV({ ...v, [it.key]: !v[it.key] })}
          />
          <div className="gm-setting-text">
            {it.text}
            {it.key === "covers" && !opened.covers && " Will draw all covers on save. Your own covers are kept."}
            {it.key === "covers" && (
              <>
                {" "}
                <Button variant="link" className="gm-see-example" aria-expanded={example} onClick={() => setExample(!example)}>
                  See example
                </Button>
              </>
            )}
          </div>
          {it.key === "covers" && example && (
            <div className="gm-setting-show gm-example-box">
              <Example />
            </div>
          )}
          {it.key === "covers" && opened.covers && v.covers && (
            <div className="gm-setting-show">
              <ConfirmButton
                label="Re-draw all cover images"
                confirm="Keep covers from elsewhere"
                onConfirm={() => redraw("drawn")}
                other={{ label: "Replace every cover", onConfirm: () => redraw("all") }}
              />
            </div>
          )}
        </div>
      ))}
      {v.covers && icons && <IconSettings value={icons} onChange={(change) => setIcons((l) => change(l!))} />}
      {(err || iconError) && <Alert variant="danger">{err || iconError}</Alert>}
    </GmModal>
  );
};

/** On page load, until answered: the covers question alone (the other settings are on by default).
 *  Closed with X it comes back on the next load, at most ASK_COVERS times. */
let questionMounted = false;

export const CoversQuestion: React.FC = () => {
  const [show, setShow] = useState(false);
  useEffect(() => {
    // Stash draws the top menu's utility items twice (wide and narrow screens): only one asks
    if (questionMounted) return;
    questionMounted = true;
    loadSettings().then(
      async (s) => {
        if (!askCovers(s)) return;
        setShow(true);
        await storeSettings({ ...s, coversAsked: (s.coversAsked ?? 0) + 1 });
      },
      () => undefined,
    );
  }, []);
  const hide = () => setShow(false);
  const { saver, busy, err, apply } = useApply(hide);
  if (!show) return null;
  const s = currentSettings();
  const answer = (covers: boolean) => apply({ covers, menuItem: s?.menuItem !== false, onlyMainGroups: s?.onlyMainGroups !== false });
  return (
    <GmModal
      title="Group Hierarchy Manager: draw group covers?"
      size="lg"
      onHide={hide}
      saver={saver}
      busy={busy || null}
      footer={
        <>
          <Button variant="secondary" onClick={() => answer(false)}>
            No thanks
          </Button>
          <Button onClick={() => answer(true)}>Draw covers</Button>
        </>
      }
    >
      <p>
        We recommend turning this on now. The plugin will draw a cover for each group, based on name, icon and colour. Your own covers are kept.
        Sub-groups get the same colour as their main group. The first time can take a while, but after that only new and changed groups get a new cover. You can always
        change this later with the cog on the Group Hierarchy page, or in Stash under <i>Settings → Plugins → Group Hierarchy Manager</i>.
      </p>
      <p className="gm-example-caption">Example of drawn group covers with this plugin's tree hierarchy:</p>
      <div className="gm-example-box">
        <Example />
      </div>
      {err && <Alert variant="danger">{err}</Alert>}
    </GmModal>
  );
};

/** Covers turned on in Stash's own plugin settings: asks whether to re-draw the groups there are. Stash doesn't tell
 *  a plugin about its settings, so this looks on page load and while (and right after) Stash's settings are open. */
let watching = false;

export const CoversTurnedOn: React.FC = () => {
  const [show, setShow] = useState(false);
  const saver = useSaver();
  useEffect(() => {
    if (watching) return; // the utility items are drawn twice
    watching = true;
    let busy = false;
    let was = true;
    const look = async () => {
      const here = window.location.pathname.endsWith("/settings");
      if (busy || !(here || was)) return;
      was = here;
      busy = true;
      try {
        const s = await client.getSettings();
        if (JSON.stringify(s) !== JSON.stringify(currentSettings())) await loadSettings();
        if (await coversTurnedOn(client, s)) setShow(true);
      } catch {
        // looked at again on the next round
      }
      busy = false;
    };
    look();
    const t = setInterval(look, 1500);
    return () => {
      clearInterval(t);
      watching = false;
    };
  }, []);
  if (!show) return null;
  const close = async () => {
    await client.setCoversSeen(true).catch(() => undefined);
    setShow(false);
  };
  const redraw = (how: Redraw) => runRedraw(saver, how, close);
  return (
    <GmModal
      title="Re-draw cover images?"
      size="lg"
      onHide={close}
      saver={saver}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            No
          </Button>
          <ConfirmButton
            label="Re-draw"
            variant="primary"
            confirm="Keep covers from elsewhere"
            onConfirm={() => redraw("drawn")}
            other={{ label: "Replace every cover", onConfirm: () => redraw("all") }}
          />
        </>
      }
    >
      <p>
        You turned on <b>{COVERS}</b>. New and changed groups will now get a cover, based on name, icon and colour.
      </p>
      <div className="gm-example-box mb-3">
        <Example />
      </div>
      <p className="mb-0">Would you like to re-draw the covers of all current groups in the same style?</p>
    </GmModal>
  );
};

/** Stash's own plugin settings: the same button as in the settings window. */
export const RedrawInStash: React.FC = () => {
  const saver = useSaver();
  const p = saver.progress;
  return (
    <div className="gm-stash-redraw">
      <ConfirmButton
        label="Re-draw all cover images"
        confirm="Keep covers from elsewhere"
        disabled={saver.saving}
        onConfirm={() => runRedraw(saver, "drawn")}
        other={{ label: "Replace every cover", onConfirm: () => runRedraw(saver, "all") }}
      />
      {saver.saving && <ProgressBar animated now={p?.total ? (p.done / p.total) * 100 : 0} />}
      <NoLogQuestion saver={saver} />
      {saver.error && <span className="text-danger">{saver.error}</span>}
    </div>
  );
};
