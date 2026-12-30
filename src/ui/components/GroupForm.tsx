// Name, description and cover: a custom image, or drawn from an icon (or emoji) and a colour.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { OwnPicture, Picture } from "../../model/types";
import { drawCover, faIcon, loadIcon } from "../cover";
import { isUpload, resolve, shadeOf } from "../../actions/picture";
import { EmojiPicker } from "./EmojiPicker";
import { PluginApi } from "../../shim/api";

const ICONS = [
  "faLayerGroup", "faStar", "faHeart", "faFire", "faBolt", "faCrown", "faGem", "faMask", "faEye", "faLock", "faLink",
  "faDroplet", "faWater", "faLeaf", "faSun", "faMoon", "faMusic", "faHeadphones", "faMicrophone", "faVideo", "faCamera",
  "faFilm", "faVrCardboard", "faDumbbell", "faPersonRunning", "faStopwatch", "faHourglassHalf", "faInfinity", "faDice",
  "faGamepad", "faBaby", "faPerson", "faPersonDress", "faUsers", "faUserSecret", "faHandFist", "faFeather", "faPaw",
  "faSkull", "faGhost", "faWandMagicSparkles", "faRing", "faBullseye", "faCrosshairs", "faCoins", "faWineBottle",
  "faCannabis", "faUtensils", "faShirt", "faSocks", "faBed", "faShower", "faCar", "faPlane", "faMountain", "faTree",
  "faUmbrellaBeach", "faBiohazard",
];

/** What the cover fields edit. */
export interface CoverValue {
  /** the group's own icon and colour, a part that is null comes from `base` */
  picture: OwnPicture | null;
  /** a custom image picked just now (data URL) */
  cover?: string;
  /** the Custom cover image checkbox */
  custom: boolean;
}

export interface GroupFormValue extends CoverValue {
  name: string;
  description: string;
}

/** What a save writes for the cover: a new custom image, null = drawn again, undefined = as it is. */
export const coverEdit = (v: CoverValue, current: string | null): string | null | undefined => (v.custom ? v.cover : current ? null : undefined);
/** False while the checkbox is ticked and there is no image. */
export const coverReady = (v: CoverValue, current: string | null): boolean => !v.custom || !!v.cover || !!current;

const MAX_COVER = 10_000_000;
const ACCEPT = ".svg,.png,.jpg,.jpeg,.gif,image/svg+xml,image/png,image/jpeg,image/gif";

const dataUrl = (f: File): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

const UploadImage: React.FC<{ onImage: (url: string) => void }> = ({ onImage }) => {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const read = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > MAX_COVER) return setError("Image is over 10 MB");
    const url = await dataUrl(f);
    if (!(await loadIcon(url))) return setError("Not an image");
    setError(null);
    onImage(url);
  };
  return (
    <>
      <input ref={file} type="file" accept={ACCEPT} hidden onChange={read} />
      <Button variant="secondary" onClick={() => file.current?.click()}>
        Upload image
      </Button>
      {error && <div className="text-danger small mt-1">{error}</div>}
    </>
  );
};

const ColourInput: React.FC<{ value: string; onChange: (c: string) => void }> = ({ value, onChange }) => (
  <Form.Control type="color" aria-label="Colour" className="gm-colour" value={value} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)} />
);

type Mode = "main" | "shade" | "custom";
const MODES: [Mode, string][] = [
  ["main", "Same as the main group"],
  ["shade", "A different shade of the main group's colour"],
  ["custom", "Custom"],
];

