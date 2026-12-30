// Finding scenes to move: a group and its scenes to tick, and the ticked ones from every group. Used by Move scenes and Bring scenes here.
import React, { useMemo } from "react";
import { Form } from "react-bootstrap";
import type { Library } from "../../model/types";
import { leaving, sortScenes, type Pick } from "../../model/marks";
import type { PickOptions } from "../../model/pickList";
import { noScenes } from "../../model/messages";
import { sceneLabel, shortName } from "../../model/names";
import { scenesIn } from "../../actions/scenes";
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
  /** the group whose scenes are listed (a main group: its sub-groups' too) */
  from: string | null;
  /** without it there's no dropdown (Move scenes has its own, beside To) */
  onFrom?: (id: string | null) => void;
  /** which groups the dropdown lists */
  groups?: PickOptions;
  /** only the scenes in none of its sub-groups */
  loose?: boolean;
  picks: Pick[];
  onPicks: (picks: Pick[]) => void;
  /** only these of them */
  only?: string[];
  /** where the picks go, once picked: the sub-groups a scene leaves are crossed out */
  to?: string | null;
  /** the picks as they're saved, if that's not `picks` */
  narrow?: (picks: Pick[]) => Pick[];
  /** scenes that can't be ticked */
  off: (id: string) => boolean;
}> = ({ lib, from, onFrom, groups, loose, only, to = null, narrow = (p) => p, picks, onPicks, off }) => {
  const found = useMemo(() => (from ? sortScenes(lib, scenesIn(lib, from, loose)).filter((id) => !only || only.includes(id)) : []), [lib, from, loose, only]);
  const gone = leaving(lib, to, narrow(picks));
  const main = from && (lib.groups[from].parentId ?? from);
  /** the scene's sub-groups in this main group */
  const pills = (id: string) => lib.scenes[id].groupIds.filter((g) => lib.groups[g]?.parentId === main).map((g) => ({ name: shortName(lib, lib.groups[g]), gone: !!gone[id]?.includes(g) }));
  return (
    <>
      {onFrom && (
        <Form.Group>
          <Form.Label>Group</Form.Label>
          <GroupSelect lib={lib} value={from} onChange={onFrom} {...groups} counts />
        </Form.Group>
      )}
      {from && !found.length && <p className="mb-0">{noScenes(!!lib.groups[from].parentId, loose)}</p>}
      {found.length > 0 && (
        <div className="gm-here-list">
          <SceneList lib={lib} ids={found} off={off} pills={pills} picked={pickedOf(picks, from, found)} onChange={(ids) => onPicks(withPicks(picks, from, found, ids))} />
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
