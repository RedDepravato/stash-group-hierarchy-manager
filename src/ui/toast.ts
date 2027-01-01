// The message at the top of the page after something is saved (red: it failed). One at a time, gone after a while or on a click.
import { takeNote } from "./stash";

const SHOWN = 4000, LONGER = 10_000;
let el: HTMLElement | null = null;
let timer = 0;

const hide = () => {
  el?.remove();
  el = null;
};

/** After a save: with what there is to say about the change log. */
export function toastSaved(text: string | null): void {
  const note = takeNote();
  const all = [text, note].filter(Boolean).join(". ");
  if (all) toast(all, false, note ? LONGER : SHOWN);
}

export function toast(text: string, failed = false, ms = SHOWN): void {
  hide();
  clearTimeout(timer);
  el = document.createElement("div");
  el.className = `gm-toast${failed ? " gm-toast-failed" : ""}`;
  el.setAttribute("role", failed ? "alert" : "status");
  el.textContent = text;
  el.onclick = hide;
  document.body.appendChild(el);
  timer = window.setTimeout(hide, ms);
}
