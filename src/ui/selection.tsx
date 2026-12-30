// The scenes ticked in Stash's own scene list on the plugin's page, and the list's search and filter. Stash's list gives its selection to its toolbar:
// it's read from there on every draw, so it's right in every view and holds ticks on other pages too.
import React, { useEffect, useState } from "react";

/** The search and filter set in the list, without the page's own group. null: neither. */
export interface Shown {
  q: string;
  filter: Record<string, unknown>;
}

interface Toolbar {
  listSelect: ListSelect;
  filter?: { searchTerm?: string; makeFilter?: () => Record<string, unknown> };
}

interface ListSelect {
  selectedIds: Set<string>;
  onSelectNone: () => void;
}

let ids: string[] = [];
let none: () => void = () => undefined;
let shown: Shown | null = null;
const listeners = new Set<() => void>();
const set = (v: string[]) => {
  if (v.join() === ids.join()) return;
  ids = v;
  listeners.forEach((l) => l());
};

const setShown = (v: Shown | null) => {
  if (JSON.stringify(v) === JSON.stringify(shown)) return;
  shown = v;
  listeners.forEach((l) => l());
};

export const clearTicked = () => none();

function useCurrent<T>(get: () => T): T {
  const [v, setV] = useState(get);
  useEffect(() => {
    const l = () => setV(get());
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  return v;
}

export const useTicked = () => useCurrent(() => ids);
export const useShown = () => useCurrent(() => shown);

/** The toolbar's props in what Stash's list drew. */
function findToolbar(node: React.ReactNode): Toolbar | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findToolbar(n);
      if (f) return f;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  const p = node.props as Partial<Toolbar> & { children?: React.ReactNode };
  return p.listSelect?.selectedIds && typeof p.listSelect.onSelectNone === "function" ? (p as Toolbar) : findToolbar(p.children);
}

function shownIn({ filter: f }: Toolbar): Shown | null {
  const { groups: _own, ...filter } = f?.makeFilter?.() ?? {};
  const q = f?.searchTerm ?? "";
  return q || Object.keys(filter).length ? { q, filter } : null;
}

/** Drawn with Stash's list: passes its ticks, search and filter on, and none when the list goes. */
export const ReadTicks: React.FC<{ list: React.ReactNode }> = ({ list }) => {
  const t = findToolbar(list);
  useEffect(() => {
    if (!t) return;
    none = t.listSelect.onSelectNone;
    set([...t.listSelect.selectedIds]);
    setShown(shownIn(t));
  });
  useEffect(
    () => () => {
      set([]);
      setShown(null);
    },
    [],
  );
  return null;
};
