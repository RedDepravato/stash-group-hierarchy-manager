// The message at the top of the page after something is saved (red: it failed). One at a time, gone after a while or on a click.
const SHOWN = 4000;
let el: HTMLElement | null = null;
let timer = 0;

const hide = () => {
  el?.remove();
  el = null;
};

export function toast(text: string, failed = false): void {
  hide();
  clearTimeout(timer);
  el = document.createElement("div");
  el.className = `gm-toast${failed ? " gm-toast-failed" : ""}`;
  el.setAttribute("role", failed ? "alert" : "status");
  el.textContent = text;
  el.onclick = hide;
  document.body.appendChild(el);
  timer = window.setTimeout(hide, SHOWN);
}
