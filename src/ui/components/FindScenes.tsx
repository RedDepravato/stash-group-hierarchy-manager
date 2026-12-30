// Finding scenes to move: a group and its scenes to tick, and the ticked ones from every group. Used by Move scenes and Move scenes here.
import React, { useMemo } from "react";
import { Form } from "react-bootstrap";
import type { Library } from "../../model/types";
import { sortScenes, type Pick } from "../../model/marks";
import type { PickOptions } from "../../model/pickList";
import { sceneLabel } from "../../model/names";
import { groupScenes } from "../../actions/scenes";
import { GroupSelect, SceneList } from "./shared";

/** The ticked ones of `among`, as picked from this place. */
export const pickedOf = (picks: Pick[], from: string | null, among: string[]) => among.filter((id) => picks.some((p) => p.sceneId === id && p.from === from));

/** Sets the picks from one place to exactly `ids` of `among`. */
export const withPicks = (picks: Pick[], from: string | null, among: string[], ids: string[]): Pick[] => [
  ...picks.filter((p) => p.from !== from || !among.includes(p.sceneId)),
  ...ids.map((sceneId) => ({ sceneId, from })),
];

export const FindScenes: React.FC<{
  lib: Library;
  label: string;
  /** the group whose scenes are listed (a main group: its sub-groups' too) */
  from: string | null;
  /** without it there's no dropdown */
  onFrom?: (id: string | null) => void;
  /** which groups the dropdown lists */
  groups?: PickOptions;
  /** what × in the dropdown goes back to */
  base?: string;
  picks: Pick[];
  onPicks: (picks: Pick[]) => void;
  /** scenes that can't be ticked */
  off: (id: string) => boolean;
}> = ({ lib, label, from, onFrom, groups, base, picks, onPicks, off }) => {
  const found = useMemo(() => (from ? sortScenes(lib, groupScenes(lib, from, true)) : []), [lib, from]);
  return (
    <>
      {onFrom && (
        <Form.Group>
          <Form.Label>{label}</Form.Label>
          <GroupSelect lib={lib} value={from} onChange={(id) => onFrom(id ?? base ?? null)} base={base} {...groups} counts />
        </Form.Group>
      )}
      {from && (
        <div className="gm-here-list">
          <SceneList lib={lib} ids={found} off={off} picked={pickedOf(picks, from, found)} onChange={(ids) => onPicks(withPicks(picks, from, found, ids))} />
        </div>
      )}
    </>
  );
};

/** The ticked scenes, each once. × takes one out, wherever it was ticked. */
export const ChosenScenes: React.FC<{ lib: Library; to: string; picks: Pick[]; onPicks: (picks: Pick[]) => void }> = ({ lib, to, picks, onPicks }) => {
  const chosen = sortScenes(lib, [...new Set(picks.map((p) => p.sceneId))]);
  if (!chosen.length) return null;
  return (
    <div className="gm-here-chosen">
      <h6>
        To move{to && ` into ${to}`} ({chosen.length})
      </h6>
      <div className="gm-here-pills">
        {chosen.map((id) => (
          <span key={id} className="gm-chip gm-pill">
            {sceneLabel(lib.scenes[id])}
            <button type="button" aria-label={`Remove ${sceneLabel(lib.scenes[id])}`} onClick={() => onPicks(picks.filter((p) => p.sceneId !== id))}>
              ×
            </button>
          </span>
        ))}
      </div>
    </div>
  );
};
