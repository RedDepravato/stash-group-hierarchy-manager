// The plugin's link to the running Stash UI: GraphQL through Stash's own Apollo client, and a refresh after saves.
import { liveMarks } from "../model/marks";
import { gql } from "@apollo/client";
import { PluginApi } from "../shim/api";
import { GraphqlClient, type Exec } from "../client/graphql";
import { useEffect, useState } from "react";
import type { Ctx, Settings } from "../client/types";
import { parentOf, type PageGroup } from "../actions/page";
import { drawCover } from "./cover";
import { NO_ICONS, type IconList } from "../model/icons";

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

/** The icons to choose from, read again each time something that shows them opens. */
let icons: IconList = NO_ICONS;
export async function loadIcons(): Promise<IconList> {
  const l = await client.getIcons();
  if (JSON.stringify(l) !== JSON.stringify(icons)) icons = l;
  notify();
  return icons;
}
export async function storeIcons(l: IconList): Promise<void> {
  await client.setIcons(l);
  icons = l;
  notify();
}
export function useIcons(): IconList {
  const [, redraw] = useState(0);
  useEffect(() => {
    const l = () => redraw((n) => n + 1);
    listeners.add(l);
    loadIcons().catch(() => undefined);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return icons;
}

const TOLD = "gm-log-told";
const NO_LOG = "Changes are not logged, because the change log needs python3";
let note: string | null = null;
/** What the message after a save has to say about the change log: once per browser that it doesn't work. */
export function takeNote(): string | null {
  const n = note;
  note = null;
  return n;
}
function unlogged(failed: boolean): void {
  if (failed) note = "Saved, but not logged";
  else if (!localStorage.getItem(TOLD)) {
    localStorage.setItem(TOLD, "1");
    note = NO_LOG;
  }
}

/** Stash can run under a path: this follows its base address. */
export const screenshot = (sceneId: string) => `scene/${sceneId}/screenshot`;

export function makeCtx(step?: Ctx["step"]): Ctx {
  return { client, drawCover, step, unlogged, covers: settings?.covers === true };
}

/** The pages behind the modal show the new state. */
export async function refreshStash(): Promise<void> {
  await apollo().resetStore();
}

/** Stash reads its settings again. A full refresh would break the queries of a window that is just opening. */
export async function refreshSettings(): Promise<void> {
  await apollo().refetchQueries({ include: ["Configuration"] });
}

/** Stash's filter for a main group's scenes in none of its sub-groups. */
export const looseFilter = (mainId: string, subs: string[]) => ({ groups: { value: [mainId], excludes: subs, modifier: "INCLUDES", depth: 0 } });

/** The scenes that match a filter and a search. */
export async function sceneIds(filter: Record<string, unknown>, q: string): Promise<string[]> {
  const d = await exec("query($f: SceneFilterType, $q: String) { findScenes(scene_filter: $f, filter: { q: $q, per_page: -1 }) { scenes { id } } }", { f: filter, q });
  return (d.findScenes.scenes as { id: string }[]).map((s) => s.id);
}

/** How many scenes match a scene filter (one count query, no scenes loaded). */
export async function countScenes(filter: Record<string, unknown>): Promise<number> {
  const d = await exec("query($f: SceneFilterType) { findScenes(scene_filter: $f, filter: { per_page: 0 }) { count } }", { f: filter });
  return d.findScenes.count;
}

export interface SceneInfo {
  seconds: number;
  description: string;
}

/** What the library leaves out, for a few scenes. */
export async function sceneInfo(ids: string[]): Promise<Record<string, SceneInfo>> {
  const d = await exec("query($ids: [Int!]) { findScenes(scene_ids: $ids, filter: { per_page: -1 }) { scenes { id details files { duration } } } }", { ids: ids.map(Number) });
  type S = { id: string; details: string | null; files: { duration: number }[] };
  return Object.fromEntries((d.findScenes.scenes as S[]).map((s) => [s.id, { seconds: s.files[0]?.duration ?? 0, description: s.details ?? "" }]));
}

/** How many scenes are marked for moving, without loading the library. */
export async function countMarked(): Promise<number> {
  const marks = await client.getMarks();
  const ids = [...new Set(marks.flatMap((b) => b.sceneIds))].map(Number);
  if (!ids.length) return 0;
  type S = { id: string; groups: { group: PageGroup }[] };
  const d = await exec("query($ids: [Int!]) { findScenes(scene_ids: $ids, filter: { per_page: -1 }) { scenes { id groups { group { id name containing_groups { group { id name } } } } } } }", { ids });
  const scenes: Record<string, { groupIds: string[] }> = {}, parents: Record<string, string> = {};
  for (const s of d.findScenes.scenes as S[]) {
    scenes[s.id] = { groupIds: s.groups.map((g) => g.group.id) };
    for (const { group: g } of s.groups) {
      const p = parentOf(g);
      if (p) parents[g.id] = p;
    }
  }
  return new Set(liveMarks(marks, scenes, (id) => parents[id]).flatMap((b) => b.sceneIds)).size;
}

export function errorText(e: unknown): string {
  if (e instanceof Error) return e.message.replace(/^GraphQL error: /, "");
  return String(e);
}
