// An icon as a button shows it, and the Icons part of the settings window.
import React, { useEffect, useRef, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { PluginApi } from "../../shim/api";
import { isSvg } from "../../actions/picture";
import { addIcons, BUILT_IN, removeIcon, toggleIcon, type IconList, type OwnIcon } from "../../model/icons";
import { faIcon, isPlain, loadIcon, svgUrl } from "../cover";

/** An SVG in one colour is white here, as on the cover. */
const OwnImage: React.FC<{ code: string }> = ({ code }) => {
  const [plain, setPlain] = useState(false);
  const svg = isSvg(code);
  useEffect(() => {
    let live = true;
    if (svg) isPlain(code).then((p) => live && setPlain(p));
    return () => {
      live = false;
    };
  }, [code]);
  return <img className={plain ? "gm-own-icon gm-plain" : "gm-own-icon"} src={(svg ? svgUrl(code) : code) ?? undefined} alt="" />;
};

export const IconImage: React.FC<{ icon: string }> = ({ icon }) =>
  faIcon(icon) ? <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid[icon]} /> : <OwnImage code={icon} />;

const MAX_ICON = 100_000;

async function readIcon(f: File): Promise<OwnIcon> {
  if (f.size > MAX_ICON) throw new Error(`${f.name} is over 100 KB`);
  const svg = (await f.text()).trim();
  if (!isSvg(svg) || !(await loadIcon(svg))) throw new Error(`${f.name} is not an SVG image`);
  return { name: f.name.replace(/\.svg$/i, ""), svg };
}

export const IconSettings: React.FC<{ value: IconList; onChange: (change: (v: IconList) => IconList) => void }> = ({ value, onChange }) => {
  const file = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const read = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    const good: OwnIcon[] = [], bad: string[] = [];
    for (const f of files) await readIcon(f).then((i) => good.push(i), (x) => bad.push(x.message));
    setErrors(bad);
    if (good.length) onChange((v) => addIcons(v, good));
  };
  return (
    <div className="gm-setting">
      <Form.Label>
        <b>Icons</b>
      </Form.Label>
      <div className="gm-icons">
        {value.own.map((o) => (
          <span key={o.svg} className="gm-icon-own" title={o.name}>
            <IconImage icon={o.svg} />
            <button type="button" aria-label={`Delete icon ${o.name}`} onClick={() => onChange((v) => removeIcon(v, o.svg))}>
              ×
            </button>
          </span>
        ))}
        {BUILT_IN.filter((b) => faIcon(b.icon)).map((b) => {
          const on = !value.off.includes(b.icon);
          return (
            <Button key={b.icon} size="sm" variant="secondary" title={b.label} aria-label={b.label} aria-pressed={on} className={on ? "" : "gm-icon-off"} onClick={() => onChange((v) => toggleIcon(v, b.icon))}>
              <IconImage icon={b.icon} />
            </Button>
          );
        })}
      </div>
      <input ref={file} type="file" accept=".svg,image/svg+xml" multiple hidden onChange={read} />
      <Button size="sm" variant="secondary" className="mt-2" onClick={() => file.current?.click()}>
        Upload SVG
      </Button>
      {errors.map((t) => (
        <div key={t} className="text-danger small mt-1">
          {t}
        </div>
      ))}
    </div>
  );
};