/** The Custom cover image checkbox, and under it the image's upload or the icon and colour of a drawn cover. */
export const CoverFields: React.FC<{
  id: string;
  value: CoverValue;
  onChange: (v: CoverValue) => void;
  /** where the parts the group doesn't set come from: the main group's picture, or a main group's default */
  base: Picture;
  /** a sub-group: its colour can follow the main group's */
  sub: boolean;
  /** the other sub-groups' colours: a new shade keeps away from them */
  used?: string[];
}> = ({ id, value, onChange, base, sub, used }) => {
  const icons = useMemo(() => ICONS.filter((n) => faIcon(n)), []);
  const own = value.picture;
  const shown = resolve(own, base);
  const set = (p: Partial<OwnPicture>) => {
    const n = { icon: own?.icon ?? null, colour: own?.colour ?? null, shade: own?.shade, ...p };
    onChange({ ...value, picture: n.icon || n.colour ? n : null });
  };
  const mode: Mode = !own?.colour ? "main" : own.shade ? "shade" : "custom";
  // going back and forth between the options gives the same shade
  const shade = useRef<{ of: string; colour: string } | null>(null);
  if (mode === "shade") shade.current = { of: base.colour, colour: own!.colour! };
  const pick = (m: Mode) => {
    if (m === "main") return set({ colour: null, shade: false });
    if (m === "custom") return set({ colour: shown.colour, shade: false });
    const kept = shade.current?.of === base.colour ? shade.current.colour : null;
    set({ colour: kept ?? shadeOf(base.colour, used), shade: true });
  };
  return (
    <div className="gm-picture">
      <Form.Check
        id={`${id}-custom`}
        type="checkbox"
        label="Custom cover image"
        checked={value.custom}
        onChange={() => onChange({ ...value, custom: !value.custom })}
      />
      <div className="gm-setting-text">Upload a custom cover image instead of drawing a cover. This image won't be replaced by Group Hierarchy Manager.</div>
      {value.custom ? (
        <div className="gm-setting-show">
          <UploadImage onImage={(cover) => onChange({ ...value, cover })} />
        </div>
      ) : (
        <>
          <Form.Label className="mt-3">Icon</Form.Label>
          <div className="gm-icons">
            {icons.map((n) => (
              <Button key={n} size="sm" aria-label={n.replace(/^fa/, "")} aria-pressed={shown.icon === n} variant={shown.icon === n ? "primary" : "secondary"} onClick={() => set({ icon: n })}>
                <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid[n]} />
              </Button>
            ))}
            <EmojiPicker value={faIcon(shown.icon) || isUpload(shown.icon) ? null : shown.icon} onPick={(icon) => set({ icon })} />
          </div>
          <Form.Label className="mt-3">Colour</Form.Label>
          {sub ? (
            MODES.map(([m, label]) => (
              <Form.Check key={m} id={`${id}-colour-${m}`} name={`${id}-colour`} type="radio" label={label} checked={mode === m} onChange={() => pick(m)} />
            ))
          ) : (
            <ColourInput value={shown.colour} onChange={(colour) => set({ colour })} />
          )}
          {sub && mode === "custom" && (
            <div className="gm-setting-show">
              <ColourInput value={shown.colour} onChange={(colour) => set({ colour, shade: false })} />
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const CoverPreview: React.FC<{ name: string; picture: Picture; cover?: string | null; className?: string }> = ({ name, picture, cover, className = "gm-cover-preview" }) => {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    if (cover) setUrl(cover);
    else drawCover({ name: name || " ", picture }).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [name, picture.icon, picture.colour, cover]);
  return url ? <img className={className} src={url} alt="" /> : null;
};

export const GroupForm: React.FC<{
  value: GroupFormValue;
  onChange: (v: GroupFormValue) => void;
  onEnter?: (e: React.KeyboardEvent) => void;
  /** the name's error, shown while typing */
  nameError?: string | null;
  /** false when the plugin draws no covers: the cover fields are left out */
  picture?: boolean;
  /** the group's cover now, when the plugin didn't draw it */
  current?: string | null;
  base: Picture;
  sub: boolean;
  used?: string[];
  children?: React.ReactNode;
}> = ({ value, onChange, onEnter, nameError, picture = true, current, base, sub, used, children }) => {
  const image = value.custom ? value.cover ?? current : null;
  return (
    <div className="gm-form">
      <Form.Group>
        <Form.Label>Name</Form.Label>
        <Form.Control
          className="text-input"
          autoFocus
          value={value.name}
          isInvalid={!!nameError}
          onKeyDown={onEnter}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, name: e.target.value })}
        />
        {nameError && <Form.Control.Feedback type="invalid">{nameError}</Form.Control.Feedback>}
      </Form.Group>
      {children}
      <Form.Group>
        <Form.Label>Description</Form.Label>
        <Form.Control as="textarea" rows={2} className="text-input" value={value.description} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange({ ...value, description: e.target.value })} />
      </Form.Group>
      {picture && (
        <div className="gm-picture-wrap">
          <CoverFields id="gm-cover" value={value} onChange={(c) => onChange({ ...value, ...c })} base={base} sub={sub} used={used} />
          {(!value.custom || image) && <CoverPreview name={value.name} picture={resolve(value.picture, base)} cover={image} />}
        </div>
      )}
    </div>
  );
};
