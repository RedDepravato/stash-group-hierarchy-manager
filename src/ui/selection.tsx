// The scenes ticked in Stash's own scene list on the plugin's page. Stash's list gives its selection to its toolbar:
// it's read from there on every draw, so it's right in every view and holds ticks on other pages too.
import React, { useEffect, useState } from "react";

interface ListSelect {
  selectedIds: Set<string>;
  onSelectNone: () => void;
}

let ids: string[] = [];
let none: () => void = () => undefined;
const listeners = new Set<() => void>();
const set = (v: string[]) => {
  if (v.join() === ids.join()) return;
  ids = v;
  listeners.forEach((l) => l());
};

export const clearTicked = () => none();

export function useTicked(): string[] {
  const [v, setV] = useState(ids);
  useEffect(() => {
    const l = () => setV(ids);
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  return v;
}

/** The toolbar's `listSelect` in what Stash's list drew. */
function findSelect(node: React.ReactNode): ListSelect | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findSelect(n);
      if (f) return f;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  const p = node.props as { listSelect?: ListSelect; children?: React.ReactNode };
  return p.listSelect?.selectedIds && typeof p.listSelect.onSelectNone === "function" ? p.listSelect : findSelect(p.children);
}

/** Drawn with Stash's list: passes its ticks on, and none when the list goes. */
export const ReadTicks: React.FC<{ list: React.ReactNode }> = ({ list }) => {
  const s = findSelect(list);
  useEffect(() => {
    if (!s) return;
    none = s.onSelectNone;
    set([...s.selectedIds]);
  });
  useEffect(() => () => set([]), []);
  return null;
};
