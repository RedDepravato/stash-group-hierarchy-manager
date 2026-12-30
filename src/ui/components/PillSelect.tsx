// A field with several choices: each one a pill with its own ×. Typing or a click lists the ones left to add.
import React, { useRef, useState } from "react";
import { Overlay } from "react-bootstrap";
import { useEscape } from "./shared";

export const PillSelect: React.FC<{ options: { id: string; name: string }[]; value: string[]; onChange: (ids: string[]) => void; label: string }> = ({ options, value, onChange, label }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [moved, setMoved] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const search = q.trim().toLocaleLowerCase();
  const left = options.filter((o) => !value.includes(o.id) && o.name.toLocaleLowerCase().includes(search));
  const best = search ? left.find((o) => o.name.toLocaleLowerCase() === search) ?? left[0] : undefined;
  const cur = (left.find((o) => o.id === moved) ?? best)?.id ?? null;
  const show = (o: boolean) => {
    setOpen(o);
    setMoved(null);
    if (!o) setQ("");
  };
  useEscape(open, () => show(false));
  const add = (id: string) => {
    onChange([...value, id]);
    setQ("");
    setMoved(null);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (open && cur) add(cur);
    } else if (e.key === "Backspace" && !q && value.length) {
      onChange(value.slice(0, -1));
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show(true);
      const n = left.findIndex((o) => o.id === cur);
      const next = left[e.key === "ArrowDown" ? Math.min(n + 1, left.length - 1) : Math.max(n - 1, 0)];
      if (!next) return;
      setMoved(next.id);
      document.querySelector(`.gm-pill-menu [data-id="${next.id}"]`)?.scrollIntoView({ block: "nearest" });
    }
  };
  return (
    <>
      <div
        ref={box}
        className="gm-pills text-input"
        onClick={() => {
          field.current?.focus();
          show(true);
        }}
      >
        {value.map((id) => {
          const name = options.find((o) => o.id === id)?.name ?? id;
          return (
            <span key={id} className="gm-chip gm-pill">
              {name}
              <button
                type="button"
                aria-label={`Remove ${name}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(value.filter((x) => x !== id));
                }}
              >
                ×
              </button>
            </span>
          );
        })}
        <input
          ref={field}
          aria-label={label}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setMoved(null);
            setOpen(true);
          }}
          onKeyDown={onKey}
          onBlur={() => show(false)}
        />
      </div>
      {/* the key: placed again when the pills make the field taller or shorter */}
      <Overlay key={value.length} target={box.current} show={open && left.length > 0} placement="bottom-start" transition={false} popperConfig={{ strategy: "fixed" }}>
        {({ placement: _p, arrowProps: _a, show: _s, popper: _o, ...props }: any) => (
          <div {...props} className="dropdown-menu show gm-pill-menu" style={{ ...props.style, width: box.current?.offsetWidth }} onMouseDown={(e) => e.preventDefault()}>
            {left.map((o) => (
              <button type="button" tabIndex={-1} key={o.id} data-id={o.id} className={`gm-gs-item gm-gs-sub${o.id === cur ? " gm-gs-cur" : ""}`} onClick={() => add(o.id)}>
                {o.name}
              </button>
            ))}
          </div>
        )}
      </Overlay>
    </>
  );
};
