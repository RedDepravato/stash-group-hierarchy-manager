// The plugin's link to the running Stash UI: GraphQL through Stash's own Apollo client, and a refresh after saves.
import { gql } from "@apollo/client";
import { PluginApi } from "../shim/api";
import { GraphqlClient, type Exec } from "../client/graphql";
import { useEffect, useState } from "react";
import type { Ctx, Settings } from "../client/types";
import { drawCover } from "./cover";

const apollo = () => PluginApi.utils.StashService.getClient();

const exec: Exec = async (query, variables) => {
  const doc = gql(query);
  if (query.trimStart().startsWith("mutation")) {
    const r = await apollo().mutate({ mutation: doc, variables, fetchPolicy: "no-cache" });
    return r.data;
  }
  const r = await apollo().query({ query: doc, variables, fetchPolicy: "no-cache" });
  return r.data;
};

export const client = new GraphqlClient(exec);

/** The plugin's settings as last read from Stash, components re-render on a change through useSettings. */
let settings: Settings | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
export const currentSettings = (): Settings | null => settings;
export async function loadSettings(): Promise<Settings> {
  settings = await client.getSettings();
  notify();
  return settings;
}
export async function storeSettings(s: Settings): Promise<void> {
  await client.saveSettings(s);
  settings = s;
  notify();
}
/** The first-load covers question: until covers is answered, at most 3 times. */
export const ASK_COVERS = 3;
export const askCovers = (s: Settings | null) => !!s && s.covers === undefined && (s.coversAsked ?? 0) < ASK_COVERS;
export function useSettings(): Settings | null {
  const [, redraw] = useState(0);
  useEffect(() => {
    const l = () => redraw((n) => n + 1);
    listeners.add(l);
    if (!settings) loadSettings().catch(() => undefined);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return settings;
}

export function makeCtx(step?: Ctx["step"]): Ctx {
  return { client, drawCover, step, covers: settings?.covers === true };
}

/** The pages behind the modal show the new state. */
export async function refreshStash(): Promise<void> {
  await apollo().resetStore();
}

/** Stash reads its settings again. A full refresh would break the queries of a window that is just opening. */
export async function refreshSettings(): Promise<void> {
  await apollo().refetchQueries({ include: ["Configuration"] });
}

/** How many scenes match a scene filter (one count query, no scenes loaded). */
export async function countScenes(filter: Record<string, unknown>): Promise<number> {
  const d = await exec("query($f: SceneFilterType) { findScenes(scene_filter: $f, filter: { per_page: 0 }) { count } }", { f: filter });
  return d.findScenes.count;
}

export function errorText(e: unknown): string {
  if (e instanceof Error) return e.message.replace(/^GraphQL error: /, "");
  return String(e);
}
