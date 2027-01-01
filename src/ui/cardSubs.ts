// A main group on the plugin's page: each scene card shows its sub-groups of that main group under the title, with several
// picked only those. GroupView sets which main group, the SceneCard.Details patch reads it.
import { useEffect, useState } from "react";

let current: { main: string; subs: Map<string, string> } | null = null;
const listeners = new Set<() => void>();

/** subs: sub-group id → short name, null: cards show nothing */
export function setCardSubs(v: typeof current): void {
  current = v;
  listeners.forEach((l) => l());
}

export function useCardSubs(): typeof current {
  const [v, setV] = useState(current);
  useEffect(() => {
    const l = () => setV(current);
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  return v;
}
