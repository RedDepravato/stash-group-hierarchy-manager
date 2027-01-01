// The last step of Move scenes and Bring scenes here: the picked scenes, with every group they're in now and the ones they leave.
import React, { useEffect, useState } from "react";
import type { Library } from "../../model/types";
import { compare, sceneLabel } from "../../model/names";
import { errorText, sceneInfo, type SceneInfo } from "../stash";
import { GmTable } from "./shared";

const length = (sec: number) => {
  const t = Math.round(sec), two = (n: number) => String(n).padStart(2, "0");
  return t >= 3600 ? `${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}` : `${Math.floor(t / 60)}:${two(t % 60)}`;
};

export const MoveConfirm: React.FC<{ lib: Library; to: string; ids: string[]; leaves: Record<string, string[]> }> = ({ lib, to, ids, leaves }) => {
  const [info, setInfo] = useState<Record<string, SceneInfo>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    sceneInfo(ids).then(setInfo, (e) => setError(errorText(e)));
  }, []);
  const groups = (id: string) =>
    lib.scenes[id].groupIds
      .map((g) => lib.groups[g])
      .filter(Boolean)
      .sort((a, b) => compare(a.name, b.name));
  return (
    <>
      <GmTable className="gm-here-confirm">
        <thead>
          <tr>
            <th>Name</th>
            <th>Length</th>
            <th>Description</th>
            <th>Current group</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => (
            <tr key={id}>
              <td>{sceneLabel(lib.scenes[id])}</td>
              <td>{info[id] && length(info[id].seconds)}</td>
              <td>
                <div className="gm-here-text">{info[id]?.description}</div>
              </td>
              <td>
                {groups(id).map((g, n) => (
                  <React.Fragment key={g.id}>
                    {n > 0 && ", "}
                    <span className={leaves[id]?.includes(g.id) ? "text-danger gm-struck" : ""}>{g.name}</span>
                  </React.Fragment>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </GmTable>
      {error && <p className="text-danger">{error}</p>}
      <p className="mb-0">
        Move {ids.length === 1 ? "this scene" : "these scenes"} into <b>{to}</b>?
      </p>
    </>
  );
};
