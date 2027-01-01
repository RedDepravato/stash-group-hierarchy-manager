// Places the main groups' cards (masonry.ts). The CSS grid still decides how many columns there are and how wide.
import { useEffect, useLayoutEffect, useRef } from "react";
import { placeCards } from "./masonry";

const MS = 150;

const sizeOf = (el: HTMLElement) => [el.clientWidth, window.innerHeight, Math.round(el.getBoundingClientRect().top + window.scrollY)].join();

export function useCards() {
  const ref = useRef<HTMLDivElement>(null);
  /** the cards' columns now */
  const now = useRef(new Map<string, number>());
  /** the card whose arrow was just clicked */
  const click = useRef<string | null>(null);
  const size = useRef("");
  /** what the last placing was for: nothing moves until something changes */
  const last = useRef("");
  const ending = useRef(0);
  const ro = useRef<ResizeObserver | null>(null);
  const watched = useRef(new WeakSet<Element>());

  const place = () => {
    const el = ref.current;
    if (!el) return;
    const style = getComputedStyle(el);
    // the stylesheet isn't there yet
    if (style.display !== "grid") return;
    const columns = style.gridTemplateColumns.split(" ").length;
    const gapY = parseFloat(style.rowGap);
    // in percent, not in measured pixels: a card can't end up outside the page
    const width = `(100% - ${columns - 1} * var(--gm-gap)) / ${columns}`;
    const els = [...el.children] as HTMLElement[];
    els.forEach((c) => {
      c.style.width = `calc(${width})`;
      const head = c.firstElementChild!;
      if (!watched.current.has(head)) watched.current.add(head), ro.current?.observe(head);
    });
    const cards = els.map((c) => {
      const grow = c.querySelector<HTMLElement>(".gm-main-grow");
      return {
        id: c.dataset.id!,
        height: (c.firstElementChild as HTMLElement).getBoundingClientRect().height + c.offsetHeight - c.clientHeight,
        extra: grow?.classList.contains("gm-main-open") ? (grow.firstElementChild as HTMLElement).getBoundingClientRect().height : 0,
      };
    });
    const at = click.current ? cards.findIndex((c) => c.id === click.current) : -1;
    // the clicked card and those before it don't move
    const keep = new Map(cards.slice(0, at + 1).flatMap((c) => (now.current.has(c.id) ? [[c.id, now.current.get(c.id)!] as const] : [])));
    const under = parseFloat(getComputedStyle(el.parentElement!).paddingBottom) || 0;
    const bottom = window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - under;
    const key = JSON.stringify([el.clientWidth, columns, Math.round(bottom), cards]);
    if (key === last.current) return void (click.current = null);
    last.current = key;
    const { places, height } = placeCards(cards, columns, gapY, bottom, keep);
    if (at >= 0) {
      window.clearTimeout(ending.current);
      ending.current = window.setTimeout(() => el.classList.remove("gm-moving"), MS + 50);
    } else if (size.current !== sizeOf(el)) el.classList.remove("gm-moving");
    size.current = sizeOf(el);
    els.forEach((c, i) => {
      c.style.left = `calc(${places[i].column} * (${width} + var(--gm-gap)))`;
      c.style.transform = `translateY(${places[i].y}px)`;
      const grow = c.querySelector<HTMLElement>(".gm-main-grow");
      if (grow) grow.style.height = `${cards[i].extra}px`;
    });
    el.style.height = `${height}px`;
    now.current = new Map(cards.map((c, i) => [c.id, places[i].column]));
    click.current = null;
  };

  const latest = useRef(place);
  latest.current = place;
  useLayoutEffect(place);
  useEffect(() => {
    let width = ref.current?.clientWidth ?? 0, narrowed = 0;
    const again = () => {
      if (!ref.current) return;
      const wider = ref.current.clientWidth - width;
      // a scrollbar came, the cards got lower, and it went again: placing them once more would go on forever
      if (wider > 0 && wider <= 20 && Date.now() - narrowed < 500) return;
      if (wider < 0) narrowed = Date.now();
      width = ref.current.clientWidth;
      latest.current();
    };
    const watch = (ro.current = new ResizeObserver(again));
    if (ref.current) {
      watch.observe(ref.current);
      for (const c of ref.current.children) watch.observe(c.firstElementChild!);
    }
    // a theme can change the height of the top menu after the page is drawn
    watch.observe(document.body);
    window.addEventListener("resize", again);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", again);
      window.clearTimeout(ending.current);
    };
  }, []);
  return { ref, clicked: (id: string) => {
      click.current = id;
      // before React changes the card, so that change is animated too
      ref.current?.classList.add("gm-moving");
    },
  };
}
