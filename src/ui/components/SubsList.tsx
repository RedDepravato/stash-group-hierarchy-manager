// The arrow on a main group's card with its sub-groups. The list takes the height it needs, down first and then up.
// What still doesn't fit is behind "Show 12 remaining sub-groups", which makes the list wider.
import React, { useRef } from "react";

const EDGE = 8;

export const SubsList: React.FC<{ toggle: React.ReactNode; children: React.ReactNode[] }> = ({ toggle, children }) => {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const open = useRef(false);

  // straight on the page: it has to measure every pill before anything is drawn
  const place = (wide: boolean) => {
    const el = list.current!;
    const more = el.lastElementChild as HTMLElement;
    const pills = [...el.children].slice(0, -1) as HTMLElement[];
    const show = (n: number) => {
      pills.forEach((p, i) => (p.hidden = i >= n));
      more.hidden = n === pills.length;
      const rest = pills.length - n;
      more.textContent = `Show ${rest} remaining ${rest === 1 ? "sub-group" : "sub-groups"}`;
      return el.offsetHeight;
    };
    el.removeAttribute("style");
    const at = box.current!.getBoundingClientRect();
    // Stash's menu is at the top, or at the bottom on a phone
    const nav = document.querySelector(".top-nav")?.getBoundingClientRect();
    const low = nav && nav.top > window.innerHeight / 2;
    const top = (nav && !low ? Math.max(nav.bottom, 0) : 0) + EDGE;
    const bottom = (low ? nav.top : window.innerHeight) - EDGE;
    const page = document.documentElement.clientWidth;
    const room = bottom - top, widest = page - 2 * EDGE;
    let width = Math.min(el.offsetWidth, widest);
    el.style.width = `${width}px`;
    // the side doesn't change when it gets wider, or the list would jump away from the mouse
    const left = at.left - width >= EDGE || at.right + width > page - EDGE;
    let height = show(pills.length);
    if (height > room && wide) {
      while (height > room && width < widest) {
        width = Math.min(width + 32, widest);
        el.style.width = `${width}px`;
        height = el.offsetHeight;
      }
    } else if (height > room) {
      let fits = 1, not = pills.length;
      while (not - fits > 1) {
        const n = (fits + not) >> 1;
        if (show(n) > room) not = n;
        else fits = n;
      }
      height = show(fits);
    }
    height = Math.min(height, room);
    el.style.maxHeight = `${room}px`;
    // higher than the arrow: beside it, so the arrow isn't covered. Wider: the bottom stays, it's where the mouse is
    const up = wide || at.bottom + height > bottom;
    const y = up ? Math.max(bottom - height, top) : at.bottom;
    let x = at.right - width;
    if (up) x = left ? at.left - width : at.right;
    el.style.left = `${Math.max(EDGE, Math.min(x, page - EDGE - width)) - at.left}px`;
    el.style.top = `${y - at.top}px`;
  };

  const enter = () => {
    if (open.current) return;
    open.current = true;
    place(false);
  };
  return (
    <div
      ref={box}
      className="gm-main-more"
      onMouseEnter={enter}
      onFocus={enter}
      onMouseLeave={() => (open.current = box.current!.contains(document.activeElement))}
      onBlur={(e) => (open.current = box.current!.contains(e.relatedTarget as Node | null) || box.current!.matches(":hover"))}
    >
      {toggle}
      <div ref={list} className="gm-finder gm-main-subs">
        {children}
        <button
          type="button"
          className="gm-chip gm-chip-more"
          onClick={(e) => {
            const next = list.current!.querySelector<HTMLElement>("[hidden]");
            place(true);
            // with the keyboard: the button is gone, and the list closes without the focus
            if (e.detail === 0) next?.focus({ preventScroll: true });
          }}
        />
      </div>
    </div>
  );
};
