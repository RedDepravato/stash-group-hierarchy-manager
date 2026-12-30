// The last square under the icons: shows the picked emoji, and opens every emoji with a search field.
import React, { useMemo, useRef, useState } from "react";
import { Button, Form, Overlay, Popover } from "react-bootstrap";
import EMOJIS from "../emojis.json";
import { useEscape } from "./shared";

export const EmojiPicker: React.FC<{ value: string | null; onPick: (emoji: string) => void }> = ({ value, onPick }) => {
  const target = useRef<HTMLButtonElement>(null);
  const [show, setShow] = useState(false);
  const [search, setSearch] = useState("");
  const close = () => {
    setShow(false);
    setSearch("");
  };
  useEscape(show, close);
  const found = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return (EMOJIS as [string, string][]).filter(([e, text]) => e === search.trim() || words.every((w) => text.startsWith(w) || text.includes(` ${w}`)));
  }, [search]);
  const pick = (e: string) => {
    onPick(e);
    close();
  };
  return (
    <>
      <Button ref={target} size="sm" className="gm-emoji" title="Emoji" variant={value ? "primary" : "secondary"} onClick={() => (show ? close() : setShow(true))}>
        {value ?? "🙂"}
      </Button>
      {/* inside the modal: it takes the focus back from anything outside */}
      <Overlay target={target.current} container={target.current?.closest(".modal") as HTMLElement | null} show={show} placement="bottom" rootClose onHide={close} transition={false}>
        <Popover id="gm-emojis" className="gm-emojis">
          <Popover.Content>
            <Form.Control
              autoFocus
              className="text-input"
              placeholder="Search"
              value={search}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (search.trim() && found.length) pick(found[0][0]);
              }}
            />
            <div className="gm-emoji-list">
              {found.map(([e, text]) => (
                <button key={e} type="button" title={text} className={e === value ? "gm-on" : ""} onClick={() => pick(e)}>
                  {e}
                </button>
              ))}
            </div>
          </Popover.Content>
        </Popover>
      </Overlay>
    </>
  );
};
