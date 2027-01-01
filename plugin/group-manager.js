"use strict";
(() => {
  // src/shim/api.ts
  var PluginApi = window.PluginApi;

  // src/shim/react.ts
  var React = PluginApi.React;
  var react_default = React;
  var { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useContext, createContext, Fragment, createElement } = React;

  // src/shim/react-dom.ts
  var ReactDOM = PluginApi.ReactDOM;
  var { createPortal } = ReactDOM;

  // src/shim/bootstrap.ts
  var B = PluginApi.libraries.Bootstrap;
  var { Modal, Button, Form, Dropdown, Table, Badge, ProgressBar, Spinner, Overlay, Popover, OverlayTrigger, Tooltip, InputGroup, Row, Col, Alert, Nav } = B;

  // src/shim/fontawesome.ts
  var { FontAwesomeIcon } = PluginApi.libraries.ReactFontAwesome;

  // src/model/names.ts
  var SEP = "/";
  function shortName(lib, g) {
    const parent = g.parentId ? lib.groups[g.parentId] : null;
    if (!parent) return g.name;
    const prefix = parent.name + SEP;
    return g.name.startsWith(prefix) ? g.name.slice(prefix.length) : g.name;
  }
  function mainParent(name, parents) {
    return parents.find((p) => p.name && name.startsWith(p.name + SEP)) ?? parents[0] ?? null;
  }
  function fullName(mainName, short) {
    return mainName ? mainName + SEP + short : short;
  }
  function checkTypedName(name) {
    const n = name.trim();
    if (!n) return "Name is empty";
    if (n.includes(SEP)) return `No "${SEP}" in names`;
    return null;
  }
  var badName = (name) => name.trim() ? checkTypedName(name) : null;
  var compare = (a, b) => a.localeCompare(b, void 0, { numeric: true });
  var same = (a, b) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
  function findSibling(lib, parentId, short, exceptId) {
    for (const g of Object.values(lib.groups)) {
      if (g.id === exceptId || g.parentId !== parentId) continue;
      if (same(shortName(lib, g), short)) return g;
    }
    return null;
  }
  function nameClashes(lib, renames) {
    const finalShort = (g) => (renames[g.id] ?? shortName(lib, g)).trim();
    const out = [];
    for (const id of Object.keys(renames)) {
      const g = lib.groups[id];
      if (!g || !renames[id].trim()) continue;
      for (const o of Object.values(lib.groups)) {
        if (o.id === g.id || o.parentId !== g.parentId) continue;
        if (same(finalShort(o), renames[id])) {
          out.push({ forId: id, withId: o.id, name: renames[id].trim() });
          break;
        }
      }
    }
    return out;
  }
  function mains(lib) {
    return sortByName(Object.values(lib.groups).filter((g) => !g.parentId), lib);
  }
  function subsOf(lib, id) {
    return sortByName(Object.values(lib.groups).filter((g) => g.parentId === id), lib);
  }
  function nearby(lib, id) {
    const g = lib.groups[id];
    if (!g) return [];
    return subsOf(lib, g.parentId ?? g.id).map((s) => s.id).filter((s) => s !== id);
  }
  function sortByName(list, lib) {
    return [...list].sort((a, b) => compare(shortName(lib, a), shortName(lib, b)));
  }
  function sceneLabel(s) {
    return s.title || s.file;
  }

  // src/actions/page.ts
  var PAGE = "/group-manager";
  var LOOSE = "none";
  var parentOf = (g) => mainParent(g.name, g.containing_groups.map((c) => c.group))?.id;
  function parsePage(pathname) {
    const m = pathname.match(/^\/group-manager\/([^/]+)(?:\/([^/]*))?\/?$/);
    if (!m) return null;
    const subs = (m[2] ? decodeURIComponent(m[2]).split(",") : []).filter(Boolean);
    return { id: decodeURIComponent(m[1]), subs: [...new Set(subs)] };
  }
  var pageUrl = (id, subs = []) => !id ? PAGE : subs.length ? `${PAGE}/${encodeURIComponent(id)}/${subs.map(encodeURIComponent).join(",")}` : `${PAGE}/${encodeURIComponent(id)}`;
  function resolvePage(groups, at) {
    const by2 = new Map(groups.map((g2) => [g2.id, g2]));
    let g = by2.get(at.id);
    if (!g) return null;
    const seen = /* @__PURE__ */ new Set();
    while (g.containing_groups.length && !seen.has(g.id)) {
      seen.add(g.id);
      const up = by2.get(parentOf(g));
      if (!up) break;
      g = up;
    }
    const main = g.id;
    if (at.id === main && at.subs.join() === LOOSE && groups.some((x) => parentOf(x) === main)) return { main, subs: [], loose: true };
    const own = (id) => by2.has(id) && parentOf(by2.get(id)) === main;
    const subs = [...main === at.id ? [] : [at.id], ...at.subs].filter(own);
    return { main, subs: [...new Set(subs)] };
  }
  function pickSub(picked, id, shift) {
    if (id === null) return [];
    if (!shift || id === LOOSE || picked.includes(LOOSE)) return picked.length === 1 && picked[0] === id ? [] : [id];
    return picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
  }
  var shortName2 = (main, name) => name.startsWith(main + "/") ? name.slice(main.length + 1) : name;

  // src/model/marks.ts
  var within = (id, from, parent) => from === null || id === from || parent(id) === from;
  function liveMarks(batches, scenes, parent) {
    return batches.map((b) => ({ ...b, sceneIds: b.sceneIds.filter((id) => scenes[id] && (b.from === null || scenes[id].groupIds.some((g) => within(g, b.from, parent)))) })).filter((b) => b.sceneIds.length);
  }
  var parentsIn = (lib) => (id) => lib.groups[id]?.parentId;
  function addMarks(batches, batch, parent) {
    const again = (b) => batch.from === null || b.from !== null && within(b.from, batch.from, parent);
    return [batch, ...batches.map((b) => again(b) ? { ...b, sceneIds: b.sceneIds.filter((id) => !batch.sceneIds.includes(id)) } : b).filter((b) => b.sceneIds.length)];
  }
  function removeMarks(batches, batchId, sceneIds2) {
    return batches.map((b) => b.id === batchId ? { ...b, sceneIds: b.sceneIds.filter((id) => !sceneIds2.includes(id)) } : b).filter((b) => b.sceneIds.length);
  }
  function movedMarks(batches, picks) {
    const done = (b, id) => picks.some((p) => p.sceneId === id && (b.from === null || p.from === b.from));
    return batches.map((b) => ({ ...b, sceneIds: b.sceneIds.filter((id) => !done(b, id)) })).filter((b) => b.sceneIds.length);
  }
  function hereEdits(lib, toId, picks) {
    const parent = parentsIn(lib);
    return [...new Set(picks.map((p) => p.sceneId))].filter((id) => lib.scenes[id]).map((id) => {
      const from = picks.filter((p) => p.sceneId === id).map((p) => p.from);
      const kept = lib.scenes[id].groupIds.filter((g) => g === toId || !from.some((f) => within(g, f, parent)));
      return { id, groupIds: kept.includes(toId) ? kept : [...kept, toId] };
    });
  }
  var narrowPicks = (lib, picks, mainId, subs) => !subs.length ? picks : picks.flatMap((p) => p.from !== mainId ? [p] : subs.filter((s) => lib.scenes[p.sceneId].groupIds.includes(s)).map((from) => ({ sceneId: p.sceneId, from })));
  function leaving(lib, toId, picks) {
    return Object.fromEntries(hereEdits(lib, toId ?? "", picks).map((e) => [e.id, lib.scenes[e.id].groupIds.filter((g) => !e.groupIds.includes(g))]));
  }
  var sortScenes = (lib, ids2) => [...ids2].sort((a, b) => compare(sceneLabel(lib.scenes[a]), sceneLabel(lib.scenes[b])));

  // src/model/rules.ts
  var RuleError = class extends Error {
  };
  var ClashError = class extends RuleError {
    /** forId: the edited group that clashes (Mass-edit points at its row) */
    constructor(withId, name, forId) {
      super(`"${name}" already exists there`);
      this.withId = withId;
      this.forId = forId;
    }
  };
  function sceneCount(lib, id) {
    let n = 0;
    for (const s of Object.values(lib.scenes)) if (s.groupIds.includes(id)) n++;
    return n;
  }
  function isEmpty(lib, id) {
    const g = lib.groups[id];
    return !!g && g.subIds.length === 0 && sceneCount(lib, id) === 0;
  }
  function checkParent(lib, g, parentId) {
    if (!parentId) return;
    const p = lib.groups[parentId];
    if (!p) throw new RuleError("Target group not found");
    if (p.parentId) throw new RuleError("Sub-groups can't have sub-groups");
    if (g && p.id === g.id) throw new RuleError("A group can't be moved into itself");
    if (g && g.subIds.length) throw new RuleError("A main group with sub-groups can't be moved, as it can't become a sub-group");
  }
  function mergeError(lib, fromId, intoId) {
    if (fromId === intoId) return "Pick two different groups";
    if (lib.groups[fromId]?.subIds.length && lib.groups[intoId]?.parentId) return "Sub-groups can't have sub-groups";
    return null;
  }
  function need(lib, id) {
    const g = lib.groups[id];
    if (!g) throw new RuleError("Group not found");
    return g;
  }

  // src/model/merge.ts
  var groupsAfter = (groupIds, into) => [...new Set(groupIds.map((id) => into[id] ?? id))];
  function mergePlan(lib, fromId, intoId) {
    const target = need(lib, intoId);
    const into = { [fromId]: intoId };
    const gone = [fromId], moved = [], merged = [];
    for (const s of subsOf(lib, fromId)) {
      const twin = findSibling(lib, intoId, shortName(lib, s));
      if (twin) {
        into[s.id] = twin.id;
        gone.unshift(s.id);
        merged.push(s);
      } else moved.push(s);
    }
    const subs = target.parentId ? [] : [...subsOf(lib, intoId).filter((s) => s.id !== fromId), ...moved].map((s) => ({ id: s.id, name: shortName(lib, s) })).sort((x, y) => compare(x.name, y.name));
    const duplicates = [];
    for (const sc of Object.values(lib.scenes)) {
      const after = groupsAfter(sc.groupIds, into);
      const subIds = subs.map((s) => s.id).filter((id) => after.includes(id));
      if (subIds.length > 1) duplicates.push({ sceneId: sc.id, subIds });
    }
    return { into, gone, moved, merged, subs, duplicates };
  }
  function wasInSeveral(lib, plan, fromId, intoId, d) {
    const side = (main) => new Set(lib.scenes[d.sceneId].groupIds.filter((id) => lib.groups[id]?.parentId === main).map((id) => plan.into[id] ?? id)).size;
    return Math.max(side(fromId), side(intoId)) === d.subIds.length;
  }
  function keepNumbers(lib, edits) {
    return edits.map((e) => {
      const s = lib.scenes[e.id];
      const added = e.groupIds.filter((g) => !s.groupIds.includes(g));
      const numbers = s.groupIds.filter((g) => !e.groupIds.includes(g)).flatMap((g) => s.indexes?.[g] ?? []);
      return added.length === 1 && numbers.length === 1 ? { ...e, indexes: { [added[0]]: numbers[0] } } : e;
    });
  }
  function mergeScenes(lib, plan, fixes = {}) {
    const subIds = plan.subs.map((s) => s.id);
    for (const [id, want] of Object.entries(fixes)) {
      if (!lib.scenes[id]) throw new RuleError("Scene not found");
      if (want.some((w) => !subIds.includes(w))) throw new RuleError("Sub-group not found");
    }
    const edits = [];
    for (const sc of Object.values(lib.scenes)) {
      let ids2 = groupsAfter(sc.groupIds, plan.into);
      const want = fixes[sc.id];
      if (want) ids2 = [.../* @__PURE__ */ new Set([...ids2.filter((id) => !subIds.includes(id) || want.includes(id)), ...want])];
      if (ids2.join() !== sc.groupIds.join()) edits.push({ id: sc.id, groupIds: ids2 });
    }
    return edits;
  }

  // src/model/hash.ts
  function hash(s) {
    let a = 3735928559, b = 1103547991;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
    b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  var imageHash = (dataUrl2) => `${hash(dataUrl2.slice(dataUrl2.indexOf(",") + 1))}:${dataUrl2.length - dataUrl2.indexOf(",")}`;

  // src/actions/picture.ts
  var DEFAULT_ICON = "faLayerGroup";
  var CUSTOM_COVER = "custom";
  var isSvg = (icon) => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(icon);
  var isUpload = (icon) => isSvg(icon) || icon.startsWith("data:image/");
  var iconLabel = (icon) => isUpload(icon) ? digest(icon) : icon;
  function digest(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0;
    return `upload:${(h >>> 0).toString(36)}:${s.length}`;
  }
  function hueOf(name) {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.codePointAt(0)) % 360;
    return h;
  }
  function hex(h, s, l) {
    s /= 100;
    l /= 100;
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(c * 255).toString(16).padStart(2, "0");
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  }
  function defaultPicture(name) {
    return { icon: DEFAULT_ICON, colour: hex(hueOf(name), 55, 35) };
  }
  function hueOfHex(c) {
    const n = parseInt(c.slice(1), 16);
    const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => v / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (!d) return 0;
    const h = max === r ? (g - b) / d % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  }
  function farthest(used, seed) {
    if (!used.length) return seed;
    let best = seed, gap = -1;
    for (let k = 0; k < 360; k++) {
      const h = (seed + k) % 360;
      const d = Math.min(...used.map((u) => Math.min(Math.abs(h - u), 360 - Math.abs(h - u))));
      if (d > gap) [best, gap] = [h, d];
    }
    return best;
  }
  function freeColour(lib, name, skip = []) {
    const used = Object.values(lib.groups).filter((g) => !g.parentId && !skip.includes(g.id)).map((g) => hueOfHex(pictureOf(lib, g).colour));
    return hex(farthest(used, hueOf(name)), 55, 35);
  }
  function spreadPictures(lib) {
    const mainsAll = Object.values(lib.groups).filter((g) => !g.parentId);
    const used = mainsAll.filter((g) => g.picture?.colour).map((g) => hueOfHex(g.picture.colour));
    const out = {};
    for (const g of mainsAll.filter((x) => !x.picture?.colour).sort((a, b) => a.name.localeCompare(b.name))) {
      const h = farthest(used, hueOf(g.name));
      used.push(h);
      out[g.id] = { icon: g.picture?.icon ?? DEFAULT_ICON, colour: hex(h, 55, 35) };
    }
    return out;
  }
  function pictureOf(lib, g) {
    const parent = g.parentId ? lib.groups[g.parentId] : null;
    return resolve(g.picture, parent ? pictureOf(lib, parent) : defaultPicture(g.name));
  }
  var resolve = (own, base) => ({ icon: own?.icon ?? base.icon, colour: own?.colour ?? base.colour });
  var samePicture = (a, b) => (a?.icon ?? null) === (b?.icon ?? null) && (a?.colour ?? null) === (b?.colour ?? null) && !!a?.shade === !!b?.shade;
  var lightness = (c) => {
    const n = parseInt(c.slice(1), 16);
    const v = [n >> 16 & 255, n >> 8 & 255, n & 255];
    return (Math.max(...v) + Math.min(...v)) / 510 * 100;
  };
  var saturation = (c) => {
    const n = parseInt(c.slice(1), 16);
    const v = [n >> 16 & 255, n >> 8 & 255, n & 255].map((x) => x / 255);
    const max = Math.max(...v), min = Math.min(...v);
    return max === min ? 0 : (max - min) / (1 - Math.abs(max + min - 1)) * 100;
  };
  function shadeOf(main, used = []) {
    const taken = [main, ...used].map(lightness);
    let best = 0, gap = -1;
    for (let k = 0; k < 8; k++) {
      const l = 16 + Math.random() * 40;
      if (Math.abs(l - taken[0]) < 8) continue;
      const d = Math.min(...taken.map((t) => Math.abs(t - l)));
      if (d > gap) [best, gap] = [l, d];
    }
    if (gap < 0) best = taken[0] > 36 ? taken[0] - 14 : taken[0] + 14;
    return hex(hueOfHex(main), saturation(main), best);
  }
  function coverKey(lib, g) {
    const p = pictureOf(lib, g);
    return [shortName(lib, g), iconLabel(p.icon), p.colour].join("|");
  }

  // src/actions/run.ts
  var FILTER_SUFFIX = " \u2013 all";
  async function runAction(ctx, action, inputs, fn) {
    const step = ctx.step ?? (() => {
    });
    step("Saving", 0, 4);
    const before = await ctx.client.loadLibrary();
    const deleted = {};
    const c = ctx.client;
    const logs = await c.logWorks();
    const covers = /* @__PURE__ */ new Map();
    const getCover = async (id) => {
      if (!covers.has(id)) covers.set(id, await c.getCover(id));
      return covers.get(id);
    };
    const keepCover = async (id) => {
      const g = before.groups[id];
      if (!logs || !g?.hasCover || g.coverKey && g.coverKey !== CUSTOM_COVER && !g.coverHash) return;
      const cover = await getCover(id);
      if (cover && imageHash(cover) === g.coverHash) return;
      const snap = groupSnap(before, g);
      await c.appendLog(JSON.stringify({ ...emptyLog("replaceCover", { id }), groups: [{ id, before: { ...snap, cover }, after: snap }] }));
    };
    const rec = {
      loadLibrary: () => c.loadLibrary(),
      createGroup: (g) => c.createGroup(g),
      updateGroup: (id, g) => c.updateGroup(id, g),
      deleteGroups: async (ids2) => {
        if (logs && ids2.length) {
          const details = await c.groupDetails(ids2);
          for (const id of ids2) deleted[id] = { cover: await c.getCover(id), details: details[id] };
        }
        await c.deleteGroups(ids2);
      },
      updateScenes: (e) => c.updateScenes(e),
      deleteScene: (id) => c.deleteScene(id),
      getCover,
      sceneFiles: (id) => c.sceneFiles(id),
      groupDetails: (ids2) => c.groupDetails(ids2),
      setCover: async (id, url) => {
        await keepCover(id);
        await c.setCover(id, url);
        covers.delete(id);
      },
      saveFilter: (f) => c.saveFilter(f),
      setFilterIds: (ids2) => c.setFilterIds(ids2),
      deleteFilter: (id) => c.deleteFilter(id),
      appendLog: (l) => c.appendLog(l),
      logWorks: () => c.logWorks(),
      getSettings: () => c.getSettings(),
      saveSettings: (s) => c.saveSettings(s),
      getGroupsDefault: () => c.getGroupsDefault(),
      setGroupsDefault: (f) => c.setGroupsDefault(f),
      groupFilters: () => c.groupFilters(),
      saveGroupFilter: (f, id) => c.saveGroupFilter(f, id),
      getMainFilter: () => c.getMainFilter(),
      setMainFilter: (m) => c.setMainFilter(m),
      getIcons: () => c.getIcons(),
      setIcons: (l) => c.setIcons(l),
      getCoversSeen: () => c.getCoversSeen(),
      setCoversSeen: (s) => c.setCoversSeen(s),
      getMarks: () => c.getMarks(),
      setMarks: (b) => c.setMarks(b)
    };
    const inner = { ...ctx, client: rec };
    let value;
    let error = null;
    try {
      value = await fn(before, inner);
    } catch (e) {
      error = e;
    }
    let lib = await ctx.client.loadLibrary();
    if (sameLibrary(before, lib)) {
      if (error) throw error;
      return { emptied: [], log: emptyLog(action, inputs), library: lib, value };
    }
    if (!error) {
      try {
        step("Filters", 1, 4);
        await syncFilters(rec, lib);
        if (ctx.covers) {
          step("Covers", 2, 4);
          await drawCovers(inner, lib, touched(before, lib));
        }
      } catch (e) {
        error = e;
      }
      lib = await ctx.client.loadLibrary();
    }
    step("Change log", 3, 4);
    const log = diff(before, lib, deleted);
    log.action = action;
    log.inputs = inputs;
    if (error) log.error = error instanceof Error ? error.message : String(error);
    const logged2 = logs && await c.appendLog(JSON.stringify(log)).then(() => true, () => false);
    if (!logged2) ctx.unlogged?.(logs);
    if (error) throw error;
    const emptied = Object.keys(lib.groups).filter((id) => before.groups[id] && isEmpty(lib, id) && !isEmpty(before, id));
    step("Done", 4, 4);
    return { emptied, log, library: lib, value };
  }
  function emptyLog(action, inputs) {
    return { time: (/* @__PURE__ */ new Date()).toISOString(), action, inputs, groups: [], scenes: [], filters: [] };
  }
  function sameLibrary(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  async function syncFilters(client2, lib) {
    const users = new Set(lib.filters.filter((f) => !f.own).map((f) => f.name));
    const want = new Map(mains(lib).filter((g) => g.subIds.length && !users.has(g.name + FILTER_SUFFIX)).map((g) => [g.id, g.name + FILTER_SUFFIX]));
    const rename = [];
    const have = /* @__PURE__ */ new Set();
    const names = new Set(want.values());
    const ids2 = new Set(lib.filters.filter((f) => f.own).map((f) => f.id));
    let written = lib.filterIds;
    const write = () => client2.setFilterIds(written = [...ids2]);
    for (const f of lib.filters.filter((x) => x.own)) {
      const name = f.groupId && !have.has(f.groupId) ? want.get(f.groupId) : void 0;
      if (name && (f.name === name || !names.has(f.name))) {
        have.add(f.groupId);
        if (f.name !== name) rename.push(f);
      } else {
        await client2.deleteFilter(f.id);
        ids2.delete(f.id);
      }
    }
    for (const f of rename) await client2.saveFilter({ id: f.id, name: want.get(f.groupId), groupId: f.groupId });
    for (const [groupId, name] of want)
      if (!have.has(groupId)) {
        ids2.add(await client2.saveFilter({ name, groupId }));
        await write();
      }
    if (!written || [...ids2].sort().join() !== [...written].sort().join()) await write();
  }
  function touched(before, after) {
    const out = /* @__PURE__ */ new Set();
    for (const g of Object.values(after.groups)) {
      const b = before.groups[g.id];
      if (!b || JSON.stringify(groupSnap(before, b)) !== JSON.stringify(groupSnap(after, g))) out.add(g.id);
    }
    return out;
  }
  async function drawCovers(ctx, lib, only, progress = false, redraw, skipped2) {
    const todo = Object.values(lib.groups).filter((g) => {
      if (g.coverKey === CUSTOM_COVER && g.hasCover) return false;
      const stale = g.coverKey !== null && g.coverKey !== coverKey(lib, g);
      return redraw === "all" || redraw === "drawn" && g.coverKey !== null || stale || !g.hasCover && (!only || only.has(g.id));
    });
    let n = 0;
    let i = 0;
    for (const g of todo) {
      if (progress) ctx.step?.(`Covers ${i + 1} of ${todo.length}`, i, todo.length);
      i++;
      if (redraw !== "all" && g.hasCover && g.coverHash) {
        const now = await ctx.client.getCover(g.id);
        if (!now) continue;
        if (imageHash(now) !== g.coverHash) {
          await ctx.client.updateGroup(g.id, { coverKey: null, coverHash: null });
          continue;
        }
      }
      if (redraw === "all" && g.hasCover && (!g.coverKey || g.coverHash) && !await ctx.client.getCover(g.id)) {
        skipped2?.(g.id);
        continue;
      }
      const url = await ctx.drawCover({ name: shortName(lib, g), picture: pictureOf(lib, g) });
      await ctx.client.setCover(g.id, url);
      await ctx.client.updateGroup(g.id, { coverKey: coverKey(lib, g), coverHash: imageHash(url) });
      n++;
    }
    return n;
  }
  async function isReplaced(client2, g) {
    if (!g.hasCover || !g.coverHash) return false;
    const now = await client2.getCover(g.id);
    return !!now && imageHash(now) !== g.coverHash;
  }
  async function drawAllCovers(ctx, redraw) {
    let skipped2 = 0;
    const r = await runAction(ctx, "drawCovers", redraw ? { redraw } : null, async (lib, c) => {
      const spread = spreadPictures(lib);
      const groups = { ...lib.groups };
      for (const [id, picture] of Object.entries(spread)) {
        await c.client.updateGroup(id, { picture });
        groups[id] = { ...groups[id], picture };
      }
      return drawCovers({ ...ctx, client: c.client }, { ...lib, groups }, void 0, true, redraw, () => skipped2++);
    });
    return { ...r, skipped: skipped2 };
  }
  var ref = (lib, id) => id && lib.groups[id] ? { id, name: lib.groups[id].name } : null;
  function groupSnap(lib, g) {
    const parents = g.parents.length > 1 || g.parents.some((p) => p.description) ? { parents: g.parents.map((p) => ({ id: p.id, name: lib.groups[p.id]?.name ?? "?", description: p.description })) } : {};
    return { name: g.name, description: g.description, parent: ref(lib, g.parentId), ...parents, picture: g.picture && { ...g.picture, icon: g.picture.icon && iconLabel(g.picture.icon) } };
  }
  function sceneSnap(lib, s) {
    const st = s.studioId ? lib.studios[s.studioId] : null;
    return {
      title: s.title,
      studio: st ? { id: st.id, name: st.name } : null,
      groups: s.groupIds.map((id) => ({ id, name: lib.groups[id]?.name ?? "?", ...s.indexes?.[id] !== void 0 ? { index: s.indexes[id] } : {} }))
    };
  }
  function diff(before, after, deleted = {}) {
    const log = emptyLog("", null);
    const ids2 = /* @__PURE__ */ new Set([...Object.keys(before.groups), ...Object.keys(after.groups)]);
    for (const id of ids2) {
      const b = before.groups[id] ? groupSnap(before, before.groups[id]) : null;
      const a = after.groups[id] ? groupSnap(after, after.groups[id]) : null;
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      if (b && !a) Object.assign(b, deleted[id] ?? { cover: null });
      log.groups.push({ id, before: b, after: a });
    }
    for (const id of Object.keys(after.scenes)) {
      const sb = before.scenes[id];
      if (!sb) continue;
      const b = sceneSnap(before, sb);
      const a = sceneSnap(after, after.scenes[id]);
      if (JSON.stringify(a) !== JSON.stringify(b)) log.scenes.push({ id, before: b, after: a });
    }
    const names = /* @__PURE__ */ new Set([...before.filters.map((f) => f.name), ...after.filters.map((f) => f.name)]);
    for (const name of names) {
      const b = before.filters.find((f) => f.name === name) ?? null;
      const a = after.filters.find((f) => f.name === name) ?? null;
      if (JSON.stringify(b && { g: b.groupId }) === JSON.stringify(a && { g: a.groupId })) continue;
      log.filters.push({ name, before: b && { id: b.id, groupId: b.groupId }, after: a && a.groupId ? { groupId: a.groupId } : null });
    }
    return log;
  }

  // src/actions/groups.ts
  var typed = (name) => {
    const err = checkTypedName(name);
    if (err) throw new RuleError(err);
    return name.trim();
  };
  var logged = (x) => ({
    ...x,
    ...typeof x.cover === "string" ? { cover: "uploaded" } : {},
    ...x.picture ? { picture: { ...x.picture, icon: x.picture.icon && iconLabel(x.picture.icon) } } : {}
  });
  async function writeCover(c, id, cover) {
    if (cover !== null) {
      await c.client.setCover(id, cover);
      await c.client.updateGroup(id, { coverKey: CUSTOM_COVER, coverHash: null });
    } else await c.client.updateGroup(id, { coverKey: REDRAW, coverHash: null });
  }
  var REDRAW = "redraw";
  async function createGroup(ctx, input) {
    return runAction(ctx, "createGroup", logged(input), async (lib, c) => {
      const id = await addGroup(lib, c, input);
      if (input.cover) await writeCover(c, id, input.cover);
      return id;
    });
  }
  async function addGroup(lib, c, input) {
    const short = typed(input.name);
    checkParent(lib, null, input.parentId);
    const sib = findSibling(lib, input.parentId, short);
    if (sib) throw new ClashError(sib.id, short);
    const parentName = input.parentId ? lib.groups[input.parentId].name : null;
    return c.client.createGroup({
      name: fullName(parentName, short),
      description: input.description ?? "",
      parentId: input.parentId,
      picture: input.picture ?? null
    });
  }
  async function editGroups(ctx, edits, action = "editGroups") {
    return runAction(ctx, action, edits.map(logged), async (lib, c) => {
      const short = {};
      for (const e of edits) {
        const g = need(lib, e.id);
        short[g.id] = e.name !== void 0 ? typed(e.name) : shortName(lib, g);
      }
      const finalShort = (id) => short[id] ?? shortName(lib, lib.groups[id]);
      const renamed = Object.fromEntries(edits.filter((e) => e.name !== void 0).map((e) => [e.id, short[e.id]]));
      const clash = nameClashes(lib, renamed)[0];
      if (clash) throw new ClashError(clash.withId, clash.name, clash.forId);
      const touched2 = new Set(edits.map((e) => e.id));
      for (const e of edits) if (e.name !== void 0 && !lib.groups[e.id].parentId) for (const s of subsOf(lib, e.id)) touched2.add(s.id);
      for (const id of touched2) {
        const g = lib.groups[id];
        const e = edits.find((x) => x.id === id);
        const name = fullName(g.parentId ? finalShort(g.parentId) : null, finalShort(id));
        const write = {};
        if (name !== g.name) write.name = name;
        if (e?.description !== void 0 && e.description !== g.description) write.description = e.description;
        if (e?.picture !== void 0 && !samePicture(e.picture, g.picture)) write.picture = e.picture;
        if (Object.keys(write).length) await c.client.updateGroup(id, write);
        if (e?.cover !== void 0) await writeCover(c, id, e.cover);
      }
    });
  }
  async function moveGroup(ctx, input) {
    return runAction(ctx, "moveGroup", input, async (lib, c) => {
      const g = need(lib, input.id);
      checkParent(lib, g, input.parentId);
      if (g.parentId === input.parentId) throw new RuleError("The group is already there");
      const short = typeof input.onClash === "object" ? typed(input.onClash.rename) : shortName(lib, g);
      const sib = findSibling(lib, input.parentId, short, g.id);
      if (sib) {
        if (input.onClash !== "merge") throw new ClashError(sib.id, short);
        await mergeInto(lib, c, sib.id, g.id);
        return;
      }
      const parentName = input.parentId ? lib.groups[input.parentId].name : null;
      await c.client.updateGroup(g.id, { ...parentsAfter(g, g.parentId, input.parentId), name: fullName(parentName, short) });
    });
  }
  var linkText = (g, parentId) => g.parents.find((p) => p.id === parentId)?.description ?? "";
  var parentsAfter = (g, from, to) => ({
    parentId: to,
    parentText: linkText(g, to),
    ...to ? { others: g.parents.filter((p) => p.id !== from && p.id !== to) } : {}
  });
  async function mergeGroups(ctx, input) {
    return runAction(ctx, "mergeGroups", input, (lib, c) => mergeInto(lib, c, input.aId, input.bId, input.scenes));
  }
  async function mergeInto(lib, c, aId, bId, scenes) {
    const a = need(lib, aId);
    const b = need(lib, bId);
    const err = mergeError(lib, b.id, a.id);
    if (err) throw new RuleError(err);
    const plan = mergePlan(lib, b.id, a.id);
    const deep = plan.gone.map((id) => lib.groups[id]).find((g) => g.id !== b.id && g.subIds.length);
    if (deep) throw new RuleError(`"${deep.name}" has sub-groups of its own`);
    const edits = mergeScenes(lib, plan, scenes);
    for (const s of plan.moved) await c.client.updateGroup(s.id, { ...parentsAfter(s, b.id, a.id), parentText: linkText(s, a.id) || linkText(s, b.id), name: fullName(a.name, shortName(lib, s)) });
    for (const s of Object.values(lib.groups))
      if (s.parentId && s.parentId !== b.id && !plan.gone.includes(s.id) && s.id !== a.id && s.parents.some((p) => p.id === b.id)) {
        const text = linkText(s, a.id) || linkText(s, b.id);
        const others = s.parents.filter((p) => p.id !== s.parentId && p.id !== b.id && p.id !== a.id);
        if (s.parentId === a.id) await c.client.updateGroup(s.id, { parentId: a.id, parentText: text, others });
        else await c.client.updateGroup(s.id, { parentId: s.parentId, parentText: linkText(s, s.parentId), others: [...others, { id: a.id, description: text }] });
      }
    if (edits.length) await c.client.updateScenes(keepNumbers(lib, edits));
    await c.client.deleteGroups(plan.gone);
  }
  var TO_MAIN = "main";
  function afterDelete(lib, ids2, scenesTo) {
    const gone = new Set(ids2);
    const target = (id) => {
      const to = scenesTo === TO_MAIN ? lib.groups[id].parentId : scenesTo;
      return to && !gone.has(to) ? to : null;
    };
    return Object.values(lib.scenes).filter((s) => s.groupIds.some((id) => gone.has(id))).map((s) => ({ id: s.id, groupIds: [...new Set(s.groupIds.map((id) => gone.has(id) ? target(id) : id).filter((id) => !!id))] }));
  }
  async function deleteGroups(ctx, ids2, scenesTo) {
    return runAction(ctx, "deleteGroups", scenesTo === void 0 ? ids2 : { ids: ids2, scenesTo }, async (lib, c) => {
      const gone = new Set(ids2);
      for (const id of ids2) {
        const g = need(lib, id);
        if (scenesTo === void 0 && !isEmpty(lib, id)) throw new RuleError(`"${g.name}" isn't empty`);
        const left = subsOf(lib, id).find((s) => !gone.has(s.id));
        if (left) throw new RuleError(`"${g.name}" still has "${shortName(lib, left)}"`);
      }
      if (scenesTo && scenesTo !== TO_MAIN) {
        need(lib, scenesTo);
        if (gone.has(scenesTo)) throw new RuleError("Scenes can't go to a deleted group");
      }
      const edits = afterDelete(lib, ids2, scenesTo ?? null);
      if (edits.length) await c.client.updateScenes(edits);
      await c.client.deleteGroups([...ids2].sort((x, y) => Number(!lib.groups[x].parentId) - Number(!lib.groups[y].parentId)));
    });
  }
  function groupsInScope(lib, mainId) {
    return (mainId ? [mainId] : mains(lib).map((m) => m.id)).flatMap((id) => [id, ...subsOf(lib, id).map((g) => g.id)]);
  }

  // src/actions/scenes.ts
  var scene = (lib, id) => {
    const s = lib.scenes[id];
    if (!s) throw new RuleError("Scene not found");
    return s;
  };
  async function editScenes(ctx, edits) {
    return runAction(ctx, "editScenes", edits, async (lib, c) => {
      const writes = [];
      for (const e of edits) {
        const s = scene(lib, e.id);
        if (e.studioId && !lib.studios[e.studioId]) throw new RuleError("Studio not found");
        for (const id of e.groupIds ?? []) need(lib, id);
        const w = { id: s.id };
        if (e.title !== void 0 && e.title !== s.title) w.title = e.title;
        if (e.studioId !== void 0 && e.studioId !== s.studioId) w.studioId = e.studioId;
        if (e.groupIds && e.groupIds.join() !== s.groupIds.join()) w.groupIds = [...new Set(e.groupIds)];
        if (Object.keys(w).length > 1) writes.push(w);
      }
      if (writes.length) await c.client.updateScenes(writes);
    });
  }
  async function moveScenes(ctx, input) {
    return runAction(ctx, "moveScenes", input, async (lib, c) => {
      const picks = "picks" in input ? input.picks : input.sceneIds.map((sceneId) => ({ sceneId, from: input.fromId }));
      for (const p of picks) {
        scene(lib, p.sceneId);
        if (p.from) need(lib, p.from);
      }
      let to;
      if (input.newGroup) to = await addGroup(lib, c, input.newGroup);
      else if (input.toId) to = need(lib, input.toId).id;
      else throw new RuleError("Pick a group");
      if (picks.some((p) => p.from === to && lib.groups[to].parentId)) throw new RuleError("Pick another group");
      const writes = hereEdits(lib, to, picks);
      if (writes.length) await c.client.updateScenes(keepNumbers(lib, writes));
      return to;
    });
  }
  async function markScenes(client2, lib, from, sceneIds2) {
    await markIn(client2, lib, [{ from, sceneIds: sceneIds2 }]);
  }
  async function markIn(client2, lib, places) {
    const parent = parentsIn(lib), now = Date.now();
    const marks = places.reduce((m, p, n) => p.sceneIds.length ? addMarks(m, { id: String(now + n), ...p }, parent) : m, liveMarks(await client2.getMarks(), lib.scenes, parent));
    await client2.setMarks(marks);
  }
  async function markScene(client2, sceneId) {
    await client2.setMarks(addMarks(await client2.getMarks(), { id: String(Date.now()), from: null, sceneIds: [sceneId] }, () => null));
  }
  async function moveScenesHere(ctx, input) {
    const r = await runAction(ctx, "moveScenesHere", input, async (lib, c) => {
      need(lib, input.toId);
      for (const p of input.picks) scene(lib, p.sceneId);
      const edits = hereEdits(lib, input.toId, input.picks);
      if (edits.length) await c.client.updateScenes(keepNumbers(lib, edits));
    });
    try {
      await ctx.client.setMarks(liveMarks(movedMarks(await ctx.client.getMarks(), input.picks), r.library.scenes, parentsIn(r.library)));
    } catch {
    }
    return r;
  }
  async function deleteScene(ctx, lib, sceneId) {
    const s = scene(lib, sceneId);
    const was = { sceneId, title: s.title, file: s.file, files: await ctx.client.sceneFiles(sceneId), groups: s.groupIds.map((id) => lib.groups[id]?.name ?? id) };
    return runAction(ctx, "deleteScene", was, async (_lib, c) => {
      await c.client.deleteScene(sceneId);
    });
  }
  async function setSceneGroups(ctx, input, action = "setSceneGroups") {
    return runAction(ctx, action, input, async (lib, c) => {
      const s = scene(lib, input.sceneId);
      for (const id of input.groupIds) need(lib, id);
      if (input.studioId && !lib.studios[input.studioId]) throw new RuleError("Studio not found");
      const w = { id: s.id, groupIds: [...new Set(input.groupIds)] };
      if (input.title !== void 0 && input.title !== s.title) w.title = input.title;
      if (input.studioId !== void 0 && input.studioId !== s.studioId) w.studioId = input.studioId;
      await c.client.updateScenes([w]);
    });
  }
  function groupScenes(lib, groupId, withSubs = false) {
    const ids2 = /* @__PURE__ */ new Set([groupId, ...withSubs ? Object.values(lib.groups).filter((g) => g.parentId === groupId).map((g) => g.id) : []]);
    return Object.values(lib.scenes).filter((s) => s.groupIds.some((g) => ids2.has(g))).sort((a, b) => Number(b.id) - Number(a.id)).map((s) => s.id);
  }
  function scenesIn(lib, groupId, loose = false) {
    const inSub = (id) => lib.scenes[id].groupIds.some((g) => lib.groups[g]?.parentId === groupId);
    return loose ? groupScenes(lib, groupId).filter((id) => !inSub(id)) : groupScenes(lib, groupId, true);
  }
  function ungroupedScenes(lib, skipped2 = []) {
    const ids2 = Object.values(lib.scenes).filter((s) => s.groupIds.length === 0).sort((a, b) => Number(b.id) - Number(a.id)).map((s) => s.id);
    const later = skipped2.filter((id) => ids2.includes(id));
    return [...ids2.filter((id) => !later.includes(id)), ...later];
  }

  // src/model/messages.ts
  var amount = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  var some = (n, one, what) => n ? `${amount(n, one)} ${what}` : null;
  var scenesMarked = (n) => some(n, "scene", "marked for moving");
  var scenesMoved = (n, to) => some(n, "scene", `moved to ${to}`);
  var scenesSaved = (n) => some(n, "scene", "saved");
  var groupsSaved = (n) => some(n, "group", "saved");
  var groupsDeleted = (n) => some(n, "group", "deleted");
  var coversDrawn = (n, skipped2 = 0) => join(some(n, "cover", "drawn"), skipped2 && `${n ? skipped2 : amount(skipped2, "cover")} skipped because ${skipped2 === 1 ? "it" : "they"} couldn't be read`);
  var noGroupLeft = (n) => some(n, "scene", "will have no group");
  function groupMoved(before, after, id, into) {
    const name = shortName(before, before.groups[id]);
    if (into) return `${name} merged into ${after.groups[into].name}`;
    const parent = after.groups[id].parentId;
    const now = shortName(after, after.groups[id]);
    if (now !== name) return parent ? `${name} moved to ${after.groups[parent].name} as ${now}` : `${name} is now a main group, ${now}`;
    return parent ? `${name} moved to ${after.groups[parent].name}` : `${name} is now a main group`;
  }
  var join = (...parts) => parts.filter(Boolean).join(", ") || null;
  var noScenes = (sub, loose = false) => loose ? "No scenes without a sub-group" : `No scenes in this ${sub ? "sub-group" : "group"}`;

  // src/shim/apollo.ts
  var { gql } = PluginApi.libraries.Apollo;

  // src/model/icons.ts
  var NO_ICONS = { own: [], off: [] };
  var BUILT_IN = [
    ["faLayerGroup", "Layers"],
    ["faStar", "Star"],
    ["faHeart", "Heart"],
    ["faFire", "Fire"],
    ["faBolt", "Bolt"],
    ["faCrown", "Crown"],
    ["faGem", "Gem"],
    ["faVenus", "Female"],
    ["faMars", "Male"],
    ["faVenusMars", "Straight"],
    ["faVenusDouble", "Lesbian"],
    ["faMarsDouble", "Gay"],
    ["faTransgender", "Trans"],
    ["faRainbow", "Rainbow"],
    ["faPerson", "Man"],
    ["faPersonDress", "Woman"],
    ["faUserGroup", "Couple"],
    ["faUsers", "Group"],
    ["faUserSecret", "Stranger"],
    ["faFaceKissWinkHeart", "Kiss"],
    ["faFaceGrinTongueWink", "Tongue"],
    ["faPepperHot", "Spicy"],
    ["faEye", "Eye"],
    ["faMask", "Mask"],
    ["faHandcuffs", "Handcuffs"],
    ["faLock", "Lock"],
    ["faKey", "Key"],
    ["faLink", "Chain"],
    ["faFeather", "Feather"],
    ["faWandMagic", "Toys"],
    ["faWandMagicSparkles", "Magic"],
    ["faMasksTheater", "Roleplay"],
    ["faUserNurse", "Nurse"],
    ["faUserTie", "Boss"],
    ["faUserGraduate", "Student"],
    ["faHatCowboy", "Cowboy"],
    ["faGlasses", "Glasses"],
    ["faShoePrints", "Feet"],
    ["faSocks", "Socks"],
    ["faShirt", "Shirt"],
    ["faRing", "Ring"],
    ["faBed", "Bed"],
    ["faCouch", "Couch"],
    ["faShower", "Shower"],
    ["faBath", "Bath"],
    ["faHotTubPerson", "Hot tub"],
    ["faSpa", "Massage"],
    ["faPersonSwimming", "Pool"],
    ["faUmbrellaBeach", "Beach"],
    ["faMountain", "Mountain"],
    ["faTree", "Tree"],
    ["faSun", "Sun"],
    ["faMoon", "Moon"],
    ["faCar", "Car"],
    ["faPlane", "Plane"],
    ["faDumbbell", "Gym"],
    ["faPersonRunning", "Running"],
    ["faChampagneGlasses", "Party"],
    ["faGamepad", "Games"],
    ["faMusic", "Music"],
    ["faHeadphones", "Headphones"],
    ["faMicrophone", "Microphone"],
    ["faVideo", "Video"],
    ["faCamera", "Camera"],
    ["faImages", "Photos"],
    ["faFilm", "Film"],
    ["faVrCardboard", "VR"]
  ].map(([icon, label]) => ({ icon, label }));
  function iconChoices(list, kept = []) {
    const shown2 = [...list.own.map((o) => ({ icon: o.svg, label: o.name })), ...BUILT_IN.filter((b) => !list.off.includes(b.icon) || kept.includes(b.icon))];
    const gone = [...new Set(kept)].filter((k) => !shown2.some((s) => s.icon === k));
    return [...gone.map((icon) => ({ icon, label: "Current icon" })), ...shown2];
  }
  var addIcons = (list, more) => {
    const own = [...list.own];
    for (const m of more) if (!own.some((o) => o.svg === m.svg)) own.push(m);
    return { ...list, own };
  };
  var removeIcon = (list, svg) => ({ ...list, own: list.own.filter((o) => o.svg !== svg) });
  var toggleIcon = (list, icon) => ({ ...list, off: list.off.includes(icon) ? list.off.filter((x) => x !== icon) : [...list.off, icon] });

  // src/client/graphql.ts
  var PLUGIN_ID = "group-manager";
  var LOAD = `{
  findGroups(filter: { per_page: -1 }) { groups { id name synopsis custom_fields front_image_path containing_groups { group { id name } description } sub_groups { group { id } } } }
  findScenes(filter: { per_page: -1 }) { scenes { id title files { basename } studio { id } groups { group { id } scene_index } } }
  findStudios(filter: { per_page: -1, sort: "name" }) { studios { id name } }
  findSavedFilters(mode: SCENES) { id name find_filter { q sort } object_filter }
  configuration { ui }
}`;
  function isPluginFilter(f) {
    const g = f.object_filter?.groups, v = g?.value;
    return Object.keys(f.object_filter ?? {}).length === 1 && g?.modifier === "INCLUDES" && v?.items?.length === 1 && v.depth === -1 && !v.excluded?.length && !f.find_filter?.q;
  }
  var looksMade = (f) => f.find_filter?.sort === "studio" && f.name === f.object_filter.groups.value.items[0].label + FILTER_SUFFIX;
  function parsed(v) {
    try {
      return typeof v === "string" && v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  }
  var str = (v) => typeof v === "string" && v ? v : null;
  var GraphqlClient = class {
    constructor(exec2) {
      this.exec = exec2;
      /** scene -> group -> scene_index, so a save keeps the numbering a scene has in its groups */
      this.index = {};
      this.logged = false;
    }
    async loadLibrary() {
      const d = await this.exec(LOAD);
      const groups = {};
      for (const g of d.findGroups.groups) {
        const cf = g.custom_fields ?? {};
        const icon = str(cf.gm_icon), colour = str(cf.gm_colour);
        groups[g.id] = {
          id: g.id,
          name: g.name,
          description: g.synopsis ?? "",
          parentId: mainParent(g.name, g.containing_groups.map((c) => c.group))?.id ?? null,
          parents: g.containing_groups.map((c) => ({ id: c.group.id, description: c.description ?? "" })),
          subIds: g.sub_groups.map((s) => s.group.id),
          picture: icon || colour ? { icon, colour, ...colour && cf.gm_shade ? { shade: true } : {} } : null,
          coverKey: str(cf.gm_cover),
          coverHash: str(cf.gm_cover_hash),
          hasCover: !!g.front_image_path && !g.front_image_path.includes("default=true"),
          coverUrl: g.front_image_path
        };
      }
      const scenes = {};
      this.index = {};
      for (const s of d.findScenes.scenes) {
        scenes[s.id] = {
          id: s.id,
          title: s.title ?? "",
          file: s.files[0]?.basename ?? "",
          studioId: s.studio?.id ?? null,
          groupIds: s.groups.map((x) => x.group.id),
          ...s.files.length > 1 ? { files: s.files.length } : {}
        };
        const index = {};
        for (const x of s.groups) if (x.scene_index !== null) index[x.group.id] = x.scene_index;
        this.index[s.id] = index;
        if (Object.keys(index).length) scenes[s.id].indexes = index;
      }
      const studios = {};
      for (const s of d.findStudios.studios) studios[s.id] = { id: s.id, name: s.name };
      const filterIds = parsed(d.configuration?.ui?.groupManagerFilters) ?? void 0;
      const filters = d.findSavedFilters.filter((f) => f.name.endsWith(FILTER_SUFFIX)).map((f) => ({ id: f.id, name: f.name, groupId: f.object_filter?.groups?.value?.items?.[0]?.id ?? null, own: isPluginFilter(f) && (filterIds ? filterIds.includes(f.id) : looksMade(f)) }));
      return { groups, scenes, studios, filters, ...filterIds ? { filterIds } : {} };
    }
    fields(w) {
      const i = {};
      if (w.name !== void 0) i.name = w.name;
      if (w.description !== void 0) i.synopsis = w.description;
      if (w.parentId !== void 0) i.containing_groups = w.parentId ? [{ group_id: w.parentId, ...w.parentText ? { description: w.parentText } : {} }, ...(w.others ?? []).map((p) => ({ group_id: p.id, description: p.description }))] : [];
      const partial = {};
      const remove = [];
      if (w.picture !== void 0) {
        const own = { gm_icon: w.picture?.icon, gm_colour: w.picture?.colour, gm_shade: w.picture?.shade ? "1" : null };
        for (const [k, v] of Object.entries(own)) {
          if (v) partial[k] = v;
          else remove.push(k);
        }
      }
      for (const [k, v] of [["gm_cover", w.coverKey], ["gm_cover_hash", w.coverHash]]) {
        if (v) partial[k] = v;
        else if (v === null) remove.push(k);
      }
      if (Object.keys(partial).length || remove.length) i.custom_fields = { partial, remove };
      return i;
    }
    async createGroup(w) {
      const i = this.fields(w);
      if (i.custom_fields) i.custom_fields = i.custom_fields.partial;
      const d = await this.exec("mutation($i: GroupCreateInput!) { groupCreate(input: $i) { id } }", { i });
      return d.groupCreate.id;
    }
    async updateGroup(id, w) {
      await this.exec("mutation($i: GroupUpdateInput!) { groupUpdate(input: $i) { id } }", { i: { id, ...this.fields(w) } });
    }
    async deleteGroups(ids2) {
      if (ids2.length) await this.exec("mutation($ids: [ID!]!) { groupsDestroy(ids: $ids) }", { ids: ids2 });
    }
    async deleteScene(id) {
      await this.exec("mutation($i: SceneDestroyInput!) { sceneDestroy(input: $i) }", { i: { id, delete_file: true, delete_generated: true } });
    }
    async updateScenes(edits) {
      const input = edits.map((e) => {
        const i = { id: e.id };
        if (e.title !== void 0) i.title = e.title;
        if (e.studioId !== void 0) i.studio_id = e.studioId;
        if (e.groupIds !== void 0) i.groups = e.groupIds.map((g) => ({ group_id: g, scene_index: this.index[e.id]?.[g] ?? e.indexes?.[g] ?? null }));
        return i;
      });
      for (let k = 0; k < input.length; k += 50) {
        await this.exec("mutation($i: [SceneUpdateInput!]!) { scenesUpdate(input: $i) { id } }", { i: input.slice(k, k + 50) });
      }
    }
    async sceneFiles(id) {
      const d = await this.exec("query($id: ID!) { findScene(id: $id) { files { path } } }", { id });
      return (d.findScene?.files ?? []).map((f) => f.path);
    }
    async groupDetails(ids2) {
      const d = await this.exec(
        "query($ids: [ID!]) { findGroups(ids: $ids, filter: { per_page: -1 }) { groups { id aliases duration date rating100 director urls studio { id name } tags { id name } custom_fields back_image_path } } }",
        { ids: ids2 }
      );
      const out = {};
      for (const { id, back_image_path, ...rest } of d.findGroups.groups) out[id] = { ...rest, back_image: await this.image(back_image_path) };
      return out;
    }
    async getCover(id) {
      const d = await this.exec("query($id: ID!) { findGroup(id: $id) { front_image_path } }", { id });
      return this.image(d.findGroup?.front_image_path ?? null);
    }
    async image(url) {
      if (!url || url.includes("default=true")) return null;
      const r = await fetch(url, { credentials: "same-origin" }).catch(() => null);
      if (!r?.ok) return null;
      const blob = await r.blob();
      if (!blob.type.startsWith("image/")) return null;
      return new Promise((res) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result));
        fr.onerror = () => res(null);
        fr.readAsDataURL(blob);
      });
    }
    async setCover(id, dataUrl2) {
      await this.exec("mutation($i: GroupUpdateInput!) { groupUpdate(input: $i) { id } }", { i: { id, front_image: dataUrl2 } });
    }
    async saveFilter(f) {
      const i = {
        ...f.id ? { id: f.id } : {},
        mode: "SCENES",
        name: f.name,
        find_filter: { q: "", sort: "studio", direction: "ASC", per_page: 40 },
        object_filter: { groups: { modifier: "INCLUDES", value: { depth: -1, excluded: [], items: [{ id: f.groupId, label: f.name.slice(0, -FILTER_SUFFIX.length) }] } } },
        ui_options: { display_mode: 0, zoom_index: 1 }
      };
      const d = await this.exec("mutation($i: SaveFilterInput!) { saveFilter(input: $i) { id } }", { i });
      return d.saveFilter.id;
    }
    async setFilterIds(ids2) {
      await this.exec('mutation($v: Any) { configureUISetting(key: "groupManagerFilters", value: $v) }', { v: JSON.stringify(ids2) });
    }
    async deleteFilter(id) {
      await this.exec("mutation($i: DestroyFilterInput!) { destroySavedFilter(input: $i) }", { i: { id } });
    }
    async getSettings() {
      const d = await this.exec(`{ configuration { plugins(include: ["${PLUGIN_ID}"]) } }`);
      const raw = d.configuration?.plugins?.[PLUGIN_ID] ?? {};
      const out = {};
      for (const k of ["covers", "onlyMainGroups", "menuItem"]) if (typeof raw[k] === "boolean") out[k] = raw[k];
      if (typeof raw.coversAsked === "number") out.coversAsked = raw.coversAsked;
      return out;
    }
    async saveSettings(s) {
      await this.exec("mutation($p: ID!, $i: Map!) { configurePlugin(plugin_id: $p, input: $i) }", { p: PLUGIN_ID, i: s });
    }
    async getGroupsDefault() {
      const d = await this.exec("{ configuration { ui } }");
      return d.configuration?.ui?.defaultFilters?.groups ?? null;
    }
    async setGroupsDefault(f) {
      await this.exec('mutation($v: Any) { configureUISetting(key: "defaultFilters.groups", value: $v) }', { v: f });
    }
    // a UI setting, not a plugin setting: Stash's settings page writes back its own copy of the plugin's settings
    async getCoversSeen() {
      const d = await this.exec("{ configuration { ui } }");
      return d.configuration?.ui?.groupManagerCovers === true;
    }
    async setCoversSeen(seen) {
      await this.exec('mutation($v: Any) { configureUISetting(key: "groupManagerCovers", value: $v) }', { v: seen });
    }
    async getMarks() {
      const d = await this.exec("{ configuration { ui } }");
      return parsed(d.configuration?.ui?.groupManagerMarks) ?? [];
    }
    async setMarks(batches) {
      await this.exec('mutation($v: Any) { configureUISetting(key: "groupManagerMarks", value: $v) }', { v: JSON.stringify(batches) });
    }
    async groupFilters() {
      const d = await this.exec("{ findSavedFilters(mode: GROUPS) { id name find_filter { q sort } object_filter } }");
      return d.findSavedFilters;
    }
    async saveGroupFilter(f, id) {
      const d = await this.exec("mutation($i: SaveFilterInput!) { saveFilter(input: $i) { id } }", { i: { ...id ? { id } : {}, ...f } });
      return d.saveFilter.id;
    }
    async getMainFilter() {
      const d = await this.exec("{ configuration { ui } }");
      return parsed(d.configuration?.ui?.groupManagerMainFilter);
    }
    async setMainFilter(m) {
      await this.exec('mutation($v: Any) { configureUISetting(key: "groupManagerMainFilter", value: $v) }', { v: JSON.stringify(m) });
    }
    async getIcons() {
      const d = await this.exec("{ configuration { ui } }");
      return { ...NO_ICONS, ...parsed(d.configuration?.ui?.groupManagerIcons) };
    }
    async setIcons(l) {
      await this.exec('mutation($v: Any) { configureUISetting(key: "groupManagerIcons", value: $v) }', { v: JSON.stringify(l) });
    }
    async logWorks() {
      if (this.logged) return true;
      try {
        await this.exec("mutation($p: ID!, $a: Map) { runPluginOperation(plugin_id: $p, args: $a) }", { p: PLUGIN_ID, a: { check: true } });
        this.logged = true;
      } catch {
      }
      return this.logged;
    }
    async appendLog(line) {
      await this.exec("mutation($p: ID!, $a: Map) { runPluginOperation(plugin_id: $p, args: $a) }", { p: PLUGIN_ID, a: { line } });
    }
  };

  // src/ui/cover.ts
  function loadIcon(code) {
    const url = isSvg(code) ? svgUrl(code) : code;
    return url ? img(url) : Promise.resolve(null);
  }
  function svgUrl(code) {
    const doc = new DOMParser().parseFromString(code, "image/svg+xml");
    const svg = doc.documentElement;
    if (svg.nodeName.toLowerCase() !== "svg" || doc.getElementsByTagName("parsererror").length) return null;
    if (!svg.getAttribute("xmlns")) svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const vb = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
    const size = (k, n) => (/%/.test(svg.getAttribute(k) ?? "") ? 0 : parseFloat(svg.getAttribute(k) ?? "")) || vb[n] || 512;
    const w = size("width", 2), h = size("height", 3);
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  }
  var plain = /* @__PURE__ */ new Map();
  function isPlain(code) {
    let p = plain.get(code);
    if (!p) plain.set(code, p = loadIcon(code).then((i) => !!i && oneColour(i)).catch(() => false));
    return p;
  }
  function oneColour(image) {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const ctx = c.getContext("2d");
    const s = 96 / Math.max(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, 0, 0, image.naturalWidth * s, image.naturalHeight * s);
    const d = ctx.getImageData(0, 0, 96, 96).data;
    let first = -1;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      if (first < 0) first = i;
      else if ([0, 1, 2].some((k) => Math.abs(d[i + k] - d[first + k]) > 24)) return false;
    }
    return first >= 0;
  }
  function img(url) {
    return new Promise((res) => {
      const img2 = new Image();
      img2.onload = () => res(img2.naturalWidth && img2.naturalHeight ? img2 : null);
      img2.onerror = () => res(null);
      img2.src = url;
    });
  }
  function faIcon(name) {
    const def = PluginApi.libraries.FontAwesomeSolid[name];
    return def?.icon ?? null;
  }
  function shade(hex2, f) {
    const n = parseInt(hex2.slice(1), 16);
    const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return `rgb(${c.join(",")})`;
  }
  function lines(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return [text];
    const w = text.split(" ");
    let best = [text], diff2 = Infinity;
    for (let i = 1; i < w.length; i++) {
      const a = w.slice(0, i).join(" "), b = w.slice(i).join(" ");
      const d = Math.abs(a.length - b.length);
      if (d < diff2) [best, diff2] = [[a, b], d];
    }
    return best;
  }
  async function drawCanvas(canvas, name, p) {
    const svg = isUpload(p.icon) ? await loadIcon(p.icon) : null;
    const W = 1280, H = 720;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, shade(p.colour, 0.1));
    bg.addColorStop(1, shade(p.colour, -0.75));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(350, 360, 0, 350, 360, 330);
    glow.addColorStop(0, shade(p.colour, 0.45));
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    const BOX = 450;
    const icon = faIcon(p.icon);
    ctx.fillStyle = "#fff";
    if (svg) {
      const s = BOX / Math.max(svg.naturalWidth, svg.naturalHeight);
      const w = svg.naturalWidth * s, h = svg.naturalHeight * s;
      if (isSvg(p.icon) && await isPlain(p.icon)) {
        const white = document.createElement("canvas");
        white.width = white.height = BOX;
        const wc = white.getContext("2d");
        wc.drawImage(svg, (BOX - w) / 2, (BOX - h) / 2, w, h);
        wc.globalCompositeOperation = "source-in";
        wc.fillStyle = "#fff";
        wc.fillRect(0, 0, BOX, BOX);
        ctx.drawImage(white, 350 - BOX / 2, 360 - BOX / 2);
      } else ctx.drawImage(svg, 350 - w / 2, 360 - h / 2, w, h);
    } else if (isUpload(p.icon)) {
    } else if (icon) {
      const [w, h, , , path] = icon;
      const s = BOX / Math.max(w, h);
      ctx.save();
      ctx.translate(350 - w * s / 2, 360 - h * s / 2);
      ctx.scale(s, s);
      for (const d of Array.isArray(path) ? path : [path]) ctx.fill(new Path2D(d));
      ctx.restore();
    } else {
      ctx.font = "300px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.icon, 350, 380);
    }
    const font = getComputedStyle(document.body).fontFamily || "sans-serif";
    let size = 120;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    let ls = [];
    for (; size > 40; size -= 4) {
      ctx.font = `900 ${size}px ${font}`;
      ls = lines(ctx, name, 560);
      if (ls.every((l) => ctx.measureText(l).width <= 560)) break;
    }
    const lh = size * 1.05;
    const top = 360 - (ls.length * lh + 40) / 2 + size * 0.82;
    ls.forEach((l, i) => ctx.fillText(l, 656, top + i * lh));
    ctx.fillStyle = shade(p.colour, 0.55);
    ctx.fillRect(660, top + (ls.length - 1) * lh + 34, 110, 7);
  }
  var drawCover = async ({ name, picture }) => {
    const c = document.createElement("canvas");
    await drawCanvas(c, name, picture);
    return c.toDataURL("image/jpeg", 0.88);
  };

  // src/ui/stash.ts
  var apollo = () => PluginApi.utils.StashService.getClient();
  var exec = async (query, variables) => {
    const doc = gql(query);
    if (query.trimStart().startsWith("mutation")) {
      const r2 = await apollo().mutate({ mutation: doc, variables, fetchPolicy: "no-cache" });
      return r2.data;
    }
    const r = await apollo().query({ query: doc, variables, fetchPolicy: "no-cache" });
    return r.data;
  };
  var client = new GraphqlClient(exec);
  var settings = null;
  var listeners = /* @__PURE__ */ new Set();
  var notify = () => listeners.forEach((l) => l());
  var currentSettings = () => settings;
  async function loadSettings() {
    settings = await client.getSettings();
    notify();
    return settings;
  }
  async function storeSettings(s) {
    await client.saveSettings(s);
    settings = s;
    notify();
  }
  var ASK_COVERS = 3;
  var askCovers = (s) => !!s && s.covers === void 0 && (s.coversAsked ?? 0) < ASK_COVERS;
  function useSettings() {
    const [, redraw] = useState(0);
    useEffect(() => {
      const l = () => redraw((n) => n + 1);
      listeners.add(l);
      if (!settings) loadSettings().catch(() => void 0);
      return () => {
        listeners.delete(l);
      };
    }, []);
    return settings;
  }
  var icons = NO_ICONS;
  async function loadIcons() {
    const l = await client.getIcons();
    if (JSON.stringify(l) !== JSON.stringify(icons)) icons = l;
    notify();
    return icons;
  }
  async function storeIcons(l) {
    await client.setIcons(l);
    icons = l;
    notify();
  }
  function useIcons() {
    const [, redraw] = useState(0);
    useEffect(() => {
      const l = () => redraw((n) => n + 1);
      listeners.add(l);
      loadIcons().catch(() => void 0);
      return () => {
        listeners.delete(l);
      };
    }, []);
    return icons;
  }
  var TOLD = "gm-log-told";
  var NO_LOG = "Changes are not logged, because the change log needs python3";
  var note = null;
  function takeNote() {
    const n = note;
    note = null;
    return n;
  }
  function unlogged(failed) {
    if (failed) note = "Saved, but not logged";
    else if (!localStorage.getItem(TOLD)) {
      localStorage.setItem(TOLD, "1");
      note = NO_LOG;
    }
  }
  var screenshot = (sceneId) => `scene/${sceneId}/screenshot`;
  function makeCtx(step) {
    return { client, drawCover, step, unlogged, covers: settings?.covers === true };
  }
  async function refreshStash() {
    await apollo().resetStore();
  }
  async function refreshSettings() {
    await apollo().refetchQueries({ include: ["Configuration"] });
  }
  var looseFilter = (mainId, subs) => ({ groups: { value: [mainId], excludes: subs, modifier: "INCLUDES", depth: 0 } });
  async function sceneIds(filter, q) {
    const d = await exec("query($f: SceneFilterType, $q: String) { findScenes(scene_filter: $f, filter: { q: $q, per_page: -1 }) { scenes { id } } }", { f: filter, q });
    return d.findScenes.scenes.map((s) => s.id);
  }
  async function countScenes(filter) {
    const d = await exec("query($f: SceneFilterType) { findScenes(scene_filter: $f, filter: { per_page: 0 }) { count } }", { f: filter });
    return d.findScenes.count;
  }
  async function sceneInfo(ids2) {
    const d = await exec("query($ids: [Int!]) { findScenes(scene_ids: $ids, filter: { per_page: -1 }) { scenes { id details files { duration } } } }", { ids: ids2.map(Number) });
    return Object.fromEntries(d.findScenes.scenes.map((s) => [s.id, { seconds: s.files[0]?.duration ?? 0, description: s.details ?? "" }]));
  }
  async function countMarked() {
    const marks = await client.getMarks();
    const ids2 = [...new Set(marks.flatMap((b) => b.sceneIds))].map(Number);
    if (!ids2.length) return 0;
    const d = await exec("query($ids: [Int!]) { findScenes(scene_ids: $ids, filter: { per_page: -1 }) { scenes { id groups { group { id name containing_groups { group { id name } } } } } } }", { ids: ids2 });
    const scenes = {}, parents = {};
    for (const s of d.findScenes.scenes) {
      scenes[s.id] = { groupIds: s.groups.map((g) => g.group.id) };
      for (const { group: g } of s.groups) {
        const p = parentOf(g);
        if (p) parents[g.id] = p;
      }
    }
    return new Set(liveMarks(marks, scenes, (id) => parents[id]).flatMap((b) => b.sceneIds)).size;
  }
  function errorText(e) {
    if (e instanceof Error) return e.message.replace(/^GraphQL error: /, "");
    return String(e);
  }

  // src/ui/toast.ts
  var SHOWN = 4e3;
  var LONGER = 1e4;
  var el = null;
  var timer = 0;
  var hide = () => {
    el?.remove();
    el = null;
  };
  function toastSaved(text) {
    const note2 = takeNote();
    const all = [text, note2].filter(Boolean).join(". ");
    if (all) toast(all, false, note2 ? LONGER : SHOWN);
  }
  function toast(text, failed = false, ms = SHOWN) {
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

  // src/ui/components/ConfirmModal.tsx
  var ConfirmModal = ({ text, label, onConfirm, onCancel }) => {
    const run = useRef(onConfirm);
    run.current = onConfirm;
    useEffect(() => {
      const h = (e) => {
        if (e.key !== "Enter") return;
        const own = e.target instanceof Element && e.target.closest(".gm-confirm-modal button");
        if (own && !e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) run.current();
      };
      window.addEventListener("keydown", h, true);
      return () => window.removeEventListener("keydown", h, true);
    }, []);
    return /* @__PURE__ */ react_default.createElement(Modal, { show: true, onHide: onCancel, centered: true, className: "gm-modal gm-confirm-modal", backdropClassName: "gm-confirm-backdrop" }, /* @__PURE__ */ react_default.createElement(Modal.Body, null, text), /* @__PURE__ */ react_default.createElement(Modal.Footer, null, /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: onCancel }, "Cancel"), /* @__PURE__ */ react_default.createElement(Button, { variant: "danger", onClick: onConfirm, autoFocus: true }, label)));
  };

  // src/model/pickList.ts
  var topKey = (id) => "first-" + id;
  var low = (s) => s.trim().toLocaleLowerCase();
  function pickList(lib, search, o = {}) {
    const q = low(search);
    const listed = (g) => !o.exclude?.includes(g.id) && (!o.ids || o.ids.includes(g.id));
    const ok = (g) => listed(g) && (o.off?.(g.id) ?? null) === null;
    const hit = (g) => g.name.toLocaleLowerCase().includes(q);
    const top = (o.first ?? []).map((id) => lib.groups[id]).filter((g) => g && ok(g) && hit(g));
    const families = [];
    for (const main of mains(lib)) {
      const subs = o.only ? [] : subsOf(lib, main.id).filter((x) => listed(x) && !top.includes(x) && (hit(x) || hit(main)));
      if (listed(main) && hit(main) || subs.length) families.push({ main, subs });
    }
    const picks = [
      ...top.map((group) => ({ key: topKey(group.id), group })),
      ...families.flatMap((f) => [f.main, ...f.subs]).filter(ok).map((group) => ({ key: group.id, group }))
    ];
    return { top, families, picks };
  }
  function sceneTotals(lib) {
    const out = {};
    for (const s of Object.values(lib.scenes)) for (const id of new Set(s.groupIds.flatMap((g) => [g, lib.groups[g]?.parentId ?? g]))) out[id] = (out[id] ?? 0) + 1;
    return out;
  }
  function bestPick(lib, picks, search) {
    const q = low(search);
    if (!q) return null;
    const hit = picks.find((p) => low(p.group.name) === q) ?? picks.find((p) => low(shortName(lib, p.group)) === q) ?? picks.find((p) => low(p.group.name).includes(q));
    return hit?.key ?? null;
  }

  // src/ui/columns.ts
  var CHARS = 26;
  function tileWeight(subNames, extraChip = true) {
    const chars = subNames.reduce((n, s) => n + s.length + 4, extraChip ? 3 : 0);
    return 2 + Math.ceil(chars / CHARS);
  }
  function splitColumns(weights, n) {
    const cols = [];
    if (!weights.length) return cols;
    n = Math.max(1, Math.min(n, weights.length));
    let left = weights.reduce((a, b) => a + b, 0);
    let i = 0;
    for (let c = 0; c < n; c++) {
      const target = left / (n - c);
      const col = [];
      let h = 0;
      while (i < weights.length && weights.length - i > n - c - 1) {
        if (col.length && h + weights[i] / 2 > target) break;
        h += weights[i];
        col.push(i++);
      }
      left -= h;
      cols.push(col);
    }
    while (i < weights.length) cols[cols.length - 1].push(i++);
    return cols;
  }

  // src/ui/components/shared.tsx
  var SavingOverlay = ({ progress }) => /* @__PURE__ */ react_default.createElement("div", { className: "gm-saving" }, /* @__PURE__ */ react_default.createElement(Spinner, { animation: "border" }), progress && progress.total > 1 && /* @__PURE__ */ react_default.createElement("div", { className: "gm-saving-steps" }, /* @__PURE__ */ react_default.createElement("div", null, progress.name), /* @__PURE__ */ react_default.createElement(ProgressBar, { now: progress.done / progress.total * 100 })));
  function useEscape(active, close) {
    useEffect(() => {
      if (!active) return;
      const down = (e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        close();
      };
      const up = (e) => e.key === "Escape" && e.stopPropagation();
      window.addEventListener("keydown", down, true);
      window.addEventListener("keyup", up, true);
      return () => {
        window.removeEventListener("keydown", down, true);
        window.removeEventListener("keyup", up, true);
      };
    }, [active]);
  }
  var ConfirmButton = ({ label, confirm, question, onClick, onConfirm, other, danger, disabled, variant, show: shown2, onShow }) => {
    const [own, setOwn] = useState(false);
    const show = shown2 ?? own;
    const setShow = onShow ?? setOwn;
    const target = useRef(null);
    useEscape(show, () => {
      setShow(false);
      target.current?.focus();
    });
    const first = useCallback((el2) => el2?.focus({ preventScroll: true }), []);
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Button, { ref: target, variant: variant ?? "secondary", disabled, onClick: onClick ?? (() => setShow(!show)) }, label), /* @__PURE__ */ react_default.createElement(Overlay, { target: target.current, container: target.current?.closest(".modal"), show, placement: "top", rootClose: true, onHide: () => setShow(false), transition: false }, /* @__PURE__ */ react_default.createElement(Popover, { id: "gm-confirm" }, /* @__PURE__ */ react_default.createElement(Popover.Content, null, question && /* @__PURE__ */ react_default.createElement("span", { className: "mr-2" }, question), /* @__PURE__ */ react_default.createElement(
      Button,
      {
        ref: first,
        variant: danger ? "danger" : "primary",
        size: "sm",
        onClick: () => {
          setShow(false);
          onConfirm();
        }
      },
      confirm
    ), other && /* @__PURE__ */ react_default.createElement(
      Button,
      {
        variant: "danger",
        size: "sm",
        className: "ml-2",
        onClick: () => {
          setShow(false);
          other.onConfirm();
        }
      },
      other.label
    )))));
  };
  var NONE = "none";
  var EXTRA = "extra";
  var GroupSelect = ({ lib, value, onChange, none: none2, extra, mark, counts, disabled, base, noneLabel, onClear, startOpen, onClosed, ...options }) => {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState("");
    const [moved, setMoved] = useState(null);
    const list = useRef(null);
    const toggle = useRef(null);
    const field = useRef(null);
    const follow = useRef(false);
    const mouse = useRef("");
    const hover = (key) => (e) => {
      const pos = `${e.clientX},${e.clientY}`, real = !!mouse.current && mouse.current !== pos;
      mouse.current = pos;
      if (real && key !== cur && keys.includes(key)) setMoved(key);
    };
    const { top, families, picks } = useMemo(
      () => open ? pickList(lib, q, options) : { top: [], families: [], picks: [] },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [open, lib, q, value]
    );
    const keys = [...q ? [] : [...none2 !== void 0 ? [NONE] : [], ...extra ? [EXTRA] : []], ...picks.map((p) => p.key)];
    const valueKey = extra && value === extra.value ? EXTRA : value;
    const start = q.trim() ? bestPick(lib, picks, q) : valueKey;
    const at = moved ?? start;
    const cur = at !== null && keys.includes(at) ? at : null;
    const [room, setRoom] = useState();
    const show = (o) => {
      if (o && toggle.current) {
        const r = toggle.current.getBoundingClientRect();
        setRoom(Math.max(100, Math.min(window.innerHeight / 2, Math.max(r.top, window.innerHeight - r.bottom) - 64)));
      }
      setOpen(o);
      setQ("");
      setMoved(null);
      follow.current = o;
      mouse.current = "";
      if (!o) onClosed?.();
    };
    useEffect(() => {
      if (startOpen) show(true);
    }, []);
    const pick = (key) => {
      onChange(key === NONE ? null : key === EXTRA ? extra.value : picks.find((p) => p.key === key)?.group.id ?? null);
      show(false);
      toggle.current?.focus();
    };
    const search = (text) => {
      setQ(text);
      setMoved(null);
      if (list.current) list.current.scrollTop = 0;
      follow.current = true;
    };
    useLayoutEffect(() => {
      if (!follow.current || !list.current) return;
      follow.current = false;
      const el2 = list.current.querySelector(".gm-gs-cur");
      if (!el2) return;
      const box = list.current.getBoundingClientRect(), r = el2.getBoundingClientRect();
      const head = el2.classList.contains("gm-gs-sub") ? el2.parentElement.firstElementChild.offsetHeight : 0;
      if (r.top < box.top + head) list.current.scrollTop -= box.top + head - r.top;
      else if (r.bottom > box.bottom) list.current.scrollTop += r.bottom - box.bottom;
    });
    useEffect(() => {
      if (open) field.current?.focus({ preventScroll: true });
    }, [open]);
    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        if (cur !== null) pick(cur);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!keys.length) return;
        const n = cur === null ? -1 : keys.indexOf(cur);
        setMoved(keys[e.key === "ArrowDown" ? Math.min(n + 1, keys.length - 1) : Math.max(n - 1, 0)]);
        follow.current = true;
      }
    };
    const colour = (g) => pictureOf(lib, g).colour;
    const totals = useMemo(() => counts ? sceneTotals(lib) : null, [lib, counts]);
    const count2 = (id) => totals && /* @__PURE__ */ react_default.createElement("span", { className: "gm-gs-mark" }, "\xA0(", totals[id] ?? 0, ")");
    const clearable = (value !== null || noneLabel !== void 0) && value !== base && !disabled;
    const label = value === null ? noneLabel ?? none2 ?? "" : extra && value === extra.value ? extra.label : lib.groups[value]?.name ?? "";
    const entry = (key, cls, text, on) => /* @__PURE__ */ react_default.createElement(
      "button",
      {
        type: "button",
        key,
        tabIndex: -1,
        className: `gm-gs-item ${cls}${on ? " gm-gs-on" : ""}${key === cur ? " gm-gs-cur" : ""}`,
        disabled: !keys.includes(key),
        onMouseMove: hover(key),
        onClick: () => pick(key)
      },
      text
    );
    const item = (g, cls, key = g.id) => {
      const why = options.off?.(g.id);
      return entry(
        key,
        cls,
        /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, cls === "gm-gs-sub" ? shortName(lib, g) : g.name, count2(g.id), mark?.(g.id) && /* @__PURE__ */ react_default.createElement("span", { className: "gm-gs-mark" }, mark(g.id)), why && /* @__PURE__ */ react_default.createElement("span", { className: "gm-gs-mark" }, " (", why, ")")),
        g.id === value
      );
    };
    return /* @__PURE__ */ react_default.createElement(Dropdown, { className: clearable ? "gm-gs gm-gs-has-x" : "gm-gs", show: open, onToggle: show }, /* @__PURE__ */ react_default.createElement(Dropdown.Toggle, { ref: toggle, variant: "secondary", className: "gm-gs-toggle input-control", disabled }, value && lib.groups[value] && /* @__PURE__ */ react_default.createElement("span", { className: "gm-gs-dot", style: { background: colour(lib.groups[value]) } }), /* @__PURE__ */ react_default.createElement("span", { className: "gm-gs-label" }, /* @__PURE__ */ react_default.createElement("span", null, label || "\xA0"), value && lib.groups[value] && count2(value))), clearable && /* @__PURE__ */ react_default.createElement("button", { type: "button", className: "gm-gs-clear", title: "Clear", "aria-label": "Clear", onClick: () => {
      (onClear ?? (() => onChange(null)))();
      show(false);
    } }, "\xD7"), /* @__PURE__ */ react_default.createElement(Dropdown.Menu, { className: "gm-gs-menu", popperConfig: { strategy: "fixed", modifiers: [{ name: "offset", options: { offset: [0, 6] } }] } }, open && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(
      Form.Control,
      {
        size: "sm",
        className: "text-input gm-gs-search",
        ref: field,
        placeholder: "Search",
        value: q,
        onChange: (e) => search(e.target.value),
        onKeyDown: onKey
      }
    ), /* @__PURE__ */ react_default.createElement("div", { className: "gm-gs-list", ref: list, style: { maxHeight: room } }, none2 !== void 0 && !q && entry(NONE, "gm-gs-main", none2 || "\xA0", false), extra && !q && entry(EXTRA, "gm-gs-main", extra.label, value === extra.value), top.length > 0 && /* @__PURE__ */ react_default.createElement("div", { className: "gm-gs-family" }, top.map((g) => item(g, "gm-gs-main", topKey(g.id)))), families.map(({ main, subs }) => /* @__PURE__ */ react_default.createElement("div", { key: main.id, className: "gm-gs-family", style: { borderLeftColor: colour(main) } }, item(main, "gm-gs-main gm-gs-head"), subs.map((x) => item(x, "gm-gs-sub"))))))));
  };
  var GroupTree = ({ lib, ids: ids2, onRemove, onRemoveAll, mark = {} }) => {
    const rows = [];
    for (const m of mains(lib)) {
      const subs = subsOf(lib, m.id).filter((s) => ids2.includes(s.id));
      const self = ids2.includes(m.id);
      if (self || subs.length) rows.push({ main: m, self, subs });
    }
    const cls = (id) => mark[id] === "add" ? "text-success" : mark[id] === "remove" ? "text-danger gm-struck" : "";
    const sign = (id) => mark[id] === "add" ? "+ " : mark[id] === "remove" ? "\u2212 " : "";
    const x = (id) => onRemove && mark[id] !== "remove" && /* @__PURE__ */ react_default.createElement(Button, { variant: "link", size: "sm", className: "gm-x text-danger", "aria-label": `Remove ${lib.groups[id].name}`, onClick: () => onRemove(id) }, "\xD7");
    return /* @__PURE__ */ react_default.createElement("div", { className: "gm-tree" }, rows.map(({ main, self, subs }) => /* @__PURE__ */ react_default.createElement("div", { key: main.id, className: "gm-tree-main" }, /* @__PURE__ */ react_default.createElement("div", { className: self ? cls(main.id) : "text-muted" }, self && sign(main.id), /* @__PURE__ */ react_default.createElement("b", null, main.name), self && x(main.id)), subs.map((s) => /* @__PURE__ */ react_default.createElement("div", { key: s.id, className: `gm-tree-sub ${cls(s.id)}` }, sign(s.id), shortName(lib, s), x(s.id))))), onRemoveAll && ids2.some((id) => mark[id] !== "remove") && /* @__PURE__ */ react_default.createElement(Button, { variant: "link", size: "sm", className: "text-danger p-0", onClick: onRemoveAll }, "Remove all"));
  };
  var NewChip = ({ onCreate, existing, onPick, editing, setEditing }) => {
    const [name, setName] = useState("");
    const [error, setError] = useState(null);
    const [making, setMaking] = useState(null);
    const stop = () => {
      setEditing(false);
      setName("");
      setError(null);
    };
    const bad = name.trim() ? checkTypedName(name) : null;
    if (making)
      return /* @__PURE__ */ react_default.createElement("span", { className: "gm-chip gm-chip-making" }, /* @__PURE__ */ react_default.createElement(Spinner, { animation: "border", size: "sm", className: "mr-1" }), making);
    if (!editing) return null;
    return /* @__PURE__ */ react_default.createElement("span", { className: "gm-chip-input" }, /* @__PURE__ */ react_default.createElement(
      Form.Control,
      {
        size: "sm",
        className: "text-input",
        autoFocus: true,
        value: name,
        isInvalid: !!error || !!bad,
        onChange: (e) => {
          setName(e.target.value);
          setError(null);
        },
        onKeyDown: async (e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            stop();
          } else if (e.key === "Enter" && name.trim() && !bad) {
            e.preventDefault();
            const id = existing(name);
            const typed2 = name.trim();
            stop();
            if (id) return onPick(id);
            setMaking(typed2);
            const err = await onCreate(typed2);
            setMaking(null);
            if (err) {
              setEditing(true);
              setName(typed2);
              setError(err);
            }
          }
        },
        onBlur: () => !name.trim() && stop()
      }
    ), (error || bad) && /* @__PURE__ */ react_default.createElement(Form.Control.Feedback, { type: "invalid" }, error ?? bad));
  };
  function useColumnCount(el2) {
    const [n, setN] = useState(4);
    useEffect(() => {
      if (!el2.current) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const measure = () => el2.current && setN(Math.max(1, Math.floor((el2.current.clientWidth + 0.5 * rem) / (12.5 * rem))));
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(el2.current);
      return () => ro.disconnect();
    }, []);
    return n;
  }
  var keepFocus = (e) => e.preventDefault();
  var Tile = ({ lib, m, subs, on, pick, onCreate, onPickNew }) => {
    const [adding, setAdding] = useState(false);
    return /* @__PURE__ */ react_default.createElement("div", { className: "gm-tile" }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-tile-top" }, /* @__PURE__ */ react_default.createElement("button", { type: "button", className: `gm-tile-head ${on(m.id)}`, "aria-pressed": !!on(m.id), onMouseDown: keepFocus, onClick: () => pick(m.id) }, m.coverUrl && /* @__PURE__ */ react_default.createElement("img", { src: m.coverUrl, alt: "" }), /* @__PURE__ */ react_default.createElement("span", null, m.name)), onCreate && /* @__PURE__ */ react_default.createElement(Button, { size: "sm", variant: "secondary", className: "gm-tile-add", title: "New sub-group", onClick: () => setAdding(true) }, "+")), /* @__PURE__ */ react_default.createElement("div", { className: "gm-tile-subs" }, subs.map((s) => /* @__PURE__ */ react_default.createElement("button", { type: "button", key: s.id, className: `gm-chip ${on(s.id)}`, "aria-pressed": !!on(s.id), onMouseDown: keepFocus, onClick: () => pick(s.id) }, shortName(lib, s))), onCreate && /* @__PURE__ */ react_default.createElement(
      NewChip,
      {
        onCreate: (name) => onCreate(m.id, name),
        existing: (name) => findSibling(lib, m.id, name)?.id ?? null,
        onPick: onPickNew,
        editing: adding,
        setEditing: setAdding
      }
    )));
  };
  var GroupPicker = ({ lib, selected, onChange, onCreate, onNewMain }) => {
    const pick = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    const on = (id) => selected.includes(id) ? "gm-on" : "";
    const box = useRef(null);
    const n = useColumnCount(box);
    const [q, setQ] = useState("");
    const hit = (g) => shortName(lib, g).toLocaleLowerCase().includes(q.trim().toLocaleLowerCase());
    const subs = (m) => hit(m) ? subsOf(lib, m.id) : subsOf(lib, m.id).filter(hit);
    const list = mains(lib).filter((m) => hit(m) || subs(m).length);
    const weights = list.map((m) => tileWeight(subs(m).map((s) => shortName(lib, s)), !!onCreate));
    if (onNewMain) weights.push(1);
    const cols = splitColumns(weights, n);
    const tile = (i) => {
      const m = list[i];
      if (!m)
        return /* @__PURE__ */ react_default.createElement("button", { type: "button", key: "gm-new-main", className: "gm-tile gm-tile-new", onMouseDown: keepFocus, onClick: onNewMain }, "+ New group");
      return /* @__PURE__ */ react_default.createElement(Tile, { key: m.id, lib, m, subs: subs(m), on, pick, onCreate, onPickNew: (id) => !selected.includes(id) && onChange([...selected, id]) });
    };
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(
      Form.Control,
      {
        className: "text-input gm-picker-search",
        "aria-label": "Search groups",
        placeholder: "Search",
        value: q,
        onChange: (e) => setQ(e.target.value),
        onKeyDown: (e) => {
          if (e.key !== "Escape" || !q) return;
          e.stopPropagation();
          setQ("");
        }
      }
    ), /* @__PURE__ */ react_default.createElement("div", { className: "gm-picker", ref: box, onMouseDown: (e) => e.shiftKey && e.preventDefault() }, cols.map((c, k) => /* @__PURE__ */ react_default.createElement("div", { key: k, className: "gm-col" }, c.map(tile)))));
  };
  var GmTable = ({ className = "", children }) => /* @__PURE__ */ react_default.createElement("div", { className: "gm-table-box" }, /* @__PURE__ */ react_default.createElement(Table, { size: "sm", className: `gm-table ${className}` }, children));
  var TOP = "top";
  var PreviewTable = ({ left, right, middle = "\u2192", children }) => /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt" }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt-row gm-mt-head" }, /* @__PURE__ */ react_default.createElement("div", null, left), /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt-arrow" }, middle), /* @__PURE__ */ react_default.createElement("div", null, right)), children);
  var SectionHeader = ({ title, open, onToggle, check, onRemove, second, many, children }) => /* @__PURE__ */ react_default.createElement("div", { className: `gm-mt-section${second ? " gm-mt-second" : ""}${many ? " gm-mt-many" : ""}` }, check && /* @__PURE__ */ react_default.createElement(
    "input",
    {
      type: "checkbox",
      "aria-label": title,
      checked: check.checked,
      disabled: check.disabled,
      ref: (el2) => {
        if (el2) el2.indeterminate = check.some && !check.checked;
      },
      onChange: () => check.onChange(!check.checked)
    }
  ), /* @__PURE__ */ react_default.createElement("button", { type: "button", className: "gm-mt-toggle", "aria-expanded": open, onClick: onToggle }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt-title" }, /* @__PURE__ */ react_default.createElement("span", { className: "gm-mt-caret" }), title), children), onRemove && /* @__PURE__ */ react_default.createElement(RemoveMark, { name: title, onClick: onRemove }));
  var RemoveMark = ({ name, onClick }) => /* @__PURE__ */ react_default.createElement("button", { type: "button", className: "gm-unmark", title: "Remove", "aria-label": `Remove ${name}`, onClick }, "\xD7");
  var PreviewSection = ({
    title,
    rows,
    arrows = true,
    second,
    children
  }) => {
    const [open, setOpen] = useState(true);
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(SectionHeader, { title, open, onToggle: () => setOpen(!open), second }, children), open && rows.map((r, n) => /* @__PURE__ */ react_default.createElement("div", { key: r.k, className: `gm-mt-row${n % 2 ? " gm-mt-alt" : ""}` }, /* @__PURE__ */ react_default.createElement("div", null, r.left), /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt-arrow" }, arrows && r.left !== null && "\u2192"), /* @__PURE__ */ react_default.createElement("div", { className: arrows && r.isNew ? "gm-mt-new text-success" : "" }, r.right))));
  };
  var GroupPreview = ({ left, right, middle, ...p }) => /* @__PURE__ */ react_default.createElement(PreviewTable, { left, right, middle }, (p.fromId || p.intoId) && p.fromId !== p.intoId && /* @__PURE__ */ react_default.createElement(PreviewRows, { ...p }));
  var PreviewRows = ({ lib, fromId, intoId, move, counts }) => {
    const key = (g) => shortName(lib, g).toLocaleLowerCase();
    const both = !!fromId && !!intoId;
    const intoSubs = intoId ? subsOf(lib, intoId) : [];
    const fromSubs = !fromId ? [] : !move ? subsOf(lib, fromId) : intoId && intoId !== TOP ? [lib.groups[fromId]] : [];
    const scenesOf2 = (ids2) => Object.values(lib.scenes).filter((s) => s.groupIds.some((id) => ids2.includes(id)));
    const fromScenes = scenesOf2([fromId]), intoScenes = scenesOf2([intoId, ...move ? intoSubs.map((s) => s.id) : []]);
    const intoSceneIds = new Set(intoScenes.map((s) => s.id));
    const rows = (left, rest) => [
      ...left.map((x) => ({ left: x.name, right: x.right ?? x.name, isNew: !x.there, k: x.k })),
      ...rest.map((x) => ({ left: null, right: x.name, isNew: false, k: x.k }))
    ];
    const fromSubKeys = new Set(fromSubs.map(key));
    const sceneIds2 = {};
    for (const s of Object.values(lib.scenes)) for (const g of s.groupIds) (sceneIds2[g] ?? (sceneIds2[g] = [])).push(s.id);
    const inSub = (g) => sceneIds2[g.id] ?? [];
    const named = (g) => shortName(lib, g) + (counts ? ` (${inSub(g).length})` : "");
    const grows = (had, after) => !both || after === had ? had : /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, had, " \u2192 ", /* @__PURE__ */ react_default.createElement("span", { className: "text-success" }, after));
    const own = (id, subs) => id && id !== TOP && !subs.some((s) => s.id === id) ? [lib.groups[id], ...subs] : subs;
    const fromAll = own(fromId, fromSubs), intoAll = own(intoId, intoSubs);
    const inSubs = (gs) => new Set(gs.flatMap(inSub)).size;
    const subRows = rows(
      fromSubs.map((s) => {
        const twin = intoSubs.find((x) => key(x) === key(s));
        return { k: "g" + s.id, name: named(s), right: twin && (counts ? /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, shortName(lib, twin), " (", grows(inSub(twin).length, inSubs([twin, s])), ")") : named(twin)), there: !!twin };
      }),
      intoSubs.filter((s) => !fromSubKeys.has(key(s))).map((s) => ({ k: "g" + s.id, name: named(s) }))
    );
    const fromSceneIds = new Set(fromScenes.map((s) => s.id));
    const sceneRows = rows(
      fromScenes.map((s) => ({ k: "s" + s.id, name: sceneLabel(s), there: intoSceneIds.has(s.id) })),
      intoScenes.filter((s) => !fromSceneIds.has(s.id)).map((s) => ({ k: "s" + s.id, name: sceneLabel(s) }))
    );
    const section = (title, rs, totals, second = false) => rs.length > 0 && /* @__PURE__ */ react_default.createElement(PreviewSection, { key: title, title, rows: intoId ? rs : rs.map((x) => ({ ...x, right: null })), arrows: both, second }, totals.map((t, n) => /* @__PURE__ */ react_default.createElement("div", { key: n, className: "gm-mt-row gm-mt-count" }, /* @__PURE__ */ react_default.createElement("div", null, fromId && t.left), /* @__PURE__ */ react_default.createElement("div", null), /* @__PURE__ */ react_default.createElement("div", null, intoId && t.right))));
    if (both && !move && !subRows.length && !sceneRows.length) return /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt-empty" }, "Both groups are empty, merging will delete ", lib.groups[fromId].name);
    const total = (left, had, after, unit) => ({
      left: `${left} ${unit}${left === 1 ? "" : "s"}`,
      right: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, grows(had, after), " ", unit, after === 1 ? "" : "s")
    });
    const added = (rs) => both ? rs.filter((r) => r.isNew).length : 0;
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, section("Sub-groups", subRows, [
      total(fromSubs.length, intoSubs.length, intoSubs.length + added(subRows), "sub-group"),
      total(inSubs(fromAll), inSubs(intoAll), inSubs([...intoAll, ...fromAll]), "unique scene")
    ]), section("Scenes", sceneRows, [total(fromScenes.length, intoScenes.length, intoScenes.length + added(sceneRows), "scene")], subRows.length > 0));
  };
  var SceneCheck = ({ id, scene: scene2, checked, group, pills, disabled, onToggle, onRemove }) => /* @__PURE__ */ react_default.createElement("div", { className: `gm-scene-row${disabled ? " gm-off" : ""}` }, /* @__PURE__ */ react_default.createElement(
    Form.Check,
    {
      id,
      type: "checkbox",
      label: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("img", { className: "gm-thumb", src: screenshot(scene2.id), alt: "", loading: "lazy" }), sceneLabel(scene2)),
      disabled,
      checked,
      onChange: onToggle
    }
  ), group !== void 0 && /* @__PURE__ */ react_default.createElement("div", { className: "gm-scene-group" }, group), !!pills?.length && /* @__PURE__ */ react_default.createElement("div", { className: "gm-scene-subs" }, pills.map((p) => /* @__PURE__ */ react_default.createElement("span", { key: p.name, className: `gm-chip${p.gone ? " text-danger gm-struck" : ""}` }, p.name))), onRemove && /* @__PURE__ */ react_default.createElement(RemoveMark, { name: sceneLabel(scene2), onClick: onRemove }));
  function useGrowing(total, of) {
    const [at, setAt] = useState({ of, n: 100 });
    const n = at.of === of ? at.n : 100;
    const end = useRef(null);
    useEffect(() => {
      if (!end.current) return;
      const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setAt({ of, n: n + 100 }), { root: end.current.closest(".gm-here-list, .modal-body"), rootMargin: "1000px" });
      io.observe(end.current);
      return () => io.disconnect();
    }, [n, of, total]);
    return { n, more: n < total && /* @__PURE__ */ react_default.createElement("div", { ref: end, className: "gm-more" }) };
  }
  var SceneList = ({ lib, ids: ids2, picked, onChange, off, pills }) => {
    const free = off ? ids2.filter((id) => !off(id)) : ids2;
    const all = free.length > 0 && picked.length === free.length;
    const { n, more } = useGrowing(ids2.length, ids2[0] ?? "");
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Form.Check, { id: "gm-all", type: "checkbox", label: "All", disabled: !free.length, checked: all, onChange: () => onChange(all ? [] : free) }), /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt mt-2" }, ids2.slice(0, n).map((id) => /* @__PURE__ */ react_default.createElement(
      SceneCheck,
      {
        key: id,
        id: `gm-s-${id}`,
        scene: lib.scenes[id],
        disabled: off?.(id),
        pills: pills?.(id),
        checked: picked.includes(id),
        onToggle: () => onChange(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])
      }
    ))), more);
  };
  var SubPick = ({ lib, among, value, onChange, dirty, label = "Sub-group" }) => {
    const [first] = useState(value);
    const [asked, setAsked] = useState(null);
    const pick = (id) => id === value ? void 0 : dirty ? setAsked(id) : onChange(id);
    if (!among || among.length < 2) return null;
    return /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, label), /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value, onChange: (id) => pick(id ?? first), ids: among, base: first, counts: true }), asked && /* @__PURE__ */ react_default.createElement(
      ConfirmModal,
      {
        text: "Discard unsaved changes?",
        label: "Discard",
        onConfirm: () => {
          setAsked(null);
          onChange(asked);
        },
        onCancel: () => setAsked(null)
      }
    ));
  };

  // src/ui/components/GmModal.tsx
  function useLibrary(initial2) {
    const [lib, setLib] = useState(initial2 ?? null);
    const [error, setError] = useState(null);
    const [n, setN] = useState(0);
    useEffect(() => {
      if (initial2 && n === 0) return;
      let live = true;
      client.loadLibrary().then(
        (l) => live && setLib(l),
        (e) => live && setError(errorText(e))
      );
      return () => {
        live = false;
      };
    }, [n]);
    return { lib, error, reload: useCallback(() => setN((x) => x + 1), []), setLib };
  }
  var NOT_LOGGED = "The change log doesn't work, so there will be no record of what is deleted. Would you still like to continue?";
  var NoLogQuestion = ({ saver: { asking } }) => asking && /* @__PURE__ */ react_default.createElement(ConfirmModal, { text: asking.text, label: "Continue", onConfirm: () => asking.answer(true), onCancel: () => asking.answer(false) });
  function useSaver() {
    const [saving, setSaving] = useState(false);
    const [progress, setProgress] = useState(null);
    const [error, setError] = useState(null);
    const [emptied, setEmptied] = useState(null);
    const [asking, setAsking] = useState(null);
    const run = async (fn, done, say, fail, destroys) => {
      setSaving(true);
      setError(null);
      setProgress(null);
      if (destroys && !await client.logWorks()) {
        setSaving(false);
        const ok = await new Promise((res) => setAsking({ text: typeof destroys === "string" ? destroys : NOT_LOGGED, answer: res }));
        setAsking(null);
        if (!ok) return;
        setSaving(true);
      }
      try {
        const r = await fn(makeCtx((name, d, total) => setProgress({ name, done: d, total })));
        await refreshStash();
        const finish = (last, deleted = 0) => {
          done(last);
          const text = say?.(r);
          toastSaved(text ? join(text, groupsDeleted(deleted)) : null);
        };
        if (r.emptied.length) setEmptied({ lib: r.library, ids: r.emptied, text: say?.(r) ?? null, then: (r2, deleted) => finish(r2 ?? r, deleted) });
        else finish(r);
      } catch (e) {
        takeNote();
        if (!fail?.(e)) setError(errorText(e));
      } finally {
        setSaving(false);
        setProgress(null);
      }
    };
    const keepEmpty = () => {
      const t = emptied?.then;
      setEmptied(null);
      t?.();
    };
    const deleteEmpty = async (ids2) => {
      if (!emptied) return;
      const then = emptied.then;
      await run(
        (ctx) => deleteGroups(ctx, ids2),
        (r2) => {
          setEmptied((cur) => cur && cur.then === then ? null : cur);
          then(r2, ids2.length);
        },
        void 0,
        void 0,
        true
      );
    };
    return { saving, progress, error, setError, emptied, asking, run, deleteEmpty, keepEmpty };
  }
  var EmptyGroups = ({ saver }) => {
    const e = saver.emptied;
    const [pick, setPick] = useState(e.ids);
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Modal.Body, null, /* @__PURE__ */ react_default.createElement("h6", null, e.text && `${e.text}. `, "Delete the empty ", e.ids.length === 1 ? "group" : "groups", "?"), e.ids.map((id) => /* @__PURE__ */ react_default.createElement(
      Form.Check,
      {
        key: id,
        id: `gm-empty-${id}`,
        type: "checkbox",
        label: e.lib.groups[id]?.name ?? id,
        checked: pick.includes(id),
        onChange: () => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id])
      }
    )), saver.error && /* @__PURE__ */ react_default.createElement(Alert, { variant: "danger" }, saver.error)), /* @__PURE__ */ react_default.createElement(Modal.Footer, null, /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: saver.keepEmpty, disabled: saver.saving }, "Keep"), /* @__PURE__ */ react_default.createElement(Button, { variant: "danger", onClick: () => saver.deleteEmpty(pick), disabled: saver.saving || !pick.length }, "Delete")));
  };
  var CloseCtx = react_default.createContext({
    dirty: false,
    ask: false,
    setAsk: () => void 0,
    onHide: () => void 0
  });
  var CloseButton = ({ label = "Cancel", asks, back }) => {
    const c = useContext(CloseCtx);
    if (!c.dirty)
      return /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: back ?? c.onHide }, label);
    return /* @__PURE__ */ react_default.createElement(ConfirmButton, { danger: true, label, question: "Discard unsaved changes?", confirm: "Discard", onClick: asks ? void 0 : back ?? c.onHide, onConfirm: c.onHide, show: c.ask, onShow: c.setAsk });
  };
  var GmModal = ({ title, onHide, saver, loading, loadError, footer, size = "lg", className, dirty = false, onClose, busy, children }) => {
    const [ask, setAsk] = useState(false);
    const hide2 = () => {
      if (saver.saving || saver.asking || busy) return;
      if (saver.emptied) saver.keepEmpty();
      else if (onClose) onClose();
      else if (dirty) setAsk(true);
      else onHide();
    };
    useEffect(() => {
      let inside = null;
      const click = (e) => {
        if (!(e.target instanceof Element)) return;
        if (e.target.closest(".modal-content")) inside = e;
        else if (e.target.classList.contains("modal") && inside && e.timeStamp - inside.timeStamp < 500 && Math.hypot(e.clientX - inside.clientX, e.clientY - inside.clientY) < 10) e.stopPropagation();
      };
      window.addEventListener("click", click, true);
      return () => window.removeEventListener("click", click, true);
    }, []);
    return /* @__PURE__ */ react_default.createElement(CloseCtx.Provider, { value: { dirty, ask: ask && dirty, setAsk, onHide } }, /* @__PURE__ */ react_default.createElement(Modal, { show: true, onHide: hide2, size, className: `gm-modal ${className ?? ""}`, scrollable: true }, /* @__PURE__ */ react_default.createElement(Modal.Header, { closeButton: !saver.saving && !busy }, /* @__PURE__ */ react_default.createElement(Modal.Title, null, title)), saver.emptied ? /* @__PURE__ */ react_default.createElement(EmptyGroups, { saver }) : /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Modal.Body, null, loadError ? /* @__PURE__ */ react_default.createElement(Alert, { variant: "danger" }, loadError) : loading ? /* @__PURE__ */ react_default.createElement(Spinner, { animation: "border" }) : children, saver.error && /* @__PURE__ */ react_default.createElement(Alert, { variant: "danger", className: "mt-3 mb-0" }, saver.error)), footer && !loading && /* @__PURE__ */ react_default.createElement(Modal.Footer, null, footer)), /* @__PURE__ */ react_default.createElement(NoLogQuestion, { saver }), (saver.saving || !!busy) && /* @__PURE__ */ react_default.createElement(SavingOverlay, { progress: saver.saving ? saver.progress : busy === true ? null : busy ?? null })));
  };

  // src/ui/emojis.json
  var emojis_default = [
    ["\u{1F600}", "grinning face cheerful cheery grin happy laugh nice smile smiling teeth"],
    ["\u{1F603}", "grinning face with big eyes awesome grin happy mouth open smile smiling teeth yay"],
    ["\u{1F604}", "grinning face with smiling eyes eye grin happy laugh lol mouth open smile"],
    ["\u{1F601}", "beaming face with smiling eyes eye grin grinning happy nice smile teeth"],
    ["\u{1F606}", "grinning squinting face closed eyes haha hahaha happy laugh lol mouth open rofl smile smiling"],
    ["\u{1F605}", "grinning face with sweat cold dejected excited mouth nervous open smile smiling stress stressed"],
    ["\u{1F923}", "rolling on the floor laughing crying face funny haha happy hehe hilarious joy laugh lmao lol rofl roflmao tear"],
    ["\u{1F602}", "face with tears of joy crying feels funny haha happy hehe hilarious laugh lmao lol rofl roflmao tear"],
    ["\u{1F642}", "slightly smiling face happy smile"],
    ["\u{1F643}", "upside-down face hehe smile"],
    ["\u{1FAE0}", "melting face disappear dissolve embarrassed haha heat hot liquid lol melt sarcasm sarcastic"],
    ["\u{1F609}", "winking face flirt heartbreaker sexy slide tease wink winks"],
    ["\u{1F60A}", "smiling face with eyes blush eye glad satisfied smile"],
    ["\u{1F607}", "smiling face with halo angel angelic angels blessed fairy fairytale fantasy happy innocent peaceful smile spirit tale"],
    ["\u{1F970}", "smiling face with hearts 3 adore crush heart ily love romance smile you"],
    ["\u{1F60D}", "smiling face with heart-eyes 143 bae eye feels hearts ily kisses love romance romantic smile xoxo"],
    ["\u{1F929}", "star-struck excited eyes face grinning smile star starry-eyed wow"],
    ["\u{1F618}", "face blowing a kiss adorbs bae flirt heart ily love lover miss muah romantic smooch xoxo you"],
    ["\u{1F617}", "kissing face 143 date dating flirt ily kiss love smooch smooches xoxo you"],
    ["\u263A\uFE0F", "smiling face happy outlined relaxed smile"],
    ["\u{1F61A}", "kissing face with closed eyes 143 bae blush date dating eye flirt ily kisses smooches xoxo"],
    ["\u{1F619}", "kissing face with smiling eyes 143 closed date dating eye flirt ily kiss kisses love night smile"],
    ["\u{1F972}", "smiling face with tear glad grateful happy joy pain proud relieved smile smiley touched"],
    ["\u{1F60B}", "face savoring food delicious eat full hungry savor smile smiling tasty um yum yummy"],
    ["\u{1F61B}", "face with tongue awesome cool nice party stuck-out sweet"],
    ["\u{1F61C}", "winking face with tongue crazy epic eye funny joke loopy nutty party stuck-out wacky weirdo wink yolo"],
    ["\u{1F92A}", "zany face crazy eye eyes goofy large small"],
    ["\u{1F61D}", "squinting face with tongue closed eye eyes gross horrible omg stuck-out taste whatever yolo"],
    ["\u{1F911}", "money-mouth face money mouth paid"],
    ["\u{1F917}", "smiling face with open hands hug hugging"],
    ["\u{1F92D}", "face with hand over mouth giggle giggling oops realization secret shock sudden surprise whoops"],
    ["\u{1FAE2}", "face with open eyes and hand over mouth amazement awe disbelief embarrass gasp omg quiet scared shock surprise"],
    ["\u{1FAE3}", "face with peeking eye captivated embarrass hide hiding peek peep scared shy stare"],
    ["\u{1F92B}", "shushing face quiet shh shush"],
    ["\u{1F914}", "thinking face chin consider hmm ponder pondering wondering"],
    ["\u{1FAE1}", "saluting face good luck ma\u2019am ok respect salute sir troops yes"],
    ["\u{1F910}", "zipper-mouth face keep mouth quiet secret shut zip zipper"],
    ["\u{1F928}", "face with raised eyebrow disapproval disbelief distrust emoji hmm mild skeptic skeptical skepticism surprise what"],
    ["\u{1F610}\uFE0F", "neutral face awkward blank deadpan expressionless fine jealous meh oh shade straight unamused unhappy unimpressed whatever"],
    ["\u{1F611}", "expressionless face awkward dead fine inexpressive jealous meh not oh omg straight uh unhappy unimpressed whatever"],
    ["\u{1F636}", "face without mouth awkward blank expressionless mouthless mute quiet secret silence silent speechless"],
    ["\u{1FAE5}", "dotted line face depressed disappear hidden hide introvert invisible meh whatever wtv"],
    ["\u{1F636}\u200D\u{1F32B}\uFE0F", "face in clouds absentminded fog head"],
    ["\u{1F60F}", "smirking face boss dapper flirt homie kidding leer shade slick sly smirk smug snicker suave suspicious swag"],
    ["\u{1F612}", "unamused face ... bored fine jealous jel jelly pissed smh ugh uhh unhappy weird whatever"],
    ["\u{1F644}", "face with rolling eyes eyeroll shade ugh whatever"],
    ["\u{1F62C}", "grimacing face awk awkward dentist grimace grinning smile smiling"],
    ["\u{1F62E}\u200D\u{1F4A8}", "face exhaling blow blowing exhale exhausted gasp groan relief sigh smiley smoke whisper whistle"],
    ["\u{1F925}", "lying face liar lie pinocchio"],
    ["\u{1FAE8}", "shaking face crazy daze earthquake omg panic shock surprise vibrate whoa wow"],
    ["\u{1F642}\u200D\u2194\uFE0F", "head shaking horizontally no shake"],
    ["\u{1F642}\u200D\u2195\uFE0F", "head shaking vertically nod yes"],
    ["\u{1F60C}", "relieved face calm peace relief zen"],
    ["\u{1F614}", "pensive face awful bored dejected died disappointed losing lost sad sucks"],
    ["\u{1F62A}", "sleepy face crying good night sad sleep sleeping tired"],
    ["\u{1F924}", "drooling face"],
    ["\u{1F634}", "sleeping face bed bedtime good goodnight nap night sleep tired whatever yawn zzz"],
    ["\u{1F637}", "face with medical mask cold dentist dermatologist doctor dr germs medicine sick"],
    ["\u{1F912}", "face with thermometer ill sick"],
    ["\u{1F915}", "face with head-bandage bandage hurt injury ouch"],
    ["\u{1F922}", "nauseated face gross nasty sick vomit"],
    ["\u{1F92E}", "face vomiting barf ew gross puke sick spew throw up vomit"],
    ["\u{1F927}", "sneezing face fever flu gesundheit sick sneeze"],
    ["\u{1F975}", "hot face dying feverish heat panting red-faced stroke sweating tongue"],
    ["\u{1F976}", "cold face blue blue-faced freezing frostbite icicles subzero teeth"],
    ["\u{1F974}", "woozy face dizzy drunk eyes intoxicated mouth tipsy uneven wavy"],
    ["\u{1F635}", "face with crossed-out eyes dead dizzy feels knocked out sick tired"],
    ["\u{1F635}\u200D\u{1F4AB}", "face with spiral eyes confused dizzy hypnotized omg smiley trouble whoa woah woozy"],
    ["\u{1F92F}", "exploding head blown explode mind mindblown no shocked way"],
    ["\u{1F920}", "cowboy hat face cowgirl"],
    ["\u{1F973}", "partying face bday birthday celebrate celebration excited happy hat hooray horn party"],
    ["\u{1F978}", "disguised face disguise eyebrow glasses incognito moustache mustache nose person spy tache tash"],
    ["\u{1F60E}", "smiling face with sunglasses awesome beach bright bro chilling cool rad relaxed shades slay smile style swag win"],
    ["\u{1F913}", "nerd face brainy clever expert geek gifted glasses intelligent smart"],
    ["\u{1F9D0}", "face with monocle classy fancy rich stuffy wealthy"],
    ["\u{1F615}", "confused face befuddled confusing dunno frown hm meh not sad sorry sure"],
    ["\u{1FAE4}", "face with diagonal mouth confused confusion disappointed doubt doubtful frustrated frustration meh skeptical unsure whatever wtv"],
    ["\u{1F61F}", "worried face anxious butterflies nerves nervous sad stress stressed surprised worry"],
    ["\u{1F641}", "slightly frowning face frown sad"],
    ["\u2639\uFE0F", "frowning face frown sad"],
    ["\u{1F62E}", "face with open mouth believe forgot omg shocked surprised sympathy unbelievable unreal whoa wow you"],
    ["\u{1F62F}", "hushed face epic omg stunned surprised whoa woah"],
    ["\u{1F632}", "astonished face cost no omg shocked totally way"],
    ["\u{1F633}", "flushed face amazed awkward crazy dazed dead disbelief embarrassed geez heat hot impressed jeez what wow"],
    ["\u{1F97A}", "pleading face begging big eyes mercy not please pretty puppy sad why"],
    ["\u{1F979}", "face holding back tears admiration aww cry embarrassed feelings grateful gratitude joy please proud resist sad"],
    ["\u{1F626}", "frowning face with open mouth caught frown guard scared scary surprise what wow"],
    ["\u{1F627}", "anguished face forgot scared scary stressed surprise unhappy what wow"],
    ["\u{1F628}", "fearful face afraid anxious blame fear scared worried"],
    ["\u{1F630}", "anxious face with sweat blue cold eek mouth nervous open rushed scared yikes"],
    ["\u{1F625}", "sad but relieved face anxious call close complicated disappointed not sweat time whew"],
    ["\u{1F622}", "crying face awful cry feels miss sad tear triste unhappy"],
    ["\u{1F62D}", "loudly crying face bawling cry sad sob tear tears unhappy"],
    ["\u{1F631}", "face screaming in fear epic fearful munch scared scream screamer shocked surprised woah"],
    ["\u{1F616}", "confounded face annoyed confused cringe distraught feels frustrated mad sad"],
    ["\u{1F623}", "persevering face concentrate concentration focus headache persevere"],
    ["\u{1F61E}", "disappointed face awful blame dejected fail losing sad unhappy"],
    ["\u{1F613}", "downcast face with sweat close cold feels headache nervous sad scared yikes"],
    ["\u{1F629}", "weary face crying fail feels hungry mad nooo sad sleepy tired unhappy"],
    ["\u{1F62B}", "tired face cost feels nap sad sneeze"],
    ["\u{1F971}", "yawning face bedtime bored goodnight nap night sleep sleepy tired whatever yawn zzz"],
    ["\u{1F624}", "face with steam from nose anger angry feels fume fuming furious fury mad triumph unhappy won"],
    ["\u{1F621}", "enraged face anger angry feels mad maddening pouting rage red shade unhappy upset"],
    ["\u{1F620}", "angry face anger blame feels frustrated mad maddening rage shade unhappy upset"],
    ["\u{1F92C}", "face with symbols on mouth censor cursing cussing mad pissed swearing"],
    ["\u{1F608}", "smiling face with horns demon devil evil fairy fairytale fantasy purple shade smile tale"],
    ["\u{1F47F}", "angry face with horns demon devil evil fairy fairytale fantasy imp mischievous purple shade tale"],
    ["\u{1F480}", "skull body dead death face fairy fairytale i\u2019m lmao monster tale yolo"],
    ["\u2620\uFE0F", "skull and crossbones bone dead death face monster"],
    ["\u{1F4A9}", "pile of poo bs comic doo dung face fml monster poop smelly smh stink stinks stinky turd"],
    ["\u{1F921}", "clown face"],
    ["\u{1F479}", "ogre creature devil face fairy fairytale fantasy mask monster scary tale"],
    ["\u{1F47A}", "goblin angry creature face fairy fairytale fantasy mask mean monster tale"],
    ["\u{1F47B}", "ghost boo creature excited face fairy fairytale fantasy halloween haunting monster scary silly tale"],
    ["\u{1F47D}\uFE0F", "alien creature extraterrestrial face fairy fairytale fantasy monster space tale ufo"],
    ["\u{1F47E}", "alien monster creature extraterrestrial face fairy fairytale fantasy game gamer games pixelated space tale ufo"],
    ["\u{1F916}", "robot face monster"],
    ["\u{1F63A}", "grinning cat animal face mouth open smile smiling"],
    ["\u{1F638}", "grinning cat with smiling eyes animal eye face grin smile"],
    ["\u{1F639}", "cat with tears of joy animal face laugh laughing lol tear"],
    ["\u{1F63B}", "smiling cat with heart-eyes animal eye face heart love smile"],
    ["\u{1F63C}", "cat with wry smile animal face ironic"],
    ["\u{1F63D}", "kissing cat animal closed eye eyes face kiss"],
    ["\u{1F640}", "weary cat animal face oh surprised"],
    ["\u{1F63F}", "crying cat animal cry face sad tear"],
    ["\u{1F63E}", "pouting cat animal face"],
    ["\u{1F648}", "see-no-evil monkey embarrassed evil face forbidden forgot gesture hide no omg prohibited scared secret smh watch"],
    ["\u{1F649}", "hear-no-evil monkey animal ears evil face forbidden gesture hear listen no not prohibited secret shh tmi"],
    ["\u{1F64A}", "speak-no-evil monkey animal evil face forbidden gesture no not oops prohibited quiet secret speak stealth"],
    ["\u{1F48C}", "love letter heart mail romance valentine"],
    ["\u{1F498}", "heart with arrow 143 adorbs cupid date emotion ily love romance valentine"],
    ["\u{1F49D}", "heart with ribbon 143 anniversary emotion ily kisses valentine xoxo"],
    ["\u{1F496}", "sparkling heart 143 emotion excited good ily kisses morning night sparkle xoxo"],
    ["\u{1F497}", "growing heart 143 emotion excited heartpulse ily kisses muah nervous pulse xoxo"],
    ["\u{1F493}", "beating heart 143 cardio emotion heartbeat ily love pulsating pulse"],
    ["\u{1F49E}", "revolving hearts 143 adorbs anniversary emotion heart"],
    ["\u{1F495}", "two hearts 143 anniversary date dating emotion heart ily kisses love loving xoxo"],
    ["\u{1F49F}", "heart decoration 143 emotion hearth purple white"],
    ["\u2763\uFE0F", "heart exclamation heavy mark punctuation"],
    ["\u{1F494}", "broken heart break crushed emotion heartbroken lonely sad"],
    ["\u2764\uFE0F\u200D\u{1F525}", "heart on fire burn love lust sacred"],
    ["\u2764\uFE0F\u200D\u{1FA79}", "mending heart healthier improving recovering recuperating well"],
    ["\u2764\uFE0F", "red heart emotion love"],
    ["\u{1FA77}", "pink heart 143 adorable cute emotion ily like love special sweet"],
    ["\u{1F9E1}", "orange heart 143"],
    ["\u{1F49B}", "yellow heart 143 cardiac emotion ily love"],
    ["\u{1F49A}", "green heart 143 emotion ily love romantic"],
    ["\u{1F499}", "blue heart 143 emotion ily love romance"],
    ["\u{1FA75}", "light blue heart 143 cute cyan emotion ily like love sky special teal"],
    ["\u{1F49C}", "purple heart 143 bestest emotion ily love"],
    ["\u{1F90E}", "brown heart 143"],
    ["\u{1F5A4}", "black heart evil wicked"],
    ["\u{1FA76}", "grey heart 143 emotion gray ily love silver slate special"],
    ["\u{1F90D}", "white heart 143"],
    ["\u{1F48B}", "kiss mark dating emotion heart kissing lips romance sexy"],
    ["\u{1F4AF}", "hundred points 100 a+ agree clearly definitely faithful fleek full keep perfect point score true truth yup"],
    ["\u{1F4A2}", "anger symbol angry comic mad upset"],
    ["\u{1F4A5}", "collision bomb boom collide comic explode"],
    ["\u{1F4AB}", "dizzy comic shining shooting star stars"],
    ["\u{1F4A6}", "sweat droplets comic drip droplet drops splashing squirt water wet work workout"],
    ["\u{1F4A8}", "dashing away cloud comic dash fart fast go gone gotta running smoke"],
    ["\u{1F573}\uFE0F", "hole"],
    ["\u{1F4AC}", "speech balloon bubble comic dialog message sms talk text typing"],
    ["\u{1F441}\uFE0F\u200D\u{1F5E8}\uFE0F", "eye in speech bubble balloon witness"],
    ["\u{1F5E8}\uFE0F", "left speech bubble balloon dialog"],
    ["\u{1F5EF}\uFE0F", "right anger bubble angry balloon mad"],
    ["\u{1F4AD}", "thought balloon bubble cartoon cloud comic daydream decisions dream idea invent invention realize think thoughts wonder"],
    ["\u{1F4A4}", "zzz comic good goodnight night sleep sleeping sleepy tired"],
    ["\u{1F44B}", "waving hand bye cya g2g greetings gtg hello hey hi later outtie ttfn ttyl wave yo you"],
    ["\u{1F91A}", "raised back of hand backhand"],
    ["\u{1F590}\uFE0F", "hand with fingers splayed finger raised stop"],
    ["\u270B\uFE0F", "raised hand 5 five high stop"],
    ["\u{1F596}", "vulcan salute finger hand hands"],
    ["\u{1FAF1}", "rightwards hand handshake hold reach right rightward shake"],
    ["\u{1FAF2}", "leftwards hand handshake hold left leftward reach shake"],
    ["\u{1FAF3}", "palm down hand dismiss drop dropped pick shoo up"],
    ["\u{1FAF4}", "palm up hand beckon catch come hold know lift me offer tell"],
    ["\u{1FAF7}", "leftwards pushing hand block five halt high hold leftward pause push refuse slap stop wait"],
    ["\u{1FAF8}", "rightwards pushing hand block five halt high hold pause push refuse rightward slap stop wait"],
    ["\u{1F44C}", "ok hand awesome bet dope fleek fosho got gotcha legit okay pinch rad sure sweet three"],
    ["\u{1F90C}", "pinched fingers gesture hand hold huh interrogation patience relax sarcastic ugh what zip"],
    ["\u{1F90F}", "pinching hand amount bit fingers little small sort"],
    ["\u270C\uFE0F", "victory hand peace v"],
    ["\u{1F91E}", "crossed fingers cross finger hand luck"],
    ["\u{1FAF0}", "hand with index finger and thumb crossed <3 expensive heart love money snap"],
    ["\u{1F91F}", "love-you gesture fingers hand ily love three you"],
    ["\u{1F918}", "sign of the horns finger hand rock-on"],
    ["\u{1F919}", "call me hand hang loose shaka"],
    ["\u{1F448}\uFE0F", "backhand index pointing left finger hand point"],
    ["\u{1F449}\uFE0F", "backhand index pointing right finger hand point"],
    ["\u{1F446}\uFE0F", "backhand index pointing up finger hand point"],
    ["\u{1F595}", "middle finger hand"],
    ["\u{1F447}\uFE0F", "backhand index pointing down finger hand point"],
    ["\u261D\uFE0F", "index pointing up finger hand point this"],
    ["\u{1FAF5}", "index pointing at the viewer finger hand poke you"],
    ["\u{1F44D}\uFE0F", "thumbs up +1 good hand like thumb yes"],
    ["\u{1F44E}\uFE0F", "thumbs down -1 bad dislike good hand no nope thumb"],
    ["\u270A\uFE0F", "raised fist clenched hand punch solidarity"],
    ["\u{1F44A}", "oncoming fist absolutely agree boom bro bruh bump clenched correct hand knuckle pound punch rock ttyl"],
    ["\u{1F91B}", "left-facing fist leftwards"],
    ["\u{1F91C}", "right-facing fist rightwards"],
    ["\u{1F44F}", "clapping hands applause approval awesome clap congrats congratulations excited good great hand homie job nice prayed well yay"],
    ["\u{1F64C}", "raising hands celebration gesture hand hooray praise raised"],
    ["\u{1FAF6}", "heart hands <3 love you"],
    ["\u{1F450}", "open hands hand hug jazz swerve"],
    ["\u{1F932}", "palms up together cupped dua hands pray prayer wish"],
    ["\u{1F91D}", "handshake agreement deal hand meeting shake"],
    ["\u{1F64F}", "folded hands appreciate ask beg blessed bow cmon five gesture hand high please pray thanks thx"],
    ["\u270D\uFE0F", "writing hand write"],
    ["\u{1F485}", "nail polish bored care cosmetics done makeup manicure whatever"],
    ["\u{1F933}", "selfie camera phone"],
    ["\u{1F4AA}", "flexed biceps arm beast bench bodybuilder bro curls flex gains gym jacked muscle press ripped strong weightlift"],
    ["\u{1F9BE}", "mechanical arm accessibility prosthetic"],
    ["\u{1F9BF}", "mechanical leg accessibility prosthetic"],
    ["\u{1F9B5}", "leg bent foot kick knee limb"],
    ["\u{1F9B6}", "foot ankle feet kick stomp"],
    ["\u{1F442}\uFE0F", "ear body ears hear hearing listen listening sound"],
    ["\u{1F9BB}", "ear with hearing aid accessibility hard"],
    ["\u{1F443}", "nose body noses nosey odor smell smells"],
    ["\u{1F9E0}", "brain intelligent smart"],
    ["\u{1FAC0}", "anatomical heart beat cardiology heartbeat organ pulse real red"],
    ["\u{1FAC1}", "lungs breath breathe exhalation inhalation lung organ respiration"],
    ["\u{1F9B7}", "tooth dentist pearly teeth white"],
    ["\u{1F9B4}", "bone bones dog skeleton wishbone"],
    ["\u{1F440}", "eyes body eye face googly look looking omg peep see seeing"],
    ["\u{1F441}\uFE0F", "eye 1 body one"],
    ["\u{1F445}", "tongue body lick slurp"],
    ["\u{1F444}", "mouth beauty body kiss kissing lips lipstick"],
    ["\u{1FAE6}", "biting lip anxious bite fear flirt flirting kiss lipstick nervous sexy uncomfortable worried worry"],
    ["\u{1F476}", "baby babies children goo infant newborn pregnant young"],
    ["\u{1F9D2}", "child bright-eyed grandchild kid young younger"],
    ["\u{1F466}", "boy bright-eyed child grandson kid son young younger"],
    ["\u{1F467}", "girl bright-eyed child daughter granddaughter kid virgo young younger zodiac"],
    ["\u{1F9D1}", "person adult"],
    ["\u{1F471}", "person: blond hair blond-haired human person"],
    ["\u{1F468}", "man adult bro"],
    ["\u{1F9D4}", "person: beard bearded person whiskers"],
    ["\u{1F9D4}\u200D\u2642\uFE0F", "man: beard bearded man whiskers"],
    ["\u{1F9D4}\u200D\u2640\uFE0F", "woman: beard bearded whiskers woman"],
    ["\u{1F468}\u200D\u{1F9B0}", "man: red hair adult bro man"],
    ["\u{1F468}\u200D\u{1F9B1}", "man: curly hair adult bro man"],
    ["\u{1F468}\u200D\u{1F9B3}", "man: white hair adult bro man"],
    ["\u{1F468}\u200D\u{1F9B2}", "man: bald adult bro man"],
    ["\u{1F469}", "woman adult lady"],
    ["\u{1F469}\u200D\u{1F9B0}", "woman: red hair adult lady woman"],
    ["\u{1F9D1}\u200D\u{1F9B0}", "person: red hair adult person"],
    ["\u{1F469}\u200D\u{1F9B1}", "woman: curly hair adult lady woman"],
    ["\u{1F9D1}\u200D\u{1F9B1}", "person: curly hair adult person"],
    ["\u{1F469}\u200D\u{1F9B3}", "woman: white hair adult lady woman"],
    ["\u{1F9D1}\u200D\u{1F9B3}", "person: white hair adult person"],
    ["\u{1F469}\u200D\u{1F9B2}", "woman: bald adult lady woman"],
    ["\u{1F9D1}\u200D\u{1F9B2}", "person: bald adult person"],
    ["\u{1F471}\u200D\u2640\uFE0F", "woman: blond hair blond-haired blonde woman"],
    ["\u{1F471}\u200D\u2642\uFE0F", "man: blond hair blond-haired man"],
    ["\u{1F9D3}", "older person adult elderly grandparent old wise"],
    ["\u{1F474}", "old man adult bald elderly gramps grandfather grandpa wise"],
    ["\u{1F475}", "old woman adult elderly grandma grandmother granny lady wise"],
    ["\u{1F64D}", "person frowning annoyed disappointed disgruntled disturbed frown frustrated gesture irritated upset"],
    ["\u{1F64D}\u200D\u2642\uFE0F", "man frowning annoyed disappointed disgruntled disturbed frown frustrated gesture irritated upset"],
    ["\u{1F64D}\u200D\u2640\uFE0F", "woman frowning annoyed disappointed disgruntled disturbed frown frustrated gesture irritated upset"],
    ["\u{1F64E}", "person pouting disappointed downtrodden frown grimace scowl sulk upset whine"],
    ["\u{1F64E}\u200D\u2642\uFE0F", "man pouting disappointed downtrodden frown grimace scowl sulk upset whine"],
    ["\u{1F64E}\u200D\u2640\uFE0F", "woman pouting disappointed downtrodden frown grimace scowl sulk upset whine"],
    ["\u{1F645}", "person gesturing no forbidden gesture hand not prohibit"],
    ["\u{1F645}\u200D\u2642\uFE0F", "man gesturing no forbidden gesture hand not prohibit"],
    ["\u{1F645}\u200D\u2640\uFE0F", "woman gesturing no forbidden gesture hand not prohibit"],
    ["\u{1F646}", "person gesturing ok exercise gesture hand omg"],
    ["\u{1F646}\u200D\u2642\uFE0F", "man gesturing ok exercise gesture hand omg"],
    ["\u{1F646}\u200D\u2640\uFE0F", "woman gesturing ok exercise gesture hand omg"],
    ["\u{1F481}", "person tipping hand fetch flick flip gossip sarcasm sarcastic sassy seriously whatever"],
    ["\u{1F481}\u200D\u2642\uFE0F", "man tipping hand fetch flick flip gossip sarcasm sarcastic sassy seriously whatever"],
    ["\u{1F481}\u200D\u2640\uFE0F", "woman tipping hand fetch flick flip gossip sarcasm sarcastic sassy seriously whatever"],
    ["\u{1F64B}", "person raising hand gesture here know me pick question raise"],
    ["\u{1F64B}\u200D\u2642\uFE0F", "man raising hand gesture here know me pick question raise"],
    ["\u{1F64B}\u200D\u2640\uFE0F", "woman raising hand gesture here know me pick question raise"],
    ["\u{1F9CF}", "deaf person accessibility ear gesture hear"],
    ["\u{1F9CF}\u200D\u2642\uFE0F", "deaf man accessibility ear gesture hear"],
    ["\u{1F9CF}\u200D\u2640\uFE0F", "deaf woman accessibility ear gesture hear"],
    ["\u{1F647}", "person bowing apology ask beg bow favor forgive gesture meditate meditation pity regret sorry"],
    ["\u{1F647}\u200D\u2642\uFE0F", "man bowing apology ask beg bow favor forgive gesture meditate meditation pity regret sorry"],
    ["\u{1F647}\u200D\u2640\uFE0F", "woman bowing apology ask beg bow favor forgive gesture meditate meditation pity regret sorry"],
    ["\u{1F926}", "person facepalming again bewilder disbelief exasperation facepalm no not oh omg shock smh"],
    ["\u{1F926}\u200D\u2642\uFE0F", "man facepalming again bewilder disbelief exasperation facepalm no not oh omg shock smh"],
    ["\u{1F926}\u200D\u2640\uFE0F", "woman facepalming again bewilder disbelief exasperation facepalm no not oh omg shock smh"],
    ["\u{1F937}", "person shrugging doubt dunno guess idk ignorance indifference knows maybe shrug whatever who"],
    ["\u{1F937}\u200D\u2642\uFE0F", "man shrugging doubt dunno guess idk ignorance indifference knows maybe shrug whatever who"],
    ["\u{1F937}\u200D\u2640\uFE0F", "woman shrugging doubt dunno guess idk ignorance indifference knows maybe shrug whatever who"],
    ["\u{1F9D1}\u200D\u2695\uFE0F", "health worker doctor healthcare nurse therapist"],
    ["\u{1F468}\u200D\u2695\uFE0F", "man health worker doctor healthcare nurse therapist"],
    ["\u{1F469}\u200D\u2695\uFE0F", "woman health worker doctor healthcare nurse therapist"],
    ["\u{1F9D1}\u200D\u{1F393}", "student graduate"],
    ["\u{1F468}\u200D\u{1F393}", "man student graduate"],
    ["\u{1F469}\u200D\u{1F393}", "woman student graduate"],
    ["\u{1F9D1}\u200D\u{1F3EB}", "teacher instructor lecturer professor"],
    ["\u{1F468}\u200D\u{1F3EB}", "man teacher instructor lecturer professor"],
    ["\u{1F469}\u200D\u{1F3EB}", "woman teacher instructor lecturer professor"],
    ["\u{1F9D1}\u200D\u2696\uFE0F", "judge justice law scales"],
    ["\u{1F468}\u200D\u2696\uFE0F", "man judge justice law scales"],
    ["\u{1F469}\u200D\u2696\uFE0F", "woman judge justice law scales"],
    ["\u{1F9D1}\u200D\u{1F33E}", "farmer gardener rancher"],
    ["\u{1F468}\u200D\u{1F33E}", "man farmer gardener rancher"],
    ["\u{1F469}\u200D\u{1F33E}", "woman farmer gardener rancher"],
    ["\u{1F9D1}\u200D\u{1F373}", "cook chef"],
    ["\u{1F468}\u200D\u{1F373}", "man cook chef"],
    ["\u{1F469}\u200D\u{1F373}", "woman cook chef"],
    ["\u{1F9D1}\u200D\u{1F527}", "mechanic electrician plumber tradesperson"],
    ["\u{1F468}\u200D\u{1F527}", "man mechanic electrician plumber tradesperson"],
    ["\u{1F469}\u200D\u{1F527}", "woman mechanic electrician plumber tradesperson"],
    ["\u{1F9D1}\u200D\u{1F3ED}", "factory worker assembly industrial"],
    ["\u{1F468}\u200D\u{1F3ED}", "man factory worker assembly industrial"],
    ["\u{1F469}\u200D\u{1F3ED}", "woman factory worker assembly industrial"],
    ["\u{1F9D1}\u200D\u{1F4BC}", "office worker architect business manager white-collar"],
    ["\u{1F468}\u200D\u{1F4BC}", "man office worker architect business manager white-collar"],
    ["\u{1F469}\u200D\u{1F4BC}", "woman office worker architect business manager white-collar"],
    ["\u{1F9D1}\u200D\u{1F52C}", "scientist biologist chemist engineer mathematician physicist"],
    ["\u{1F468}\u200D\u{1F52C}", "man scientist biologist chemist engineer mathematician physicist"],
    ["\u{1F469}\u200D\u{1F52C}", "woman scientist biologist chemist engineer mathematician physicist"],
    ["\u{1F9D1}\u200D\u{1F4BB}", "technologist coder computer developer inventor software"],
    ["\u{1F468}\u200D\u{1F4BB}", "man technologist coder computer developer inventor software"],
    ["\u{1F469}\u200D\u{1F4BB}", "woman technologist coder computer developer inventor software"],
    ["\u{1F9D1}\u200D\u{1F3A4}", "singer actor entertainer rock rockstar star"],
    ["\u{1F468}\u200D\u{1F3A4}", "man singer actor entertainer rock rockstar star"],
    ["\u{1F469}\u200D\u{1F3A4}", "woman singer actor entertainer rock rockstar star"],
    ["\u{1F9D1}\u200D\u{1F3A8}", "artist palette"],
    ["\u{1F468}\u200D\u{1F3A8}", "man artist palette"],
    ["\u{1F469}\u200D\u{1F3A8}", "woman artist palette"],
    ["\u{1F9D1}\u200D\u2708\uFE0F", "pilot plane"],
    ["\u{1F468}\u200D\u2708\uFE0F", "man pilot plane"],
    ["\u{1F469}\u200D\u2708\uFE0F", "woman pilot plane"],
    ["\u{1F9D1}\u200D\u{1F680}", "astronaut rocket space"],
    ["\u{1F468}\u200D\u{1F680}", "man astronaut rocket space"],
    ["\u{1F469}\u200D\u{1F680}", "woman astronaut rocket space"],
    ["\u{1F9D1}\u200D\u{1F692}", "firefighter fire firetruck"],
    ["\u{1F468}\u200D\u{1F692}", "man firefighter fire firetruck"],
    ["\u{1F469}\u200D\u{1F692}", "woman firefighter fire firetruck"],
    ["\u{1F46E}", "police officer apprehend arrest citation cop law over pulled undercover"],
    ["\u{1F46E}\u200D\u2642\uFE0F", "man police officer apprehend arrest citation cop law over pulled undercover"],
    ["\u{1F46E}\u200D\u2640\uFE0F", "woman police officer apprehend arrest citation cop law over pulled undercover"],
    ["\u{1F575}\uFE0F", "detective sleuth spy"],
    ["\u{1F575}\uFE0F\u200D\u2642\uFE0F", "man detective sleuth spy"],
    ["\u{1F575}\uFE0F\u200D\u2640\uFE0F", "woman detective sleuth spy"],
    ["\u{1F482}", "guard buckingham helmet london palace"],
    ["\u{1F482}\u200D\u2642\uFE0F", "man guard buckingham helmet london palace"],
    ["\u{1F482}\u200D\u2640\uFE0F", "woman guard buckingham helmet london palace"],
    ["\u{1F977}", "ninja assassin fight fighter hidden person secret skills sly soldier stealth war"],
    ["\u{1F477}", "construction worker build fix hardhat hat man person rebuild remodel repair work"],
    ["\u{1F477}\u200D\u2642\uFE0F", "man construction worker build fix hardhat hat rebuild remodel repair work"],
    ["\u{1F477}\u200D\u2640\uFE0F", "woman construction worker build fix hardhat hat man rebuild remodel repair work"],
    ["\u{1FAC5}", "person with crown monarch noble regal royal royalty"],
    ["\u{1F934}", "prince crown fairy fairytale fantasy king royal royalty tale"],
    ["\u{1F478}", "princess crown fairy fairytale fantasy queen royal royalty tale"],
    ["\u{1F473}", "person wearing turban"],
    ["\u{1F473}\u200D\u2642\uFE0F", "man wearing turban"],
    ["\u{1F473}\u200D\u2640\uFE0F", "woman wearing turban"],
    ["\u{1F472}", "person with skullcap cap chinese gua guapi hat mao pi"],
    ["\u{1F9D5}", "woman with headscarf bandana head hijab kerchief mantilla tichel"],
    ["\u{1F935}", "person in tuxedo formal wedding"],
    ["\u{1F935}\u200D\u2642\uFE0F", "man in tuxedo formal groom wedding"],
    ["\u{1F935}\u200D\u2640\uFE0F", "woman in tuxedo formal wedding"],
    ["\u{1F470}", "person with veil wedding"],
    ["\u{1F470}\u200D\u2642\uFE0F", "man with veil wedding"],
    ["\u{1F470}\u200D\u2640\uFE0F", "woman with veil bride wedding"],
    ["\u{1F930}", "pregnant woman"],
    ["\u{1FAC3}", "pregnant man belly bloated full overeat"],
    ["\u{1FAC4}", "pregnant person belly bloated full overeat stuffed"],
    ["\u{1F931}", "breast-feeding baby breast feeding mom mother nursing woman"],
    ["\u{1F469}\u200D\u{1F37C}", "woman feeding baby feed mom mother nanny newborn nursing"],
    ["\u{1F468}\u200D\u{1F37C}", "man feeding baby dad father feed nanny newborn nursing"],
    ["\u{1F9D1}\u200D\u{1F37C}", "person feeding baby feed nanny newborn nursing parent"],
    ["\u{1F47C}", "baby angel church face fairy fairytale fantasy tale"],
    ["\u{1F385}", "santa claus celebration christmas fairy fantasy father holiday merry tale xmas"],
    ["\u{1F936}", "mrs. claus celebration christmas fairy fantasy holiday merry mother mrs santa tale xmas"],
    ["\u{1F9D1}\u200D\u{1F384}", "mx claus celebration christmas fairy fantasy holiday merry santa tale xmas"],
    ["\u{1F9B8}", "superhero good hero superpower"],
    ["\u{1F9B8}\u200D\u2642\uFE0F", "man superhero good hero superpower"],
    ["\u{1F9B8}\u200D\u2640\uFE0F", "woman superhero good hero heroine superpower"],
    ["\u{1F9B9}", "supervillain bad criminal evil superpower villain"],
    ["\u{1F9B9}\u200D\u2642\uFE0F", "man supervillain bad criminal evil superpower villain"],
    ["\u{1F9B9}\u200D\u2640\uFE0F", "woman supervillain bad criminal evil superpower villain"],
    ["\u{1F9D9}", "mage fantasy magic play sorcerer sorceress sorcery spell summon witch wizard"],
    ["\u{1F9D9}\u200D\u2642\uFE0F", "man mage fantasy magic play sorcerer sorceress sorcery spell summon witch wizard"],
    ["\u{1F9D9}\u200D\u2640\uFE0F", "woman mage fantasy magic play sorcerer sorceress sorcery spell summon witch wizard"],
    ["\u{1F9DA}", "fairy fairytale fantasy myth person pixie tale wings"],
    ["\u{1F9DA}\u200D\u2642\uFE0F", "man fairy fairytale fantasy myth oberon person pixie puck tale wings"],
    ["\u{1F9DA}\u200D\u2640\uFE0F", "woman fairy fairytale fantasy myth person pixie tale titania wings"],
    ["\u{1F9DB}", "vampire blood dracula fangs halloween scary supernatural teeth undead"],
    ["\u{1F9DB}\u200D\u2642\uFE0F", "man vampire blood fangs halloween scary supernatural teeth undead"],
    ["\u{1F9DB}\u200D\u2640\uFE0F", "woman vampire blood fangs halloween scary supernatural teeth undead"],
    ["\u{1F9DC}", "merperson creature fairytale folklore ocean sea siren trident"],
    ["\u{1F9DC}\u200D\u2642\uFE0F", "merman creature fairytale folklore neptune ocean poseidon sea siren trident triton"],
    ["\u{1F9DC}\u200D\u2640\uFE0F", "mermaid creature fairytale folklore merwoman ocean sea siren trident"],
    ["\u{1F9DD}", "elf elves enchantment fantasy folklore magic magical myth"],
    ["\u{1F9DD}\u200D\u2642\uFE0F", "man elf elves enchantment fantasy folklore magic magical myth"],
    ["\u{1F9DD}\u200D\u2640\uFE0F", "woman elf elves enchantment fantasy folklore magic magical myth"],
    ["\u{1F9DE}", "genie djinn fantasy jinn lamp myth rub wishes"],
    ["\u{1F9DE}\u200D\u2642\uFE0F", "man genie djinn fantasy jinn lamp myth rub wishes"],
    ["\u{1F9DE}\u200D\u2640\uFE0F", "woman genie djinn fantasy jinn lamp myth rub wishes"],
    ["\u{1F9DF}", "zombie apocalypse dead halloween horror scary undead walking"],
    ["\u{1F9DF}\u200D\u2642\uFE0F", "man zombie apocalypse dead halloween horror scary undead walking"],
    ["\u{1F9DF}\u200D\u2640\uFE0F", "woman zombie apocalypse dead halloween horror scary undead walking"],
    ["\u{1F9CC}", "troll fairy fantasy monster tale trolling"],
    ["\u{1F486}", "person getting massage face headache relax relaxing salon soothe spa tension therapy treatment"],
    ["\u{1F486}\u200D\u2642\uFE0F", "man getting massage face headache relax relaxing salon soothe spa tension therapy treatment"],
    ["\u{1F486}\u200D\u2640\uFE0F", "woman getting massage face headache relax relaxing salon soothe spa tension therapy treatment"],
    ["\u{1F487}", "person getting haircut barber beauty chop cosmetology cut groom hair parlor shears style"],
    ["\u{1F487}\u200D\u2642\uFE0F", "man getting haircut barber beauty chop cosmetology cut groom hair parlor person shears style"],
    ["\u{1F487}\u200D\u2640\uFE0F", "woman getting haircut barber beauty chop cosmetology cut groom hair parlor person shears style"],
    ["\u{1F6B6}", "person walking amble gait hike man pace pedestrian stride stroll walk"],
    ["\u{1F6B6}\u200D\u2642\uFE0F", "man walking amble gait hike pace pedestrian stride stroll walk"],
    ["\u{1F6B6}\u200D\u2640\uFE0F", "woman walking amble gait hike man pace pedestrian stride stroll walk"],
    ["\u{1F6B6}\u200D\u27A1\uFE0F", "person walking: facing right amble gait hike man pace pedestrian stride stroll walk walking"],
    ["\u{1F6B6}\u200D\u2640\uFE0F\u200D\u27A1\uFE0F", "woman walking: facing right amble gait hike man pace pedestrian stride stroll walk walking"],
    ["\u{1F6B6}\u200D\u2642\uFE0F\u200D\u27A1\uFE0F", "man walking: facing right amble gait hike pace pedestrian stride stroll walk walking"],
    ["\u{1F9CD}", "person standing stand"],
    ["\u{1F9CD}\u200D\u2642\uFE0F", "man standing stand"],
    ["\u{1F9CD}\u200D\u2640\uFE0F", "woman standing stand"],
    ["\u{1F9CE}", "person kneeling kneel knees"],
    ["\u{1F9CE}\u200D\u2642\uFE0F", "man kneeling kneel knees"],
    ["\u{1F9CE}\u200D\u2640\uFE0F", "woman kneeling kneel knees"],
    ["\u{1F9CE}\u200D\u27A1\uFE0F", "person kneeling: facing right kneel kneeling knees"],
    ["\u{1F9CE}\u200D\u2640\uFE0F\u200D\u27A1\uFE0F", "woman kneeling: facing right kneel kneeling knees"],
    ["\u{1F9CE}\u200D\u2642\uFE0F\u200D\u27A1\uFE0F", "man kneeling: facing right kneel kneeling knees"],
    ["\u{1F9D1}\u200D\u{1F9AF}", "person with white cane accessibility blind probing"],
    ["\u{1F9D1}\u200D\u{1F9AF}\u200D\u27A1\uFE0F", "person with white cane: facing right accessibility blind cane probing"],
    ["\u{1F468}\u200D\u{1F9AF}", "man with white cane accessibility blind probing"],
    ["\u{1F468}\u200D\u{1F9AF}\u200D\u27A1\uFE0F", "man with white cane: facing right accessibility blind cane probing"],
    ["\u{1F469}\u200D\u{1F9AF}", "woman with white cane accessibility blind probing"],
    ["\u{1F469}\u200D\u{1F9AF}\u200D\u27A1\uFE0F", "woman with white cane: facing right accessibility blind cane probing"],
    ["\u{1F9D1}\u200D\u{1F9BC}", "person in motorized wheelchair accessibility"],
    ["\u{1F9D1}\u200D\u{1F9BC}\u200D\u27A1\uFE0F", "person in motorized wheelchair: facing right accessibility wheelchair"],
    ["\u{1F468}\u200D\u{1F9BC}", "man in motorized wheelchair accessibility"],
    ["\u{1F468}\u200D\u{1F9BC}\u200D\u27A1\uFE0F", "man in motorized wheelchair: facing right accessibility wheelchair"],
    ["\u{1F469}\u200D\u{1F9BC}", "woman in motorized wheelchair accessibility"],
    ["\u{1F469}\u200D\u{1F9BC}\u200D\u27A1\uFE0F", "woman in motorized wheelchair: facing right accessibility wheelchair"],
    ["\u{1F9D1}\u200D\u{1F9BD}", "person in manual wheelchair accessibility"],
    ["\u{1F9D1}\u200D\u{1F9BD}\u200D\u27A1\uFE0F", "person in manual wheelchair: facing right accessibility wheelchair"],
    ["\u{1F468}\u200D\u{1F9BD}", "man in manual wheelchair accessibility"],
    ["\u{1F468}\u200D\u{1F9BD}\u200D\u27A1\uFE0F", "man in manual wheelchair: facing right accessibility wheelchair"],
    ["\u{1F469}\u200D\u{1F9BD}", "woman in manual wheelchair accessibility"],
    ["\u{1F469}\u200D\u{1F9BD}\u200D\u27A1\uFE0F", "woman in manual wheelchair: facing right accessibility wheelchair"],
    ["\u{1F3C3}", "person running fast hurry marathon move quick race racing run rush speed"],
    ["\u{1F3C3}\u200D\u2642\uFE0F", "man running fast hurry marathon move quick race racing run rush speed"],
    ["\u{1F3C3}\u200D\u2640\uFE0F", "woman running fast hurry marathon move quick race racing run rush speed"],
    ["\u{1F3C3}\u200D\u27A1\uFE0F", "person running: facing right fast hurry marathon move quick race racing run rush speed"],
    ["\u{1F3C3}\u200D\u2640\uFE0F\u200D\u27A1\uFE0F", "woman running: facing right fast hurry marathon move quick race racing run rush speed"],
    ["\u{1F3C3}\u200D\u2642\uFE0F\u200D\u27A1\uFE0F", "man running: facing right fast hurry marathon move quick race racing run rush speed"],
    ["\u{1F483}", "woman dancing dance dancer elegant festive flair flamenco groove let\u2019s salsa tango"],
    ["\u{1F57A}", "man dancing dance dancer elegant festive flair flamenco groove let\u2019s salsa tango"],
    ["\u{1F574}\uFE0F", "person in suit levitating business"],
    ["\u{1F46F}", "people with bunny ears bestie bff counterpart dancer double ear identical pair party partying soulmate twin twinsies"],
    ["\u{1F46F}\u200D\u2642\uFE0F", "men with bunny ears bestie bff counterpart dancer double ear identical pair party partying people soulmate twin twinsies"],
    ["\u{1F46F}\u200D\u2640\uFE0F", "women with bunny ears bestie bff counterpart dancer double ear identical pair party partying people soulmate twin twinsies"],
    ["\u{1F9D6}", "person in steamy room day luxurious pamper relax sauna spa steam steambath unwind"],
    ["\u{1F9D6}\u200D\u2642\uFE0F", "man in steamy room day luxurious pamper relax sauna spa steam steambath unwind"],
    ["\u{1F9D6}\u200D\u2640\uFE0F", "woman in steamy room day luxurious pamper relax sauna spa steam steambath unwind"],
    ["\u{1F9D7}", "person climbing climb climber mountain rock scale up"],
    ["\u{1F9D7}\u200D\u2642\uFE0F", "man climbing climb climber mountain rock scale up"],
    ["\u{1F9D7}\u200D\u2640\uFE0F", "woman climbing climb climber mountain rock scale up"],
    ["\u{1F93A}", "person fencing fencer sword"],
    ["\u{1F3C7}", "horse racing jockey racehorse riding sport"],
    ["\u26F7\uFE0F", "skier ski snow"],
    ["\u{1F3C2}\uFE0F", "snowboarder ski snow snowboard sport"],
    ["\u{1F3CC}\uFE0F", "person golfing ball birdie caddy driving golf green pga putt range tee"],
    ["\u{1F3CC}\uFE0F\u200D\u2642\uFE0F", "man golfing ball birdie caddy driving golf green pga putt range tee"],
    ["\u{1F3CC}\uFE0F\u200D\u2640\uFE0F", "woman golfing ball birdie caddy driving golf green pga putt range tee"],
    ["\u{1F3C4}\uFE0F", "person surfing beach ocean sport surf surfer swell waves"],
    ["\u{1F3C4}\u200D\u2642\uFE0F", "man surfing beach ocean sport surf surfer swell waves"],
    ["\u{1F3C4}\u200D\u2640\uFE0F", "woman surfing beach ocean person sport surf surfer swell waves"],
    ["\u{1F6A3}", "person rowing boat canoe cruise fishing lake oar paddle raft river row rowboat"],
    ["\u{1F6A3}\u200D\u2642\uFE0F", "man rowing boat canoe cruise fishing lake oar paddle raft river row rowboat"],
    ["\u{1F6A3}\u200D\u2640\uFE0F", "woman rowing boat canoe cruise fishing lake oar paddle raft river row rowboat"],
    ["\u{1F3CA}\uFE0F", "person swimming freestyle sport swim swimmer triathlon"],
    ["\u{1F3CA}\u200D\u2642\uFE0F", "man swimming freestyle sport swim swimmer triathlon"],
    ["\u{1F3CA}\u200D\u2640\uFE0F", "woman swimming freestyle man sport swim swimmer triathlon"],
    ["\u26F9\uFE0F", "person bouncing ball athletic basketball championship dribble net player throw"],
    ["\u26F9\uFE0F\u200D\u2642\uFE0F", "man bouncing ball athletic basketball championship dribble net player throw"],
    ["\u26F9\uFE0F\u200D\u2640\uFE0F", "woman bouncing ball athletic basketball championship dribble net player throw"],
    ["\u{1F3CB}\uFE0F", "person lifting weights barbell bodybuilder deadlift lifter powerlifting weight weightlifter workout"],
    ["\u{1F3CB}\uFE0F\u200D\u2642\uFE0F", "man lifting weights barbell bodybuilder deadlift lifter powerlifting weight weightlifter workout"],
    ["\u{1F3CB}\uFE0F\u200D\u2640\uFE0F", "woman lifting weights barbell bodybuilder deadlift lifter powerlifting weight weightlifter workout"],
    ["\u{1F6B4}", "person biking bicycle bicyclist bike cycle cyclist riding sport"],
    ["\u{1F6B4}\u200D\u2642\uFE0F", "man biking bicycle bicyclist bike cycle cyclist riding sport"],
    ["\u{1F6B4}\u200D\u2640\uFE0F", "woman biking bicycle bicyclist bike cycle cyclist riding sport"],
    ["\u{1F6B5}", "person mountain biking bicycle bicyclist bike cycle cyclist riding sport"],
    ["\u{1F6B5}\u200D\u2642\uFE0F", "man mountain biking bicycle bicyclist bike cycle cyclist riding sport"],
    ["\u{1F6B5}\u200D\u2640\uFE0F", "woman mountain biking bicycle bicyclist bike cycle cyclist riding sport"],
    ["\u{1F938}", "person cartwheeling active cartwheel excited flip gymnastics happy somersault"],
    ["\u{1F938}\u200D\u2642\uFE0F", "man cartwheeling active cartwheel excited flip gymnastics happy somersault"],
    ["\u{1F938}\u200D\u2640\uFE0F", "woman cartwheeling active cartwheel excited flip gymnastics happy somersault"],
    ["\u{1F93C}", "people wrestling combat duel grapple ring tournament wrestle"],
    ["\u{1F93C}\u200D\u2642\uFE0F", "men wrestling combat duel grapple ring tournament wrestle"],
    ["\u{1F93C}\u200D\u2640\uFE0F", "women wrestling combat duel grapple ring tournament wrestle"],
    ["\u{1F93D}", "person playing water polo sport swimming waterpolo"],
    ["\u{1F93D}\u200D\u2642\uFE0F", "man playing water polo sport swimming waterpolo"],
    ["\u{1F93D}\u200D\u2640\uFE0F", "woman playing water polo sport swimming waterpolo"],
    ["\u{1F93E}", "person playing handball athletics ball catch chuck hurl lob pitch sport throw toss"],
    ["\u{1F93E}\u200D\u2642\uFE0F", "man playing handball athletics ball catch chuck hurl lob pitch sport throw toss"],
    ["\u{1F93E}\u200D\u2640\uFE0F", "woman playing handball athletics ball catch chuck hurl lob pitch sport throw toss"],
    ["\u{1F939}", "person juggling act balance balancing handle juggle manage multitask skill"],
    ["\u{1F939}\u200D\u2642\uFE0F", "man juggling act balance balancing handle juggle manage multitask skill"],
    ["\u{1F939}\u200D\u2640\uFE0F", "woman juggling act balance balancing handle juggle manage multitask skill"],
    ["\u{1F9D8}", "person in lotus position cross legged legs meditation peace relax serenity yoga yogi zen"],
    ["\u{1F9D8}\u200D\u2642\uFE0F", "man in lotus position cross legged legs meditation peace relax serenity yoga yogi zen"],
    ["\u{1F9D8}\u200D\u2640\uFE0F", "woman in lotus position cross legged legs meditation peace relax serenity yoga yogi zen"],
    ["\u{1F6C0}", "person taking bath bathtub tub"],
    ["\u{1F6CC}", "person in bed bedtime good goodnight hotel nap night sleep tired zzz"],
    ["\u{1F9D1}\u200D\u{1F91D}\u200D\u{1F9D1}", "people holding hands bae bestie bff couple dating flirt friends hand hold twins"],
    ["\u{1F46D}", "women holding hands bae bestie bff couple dating flirt friends girls hand hold sisters twins"],
    ["\u{1F46B}", "woman and man holding hands bae bestie bff couple dating flirt friends hand hold twins"],
    ["\u{1F46C}", "men holding hands bae bestie bff boys brothers couple dating flirt friends hand hold twins"],
    ["\u{1F48F}", "kiss anniversary babe bae couple date dating heart love mwah person romance together xoxo"],
    ["\u{1F469}\u200D\u2764\uFE0F\u200D\u{1F48B}\u200D\u{1F468}", "kiss: woman, man anniversary babe bae couple date dating heart kiss love mwah person romance together woman xoxo"],
    ["\u{1F468}\u200D\u2764\uFE0F\u200D\u{1F48B}\u200D\u{1F468}", "kiss: man, man anniversary babe bae couple date dating heart kiss love mwah person romance together xoxo"],
    ["\u{1F469}\u200D\u2764\uFE0F\u200D\u{1F48B}\u200D\u{1F469}", "kiss: woman, woman anniversary babe bae couple date dating heart kiss love mwah person romance together xoxo"],
    ["\u{1F491}", "couple with heart anniversary babe bae dating kiss love person relationship romance together you"],
    ["\u{1F469}\u200D\u2764\uFE0F\u200D\u{1F468}", "couple with heart: woman, man anniversary babe bae dating heart kiss love person relationship romance together woman you"],
    ["\u{1F468}\u200D\u2764\uFE0F\u200D\u{1F468}", "couple with heart: man, man anniversary babe bae dating heart kiss love person relationship romance together you"],
    ["\u{1F469}\u200D\u2764\uFE0F\u200D\u{1F469}", "couple with heart: woman, woman anniversary babe bae dating heart kiss love person relationship romance together you"],
    ["\u{1F468}\u200D\u{1F469}\u200D\u{1F466}", "family: man, woman, boy child family man woman"],
    ["\u{1F468}\u200D\u{1F469}\u200D\u{1F467}", "family: man, woman, girl child family man woman"],
    ["\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}", "family: man, woman, girl, boy child family girl man woman"],
    ["\u{1F468}\u200D\u{1F469}\u200D\u{1F466}\u200D\u{1F466}", "family: man, woman, boy, boy child family man woman"],
    ["\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F467}", "family: man, woman, girl, girl child family man woman"],
    ["\u{1F468}\u200D\u{1F468}\u200D\u{1F466}", "family: man, boy child family man"],
    ["\u{1F468}\u200D\u{1F468}\u200D\u{1F467}", "family: man, girl child family man"],
    ["\u{1F468}\u200D\u{1F468}\u200D\u{1F467}\u200D\u{1F466}", "family: man, girl, boy child family girl man"],
    ["\u{1F468}\u200D\u{1F468}\u200D\u{1F466}\u200D\u{1F466}", "family: man, boy, boy child family man"],
    ["\u{1F468}\u200D\u{1F468}\u200D\u{1F467}\u200D\u{1F467}", "family: man, girl, girl child family man"],
    ["\u{1F469}\u200D\u{1F469}\u200D\u{1F466}", "family: woman, boy child family woman"],
    ["\u{1F469}\u200D\u{1F469}\u200D\u{1F467}", "family: woman, girl child family woman"],
    ["\u{1F469}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}", "family: woman, girl, boy child family girl woman"],
    ["\u{1F469}\u200D\u{1F469}\u200D\u{1F466}\u200D\u{1F466}", "family: woman, boy, boy child family woman"],
    ["\u{1F469}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F467}", "family: woman, girl, girl child family woman"],
    ["\u{1F468}\u200D\u{1F466}", "family: man, boy child family man"],
    ["\u{1F468}\u200D\u{1F466}\u200D\u{1F466}", "family: man, boy, boy child family man"],
    ["\u{1F468}\u200D\u{1F467}", "family: man, girl child family man"],
    ["\u{1F468}\u200D\u{1F467}\u200D\u{1F466}", "family: man, girl, boy child family girl man"],
    ["\u{1F468}\u200D\u{1F467}\u200D\u{1F467}", "family: man, girl, girl child family man"],
    ["\u{1F469}\u200D\u{1F466}", "family: woman, boy child family woman"],
    ["\u{1F469}\u200D\u{1F466}\u200D\u{1F466}", "family: woman, boy, boy child family woman"],
    ["\u{1F469}\u200D\u{1F467}", "family: woman, girl child family woman"],
    ["\u{1F469}\u200D\u{1F467}\u200D\u{1F466}", "family: woman, girl, boy child family girl woman"],
    ["\u{1F469}\u200D\u{1F467}\u200D\u{1F467}", "family: woman, girl, girl child family woman"],
    ["\u{1F5E3}\uFE0F", "speaking head face silhouette speak"],
    ["\u{1F464}", "bust in silhouette mysterious shadow"],
    ["\u{1F465}", "busts in silhouette bff bust everyone friend friends people"],
    ["\u{1FAC2}", "people hugging comfort embrace farewell friendship goodbye hello hug love thanks"],
    ["\u{1F46A}\uFE0F", "family child"],
    ["\u{1F9D1}\u200D\u{1F9D1}\u200D\u{1F9D2}", "family: adult, child adult family"],
    ["\u{1F9D1}\u200D\u{1F9D1}\u200D\u{1F9D2}\u200D\u{1F9D2}", "family: adult, child, child adult family"],
    ["\u{1F9D1}\u200D\u{1F9D2}", "family: adult, child adult family"],
    ["\u{1F9D1}\u200D\u{1F9D2}\u200D\u{1F9D2}", "family: adult, child, child adult family"],
    ["\u{1F463}", "footprints barefoot clothing footprint omw print walk"],
    ["\u{1F435}", "monkey face animal banana"],
    ["\u{1F412}", "monkey animal banana"],
    ["\u{1F98D}", "gorilla animal"],
    ["\u{1F9A7}", "orangutan animal ape monkey"],
    ["\u{1F436}", "dog face adorbs animal pet puppies puppy"],
    ["\u{1F415}\uFE0F", "dog animal animals dogs pet"],
    ["\u{1F9AE}", "guide dog accessibility animal blind"],
    ["\u{1F415}\u200D\u{1F9BA}", "service dog accessibility animal assistance"],
    ["\u{1F429}", "poodle animal dog fluffy"],
    ["\u{1F43A}", "wolf animal face"],
    ["\u{1F98A}", "fox animal face"],
    ["\u{1F99D}", "raccoon animal curious sly"],
    ["\u{1F431}", "cat face animal kitten kitty pet"],
    ["\u{1F408}\uFE0F", "cat animal animals cats kitten pet"],
    ["\u{1F408}\u200D\u2B1B", "black cat animal feline halloween meow unlucky"],
    ["\u{1F981}", "lion alpha animal face leo mane order rawr roar safari strong zodiac"],
    ["\u{1F42F}", "tiger face animal big cat predator"],
    ["\u{1F405}", "tiger animal big cat predator zoo"],
    ["\u{1F406}", "leopard animal big cat predator zoo"],
    ["\u{1F434}", "horse face animal dressage equine farm horses"],
    ["\u{1FACE}", "moose alces animal antlers elk mammal"],
    ["\u{1FACF}", "donkey animal ass burro hinny mammal mule stubborn"],
    ["\u{1F40E}", "horse animal equestrian farm racehorse racing"],
    ["\u{1F984}", "unicorn face"],
    ["\u{1F993}", "zebra animal stripe"],
    ["\u{1F98C}", "deer animal"],
    ["\u{1F9AC}", "bison animal buffalo herd wisent"],
    ["\u{1F42E}", "cow face animal farm milk moo"],
    ["\u{1F402}", "ox animal animals bull farm taurus zodiac"],
    ["\u{1F403}", "water buffalo animal zoo"],
    ["\u{1F404}", "cow animal animals farm milk moo"],
    ["\u{1F437}", "pig face animal bacon farm pork"],
    ["\u{1F416}", "pig animal bacon farm pork sow"],
    ["\u{1F417}", "boar animal pig"],
    ["\u{1F43D}", "pig nose animal face farm smell snout"],
    ["\u{1F40F}", "ram animal aries horns male sheep zodiac zoo"],
    ["\u{1F411}", "ewe animal baa farm female fluffy lamb sheep wool"],
    ["\u{1F410}", "goat animal capricorn farm milk zodiac"],
    ["\u{1F42A}", "camel animal desert dromedary hump one"],
    ["\u{1F42B}", "two-hump camel animal bactrian desert hump two"],
    ["\u{1F999}", "llama alpaca animal guanaco vicu\xF1a wool"],
    ["\u{1F992}", "giraffe animal spots"],
    ["\u{1F418}", "elephant animal"],
    ["\u{1F9A3}", "mammoth animal extinction large tusk wooly"],
    ["\u{1F98F}", "rhinoceros animal"],
    ["\u{1F99B}", "hippopotamus animal hippo"],
    ["\u{1F42D}", "mouse face animal"],
    ["\u{1F401}", "mouse animal animals"],
    ["\u{1F400}", "rat animal"],
    ["\u{1F439}", "hamster animal face pet"],
    ["\u{1F430}", "rabbit face animal bunny pet"],
    ["\u{1F407}", "rabbit animal bunny pet"],
    ["\u{1F43F}\uFE0F", "chipmunk animal squirrel"],
    ["\u{1F9AB}", "beaver animal dam teeth"],
    ["\u{1F994}", "hedgehog animal spiny"],
    ["\u{1F987}", "bat animal vampire"],
    ["\u{1F43B}", "bear animal face grizzly growl honey"],
    ["\u{1F43B}\u200D\u2744\uFE0F", "polar bear animal arctic white"],
    ["\u{1F428}", "koala animal australia bear down face marsupial under"],
    ["\u{1F43C}", "panda animal bamboo face"],
    ["\u{1F9A5}", "sloth lazy slow"],
    ["\u{1F9A6}", "otter animal fishing playful"],
    ["\u{1F9A8}", "skunk animal stink"],
    ["\u{1F998}", "kangaroo animal joey jump marsupial"],
    ["\u{1F9A1}", "badger animal honey pester"],
    ["\u{1F43E}", "paw prints feet paws print"],
    ["\u{1F983}", "turkey bird gobble thanksgiving"],
    ["\u{1F414}", "chicken animal bird ornithology"],
    ["\u{1F413}", "rooster animal bird ornithology"],
    ["\u{1F423}", "hatching chick animal baby bird egg"],
    ["\u{1F424}", "baby chick animal bird ornithology"],
    ["\u{1F425}", "front-facing baby chick animal bird newborn ornithology"],
    ["\u{1F426}\uFE0F", "bird animal ornithology"],
    ["\u{1F427}", "penguin animal antarctica bird ornithology"],
    ["\u{1F54A}\uFE0F", "dove bird fly ornithology peace"],
    ["\u{1F985}", "eagle animal bird ornithology"],
    ["\u{1F986}", "duck animal bird ornithology"],
    ["\u{1F9A2}", "swan animal bird cygnet duckling ornithology ugly"],
    ["\u{1F989}", "owl animal bird ornithology wise"],
    ["\u{1F9A4}", "dodo animal bird extinction large ornithology"],
    ["\u{1FAB6}", "feather bird flight light plumage"],
    ["\u{1F9A9}", "flamingo animal bird flamboyant ornithology tropical"],
    ["\u{1F99A}", "peacock animal bird colorful ornithology ostentatious peahen pretty proud"],
    ["\u{1F99C}", "parrot animal bird ornithology pirate talk"],
    ["\u{1FABD}", "wing angelic ascend aviation bird fly flying heavenly mythology soar"],
    ["\u{1F426}\u200D\u2B1B", "black bird animal beak caw corvid crow ornithology raven rook"],
    ["\u{1FABF}", "goose animal bird duck flock fowl gaggle gander geese honk ornithology silly"],
    ["\u{1F426}\u200D\u{1F525}", "phoenix ascend ascension emerge fantasy firebird glory immortal rebirth reincarnation reinvent renewal revival revive rise transform"],
    ["\u{1F438}", "frog animal face"],
    ["\u{1F40A}", "crocodile animal zoo"],
    ["\u{1F422}", "turtle animal terrapin tortoise"],
    ["\u{1F98E}", "lizard animal reptile"],
    ["\u{1F40D}", "snake animal bearer ophiuchus serpent zodiac"],
    ["\u{1F432}", "dragon face animal fairy fairytale tale"],
    ["\u{1F409}", "dragon animal fairy fairytale knights tale"],
    ["\u{1F995}", "sauropod brachiosaurus brontosaurus dinosaur diplodocus"],
    ["\u{1F996}", "t-rex dinosaur rex t tyrannosaurus"],
    ["\u{1F433}", "spouting whale animal beach face ocean"],
    ["\u{1F40B}", "whale animal beach ocean"],
    ["\u{1F42C}", "dolphin animal beach flipper ocean"],
    ["\u{1F9AD}", "seal animal lion ocean sea"],
    ["\u{1F41F}\uFE0F", "fish animal dinner fishes fishing pisces zodiac"],
    ["\u{1F420}", "tropical fish animal fishes"],
    ["\u{1F421}", "blowfish animal fish"],
    ["\u{1F988}", "shark animal fish"],
    ["\u{1F419}", "octopus animal creature ocean"],
    ["\u{1F41A}", "spiral shell animal beach conch sea"],
    ["\u{1FAB8}", "coral change climate ocean reef sea"],
    ["\u{1FABC}", "jellyfish animal aquarium burn invertebrate jelly life marine ocean ouch plankton sea sting stinger tentacles"],
    ["\u{1F980}", "crab cancer zodiac"],
    ["\u{1F99E}", "lobster animal bisque claws seafood"],
    ["\u{1F990}", "shrimp food shellfish small"],
    ["\u{1F991}", "squid animal food mollusk"],
    ["\u{1F9AA}", "oyster diving pearl"],
    ["\u{1F40C}", "snail animal escargot garden nature slug"],
    ["\u{1F98B}", "butterfly insect pretty"],
    ["\u{1F41B}", "bug animal garden insect"],
    ["\u{1F41C}", "ant animal garden insect"],
    ["\u{1F41D}", "honeybee animal bee bumblebee honey insect nature spring"],
    ["\u{1FAB2}", "beetle animal bug insect"],
    ["\u{1F41E}", "lady beetle animal garden insect ladybird ladybug nature"],
    ["\u{1F997}", "cricket animal bug grasshopper insect orthoptera"],
    ["\u{1FAB3}", "cockroach animal insect pest roach"],
    ["\u{1F577}\uFE0F", "spider animal insect"],
    ["\u{1F578}\uFE0F", "spider web"],
    ["\u{1F982}", "scorpion scorpio scorpius zodiac"],
    ["\u{1F99F}", "mosquito bite disease fever insect malaria pest virus"],
    ["\u{1FAB0}", "fly animal disease insect maggot pest rotting"],
    ["\u{1FAB1}", "worm animal annelid earthworm parasite"],
    ["\u{1F9A0}", "microbe amoeba bacteria science virus"],
    ["\u{1F490}", "bouquet anniversary birthday date flower love plant romance"],
    ["\u{1F338}", "cherry blossom flower plant spring springtime"],
    ["\u{1F4AE}", "white flower"],
    ["\u{1FAB7}", "lotus beauty buddhism calm flower hinduism peace purity serenity"],
    ["\u{1F3F5}\uFE0F", "rosette plant"],
    ["\u{1F339}", "rose beauty elegant flower love plant red valentine"],
    ["\u{1F940}", "wilted flower dying"],
    ["\u{1F33A}", "hibiscus flower plant"],
    ["\u{1F33B}", "sunflower flower outdoors plant sun"],
    ["\u{1F33C}", "blossom buttercup dandelion flower plant"],
    ["\u{1F337}", "tulip blossom flower growth plant"],
    ["\u{1FABB}", "hyacinth bloom bluebonnet flower indigo lavender lilac lupine plant purple shrub snapdragon spring violet"],
    ["\u{1F331}", "seedling plant sapling sprout young"],
    ["\u{1FAB4}", "potted plant decor grow house nurturing pot"],
    ["\u{1F332}", "evergreen tree christmas forest pine"],
    ["\u{1F333}", "deciduous tree forest green habitat shedding"],
    ["\u{1F334}", "palm tree beach plant tropical"],
    ["\u{1F335}", "cactus desert drought nature plant"],
    ["\u{1F33E}", "sheaf of rice ear grain grains plant"],
    ["\u{1F33F}", "herb leaf plant"],
    ["\u2618\uFE0F", "shamrock irish plant"],
    ["\u{1F340}", "four leaf clover 4 four-leaf irish lucky plant"],
    ["\u{1F341}", "maple leaf falling"],
    ["\u{1F342}", "fallen leaf autumn fall falling"],
    ["\u{1F343}", "leaf fluttering in wind blow flutter"],
    ["\u{1FAB9}", "empty nest branch home nesting"],
    ["\u{1FABA}", "nest with eggs bird branch egg nesting"],
    ["\u{1F344}", "mushroom fungus toadstool"],
    ["\u{1F347}", "grapes dionysus fruit grape"],
    ["\u{1F348}", "melon cantaloupe fruit"],
    ["\u{1F349}", "watermelon fruit"],
    ["\u{1F34A}", "tangerine c citrus fruit nectarine orange vitamin"],
    ["\u{1F34B}", "lemon citrus fruit sour"],
    ["\u{1F34B}\u200D\u{1F7E9}", "lime acidity citrus cocktail fruit garnish key margarita mojito refreshing salsa sour tangy tequila tropical zest"],
    ["\u{1F34C}", "banana fruit potassium"],
    ["\u{1F34D}", "pineapple colada fruit pina tropical"],
    ["\u{1F96D}", "mango food fruit tropical"],
    ["\u{1F34E}", "red apple diet food fruit health ripe"],
    ["\u{1F34F}", "green apple fruit"],
    ["\u{1F350}", "pear fruit"],
    ["\u{1F351}", "peach fruit"],
    ["\u{1F352}", "cherries berries cherry fruit red"],
    ["\u{1F353}", "strawberry berry fruit"],
    ["\u{1FAD0}", "blueberries berries berry bilberry blue blueberry food fruit"],
    ["\u{1F95D}", "kiwi fruit food"],
    ["\u{1F345}", "tomato food fruit vegetable"],
    ["\u{1FAD2}", "olive food"],
    ["\u{1F965}", "coconut colada palm pi\xF1a"],
    ["\u{1F951}", "avocado food fruit"],
    ["\u{1F346}", "eggplant aubergine vegetable"],
    ["\u{1F954}", "potato food vegetable"],
    ["\u{1F955}", "carrot food vegetable"],
    ["\u{1F33D}", "ear of corn crops farm maize maze"],
    ["\u{1F336}\uFE0F", "hot pepper"],
    ["\u{1FAD1}", "bell pepper capsicum food vegetable"],
    ["\u{1F952}", "cucumber food pickle vegetable"],
    ["\u{1F96C}", "leafy green bok burgers cabbage choy kale lettuce salad"],
    ["\u{1F966}", "broccoli cabbage wild"],
    ["\u{1F9C4}", "garlic flavoring"],
    ["\u{1F9C5}", "onion flavoring"],
    ["\u{1F95C}", "peanuts food nut peanut vegetable"],
    ["\u{1FAD8}", "beans food kidney legume small"],
    ["\u{1F330}", "chestnut almond plant"],
    ["\u{1FADA}", "ginger root beer health herb natural spice"],
    ["\u{1FADB}", "pea pod beans beanstalk edamame legume soybean vegetable veggie"],
    ["\u{1F344}\u200D\u{1F7EB}", "brown mushroom food fungi fungus nature pizza portobello shiitake shroom spore sprout toppings truffle vegetable vegetarian veggie"],
    ["\u{1F35E}", "bread carbs food grain loaf restaurant toast wheat"],
    ["\u{1F950}", "croissant bread breakfast crescent food french roll"],
    ["\u{1F956}", "baguette bread food french"],
    ["\u{1FAD3}", "flatbread arepa bread food gordita lavash naan pita"],
    ["\u{1F968}", "pretzel convoluted twisted"],
    ["\u{1F96F}", "bagel bakery bread breakfast schmear"],
    ["\u{1F95E}", "pancakes breakfast cr\xEApe food hotcake pancake"],
    ["\u{1F9C7}", "waffle breakfast indecisive iron"],
    ["\u{1F9C0}", "cheese wedge"],
    ["\u{1F356}", "meat on bone"],
    ["\u{1F357}", "poultry leg bone chicken drumstick hungry turkey"],
    ["\u{1F969}", "cut of meat chop lambchop porkchop red steak"],
    ["\u{1F953}", "bacon breakfast food meat"],
    ["\u{1F354}", "hamburger burger eat fast food hungry"],
    ["\u{1F35F}", "french fries fast food"],
    ["\u{1F355}", "pizza cheese food hungry pepperoni slice"],
    ["\u{1F32D}", "hot dog frankfurter hotdog sausage"],
    ["\u{1F96A}", "sandwich bread"],
    ["\u{1F32E}", "taco mexican"],
    ["\u{1F32F}", "burrito mexican wrap"],
    ["\u{1FAD4}", "tamale food mexican pamonha wrapped"],
    ["\u{1F959}", "stuffed flatbread falafel food gyro kebab"],
    ["\u{1F9C6}", "falafel chickpea meatball"],
    ["\u{1F95A}", "egg breakfast food"],
    ["\u{1F373}", "cooking breakfast easy egg fry frying over pan restaurant side sunny up"],
    ["\u{1F958}", "shallow pan of food casserole paella"],
    ["\u{1F372}", "pot of food soup stew"],
    ["\u{1FAD5}", "fondue cheese chocolate food melted pot ski"],
    ["\u{1F963}", "bowl with spoon breakfast cereal congee oatmeal porridge"],
    ["\u{1F957}", "green salad food"],
    ["\u{1F37F}", "popcorn corn movie pop"],
    ["\u{1F9C8}", "butter dairy"],
    ["\u{1F9C2}", "salt condiment flavor mad salty shaker taste upset"],
    ["\u{1F96B}", "canned food can"],
    ["\u{1F371}", "bento box food"],
    ["\u{1F358}", "rice cracker food"],
    ["\u{1F359}", "rice ball food japanese"],
    ["\u{1F35A}", "cooked rice food"],
    ["\u{1F35B}", "curry rice food"],
    ["\u{1F35C}", "steaming bowl chopsticks food noodle pho ramen soup"],
    ["\u{1F35D}", "spaghetti food meatballs pasta restaurant"],
    ["\u{1F360}", "roasted sweet potato food"],
    ["\u{1F362}", "oden food kebab restaurant seafood skewer stick"],
    ["\u{1F363}", "sushi food"],
    ["\u{1F364}", "fried shrimp prawn tempura"],
    ["\u{1F365}", "fish cake with swirl food pastry restaurant"],
    ["\u{1F96E}", "moon cake autumn festival yu\xE8b\u01D0ng"],
    ["\u{1F361}", "dango dessert japanese skewer stick sweet"],
    ["\u{1F95F}", "dumpling empanada gy\u014Dza jiaozi pierogi potsticker"],
    ["\u{1F960}", "fortune cookie prophecy"],
    ["\u{1F961}", "takeout box chopsticks delivery food oyster pail"],
    ["\u{1F366}", "soft ice cream dessert food icecream restaurant serve sweet"],
    ["\u{1F367}", "shaved ice dessert restaurant sweet"],
    ["\u{1F368}", "ice cream dessert food restaurant sweet"],
    ["\u{1F369}", "doughnut breakfast dessert donut food sweet"],
    ["\u{1F36A}", "cookie chip chocolate dessert sweet"],
    ["\u{1F382}", "birthday cake bday celebration dessert happy pastry sweet"],
    ["\u{1F370}", "shortcake cake dessert pastry slice sweet"],
    ["\u{1F9C1}", "cupcake bakery dessert sprinkles sugar sweet treat"],
    ["\u{1F967}", "pie apple filling fruit meat pastry pumpkin slice"],
    ["\u{1F36B}", "chocolate bar candy dessert halloween sweet tooth"],
    ["\u{1F36C}", "candy cavities dessert halloween restaurant sweet tooth wrapper"],
    ["\u{1F36D}", "lollipop candy dessert food restaurant sweet"],
    ["\u{1F36E}", "custard dessert pudding sweet"],
    ["\u{1F36F}", "honey pot barrel bear food honeypot jar sweet"],
    ["\u{1F37C}", "baby bottle babies birth born drink infant milk newborn"],
    ["\u{1F95B}", "glass of milk drink"],
    ["\u2615\uFE0F", "hot beverage cafe caffeine chai coffee drink morning steaming tea"],
    ["\u{1FAD6}", "teapot brew drink food pot tea"],
    ["\u{1F375}", "teacup without handle beverage cup drink oolong tea"],
    ["\u{1F376}", "sake bar beverage bottle cup drink restaurant"],
    ["\u{1F37E}", "bottle with popping cork bar drink"],
    ["\u{1F377}", "wine glass alcohol bar beverage booze club drink drinking drinks restaurant"],
    ["\u{1F378}\uFE0F", "cocktail glass alcohol bar booze club drink drinking drinks mad martini men"],
    ["\u{1F379}", "tropical drink alcohol bar booze club cocktail drinking drinks drunk mai party tai tropics"],
    ["\u{1F37A}", "beer mug alcohol ale bar booze drink drinking drinks octoberfest oktoberfest pint stein summer"],
    ["\u{1F37B}", "clinking beer mugs alcohol bar booze bottoms cheers clink drinking drinks"],
    ["\u{1F942}", "clinking glasses celebrate clink drink glass"],
    ["\u{1F943}", "tumbler glass liquor scotch shot whiskey whisky"],
    ["\u{1FAD7}", "pouring liquid accident drink empty glass oops pour spill water"],
    ["\u{1F964}", "cup with straw drink juice malt soda soft water"],
    ["\u{1F9CB}", "bubble tea boba food milk pearl"],
    ["\u{1F9C3}", "beverage box juice straw sweet"],
    ["\u{1F9C9}", "mate drink"],
    ["\u{1F9CA}", "ice cold cube iceberg"],
    ["\u{1F962}", "chopsticks hashi jeotgarak kuaizi"],
    ["\u{1F37D}\uFE0F", "fork and knife with plate cooking dinner eat"],
    ["\u{1F374}", "fork and knife breakfast breaky cooking cutlery delicious dinner eat feed food hungry lunch restaurant yum yummy"],
    ["\u{1F944}", "spoon eat tableware"],
    ["\u{1F52A}", "kitchen knife chef cooking hocho tool weapon"],
    ["\u{1FAD9}", "jar condiment container empty nothing sauce store"],
    ["\u{1F3FA}", "amphora aquarius cooking drink jug tool weapon zodiac"],
    ["\u{1F30D}\uFE0F", "globe showing europe-africa africa earth europe world"],
    ["\u{1F30E}\uFE0F", "globe showing americas earth world"],
    ["\u{1F30F}\uFE0F", "globe showing asia-australia asia australia earth world"],
    ["\u{1F310}", "globe with meridians earth internet web world worldwide"],
    ["\u{1F5FA}\uFE0F", "world map"],
    ["\u{1F5FE}", "map of japan"],
    ["\u{1F9ED}", "compass direction magnetic navigation orienteering"],
    ["\u{1F3D4}\uFE0F", "snow-capped mountain cold snow"],
    ["\u26F0\uFE0F", "mountain"],
    ["\u{1F30B}", "volcano eruption mountain nature"],
    ["\u{1F5FB}", "mount fuji mountain nature"],
    ["\u{1F3D5}\uFE0F", "camping"],
    ["\u{1F3D6}\uFE0F", "beach with umbrella"],
    ["\u{1F3DC}\uFE0F", "desert"],
    ["\u{1F3DD}\uFE0F", "desert island"],
    ["\u{1F3DE}\uFE0F", "national park"],
    ["\u{1F3DF}\uFE0F", "stadium"],
    ["\u{1F3DB}\uFE0F", "classical building"],
    ["\u{1F3D7}\uFE0F", "building construction crane"],
    ["\u{1F9F1}", "brick bricks clay mortar wall"],
    ["\u{1FAA8}", "rock boulder heavy solid stone tough"],
    ["\u{1FAB5}", "wood log lumber timber"],
    ["\u{1F6D6}", "hut home house roundhouse shelter yurt"],
    ["\u{1F3D8}\uFE0F", "houses house"],
    ["\u{1F3DA}\uFE0F", "derelict house home"],
    ["\u{1F3E0}\uFE0F", "house building country heart home ranch settle simple suburban suburbia where"],
    ["\u{1F3E1}", "house with garden building country heart home ranch settle simple suburban suburbia where"],
    ["\u{1F3E2}", "office building city cubical job"],
    ["\u{1F3E3}", "japanese post office building"],
    ["\u{1F3E4}", "post office building european"],
    ["\u{1F3E5}", "hospital building doctor medicine"],
    ["\u{1F3E6}", "bank building"],
    ["\u{1F3E8}", "hotel building"],
    ["\u{1F3E9}", "love hotel building"],
    ["\u{1F3EA}", "convenience store 24 building hours"],
    ["\u{1F3EB}", "school building"],
    ["\u{1F3EC}", "department store building"],
    ["\u{1F3ED}\uFE0F", "factory building"],
    ["\u{1F3EF}", "japanese castle building"],
    ["\u{1F3F0}", "castle building european"],
    ["\u{1F492}", "wedding chapel hitched nuptials romance"],
    ["\u{1F5FC}", "tokyo tower"],
    ["\u{1F5FD}", "statue of liberty new ny nyc york"],
    ["\u26EA\uFE0F", "church bless chapel christian cross religion"],
    ["\u{1F54C}", "mosque islam masjid muslim religion"],
    ["\u{1F6D5}", "hindu temple"],
    ["\u{1F54D}", "synagogue jew jewish judaism religion temple"],
    ["\u26E9\uFE0F", "shinto shrine religion"],
    ["\u{1F54B}", "kaaba hajj islam muslim religion umrah"],
    ["\u26F2\uFE0F", "fountain"],
    ["\u26FA\uFE0F", "tent camping"],
    ["\u{1F301}", "foggy fog"],
    ["\u{1F303}", "night with stars star"],
    ["\u{1F3D9}\uFE0F", "cityscape city"],
    ["\u{1F304}", "sunrise over mountains morning sun"],
    ["\u{1F305}", "sunrise morning nature sun"],
    ["\u{1F306}", "cityscape at dusk building city evening landscape sun sunset"],
    ["\u{1F307}", "sunset building dusk sun"],
    ["\u{1F309}", "bridge at night"],
    ["\u2668\uFE0F", "hot springs hotsprings steaming"],
    ["\u{1F3A0}", "carousel horse entertainment"],
    ["\u{1F6DD}", "playground slide amusement park play playing sliding theme"],
    ["\u{1F3A1}", "ferris wheel amusement park theme"],
    ["\u{1F3A2}", "roller coaster amusement park theme"],
    ["\u{1F488}", "barber pole cut fresh haircut shave"],
    ["\u{1F3AA}", "circus tent"],
    ["\u{1F682}", "locomotive caboose engine railway steam train trains travel"],
    ["\u{1F683}", "railway car electric train tram travel trolleybus"],
    ["\u{1F684}", "high-speed train railway shinkansen speed"],
    ["\u{1F685}", "bullet train high-speed nose railway shinkansen speed travel"],
    ["\u{1F686}", "train arrived choo railway"],
    ["\u{1F687}\uFE0F", "metro subway travel"],
    ["\u{1F688}", "light rail arrived monorail railway"],
    ["\u{1F689}", "station railway train"],
    ["\u{1F68A}", "tram trolleybus"],
    ["\u{1F69D}", "monorail vehicle"],
    ["\u{1F69E}", "mountain railway car trip"],
    ["\u{1F68B}", "tram car bus trolley trolleybus"],
    ["\u{1F68C}", "bus school vehicle"],
    ["\u{1F68D}\uFE0F", "oncoming bus cars"],
    ["\u{1F68E}", "trolleybus bus tram trolley"],
    ["\u{1F690}", "minibus bus drive van vehicle"],
    ["\u{1F691}\uFE0F", "ambulance emergency vehicle"],
    ["\u{1F692}", "fire engine truck"],
    ["\u{1F693}", "police car 5\u20130 cops patrol"],
    ["\u{1F694}\uFE0F", "oncoming police car"],
    ["\u{1F695}", "taxi cab cabbie car drive vehicle yellow"],
    ["\u{1F696}", "oncoming taxi cab cabbie cars drove hail yellow"],
    ["\u{1F697}", "automobile car driving vehicle"],
    ["\u{1F698}\uFE0F", "oncoming automobile car cars drove vehicle"],
    ["\u{1F699}", "sport utility vehicle car drive recreational sportutility"],
    ["\u{1F6FB}", "pickup truck automobile car flatbed pick-up transportation"],
    ["\u{1F69A}", "delivery truck car drive vehicle"],
    ["\u{1F69B}", "articulated lorry car drive move semi truck vehicle"],
    ["\u{1F69C}", "tractor vehicle"],
    ["\u{1F3CE}\uFE0F", "racing car zoom"],
    ["\u{1F3CD}\uFE0F", "motorcycle racing"],
    ["\u{1F6F5}", "motor scooter"],
    ["\u{1F9BD}", "manual wheelchair accessibility"],
    ["\u{1F9BC}", "motorized wheelchair accessibility"],
    ["\u{1F6FA}", "auto rickshaw tuk"],
    ["\u{1F6B2}\uFE0F", "bicycle bike class cycle cycling cyclist gang ride spin spinning"],
    ["\u{1F6F4}", "kick scooter"],
    ["\u{1F6F9}", "skateboard board skate skater wheels"],
    ["\u{1F6FC}", "roller skate blades skates sport"],
    ["\u{1F68F}", "bus stop busstop"],
    ["\u{1F6E3}\uFE0F", "motorway highway road"],
    ["\u{1F6E4}\uFE0F", "railway track train"],
    ["\u{1F6E2}\uFE0F", "oil drum"],
    ["\u26FD\uFE0F", "fuel pump diesel fuelpump gas gasoline station"],
    ["\u{1F6DE}", "wheel car circle tire turn vehicle"],
    ["\u{1F6A8}", "police car light alarm alert beacon emergency revolving siren"],
    ["\u{1F6A5}", "horizontal traffic light intersection signal stop stoplight"],
    ["\u{1F6A6}", "vertical traffic light drove intersection signal stop stoplight"],
    ["\u{1F6D1}", "stop sign octagonal"],
    ["\u{1F6A7}", "construction barrier"],
    ["\u2693\uFE0F", "anchor ship tool"],
    ["\u{1F6DF}", "ring buoy float life lifesaver preserver rescue safety save saver swim"],
    ["\u26F5\uFE0F", "sailboat boat resort sailing sea yacht"],
    ["\u{1F6F6}", "canoe boat"],
    ["\u{1F6A4}", "speedboat billionaire boat lake luxury millionaire summer travel"],
    ["\u{1F6F3}\uFE0F", "passenger ship"],
    ["\u26F4\uFE0F", "ferry boat passenger"],
    ["\u{1F6E5}\uFE0F", "motor boat motorboat"],
    ["\u{1F6A2}", "ship boat passenger travel"],
    ["\u2708\uFE0F", "airplane aeroplane fly flying jet plane travel"],
    ["\u{1F6E9}\uFE0F", "small airplane aeroplane plane"],
    ["\u{1F6EB}", "airplane departure aeroplane check-in departures plane"],
    ["\u{1F6EC}", "airplane arrival aeroplane arrivals arriving landing plane"],
    ["\u{1FA82}", "parachute hang-glide parasail skydive"],
    ["\u{1F4BA}", "seat chair"],
    ["\u{1F681}", "helicopter copter roflcopter travel vehicle"],
    ["\u{1F69F}", "suspension railway"],
    ["\u{1F6A0}", "mountain cableway cable gondola lift ski"],
    ["\u{1F6A1}", "aerial tramway cable car gondola ropeway"],
    ["\u{1F6F0}\uFE0F", "satellite space"],
    ["\u{1F680}", "rocket launch rockets space travel"],
    ["\u{1F6F8}", "flying saucer aliens extra terrestrial ufo"],
    ["\u{1F6CE}\uFE0F", "bellhop bell hotel"],
    ["\u{1F9F3}", "luggage bag packing roller suitcase travel"],
    ["\u231B\uFE0F", "hourglass done sand time timer"],
    ["\u23F3\uFE0F", "hourglass not done flowing hours sand timer waiting yolo"],
    ["\u231A\uFE0F", "watch clock time"],
    ["\u23F0\uFE0F", "alarm clock hours hrs late time waiting"],
    ["\u23F1\uFE0F", "stopwatch clock time"],
    ["\u23F2\uFE0F", "timer clock"],
    ["\u{1F570}\uFE0F", "mantelpiece clock time"],
    ["\u{1F55B}\uFE0F", "twelve o\u2019clock 12 12:00 clock time"],
    ["\u{1F567}\uFE0F", "twelve-thirty 12 12:30 30 clock thirty time twelve"],
    ["\u{1F550}\uFE0F", "one o\u2019clock 1 1:00 clock time"],
    ["\u{1F55C}\uFE0F", "one-thirty 1 1:30 30 clock one thirty time"],
    ["\u{1F551}\uFE0F", "two o\u2019clock 2 2:00 clock time"],
    ["\u{1F55D}\uFE0F", "two-thirty 2 2:30 30 clock thirty time two"],
    ["\u{1F552}\uFE0F", "three o\u2019clock 3 3:00 clock time"],
    ["\u{1F55E}\uFE0F", "three-thirty 3 30 3:30 clock thirty three time"],
    ["\u{1F553}\uFE0F", "four o\u2019clock 4 4:00 clock time"],
    ["\u{1F55F}\uFE0F", "four-thirty 30 4 4:30 clock four thirty time"],
    ["\u{1F554}\uFE0F", "five o\u2019clock 5 5:00 clock time"],
    ["\u{1F560}\uFE0F", "five-thirty 30 5 5:30 clock five thirty time"],
    ["\u{1F555}\uFE0F", "six o\u2019clock 6 6:00 clock time"],
    ["\u{1F561}\uFE0F", "six-thirty 30 6 6:30 clock six thirty"],
    ["\u{1F556}\uFE0F", "seven o\u2019clock 0 7 7:00 clock"],
    ["\u{1F562}\uFE0F", "seven-thirty 30 7 7:30 clock seven thirty"],
    ["\u{1F557}\uFE0F", "eight o\u2019clock 8 8:00 clock time"],
    ["\u{1F563}\uFE0F", "eight-thirty 30 8 8:30 clock eight thirty time"],
    ["\u{1F558}\uFE0F", "nine o\u2019clock 9 9:00 clock time"],
    ["\u{1F564}\uFE0F", "nine-thirty 30 9 9:30 clock nine thirty time"],
    ["\u{1F559}\uFE0F", "ten o\u2019clock 0 10 10:00 clock"],
    ["\u{1F565}\uFE0F", "ten-thirty 10 10:30 30 clock ten thirty time"],
    ["\u{1F55A}\uFE0F", "eleven o\u2019clock 11 11:00 clock time"],
    ["\u{1F566}\uFE0F", "eleven-thirty 11 11:30 30 clock eleven thirty time"],
    ["\u{1F311}", "new moon dark space"],
    ["\u{1F312}", "waxing crescent moon dreams space"],
    ["\u{1F313}", "first quarter moon space"],
    ["\u{1F314}", "waxing gibbous moon space"],
    ["\u{1F315}\uFE0F", "full moon space"],
    ["\u{1F316}", "waning gibbous moon space"],
    ["\u{1F317}", "last quarter moon space"],
    ["\u{1F318}", "waning crescent moon space"],
    ["\u{1F319}", "crescent moon ramadan space"],
    ["\u{1F31A}", "new moon face space"],
    ["\u{1F31B}", "first quarter moon face space"],
    ["\u{1F31C}\uFE0F", "last quarter moon face dreams"],
    ["\u{1F321}\uFE0F", "thermometer weather"],
    ["\u2600\uFE0F", "sun bright rays space sunny weather"],
    ["\u{1F31D}", "full moon face bright"],
    ["\u{1F31E}", "sun with face beach bright day heat shine sunny sunshine weather"],
    ["\u{1FA90}", "ringed planet saturn saturnine"],
    ["\u2B50\uFE0F", "star astronomy medium stars white"],
    ["\u{1F31F}", "glowing star glittery glow night shining sparkle win"],
    ["\u{1F320}", "shooting star falling night space"],
    ["\u{1F30C}", "milky way space"],
    ["\u2601\uFE0F", "cloud weather"],
    ["\u26C5\uFE0F", "sun behind cloud cloudy weather"],
    ["\u26C8\uFE0F", "cloud with lightning and rain thunder thunderstorm"],
    ["\u{1F324}\uFE0F", "sun behind small cloud weather"],
    ["\u{1F325}\uFE0F", "sun behind large cloud weather"],
    ["\u{1F326}\uFE0F", "sun behind rain cloud weather"],
    ["\u{1F327}\uFE0F", "cloud with rain weather"],
    ["\u{1F328}\uFE0F", "cloud with snow cold weather"],
    ["\u{1F329}\uFE0F", "cloud with lightning weather"],
    ["\u{1F32A}\uFE0F", "tornado cloud weather whirlwind"],
    ["\u{1F32B}\uFE0F", "fog cloud weather"],
    ["\u{1F32C}\uFE0F", "wind face blow cloud"],
    ["\u{1F300}", "cyclone dizzy hurricane twister typhoon weather"],
    ["\u{1F308}", "rainbow gay genderqueer glbt glbtq lesbian lgbt lgbtq lgbtqia nature pride queer rain trans transgender weather"],
    ["\u{1F302}", "closed umbrella clothing rain"],
    ["\u2602\uFE0F", "umbrella clothing rain"],
    ["\u2614\uFE0F", "umbrella with rain drops clothing drop weather"],
    ["\u26F1\uFE0F", "umbrella on ground rain sun"],
    ["\u26A1\uFE0F", "high voltage danger electric electricity lightning nature thunder thunderbolt zap"],
    ["\u2744\uFE0F", "snowflake cold snow weather"],
    ["\u2603\uFE0F", "snowman cold man snow"],
    ["\u26C4\uFE0F", "snowman without snow cold man"],
    ["\u2604\uFE0F", "comet space"],
    ["\u{1F525}", "fire af burn flame hot lit litaf tool"],
    ["\u{1F4A7}", "droplet cold comic drop nature sad sweat tear water weather"],
    ["\u{1F30A}", "water wave nature ocean surf surfer surfing"],
    ["\u{1F383}", "jack-o-lantern celebration halloween jack lantern pumpkin"],
    ["\u{1F384}", "christmas tree celebration"],
    ["\u{1F386}", "fireworks boom celebration entertainment yolo"],
    ["\u{1F387}", "sparkler boom celebration fireworks sparkle"],
    ["\u{1F9E8}", "firecracker dynamite explosive fire fireworks light pop popping spark"],
    ["\u2728\uFE0F", "sparkles * magic sparkle star"],
    ["\u{1F388}", "balloon birthday celebrate celebration"],
    ["\u{1F389}", "party popper awesome birthday celebrate celebration excited hooray tada woohoo"],
    ["\u{1F38A}", "confetti ball celebrate celebration party woohoo"],
    ["\u{1F38B}", "tanabata tree banner celebration japanese"],
    ["\u{1F38D}", "pine decoration bamboo celebration japanese plant"],
    ["\u{1F38E}", "japanese dolls celebration doll festival"],
    ["\u{1F38F}", "carp streamer celebration"],
    ["\u{1F390}", "wind chime bell celebration"],
    ["\u{1F391}", "moon viewing ceremony celebration"],
    ["\u{1F9E7}", "red envelope gift good h\xF3ngb\u0101o lai luck money see"],
    ["\u{1F380}", "ribbon celebration"],
    ["\u{1F381}", "wrapped gift birthday bow box celebration christmas present surprise"],
    ["\u{1F397}\uFE0F", "reminder ribbon celebration"],
    ["\u{1F39F}\uFE0F", "admission tickets ticket"],
    ["\u{1F3AB}", "ticket admission stub"],
    ["\u{1F396}\uFE0F", "military medal award celebration"],
    ["\u{1F3C6}\uFE0F", "trophy champion champs prize slay sport victory win winning"],
    ["\u{1F3C5}", "sports medal award gold winner"],
    ["\u{1F947}", "1st place medal first gold"],
    ["\u{1F948}", "2nd place medal second silver"],
    ["\u{1F949}", "3rd place medal bronze third"],
    ["\u26BD\uFE0F", "soccer ball football futbol sport"],
    ["\u26BE\uFE0F", "baseball ball sport"],
    ["\u{1F94E}", "softball ball glove sports underarm"],
    ["\u{1F3C0}", "basketball ball hoop sport"],
    ["\u{1F3D0}", "volleyball ball game"],
    ["\u{1F3C8}", "american football ball bowl sport super"],
    ["\u{1F3C9}", "rugby football ball sport"],
    ["\u{1F3BE}", "tennis ball racquet sport"],
    ["\u{1F94F}", "flying disc ultimate"],
    ["\u{1F3B3}", "bowling ball game sport strike"],
    ["\u{1F3CF}", "cricket game ball bat"],
    ["\u{1F3D1}", "field hockey ball game stick"],
    ["\u{1F3D2}", "ice hockey game puck stick"],
    ["\u{1F94D}", "lacrosse ball goal sports stick"],
    ["\u{1F3D3}", "ping pong ball bat game paddle pingpong table tennis"],
    ["\u{1F3F8}", "badminton birdie game racquet shuttlecock"],
    ["\u{1F94A}", "boxing glove"],
    ["\u{1F94B}", "martial arts uniform judo karate taekwondo"],
    ["\u{1F945}", "goal net"],
    ["\u26F3\uFE0F", "flag in hole golf sport"],
    ["\u26F8\uFE0F", "ice skate skating"],
    ["\u{1F3A3}", "fishing pole entertainment fish sport"],
    ["\u{1F93F}", "diving mask scuba snorkeling"],
    ["\u{1F3BD}", "running shirt athletics sash"],
    ["\u{1F3BF}", "skis ski snow sport"],
    ["\u{1F6F7}", "sled luge sledge sleigh snow toboggan"],
    ["\u{1F94C}", "curling stone game rock"],
    ["\u{1F3AF}", "bullseye bull dart direct entertainment game hit target"],
    ["\u{1FA80}", "yo-yo fluctuate toy"],
    ["\u{1FA81}", "kite fly soar"],
    ["\u{1F52B}", "water pistol gun handgun revolver tool weapon"],
    ["\u{1F3B1}", "pool 8 ball 8ball billiard eight game"],
    ["\u{1F52E}", "crystal ball fairy fairytale fantasy fortune future magic tale tool"],
    ["\u{1FA84}", "magic wand magician witch wizard"],
    ["\u{1F3AE}\uFE0F", "video game controller entertainment"],
    ["\u{1F579}\uFE0F", "joystick game video videogame"],
    ["\u{1F3B0}", "slot machine casino gamble gambling game slots"],
    ["\u{1F3B2}", "game die dice entertainment"],
    ["\u{1F9E9}", "puzzle piece clue interlocking jigsaw"],
    ["\u{1F9F8}", "teddy bear plaything plush stuffed toy"],
    ["\u{1FA85}", "pi\xF1ata candy celebrate celebration cinco de festive mayo party pinada pinata"],
    ["\u{1FAA9}", "mirror ball dance disco glitter party"],
    ["\u{1FA86}", "nesting dolls babooshka baboushka babushka doll matryoshka russia"],
    ["\u2660\uFE0F", "spade suit card game"],
    ["\u2665\uFE0F", "heart suit card emotion game hearts"],
    ["\u2666\uFE0F", "diamond suit card game"],
    ["\u2663\uFE0F", "club suit card clubs game"],
    ["\u265F\uFE0F", "chess pawn dupe expendable"],
    ["\u{1F0CF}", "joker card game wildcard"],
    ["\u{1F004}\uFE0F", "mahjong red dragon game"],
    ["\u{1F3B4}", "flower playing cards card game japanese"],
    ["\u{1F3AD}\uFE0F", "performing arts actor actress art entertainment mask theater theatre thespian"],
    ["\u{1F5BC}\uFE0F", "framed picture art frame museum painting"],
    ["\u{1F3A8}", "artist palette art artsy arty colorful creative entertainment museum painter painting"],
    ["\u{1F9F5}", "thread needle sewing spool string"],
    ["\u{1FAA1}", "sewing needle embroidery sew stitches sutures tailoring thread"],
    ["\u{1F9F6}", "yarn ball crochet knit"],
    ["\u{1FAA2}", "knot cord rope tangled tie twine twist"],
    ["\u{1F453}\uFE0F", "glasses clothing eye eyeglasses eyewear"],
    ["\u{1F576}\uFE0F", "sunglasses dark eye eyewear glasses"],
    ["\u{1F97D}", "goggles dive eye protection scuba swimming welding"],
    ["\u{1F97C}", "lab coat clothes doctor dr experiment jacket scientist white"],
    ["\u{1F9BA}", "safety vest emergency"],
    ["\u{1F454}", "necktie clothing employed serious shirt tie"],
    ["\u{1F455}", "t-shirt blue casual clothes clothing collar dressed shirt shopping tshirt weekend"],
    ["\u{1F456}", "jeans blue casual clothes clothing denim dressed pants shopping trousers weekend"],
    ["\u{1F9E3}", "scarf bundle cold neck up"],
    ["\u{1F9E4}", "gloves hand"],
    ["\u{1F9E5}", "coat brr bundle cold jacket up"],
    ["\u{1F9E6}", "socks stocking"],
    ["\u{1F457}", "dress clothes clothing dressed fancy shopping"],
    ["\u{1F458}", "kimono clothing comfortable"],
    ["\u{1F97B}", "sari clothing dress"],
    ["\u{1FA71}", "one-piece swimsuit bathing suit"],
    ["\u{1FA72}", "briefs bathing one-piece suit swimsuit underwear"],
    ["\u{1FA73}", "shorts bathing pants suit swimsuit underwear"],
    ["\u{1F459}", "bikini bathing beach clothing pool suit swim"],
    ["\u{1F45A}", "woman\u2019s clothes blouse clothing collar dress dressed lady shirt shopping woman"],
    ["\u{1FAAD}", "folding hand fan clack clap cool cooling dance flirt flutter hot shy"],
    ["\u{1F45B}", "purse clothes clothing coin dress fancy handbag shopping"],
    ["\u{1F45C}", "handbag bag clothes clothing dress lady purse shopping"],
    ["\u{1F45D}", "clutch bag clothes clothing dress handbag pouch purse"],
    ["\u{1F6CD}\uFE0F", "shopping bags bag hotel"],
    ["\u{1F392}", "backpack backpacking bag bookbag education rucksack satchel school"],
    ["\u{1FA74}", "thong sandal beach flip flop sandals shoe thongs z\u014Dri"],
    ["\u{1F45E}", "man\u2019s shoe brown clothes clothing feet foot kick man shoes shopping"],
    ["\u{1F45F}", "running shoe athletic clothes clothing fast kick shoes shopping sneaker tennis"],
    ["\u{1F97E}", "hiking boot backpacking brown camping outdoors shoe"],
    ["\u{1F97F}", "flat shoe ballet comfy flats slip-on slipper"],
    ["\u{1F460}", "high-heeled shoe clothes clothing dress fashion heel heels shoes shopping stiletto woman"],
    ["\u{1F461}", "woman\u2019s sandal clothing shoe woman"],
    ["\u{1FA70}", "ballet shoes dance"],
    ["\u{1F462}", "woman\u2019s boot clothes clothing dress shoe shoes shopping woman"],
    ["\u{1FAAE}", "hair pick afro comb groom"],
    ["\u{1F451}", "crown clothing family king medieval queen royal royalty win"],
    ["\u{1F452}", "woman\u2019s hat clothes clothing garden hats party woman"],
    ["\u{1F3A9}", "top hat clothes clothing fancy formal magic tophat"],
    ["\u{1F393}\uFE0F", "graduation cap celebration clothing education hat scholar"],
    ["\u{1F9E2}", "billed cap baseball bent dad hat"],
    ["\u{1FA96}", "military helmet army soldier war warrior"],
    ["\u26D1\uFE0F", "rescue worker\u2019s helmet aid cross face hat"],
    ["\u{1F4FF}", "prayer beads clothing necklace religion"],
    ["\u{1F484}", "lipstick cosmetics date makeup"],
    ["\u{1F48D}", "ring diamond engaged engagement married romance shiny sparkling wedding"],
    ["\u{1F48E}", "gem stone diamond engagement jewel money romance wedding"],
    ["\u{1F507}", "muted speaker mute quiet silent sound"],
    ["\u{1F508}\uFE0F", "speaker low volume soft sound"],
    ["\u{1F509}", "speaker medium volume sound"],
    ["\u{1F50A}", "speaker high volume loud music sound"],
    ["\u{1F4E2}", "loudspeaker address communication loud public sound"],
    ["\u{1F4E3}", "megaphone cheering sound"],
    ["\u{1F4EF}", "postal horn post"],
    ["\u{1F514}", "bell break church sound"],
    ["\u{1F515}", "bell with slash forbidden mute no not prohibited quiet silent sound"],
    ["\u{1F3BC}", "musical score music note"],
    ["\u{1F3B5}", "musical note music sound"],
    ["\u{1F3B6}", "musical notes music note sound"],
    ["\u{1F399}\uFE0F", "studio microphone mic music"],
    ["\u{1F39A}\uFE0F", "level slider music"],
    ["\u{1F39B}\uFE0F", "control knobs music"],
    ["\u{1F3A4}", "microphone karaoke mic music sing sound"],
    ["\u{1F3A7}\uFE0F", "headphone earbud sound"],
    ["\u{1F4FB}\uFE0F", "radio entertainment tbt video"],
    ["\u{1F3B7}", "saxophone instrument music sax"],
    ["\u{1F3BA}", "trumpet instrument music"],
    ["\u{1FA97}", "accordion box concertina instrument music squeeze squeezebox"],
    ["\u{1F3B8}", "guitar instrument music strat"],
    ["\u{1F3B9}", "musical keyboard instrument music piano"],
    ["\u{1F3BB}", "violin instrument music"],
    ["\u{1FA95}", "banjo music stringed"],
    ["\u{1F941}", "drum drumsticks music"],
    ["\u{1FA98}", "long drum beat conga instrument rhythm"],
    ["\u{1FA87}", "maracas cha dance instrument music party percussion rattle shake shaker"],
    ["\u{1FA88}", "flute band fife flautist instrument marching music orchestra piccolo pipe recorder woodwind"],
    ["\u{1F4F1}", "mobile phone cell communication telephone"],
    ["\u{1F4F2}", "mobile phone with arrow build call cell communication receive telephone"],
    ["\u260E\uFE0F", "telephone phone"],
    ["\u{1F4DE}", "telephone receiver communication phone voip"],
    ["\u{1F4DF}\uFE0F", "pager communication"],
    ["\u{1F4E0}", "fax machine communication"],
    ["\u{1F50B}", "battery"],
    ["\u{1FAAB}", "low battery drained electronic energy power"],
    ["\u{1F50C}", "electric plug electricity"],
    ["\u{1F4BB}\uFE0F", "laptop computer office pc personal"],
    ["\u{1F5A5}\uFE0F", "desktop computer monitor"],
    ["\u{1F5A8}\uFE0F", "printer computer"],
    ["\u2328\uFE0F", "keyboard computer"],
    ["\u{1F5B1}\uFE0F", "computer mouse"],
    ["\u{1F5B2}\uFE0F", "trackball computer"],
    ["\u{1F4BD}", "computer disk minidisk optical"],
    ["\u{1F4BE}", "floppy disk computer"],
    ["\u{1F4BF}\uFE0F", "optical disk blu-ray cd computer dvd"],
    ["\u{1F4C0}", "dvd blu-ray cd computer disk optical"],
    ["\u{1F9EE}", "abacus calculation calculator"],
    ["\u{1F3A5}", "movie camera bollywood cinema film hollywood record"],
    ["\u{1F39E}\uFE0F", "film frames cinema movie"],
    ["\u{1F4FD}\uFE0F", "film projector cinema movie video"],
    ["\u{1F3AC}\uFE0F", "clapper board action movie"],
    ["\u{1F4FA}\uFE0F", "television tv video"],
    ["\u{1F4F7}\uFE0F", "camera photo selfie snap tbt trip video"],
    ["\u{1F4F8}", "camera with flash video"],
    ["\u{1F4F9}\uFE0F", "video camera camcorder tbt"],
    ["\u{1F4FC}", "videocassette old school tape vcr vhs video"],
    ["\u{1F50D}\uFE0F", "magnifying glass tilted left lab left-pointing science search tool"],
    ["\u{1F50E}", "magnifying glass tilted right contact lab right-pointing science search tool"],
    ["\u{1F56F}\uFE0F", "candle light"],
    ["\u{1F4A1}", "light bulb comic electric idea"],
    ["\u{1F526}", "flashlight electric light tool torch"],
    ["\u{1F3EE}", "red paper lantern bar light restaurant"],
    ["\u{1FA94}", "diya lamp light oil"],
    ["\u{1F4D4}", "notebook with decorative cover book decorated education school writing"],
    ["\u{1F4D5}", "closed book education"],
    ["\u{1F4D6}", "open book education fantasy knowledge library novels reading"],
    ["\u{1F4D7}", "green book education fantasy library reading"],
    ["\u{1F4D8}", "blue book education fantasy library reading"],
    ["\u{1F4D9}", "orange book education fantasy library reading"],
    ["\u{1F4DA}\uFE0F", "books book education fantasy knowledge library novels reading school study"],
    ["\u{1F4D3}", "notebook"],
    ["\u{1F4D2}", "ledger notebook"],
    ["\u{1F4C3}", "page with curl document paper"],
    ["\u{1F4DC}", "scroll paper"],
    ["\u{1F4C4}", "page facing up document paper"],
    ["\u{1F4F0}", "newspaper communication news paper"],
    ["\u{1F5DE}\uFE0F", "rolled-up newspaper news paper rolled"],
    ["\u{1F4D1}", "bookmark tabs mark marker"],
    ["\u{1F516}", "bookmark mark"],
    ["\u{1F3F7}\uFE0F", "label tag"],
    ["\u{1FA99}", "coin dollar euro gold metal money rich silver treasure"],
    ["\u{1F4B0}\uFE0F", "money bag bank bet billion cash cost dollar gold million moneybag paid paying pot rich win"],
    ["\u{1F4B4}", "yen banknote bank bill currency money note"],
    ["\u{1F4B5}", "dollar banknote bank bill currency money note"],
    ["\u{1F4B6}", "euro banknote 100 bank bill currency money note rich"],
    ["\u{1F4B7}", "pound banknote bank bill billion cash currency money note pounds"],
    ["\u{1F4B8}", "money with wings bank banknote bill billion cash dollar fly million note pay"],
    ["\u{1F4B3}\uFE0F", "credit card bank cash charge money pay"],
    ["\u{1F9FE}", "receipt accounting bookkeeping evidence invoice proof"],
    ["\u{1F4B9}", "chart increasing with yen bank currency graph growth market money rise trend upward"],
    ["\u2709\uFE0F", "envelope e-mail email letter"],
    ["\u{1F4E7}", "e-mail email letter mail"],
    ["\u{1F4E8}", "incoming envelope delivering e-mail email letter mail receive sent"],
    ["\u{1F4E9}", "envelope with arrow communication down e-mail email letter mail outgoing send sent"],
    ["\u{1F4E4}\uFE0F", "outbox tray box email letter mail sent"],
    ["\u{1F4E5}\uFE0F", "inbox tray box email letter mail receive zero"],
    ["\u{1F4E6}\uFE0F", "package box communication delivery parcel shipping"],
    ["\u{1F4EB}\uFE0F", "closed mailbox with raised flag communication mail postbox"],
    ["\u{1F4EA}\uFE0F", "closed mailbox with lowered flag mail postbox"],
    ["\u{1F4EC}\uFE0F", "open mailbox with raised flag mail postbox"],
    ["\u{1F4ED}\uFE0F", "open mailbox with lowered flag mail postbox"],
    ["\u{1F4EE}", "postbox mail mailbox"],
    ["\u{1F5F3}\uFE0F", "ballot box with"],
    ["\u270F\uFE0F", "pencil"],
    ["\u2712\uFE0F", "black nib pen"],
    ["\u{1F58B}\uFE0F", "fountain pen"],
    ["\u{1F58A}\uFE0F", "pen ballpoint"],
    ["\u{1F58C}\uFE0F", "paintbrush painting"],
    ["\u{1F58D}\uFE0F", "crayon"],
    ["\u{1F4DD}", "memo communication media notes pencil"],
    ["\u{1F4BC}", "briefcase office"],
    ["\u{1F4C1}", "file folder"],
    ["\u{1F4C2}", "open file folder"],
    ["\u{1F5C2}\uFE0F", "card index dividers"],
    ["\u{1F4C5}", "calendar date"],
    ["\u{1F4C6}", "tear-off calendar"],
    ["\u{1F5D2}\uFE0F", "spiral notepad note pad"],
    ["\u{1F5D3}\uFE0F", "spiral calendar pad"],
    ["\u{1F4C7}", "card index old rolodex school"],
    ["\u{1F4C8}", "chart increasing data graph growth right trend up upward"],
    ["\u{1F4C9}", "chart decreasing data down downward graph negative trend"],
    ["\u{1F4CA}", "bar chart data graph"],
    ["\u{1F4CB}\uFE0F", "clipboard do list notes"],
    ["\u{1F4CC}", "pushpin collage pin"],
    ["\u{1F4CD}", "round pushpin location map pin"],
    ["\u{1F4CE}", "paperclip"],
    ["\u{1F587}\uFE0F", "linked paperclips link paperclip"],
    ["\u{1F4CF}", "straight ruler angle edge math straightedge"],
    ["\u{1F4D0}", "triangular ruler angle math rule set slide triangle"],
    ["\u2702\uFE0F", "scissors cut cutting paper tool"],
    ["\u{1F5C3}\uFE0F", "card file box"],
    ["\u{1F5C4}\uFE0F", "file cabinet filing paper"],
    ["\u{1F5D1}\uFE0F", "wastebasket can garbage trash waste"],
    ["\u{1F512}\uFE0F", "locked closed lock private"],
    ["\u{1F513}\uFE0F", "unlocked cracked lock open unlock"],
    ["\u{1F50F}", "locked with pen ink lock nib privacy"],
    ["\u{1F510}", "locked with key bike closed lock secure"],
    ["\u{1F511}", "key keys lock major password unlock"],
    ["\u{1F5DD}\uFE0F", "old key clue lock"],
    ["\u{1F528}", "hammer home improvement repairs tool"],
    ["\u{1FA93}", "axe ax chop hatchet split wood"],
    ["\u26CF\uFE0F", "pick hammer mining tool"],
    ["\u2692\uFE0F", "hammer and pick tool"],
    ["\u{1F6E0}\uFE0F", "hammer and wrench spanner tool"],
    ["\u{1F5E1}\uFE0F", "dagger knife weapon"],
    ["\u2694\uFE0F", "crossed swords weapon"],
    ["\u{1F4A3}\uFE0F", "bomb boom comic dangerous explosion hot"],
    ["\u{1FA83}", "boomerang rebound repercussion weapon"],
    ["\u{1F3F9}", "bow and arrow archer archery sagittarius tool weapon zodiac"],
    ["\u{1F6E1}\uFE0F", "shield weapon"],
    ["\u{1FA9A}", "carpentry saw carpenter cut lumber tool trim"],
    ["\u{1F527}", "wrench home improvement spanner tool"],
    ["\u{1FA9B}", "screwdriver flathead handy screw tool"],
    ["\u{1F529}", "nut and bolt home improvement tool"],
    ["\u2699\uFE0F", "gear cog cogwheel tool"],
    ["\u{1F5DC}\uFE0F", "clamp compress tool vice"],
    ["\u2696\uFE0F", "balance scale justice libra scales tool weight zodiac"],
    ["\u{1F9AF}", "white cane accessibility blind probing"],
    ["\u{1F517}", "link links"],
    ["\u26D3\uFE0F\u200D\u{1F4A5}", "broken chain break breaking cuffs freedom"],
    ["\u26D3\uFE0F", "chains chain"],
    ["\u{1FA9D}", "hook catch crook curve ensnare point selling"],
    ["\u{1F9F0}", "toolbox box chest mechanic red tool"],
    ["\u{1F9F2}", "magnet attraction horseshoe magnetic negative positive shape u"],
    ["\u{1FA9C}", "ladder climb rung step"],
    ["\u2697\uFE0F", "alembic chemistry tool"],
    ["\u{1F9EA}", "test tube chemist chemistry experiment lab science"],
    ["\u{1F9EB}", "petri dish bacteria biologist biology culture lab"],
    ["\u{1F9EC}", "dna biologist evolution gene genetics life"],
    ["\u{1F52C}", "microscope experiment lab science tool"],
    ["\u{1F52D}", "telescope contact extraterrestrial science tool"],
    ["\u{1F4E1}", "satellite antenna aliens contact dish science"],
    ["\u{1F489}", "syringe doctor flu medicine needle shot sick tool vaccination"],
    ["\u{1FA78}", "drop of blood bleed donation injury medicine menstruation"],
    ["\u{1F48A}", "pill doctor drugs medicated medicine pills sick vitamin"],
    ["\u{1FA79}", "adhesive bandage"],
    ["\u{1FA7C}", "crutch aid cane disability help hurt injured mobility stick"],
    ["\u{1FA7A}", "stethoscope doctor heart medicine"],
    ["\u{1FA7B}", "x-ray bones doctor medical skeleton skull xray"],
    ["\u{1F6AA}", "door back closet front"],
    ["\u{1F6D7}", "elevator accessibility hoist lift"],
    ["\u{1FA9E}", "mirror makeup reflection reflector speculum"],
    ["\u{1FA9F}", "window air frame fresh opening transparent view"],
    ["\u{1F6CF}\uFE0F", "bed hotel sleep"],
    ["\u{1F6CB}\uFE0F", "couch and lamp hotel"],
    ["\u{1FA91}", "chair seat sit"],
    ["\u{1F6BD}", "toilet bathroom"],
    ["\u{1FAA0}", "plunger cup force plumber poop suction toilet"],
    ["\u{1F6BF}", "shower water"],
    ["\u{1F6C1}", "bathtub bath"],
    ["\u{1FAA4}", "mouse trap bait cheese lure mousetrap snare"],
    ["\u{1FA92}", "razor sharp shave"],
    ["\u{1F9F4}", "lotion bottle moisturizer shampoo sunscreen"],
    ["\u{1F9F7}", "safety pin diaper punk rock"],
    ["\u{1F9F9}", "broom cleaning sweeping witch"],
    ["\u{1F9FA}", "basket farming laundry picnic"],
    ["\u{1F9FB}", "roll of paper toilet towels"],
    ["\u{1FAA3}", "bucket cask pail vat"],
    ["\u{1F9FC}", "soap bar bathing clean cleaning lather soapdish"],
    ["\u{1FAE7}", "bubbles bubble burp clean floating pearl soap underwater"],
    ["\u{1FAA5}", "toothbrush bathroom brush clean dental hygiene teeth toiletry"],
    ["\u{1F9FD}", "sponge absorbing cleaning porous soak"],
    ["\u{1F9EF}", "fire extinguisher extinguish quench"],
    ["\u{1F6D2}", "shopping cart trolley"],
    ["\u{1F6AC}", "cigarette smoking"],
    ["\u26B0\uFE0F", "coffin dead death vampire"],
    ["\u{1FAA6}", "headstone cemetery dead grave graveyard memorial rip tomb tombstone"],
    ["\u26B1\uFE0F", "funeral urn ashes death"],
    ["\u{1F9FF}", "nazar amulet bead blue charm evil-eye talisman"],
    ["\u{1FAAC}", "hamsa amulet fatima fortune guide hand mary miriam palm protect protection"],
    ["\u{1F5FF}", "moai face moyai statue stoneface travel"],
    ["\u{1FAA7}", "placard card demonstration notice picket plaque protest sign"],
    ["\u{1FAAA}", "identification card credentials document id license security"],
    ["\u{1F3E7}", "atm sign automated bank cash money teller"],
    ["\u{1F6AE}", "litter in bin sign litterbin"],
    ["\u{1F6B0}", "potable water drinking"],
    ["\u267F\uFE0F", "wheelchair symbol access handicap"],
    ["\u{1F6B9}\uFE0F", "men\u2019s room bathroom lavatory man restroom toilet wc"],
    ["\u{1F6BA}\uFE0F", "women\u2019s room bathroom lavatory restroom toilet wc woman"],
    ["\u{1F6BB}", "restroom bathroom lavatory toilet wc"],
    ["\u{1F6BC}\uFE0F", "baby symbol changing"],
    ["\u{1F6BE}", "water closet bathroom lavatory restroom toilet wc"],
    ["\u{1F6C2}", "passport control"],
    ["\u{1F6C3}", "customs packing"],
    ["\u{1F6C4}", "baggage claim arrived bags case checked journey packing plane ready travel trip"],
    ["\u{1F6C5}", "left luggage baggage case locker"],
    ["\u26A0\uFE0F", "warning caution"],
    ["\u{1F6B8}", "children crossing child pedestrian traffic"],
    ["\u26D4\uFE0F", "no entry do fail forbidden not pass prohibited traffic"],
    ["\u{1F6AB}", "prohibited entry forbidden no not smoke"],
    ["\u{1F6B3}", "no bicycles bicycle bike forbidden not prohibited"],
    ["\u{1F6AD}\uFE0F", "no smoking forbidden not prohibited smoke"],
    ["\u{1F6AF}", "no littering forbidden litter not prohibited"],
    ["\u{1F6B1}", "non-potable water dry non-drinking prohibited"],
    ["\u{1F6B7}", "no pedestrians forbidden not pedestrian prohibited"],
    ["\u{1F4F5}", "no mobile phones cell forbidden not phone prohibited telephone"],
    ["\u{1F51E}", "no one under eighteen 18 age forbidden not prohibited restriction underage"],
    ["\u2622\uFE0F", "radioactive sign"],
    ["\u2623\uFE0F", "biohazard sign"],
    ["\u2B06\uFE0F", "up arrow cardinal direction north"],
    ["\u2197\uFE0F", "up-right arrow direction intercardinal northeast"],
    ["\u27A1\uFE0F", "right arrow cardinal direction east"],
    ["\u2198\uFE0F", "down-right arrow direction intercardinal southeast"],
    ["\u2B07\uFE0F", "down arrow cardinal direction south"],
    ["\u2199\uFE0F", "down-left arrow direction intercardinal southwest"],
    ["\u2B05\uFE0F", "left arrow cardinal direction west"],
    ["\u2196\uFE0F", "up-left arrow direction intercardinal northwest"],
    ["\u2195\uFE0F", "up-down arrow"],
    ["\u2194\uFE0F", "left-right arrow"],
    ["\u21A9\uFE0F", "right arrow curving left"],
    ["\u21AA\uFE0F", "left arrow curving right"],
    ["\u2934\uFE0F", "right arrow curving up"],
    ["\u2935\uFE0F", "right arrow curving down"],
    ["\u{1F503}", "clockwise vertical arrows arrow refresh reload"],
    ["\u{1F504}", "counterclockwise arrows button again anticlockwise arrow deja refresh rewindershins vu"],
    ["\u{1F519}", "back arrow"],
    ["\u{1F51A}", "end arrow"],
    ["\u{1F51B}", "on! arrow mark"],
    ["\u{1F51C}", "soon arrow brb omw"],
    ["\u{1F51D}", "top arrow homie up"],
    ["\u{1F6D0}", "place of worship pray religion"],
    ["\u269B\uFE0F", "atom symbol atheist"],
    ["\u{1F549}\uFE0F", "om hindu religion"],
    ["\u2721\uFE0F", "star of david jew jewish judaism religion"],
    ["\u2638\uFE0F", "wheel of dharma buddhist religion"],
    ["\u262F\uFE0F", "yin yang difficult lives religion tao taoist total yinyang"],
    ["\u271D\uFE0F", "latin cross christ christian religion"],
    ["\u2626\uFE0F", "orthodox cross christian religion"],
    ["\u262A\uFE0F", "star and crescent islam muslim ramadan religion"],
    ["\u262E\uFE0F", "peace symbol healing peaceful"],
    ["\u{1F54E}", "menorah candelabrum candlestick hanukkah jewish judaism religion"],
    ["\u{1F52F}", "dotted six-pointed star fortune jewish judaism"],
    ["\u{1FAAF}", "khanda deg fateh khalsa religion sikh sikhism tegh"],
    ["\u2648\uFE0F", "aries horoscope ram zodiac"],
    ["\u2649\uFE0F", "taurus bull horoscope ox zodiac"],
    ["\u264A\uFE0F", "gemini horoscope twins zodiac"],
    ["\u264B\uFE0F", "cancer crab horoscope zodiac"],
    ["\u264C\uFE0F", "leo horoscope lion zodiac"],
    ["\u264D\uFE0F", "virgo horoscope zodiac"],
    ["\u264E\uFE0F", "libra balance horoscope justice scales zodiac"],
    ["\u264F\uFE0F", "scorpio horoscope scorpion scorpius zodiac"],
    ["\u2650\uFE0F", "sagittarius archer horoscope zodiac"],
    ["\u2651\uFE0F", "capricorn goat horoscope zodiac"],
    ["\u2652\uFE0F", "aquarius bearer horoscope water zodiac"],
    ["\u2653\uFE0F", "pisces fish horoscope zodiac"],
    ["\u26CE\uFE0F", "ophiuchus bearer serpent snake zodiac"],
    ["\u{1F500}", "shuffle tracks button arrow crossed"],
    ["\u{1F501}", "repeat button arrow clockwise"],
    ["\u{1F502}", "repeat single button arrow clockwise once"],
    ["\u25B6\uFE0F", "play button arrow right triangle"],
    ["\u23E9\uFE0F", "fast-forward button arrow double fast forward"],
    ["\u23ED\uFE0F", "next track button arrow scene triangle"],
    ["\u23EF\uFE0F", "play or pause button arrow right triangle"],
    ["\u25C0\uFE0F", "reverse button arrow left triangle"],
    ["\u23EA\uFE0F", "fast reverse button arrow double rewind"],
    ["\u23EE\uFE0F", "last track button arrow previous scene triangle"],
    ["\u{1F53C}", "upwards button arrow red up"],
    ["\u23EB\uFE0F", "fast up button arrow double"],
    ["\u{1F53D}", "downwards button arrow down red"],
    ["\u23EC\uFE0F", "fast down button arrow double"],
    ["\u23F8\uFE0F", "pause button bar double vertical"],
    ["\u23F9\uFE0F", "stop button square"],
    ["\u23FA\uFE0F", "record button circle"],
    ["\u23CF\uFE0F", "eject button"],
    ["\u{1F3A6}", "cinema camera film movie"],
    ["\u{1F505}", "dim button brightness low"],
    ["\u{1F506}", "bright button brightness light"],
    ["\u{1F4F6}", "antenna bars bar cell communication mobile phone signal telephone"],
    ["\u{1F6DC}", "wireless broadband computer connectivity hotspot internet network router smartphone wi-fi wifi wlan"],
    ["\u{1F4F3}", "vibration mode cell communication mobile phone telephone"],
    ["\u{1F4F4}", "mobile phone off cell telephone"],
    ["\u2640\uFE0F", "female sign woman"],
    ["\u2642\uFE0F", "male sign man"],
    ["\u26A7\uFE0F", "transgender symbol"],
    ["\u2716\uFE0F", "multiply cancel multiplication sign x \xD7"],
    ["\u2795\uFE0F", "plus +"],
    ["\u2796\uFE0F", "minus - heavy math sign \u2212"],
    ["\u2797\uFE0F", "divide division heavy math sign \xF7"],
    ["\u{1F7F0}", "heavy equals sign answer equal equality math"],
    ["\u267E\uFE0F", "infinity forever unbounded universal"],
    ["\u203C\uFE0F", "double exclamation mark ! !! bangbang punctuation"],
    ["\u2049\uFE0F", "exclamation question mark ! !? ? interrobang punctuation"],
    ["\u2753\uFE0F", "red question mark ? punctuation"],
    ["\u2754\uFE0F", "white question mark ? outlined punctuation"],
    ["\u2755\uFE0F", "white exclamation mark ! outlined punctuation"],
    ["\u2757\uFE0F", "red exclamation mark ! punctuation"],
    ["\u3030\uFE0F", "wavy dash punctuation"],
    ["\u{1F4B1}", "currency exchange bank money"],
    ["\u{1F4B2}", "heavy dollar sign billion cash charge currency million money pay"],
    ["\u2695\uFE0F", "medical symbol aesculapius medicine staff"],
    ["\u267B\uFE0F", "recycling symbol recycle"],
    ["\u269C\uFE0F", "fleur-de-lis knights"],
    ["\u{1F531}", "trident emblem anchor poseidon ship tool"],
    ["\u{1F4DB}", "name badge"],
    ["\u{1F530}", "japanese symbol for beginner chevron green leaf tool yellow"],
    ["\u2B55\uFE0F", "hollow red circle heavy large o"],
    ["\u2705\uFE0F", "check mark button checked checkmark complete completed done fixed tick \u2713"],
    ["\u2611\uFE0F", "check box with ballot checked done off tick \u2713"],
    ["\u2714\uFE0F", "check mark checked checkmark done heavy tick \u2713"],
    ["\u274C\uFE0F", "cross mark cancel multiplication multiply x \xD7"],
    ["\u274E\uFE0F", "cross mark button multiplication multiply square x \xD7"],
    ["\u27B0\uFE0F", "curly loop curl"],
    ["\u27BF\uFE0F", "double curly loop curl"],
    ["\u303D\uFE0F", "part alternation mark"],
    ["\u2733\uFE0F", "eight-spoked asterisk *"],
    ["\u2734\uFE0F", "eight-pointed star *"],
    ["\u2747\uFE0F", "sparkle *"],
    ["\xA9\uFE0F", "copyright c"],
    ["\xAE\uFE0F", "registered r"],
    ["\u2122\uFE0F", "trade mark tm trademark"],
    ["#\uFE0F\u20E3", "keycap: # keycap"],
    ["*\uFE0F\u20E3", "keycap: * keycap"],
    ["0\uFE0F\u20E3", "keycap: 0 keycap zero"],
    ["1\uFE0F\u20E3", "keycap: 1 keycap one"],
    ["2\uFE0F\u20E3", "keycap: 2 keycap two"],
    ["3\uFE0F\u20E3", "keycap: 3 keycap three"],
    ["4\uFE0F\u20E3", "keycap: 4 four keycap"],
    ["5\uFE0F\u20E3", "keycap: 5 five keycap"],
    ["6\uFE0F\u20E3", "keycap: 6 keycap six"],
    ["7\uFE0F\u20E3", "keycap: 7 keycap seven"],
    ["8\uFE0F\u20E3", "keycap: 8 eight keycap"],
    ["9\uFE0F\u20E3", "keycap: 9 keycap nine"],
    ["\u{1F51F}", "keycap: 10 keycap"],
    ["\u{1F520}", "input latin uppercase abcd letters"],
    ["\u{1F521}", "input latin lowercase abcd letters"],
    ["\u{1F522}", "input numbers 1234"],
    ["\u{1F523}", "input symbols % & \u266A \u3012"],
    ["\u{1F524}", "input latin letters abc alphabet"],
    ["\u{1F170}\uFE0F", "a button (blood type) blood type"],
    ["\u{1F18E}", "ab button (blood type) blood type"],
    ["\u{1F171}\uFE0F", "b button (blood type) blood type"],
    ["\u{1F191}", "cl button"],
    ["\u{1F192}", "cool button"],
    ["\u{1F193}", "free button"],
    ["\u2139\uFE0F", "information i"],
    ["\u{1F194}", "id button identity"],
    ["\u24C2\uFE0F", "circled m circle"],
    ["\u{1F195}", "new button"],
    ["\u{1F196}", "ng button"],
    ["\u{1F17E}\uFE0F", "o button (blood type) blood type"],
    ["\u{1F197}", "ok button okay"],
    ["\u{1F17F}\uFE0F", "p button parking"],
    ["\u{1F198}", "sos button help"],
    ["\u{1F199}", "up! button mark up"],
    ["\u{1F19A}", "vs button versus"],
    ["\u{1F201}", "japanese \u201Chere\u201D button here katakana"],
    ["\u{1F202}\uFE0F", "japanese \u201Cservice charge\u201D button charge katakana service"],
    ["\u{1F237}\uFE0F", "japanese \u201Cmonthly amount\u201D button amount ideograph monthly"],
    ["\u{1F236}", "japanese \u201Cnot free of charge\u201D button charge ideograph not"],
    ["\u{1F22F}\uFE0F", "japanese \u201Creserved\u201D button ideograph reserved"],
    ["\u{1F250}", "japanese \u201Cbargain\u201D button bargain ideograph"],
    ["\u{1F239}", "japanese \u201Cdiscount\u201D button discount ideograph"],
    ["\u{1F21A}\uFE0F", "japanese \u201Cfree of charge\u201D button charge free ideograph"],
    ["\u{1F232}", "japanese \u201Cprohibited\u201D button ideograph prohibited"],
    ["\u{1F251}", "japanese \u201Cacceptable\u201D button acceptable ideograph"],
    ["\u{1F238}", "japanese \u201Capplication\u201D button application ideograph"],
    ["\u{1F234}", "japanese \u201Cpassing grade\u201D button grade ideograph passing"],
    ["\u{1F233}", "japanese \u201Cvacancy\u201D button ideograph vacancy"],
    ["\u3297\uFE0F", "japanese \u201Ccongratulations\u201D button congratulations ideograph"],
    ["\u3299\uFE0F", "japanese \u201Csecret\u201D button ideograph secret"],
    ["\u{1F23A}", "japanese \u201Copen for business\u201D button business ideograph open"],
    ["\u{1F235}", "japanese \u201Cno vacancy\u201D button ideograph no vacancy"],
    ["\u{1F534}", "red circle geometric"],
    ["\u{1F7E0}", "orange circle"],
    ["\u{1F7E1}", "yellow circle"],
    ["\u{1F7E2}", "green circle"],
    ["\u{1F535}", "blue circle geometric"],
    ["\u{1F7E3}", "purple circle"],
    ["\u{1F7E4}", "brown circle"],
    ["\u26AB\uFE0F", "black circle geometric"],
    ["\u26AA\uFE0F", "white circle geometric"],
    ["\u{1F7E5}", "red square card penalty"],
    ["\u{1F7E7}", "orange square"],
    ["\u{1F7E8}", "yellow square card penalty"],
    ["\u{1F7E9}", "green square"],
    ["\u{1F7E6}", "blue square"],
    ["\u{1F7EA}", "purple square"],
    ["\u{1F7EB}", "brown square"],
    ["\u2B1B\uFE0F", "black large square geometric"],
    ["\u2B1C\uFE0F", "white large square geometric"],
    ["\u25FC\uFE0F", "black medium square geometric"],
    ["\u25FB\uFE0F", "white medium square geometric"],
    ["\u25FE\uFE0F", "black medium-small square geometric"],
    ["\u25FD\uFE0F", "white medium-small square geometric"],
    ["\u25AA\uFE0F", "black small square geometric"],
    ["\u25AB\uFE0F", "white small square geometric"],
    ["\u{1F536}", "large orange diamond geometric"],
    ["\u{1F537}", "large blue diamond geometric"],
    ["\u{1F538}", "small orange diamond geometric"],
    ["\u{1F539}", "small blue diamond geometric"],
    ["\u{1F53A}", "red triangle pointed up geometric"],
    ["\u{1F53B}", "red triangle pointed down geometric"],
    ["\u{1F4A0}", "diamond with a dot comic geometric"],
    ["\u{1F518}", "radio button geometric"],
    ["\u{1F533}", "white square button geometric outlined"],
    ["\u{1F532}", "black square button geometric"],
    ["\u{1F3C1}", "chequered flag checkered finish flags game race racing sport win"],
    ["\u{1F6A9}", "triangular flag construction golf post"],
    ["\u{1F38C}", "crossed flags celebration cross japanese"],
    ["\u{1F3F4}", "black flag waving"],
    ["\u{1F3F3}\uFE0F", "white flag waving"],
    ["\u{1F3F3}\uFE0F\u200D\u{1F308}", "rainbow flag bisexual gay genderqueer glbt glbtq lesbian lgbt lgbtq lgbtqia pride queer trans transgender"],
    ["\u{1F3F3}\uFE0F\u200D\u26A7\uFE0F", "transgender flag blue light pink white"],
    ["\u{1F3F4}\u200D\u2620\uFE0F", "pirate flag jolly plunder roger treasure"],
    ["\u{1F1E6}\u{1F1E8}", "flag: ascension island ac flag"],
    ["\u{1F1E6}\u{1F1E9}", "flag: andorra ad flag"],
    ["\u{1F1E6}\u{1F1EA}", "flag: united arab emirates ae flag"],
    ["\u{1F1E6}\u{1F1EB}", "flag: afghanistan af flag"],
    ["\u{1F1E6}\u{1F1EC}", "flag: antigua & barbuda ag flag"],
    ["\u{1F1E6}\u{1F1EE}", "flag: anguilla ai flag"],
    ["\u{1F1E6}\u{1F1F1}", "flag: albania al flag"],
    ["\u{1F1E6}\u{1F1F2}", "flag: armenia am flag"],
    ["\u{1F1E6}\u{1F1F4}", "flag: angola ao flag"],
    ["\u{1F1E6}\u{1F1F6}", "flag: antarctica aq flag"],
    ["\u{1F1E6}\u{1F1F7}", "flag: argentina ar flag"],
    ["\u{1F1E6}\u{1F1F8}", "flag: american samoa as flag"],
    ["\u{1F1E6}\u{1F1F9}", "flag: austria at flag"],
    ["\u{1F1E6}\u{1F1FA}", "flag: australia au flag"],
    ["\u{1F1E6}\u{1F1FC}", "flag: aruba aw flag"],
    ["\u{1F1E6}\u{1F1FD}", "flag: \xE5land islands ax flag"],
    ["\u{1F1E6}\u{1F1FF}", "flag: azerbaijan az flag"],
    ["\u{1F1E7}\u{1F1E6}", "flag: bosnia & herzegovina ba flag"],
    ["\u{1F1E7}\u{1F1E7}", "flag: barbados bb flag"],
    ["\u{1F1E7}\u{1F1E9}", "flag: bangladesh bd flag"],
    ["\u{1F1E7}\u{1F1EA}", "flag: belgium be flag"],
    ["\u{1F1E7}\u{1F1EB}", "flag: burkina faso bf flag"],
    ["\u{1F1E7}\u{1F1EC}", "flag: bulgaria bg flag"],
    ["\u{1F1E7}\u{1F1ED}", "flag: bahrain bh flag"],
    ["\u{1F1E7}\u{1F1EE}", "flag: burundi bi flag"],
    ["\u{1F1E7}\u{1F1EF}", "flag: benin bj flag"],
    ["\u{1F1E7}\u{1F1F1}", "flag: st. barth\xE9lemy bl flag"],
    ["\u{1F1E7}\u{1F1F2}", "flag: bermuda bm flag"],
    ["\u{1F1E7}\u{1F1F3}", "flag: brunei bn flag"],
    ["\u{1F1E7}\u{1F1F4}", "flag: bolivia bo flag"],
    ["\u{1F1E7}\u{1F1F6}", "flag: caribbean netherlands bq flag"],
    ["\u{1F1E7}\u{1F1F7}", "flag: brazil br flag"],
    ["\u{1F1E7}\u{1F1F8}", "flag: bahamas bs flag"],
    ["\u{1F1E7}\u{1F1F9}", "flag: bhutan bt flag"],
    ["\u{1F1E7}\u{1F1FB}", "flag: bouvet island bv flag"],
    ["\u{1F1E7}\u{1F1FC}", "flag: botswana bw flag"],
    ["\u{1F1E7}\u{1F1FE}", "flag: belarus by flag"],
    ["\u{1F1E7}\u{1F1FF}", "flag: belize bz flag"],
    ["\u{1F1E8}\u{1F1E6}", "flag: canada ca flag"],
    ["\u{1F1E8}\u{1F1E8}", "flag: cocos (keeling) islands cc flag"],
    ["\u{1F1E8}\u{1F1E9}", "flag: congo - kinshasa cd flag"],
    ["\u{1F1E8}\u{1F1EB}", "flag: central african republic cf flag"],
    ["\u{1F1E8}\u{1F1EC}", "flag: congo - brazzaville cg flag"],
    ["\u{1F1E8}\u{1F1ED}", "flag: switzerland ch flag"],
    ["\u{1F1E8}\u{1F1EE}", "flag: c\xF4te d\u2019ivoire ci flag"],
    ["\u{1F1E8}\u{1F1F0}", "flag: cook islands ck flag"],
    ["\u{1F1E8}\u{1F1F1}", "flag: chile cl flag"],
    ["\u{1F1E8}\u{1F1F2}", "flag: cameroon cm flag"],
    ["\u{1F1E8}\u{1F1F3}", "flag: china cn flag"],
    ["\u{1F1E8}\u{1F1F4}", "flag: colombia co flag"],
    ["\u{1F1E8}\u{1F1F5}", "flag: clipperton island cp flag"],
    ["\u{1F1E8}\u{1F1F7}", "flag: costa rica cr flag"],
    ["\u{1F1E8}\u{1F1FA}", "flag: cuba cu flag"],
    ["\u{1F1E8}\u{1F1FB}", "flag: cape verde cv flag"],
    ["\u{1F1E8}\u{1F1FC}", "flag: cura\xE7ao cw flag"],
    ["\u{1F1E8}\u{1F1FD}", "flag: christmas island cx flag"],
    ["\u{1F1E8}\u{1F1FE}", "flag: cyprus cy flag"],
    ["\u{1F1E8}\u{1F1FF}", "flag: czechia cz flag"],
    ["\u{1F1E9}\u{1F1EA}", "flag: germany de flag"],
    ["\u{1F1E9}\u{1F1EC}", "flag: diego garcia dg flag"],
    ["\u{1F1E9}\u{1F1EF}", "flag: djibouti dj flag"],
    ["\u{1F1E9}\u{1F1F0}", "flag: denmark dk flag"],
    ["\u{1F1E9}\u{1F1F2}", "flag: dominica dm flag"],
    ["\u{1F1E9}\u{1F1F4}", "flag: dominican republic do flag"],
    ["\u{1F1E9}\u{1F1FF}", "flag: algeria dz flag"],
    ["\u{1F1EA}\u{1F1E6}", "flag: ceuta & melilla ea flag"],
    ["\u{1F1EA}\u{1F1E8}", "flag: ecuador ec flag"],
    ["\u{1F1EA}\u{1F1EA}", "flag: estonia ee flag"],
    ["\u{1F1EA}\u{1F1EC}", "flag: egypt eg flag"],
    ["\u{1F1EA}\u{1F1ED}", "flag: western sahara eh flag"],
    ["\u{1F1EA}\u{1F1F7}", "flag: eritrea er flag"],
    ["\u{1F1EA}\u{1F1F8}", "flag: spain es flag"],
    ["\u{1F1EA}\u{1F1F9}", "flag: ethiopia et flag"],
    ["\u{1F1EA}\u{1F1FA}", "flag: european union eu flag"],
    ["\u{1F1EB}\u{1F1EE}", "flag: finland fi flag"],
    ["\u{1F1EB}\u{1F1EF}", "flag: fiji fj flag"],
    ["\u{1F1EB}\u{1F1F0}", "flag: falkland islands fk flag"],
    ["\u{1F1EB}\u{1F1F2}", "flag: micronesia fm flag"],
    ["\u{1F1EB}\u{1F1F4}", "flag: faroe islands fo flag"],
    ["\u{1F1EB}\u{1F1F7}", "flag: france fr flag"],
    ["\u{1F1EC}\u{1F1E6}", "flag: gabon ga flag"],
    ["\u{1F1EC}\u{1F1E7}", "flag: united kingdom gb flag"],
    ["\u{1F1EC}\u{1F1E9}", "flag: grenada gd flag"],
    ["\u{1F1EC}\u{1F1EA}", "flag: georgia ge flag"],
    ["\u{1F1EC}\u{1F1EB}", "flag: french guiana gf flag"],
    ["\u{1F1EC}\u{1F1EC}", "flag: guernsey gg flag"],
    ["\u{1F1EC}\u{1F1ED}", "flag: ghana gh flag"],
    ["\u{1F1EC}\u{1F1EE}", "flag: gibraltar gi flag"],
    ["\u{1F1EC}\u{1F1F1}", "flag: greenland gl flag"],
    ["\u{1F1EC}\u{1F1F2}", "flag: gambia gm flag"],
    ["\u{1F1EC}\u{1F1F3}", "flag: guinea gn flag"],
    ["\u{1F1EC}\u{1F1F5}", "flag: guadeloupe gp flag"],
    ["\u{1F1EC}\u{1F1F6}", "flag: equatorial guinea gq flag"],
    ["\u{1F1EC}\u{1F1F7}", "flag: greece gr flag"],
    ["\u{1F1EC}\u{1F1F8}", "flag: south georgia & sandwich islands gs flag"],
    ["\u{1F1EC}\u{1F1F9}", "flag: guatemala gt flag"],
    ["\u{1F1EC}\u{1F1FA}", "flag: guam gu flag"],
    ["\u{1F1EC}\u{1F1FC}", "flag: guinea-bissau gw flag"],
    ["\u{1F1EC}\u{1F1FE}", "flag: guyana gy flag"],
    ["\u{1F1ED}\u{1F1F0}", "flag: hong kong sar china hk flag"],
    ["\u{1F1ED}\u{1F1F2}", "flag: heard & mcdonald islands hm flag"],
    ["\u{1F1ED}\u{1F1F3}", "flag: honduras hn flag"],
    ["\u{1F1ED}\u{1F1F7}", "flag: croatia hr flag"],
    ["\u{1F1ED}\u{1F1F9}", "flag: haiti ht flag"],
    ["\u{1F1ED}\u{1F1FA}", "flag: hungary hu flag"],
    ["\u{1F1EE}\u{1F1E8}", "flag: canary islands ic flag"],
    ["\u{1F1EE}\u{1F1E9}", "flag: indonesia id flag"],
    ["\u{1F1EE}\u{1F1EA}", "flag: ireland ie flag"],
    ["\u{1F1EE}\u{1F1F1}", "flag: israel il flag"],
    ["\u{1F1EE}\u{1F1F2}", "flag: isle of man im flag"],
    ["\u{1F1EE}\u{1F1F3}", "flag: india in flag"],
    ["\u{1F1EE}\u{1F1F4}", "flag: british indian ocean territory io flag"],
    ["\u{1F1EE}\u{1F1F6}", "flag: iraq iq flag"],
    ["\u{1F1EE}\u{1F1F7}", "flag: iran ir flag"],
    ["\u{1F1EE}\u{1F1F8}", "flag: iceland is flag"],
    ["\u{1F1EE}\u{1F1F9}", "flag: italy it flag"],
    ["\u{1F1EF}\u{1F1EA}", "flag: jersey je flag"],
    ["\u{1F1EF}\u{1F1F2}", "flag: jamaica jm flag"],
    ["\u{1F1EF}\u{1F1F4}", "flag: jordan jo flag"],
    ["\u{1F1EF}\u{1F1F5}", "flag: japan jp flag"],
    ["\u{1F1F0}\u{1F1EA}", "flag: kenya ke flag"],
    ["\u{1F1F0}\u{1F1EC}", "flag: kyrgyzstan kg flag"],
    ["\u{1F1F0}\u{1F1ED}", "flag: cambodia kh flag"],
    ["\u{1F1F0}\u{1F1EE}", "flag: kiribati ki flag"],
    ["\u{1F1F0}\u{1F1F2}", "flag: comoros km flag"],
    ["\u{1F1F0}\u{1F1F3}", "flag: st. kitts & nevis kn flag"],
    ["\u{1F1F0}\u{1F1F5}", "flag: north korea kp flag"],
    ["\u{1F1F0}\u{1F1F7}", "flag: south korea kr flag"],
    ["\u{1F1F0}\u{1F1FC}", "flag: kuwait kw flag"],
    ["\u{1F1F0}\u{1F1FE}", "flag: cayman islands ky flag"],
    ["\u{1F1F0}\u{1F1FF}", "flag: kazakhstan kz flag"],
    ["\u{1F1F1}\u{1F1E6}", "flag: laos la flag"],
    ["\u{1F1F1}\u{1F1E7}", "flag: lebanon lb flag"],
    ["\u{1F1F1}\u{1F1E8}", "flag: st. lucia lc flag"],
    ["\u{1F1F1}\u{1F1EE}", "flag: liechtenstein li flag"],
    ["\u{1F1F1}\u{1F1F0}", "flag: sri lanka lk flag"],
    ["\u{1F1F1}\u{1F1F7}", "flag: liberia lr flag"],
    ["\u{1F1F1}\u{1F1F8}", "flag: lesotho ls flag"],
    ["\u{1F1F1}\u{1F1F9}", "flag: lithuania lt flag"],
    ["\u{1F1F1}\u{1F1FA}", "flag: luxembourg lu flag"],
    ["\u{1F1F1}\u{1F1FB}", "flag: latvia lv flag"],
    ["\u{1F1F1}\u{1F1FE}", "flag: libya ly flag"],
    ["\u{1F1F2}\u{1F1E6}", "flag: morocco ma flag"],
    ["\u{1F1F2}\u{1F1E8}", "flag: monaco mc flag"],
    ["\u{1F1F2}\u{1F1E9}", "flag: moldova md flag"],
    ["\u{1F1F2}\u{1F1EA}", "flag: montenegro me flag"],
    ["\u{1F1F2}\u{1F1EB}", "flag: st. martin mf flag"],
    ["\u{1F1F2}\u{1F1EC}", "flag: madagascar mg flag"],
    ["\u{1F1F2}\u{1F1ED}", "flag: marshall islands mh flag"],
    ["\u{1F1F2}\u{1F1F0}", "flag: north macedonia mk flag"],
    ["\u{1F1F2}\u{1F1F1}", "flag: mali ml flag"],
    ["\u{1F1F2}\u{1F1F2}", "flag: myanmar (burma) mm flag"],
    ["\u{1F1F2}\u{1F1F3}", "flag: mongolia mn flag"],
    ["\u{1F1F2}\u{1F1F4}", "flag: macao sar china mo flag"],
    ["\u{1F1F2}\u{1F1F5}", "flag: northern mariana islands mp flag"],
    ["\u{1F1F2}\u{1F1F6}", "flag: martinique mq flag"],
    ["\u{1F1F2}\u{1F1F7}", "flag: mauritania mr flag"],
    ["\u{1F1F2}\u{1F1F8}", "flag: montserrat ms flag"],
    ["\u{1F1F2}\u{1F1F9}", "flag: malta mt flag"],
    ["\u{1F1F2}\u{1F1FA}", "flag: mauritius mu flag"],
    ["\u{1F1F2}\u{1F1FB}", "flag: maldives mv flag"],
    ["\u{1F1F2}\u{1F1FC}", "flag: malawi mw flag"],
    ["\u{1F1F2}\u{1F1FD}", "flag: mexico mx flag"],
    ["\u{1F1F2}\u{1F1FE}", "flag: malaysia my flag"],
    ["\u{1F1F2}\u{1F1FF}", "flag: mozambique mz flag"],
    ["\u{1F1F3}\u{1F1E6}", "flag: namibia na flag"],
    ["\u{1F1F3}\u{1F1E8}", "flag: new caledonia nc flag"],
    ["\u{1F1F3}\u{1F1EA}", "flag: niger ne flag"],
    ["\u{1F1F3}\u{1F1EB}", "flag: norfolk island nf flag"],
    ["\u{1F1F3}\u{1F1EC}", "flag: nigeria ng flag"],
    ["\u{1F1F3}\u{1F1EE}", "flag: nicaragua ni flag"],
    ["\u{1F1F3}\u{1F1F1}", "flag: netherlands nl flag"],
    ["\u{1F1F3}\u{1F1F4}", "flag: norway no flag"],
    ["\u{1F1F3}\u{1F1F5}", "flag: nepal np flag"],
    ["\u{1F1F3}\u{1F1F7}", "flag: nauru nr flag"],
    ["\u{1F1F3}\u{1F1FA}", "flag: niue nu flag"],
    ["\u{1F1F3}\u{1F1FF}", "flag: new zealand nz flag"],
    ["\u{1F1F4}\u{1F1F2}", "flag: oman om flag"],
    ["\u{1F1F5}\u{1F1E6}", "flag: panama pa flag"],
    ["\u{1F1F5}\u{1F1EA}", "flag: peru pe flag"],
    ["\u{1F1F5}\u{1F1EB}", "flag: french polynesia pf flag"],
    ["\u{1F1F5}\u{1F1EC}", "flag: papua new guinea pg flag"],
    ["\u{1F1F5}\u{1F1ED}", "flag: philippines ph flag"],
    ["\u{1F1F5}\u{1F1F0}", "flag: pakistan pk flag"],
    ["\u{1F1F5}\u{1F1F1}", "flag: poland pl flag"],
    ["\u{1F1F5}\u{1F1F2}", "flag: st. pierre & miquelon pm flag"],
    ["\u{1F1F5}\u{1F1F3}", "flag: pitcairn islands pn flag"],
    ["\u{1F1F5}\u{1F1F7}", "flag: puerto rico pr flag"],
    ["\u{1F1F5}\u{1F1F8}", "flag: palestinian territories ps flag"],
    ["\u{1F1F5}\u{1F1F9}", "flag: portugal pt flag"],
    ["\u{1F1F5}\u{1F1FC}", "flag: palau pw flag"],
    ["\u{1F1F5}\u{1F1FE}", "flag: paraguay py flag"],
    ["\u{1F1F6}\u{1F1E6}", "flag: qatar qa flag"],
    ["\u{1F1F7}\u{1F1EA}", "flag: r\xE9union re flag"],
    ["\u{1F1F7}\u{1F1F4}", "flag: romania ro flag"],
    ["\u{1F1F7}\u{1F1F8}", "flag: serbia rs flag"],
    ["\u{1F1F7}\u{1F1FA}", "flag: russia ru flag"],
    ["\u{1F1F7}\u{1F1FC}", "flag: rwanda rw flag"],
    ["\u{1F1F8}\u{1F1E6}", "flag: saudi arabia sa flag"],
    ["\u{1F1F8}\u{1F1E7}", "flag: solomon islands sb flag"],
    ["\u{1F1F8}\u{1F1E8}", "flag: seychelles sc flag"],
    ["\u{1F1F8}\u{1F1E9}", "flag: sudan sd flag"],
    ["\u{1F1F8}\u{1F1EA}", "flag: sweden se flag"],
    ["\u{1F1F8}\u{1F1EC}", "flag: singapore sg flag"],
    ["\u{1F1F8}\u{1F1ED}", "flag: st. helena sh flag"],
    ["\u{1F1F8}\u{1F1EE}", "flag: slovenia si flag"],
    ["\u{1F1F8}\u{1F1EF}", "flag: svalbard & jan mayen sj flag"],
    ["\u{1F1F8}\u{1F1F0}", "flag: slovakia sk flag"],
    ["\u{1F1F8}\u{1F1F1}", "flag: sierra leone sl flag"],
    ["\u{1F1F8}\u{1F1F2}", "flag: san marino sm flag"],
    ["\u{1F1F8}\u{1F1F3}", "flag: senegal sn flag"],
    ["\u{1F1F8}\u{1F1F4}", "flag: somalia so flag"],
    ["\u{1F1F8}\u{1F1F7}", "flag: suriname sr flag"],
    ["\u{1F1F8}\u{1F1F8}", "flag: south sudan ss flag"],
    ["\u{1F1F8}\u{1F1F9}", "flag: s\xE3o tom\xE9 & pr\xEDncipe st flag"],
    ["\u{1F1F8}\u{1F1FB}", "flag: el salvador sv flag"],
    ["\u{1F1F8}\u{1F1FD}", "flag: sint maarten sx flag"],
    ["\u{1F1F8}\u{1F1FE}", "flag: syria sy flag"],
    ["\u{1F1F8}\u{1F1FF}", "flag: eswatini sz flag"],
    ["\u{1F1F9}\u{1F1E6}", "flag: tristan da cunha ta flag"],
    ["\u{1F1F9}\u{1F1E8}", "flag: turks & caicos islands tc flag"],
    ["\u{1F1F9}\u{1F1E9}", "flag: chad td flag"],
    ["\u{1F1F9}\u{1F1EB}", "flag: french southern territories tf flag"],
    ["\u{1F1F9}\u{1F1EC}", "flag: togo tg flag"],
    ["\u{1F1F9}\u{1F1ED}", "flag: thailand th flag"],
    ["\u{1F1F9}\u{1F1EF}", "flag: tajikistan tj flag"],
    ["\u{1F1F9}\u{1F1F0}", "flag: tokelau tk flag"],
    ["\u{1F1F9}\u{1F1F1}", "flag: timor-leste tl flag"],
    ["\u{1F1F9}\u{1F1F2}", "flag: turkmenistan tm flag"],
    ["\u{1F1F9}\u{1F1F3}", "flag: tunisia tn flag"],
    ["\u{1F1F9}\u{1F1F4}", "flag: tonga to flag"],
    ["\u{1F1F9}\u{1F1F7}", "flag: t\xFCrkiye tr flag"],
    ["\u{1F1F9}\u{1F1F9}", "flag: trinidad & tobago tt flag"],
    ["\u{1F1F9}\u{1F1FB}", "flag: tuvalu tv flag"],
    ["\u{1F1F9}\u{1F1FC}", "flag: taiwan tw flag"],
    ["\u{1F1F9}\u{1F1FF}", "flag: tanzania tz flag"],
    ["\u{1F1FA}\u{1F1E6}", "flag: ukraine ua flag"],
    ["\u{1F1FA}\u{1F1EC}", "flag: uganda ug flag"],
    ["\u{1F1FA}\u{1F1F2}", "flag: u.s. outlying islands um flag"],
    ["\u{1F1FA}\u{1F1F3}", "flag: united nations un flag"],
    ["\u{1F1FA}\u{1F1F8}", "flag: united states us flag"],
    ["\u{1F1FA}\u{1F1FE}", "flag: uruguay uy flag"],
    ["\u{1F1FA}\u{1F1FF}", "flag: uzbekistan uz flag"],
    ["\u{1F1FB}\u{1F1E6}", "flag: vatican city va flag"],
    ["\u{1F1FB}\u{1F1E8}", "flag: st. vincent & grenadines vc flag"],
    ["\u{1F1FB}\u{1F1EA}", "flag: venezuela ve flag"],
    ["\u{1F1FB}\u{1F1EC}", "flag: british virgin islands vg flag"],
    ["\u{1F1FB}\u{1F1EE}", "flag: u.s. virgin islands vi flag"],
    ["\u{1F1FB}\u{1F1F3}", "flag: vietnam vn flag"],
    ["\u{1F1FB}\u{1F1FA}", "flag: vanuatu vu flag"],
    ["\u{1F1FC}\u{1F1EB}", "flag: wallis & futuna wf flag"],
    ["\u{1F1FC}\u{1F1F8}", "flag: samoa ws flag"],
    ["\u{1F1FD}\u{1F1F0}", "flag: kosovo xk flag"],
    ["\u{1F1FE}\u{1F1EA}", "flag: yemen ye flag"],
    ["\u{1F1FE}\u{1F1F9}", "flag: mayotte yt flag"],
    ["\u{1F1FF}\u{1F1E6}", "flag: south africa za flag"],
    ["\u{1F1FF}\u{1F1F2}", "flag: zambia zm flag"],
    ["\u{1F1FF}\u{1F1FC}", "flag: zimbabwe zw flag"],
    ["\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}", "flag: england flag gbeng"],
    ["\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}", "flag: scotland flag gbsct"],
    ["\u{1F3F4}\u{E0067}\u{E0062}\u{E0077}\u{E006C}\u{E0073}\u{E007F}", "flag: wales flag gbwls"]
  ];

  // src/ui/components/EmojiPicker.tsx
  var EmojiPicker = ({ value, onPick }) => {
    const target = useRef(null);
    const [show, setShow] = useState(false);
    const [search, setSearch] = useState("");
    const close = () => {
      setShow(false);
      setSearch("");
    };
    useEscape(show, close);
    const found = useMemo(() => {
      const words = search.toLowerCase().split(/\s+/).filter(Boolean);
      return emojis_default.filter(([e, text]) => e === search.trim() || words.every((w) => text.startsWith(w) || text.includes(` ${w}`)));
    }, [search]);
    const pick = (e) => {
      onPick(e);
      close();
    };
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Button, { ref: target, size: "sm", className: "gm-emoji", title: "Emoji", variant: value ? "primary" : "secondary", onClick: () => show ? close() : setShow(true) }, value ?? "\u{1F642}"), /* @__PURE__ */ react_default.createElement(Overlay, { target: target.current, container: target.current?.closest(".modal"), show, placement: "bottom", rootClose: true, onHide: close, transition: false }, /* @__PURE__ */ react_default.createElement(Popover, { id: "gm-emojis", className: "gm-emojis" }, /* @__PURE__ */ react_default.createElement(Popover.Content, null, /* @__PURE__ */ react_default.createElement(
      Form.Control,
      {
        autoFocus: true,
        className: "text-input",
        placeholder: "Search",
        value: search,
        onChange: (e) => setSearch(e.target.value),
        onKeyDown: (e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (search.trim() && found.length) pick(found[0][0]);
        }
      }
    ), /* @__PURE__ */ react_default.createElement("div", { className: "gm-emoji-list" }, found.map(([e, text]) => /* @__PURE__ */ react_default.createElement("button", { key: e, type: "button", title: text, className: e === value ? "gm-on" : "", onClick: () => pick(e) }, e)))))));
  };

  // src/ui/components/Icons.tsx
  var OwnImage = ({ code }) => {
    const [plain2, setPlain] = useState(false);
    const svg = isSvg(code);
    useEffect(() => {
      let live = true;
      if (svg) isPlain(code).then((p) => live && setPlain(p));
      return () => {
        live = false;
      };
    }, [code]);
    return /* @__PURE__ */ react_default.createElement("img", { className: plain2 ? "gm-own-icon gm-plain" : "gm-own-icon", src: (svg ? svgUrl(code) : code) ?? void 0, alt: "" });
  };
  var IconImage = ({ icon }) => faIcon(icon) ? /* @__PURE__ */ react_default.createElement(FontAwesomeIcon, { icon: PluginApi.libraries.FontAwesomeSolid[icon] }) : /* @__PURE__ */ react_default.createElement(OwnImage, { code: icon });
  var MAX_ICON = 1e5;
  async function readIcon(f) {
    if (f.size > MAX_ICON) throw new Error(`${f.name} is over 100 KB`);
    const svg = (await f.text()).trim();
    if (!isSvg(svg) || !await loadIcon(svg)) throw new Error(`${f.name} is not an SVG image`);
    return { name: f.name.replace(/\.svg$/i, ""), svg };
  }
  var IconSettings = ({ value, onChange }) => {
    const file = useRef(null);
    const [errors, setErrors] = useState([]);
    const read = async (e) => {
      const files = [...e.target.files ?? []];
      e.target.value = "";
      const good = [], bad = [];
      for (const f of files) await readIcon(f).then((i) => good.push(i), (x) => bad.push(x.message));
      setErrors(bad);
      if (good.length) onChange((v) => addIcons(v, good));
    };
    return /* @__PURE__ */ react_default.createElement("div", { className: "gm-setting" }, /* @__PURE__ */ react_default.createElement(Form.Label, null, /* @__PURE__ */ react_default.createElement("b", null, "Icons")), /* @__PURE__ */ react_default.createElement("div", { className: "gm-icons" }, value.own.map((o) => /* @__PURE__ */ react_default.createElement("span", { key: o.svg, className: "gm-icon-own", title: o.name }, /* @__PURE__ */ react_default.createElement(IconImage, { icon: o.svg }), /* @__PURE__ */ react_default.createElement("button", { type: "button", "aria-label": `Delete icon ${o.name}`, onClick: () => onChange((v) => removeIcon(v, o.svg)) }, "\xD7"))), BUILT_IN.filter((b) => faIcon(b.icon)).map((b) => {
      const on = !value.off.includes(b.icon);
      return /* @__PURE__ */ react_default.createElement(Button, { key: b.icon, size: "sm", variant: "secondary", title: b.label, "aria-label": b.label, "aria-pressed": on, className: on ? "" : "gm-icon-off", onClick: () => onChange((v) => toggleIcon(v, b.icon)) }, /* @__PURE__ */ react_default.createElement(IconImage, { icon: b.icon }));
    })), /* @__PURE__ */ react_default.createElement("input", { ref: file, type: "file", accept: ".svg,image/svg+xml", multiple: true, hidden: true, onChange: read }), /* @__PURE__ */ react_default.createElement(Button, { size: "sm", variant: "secondary", className: "mt-2", onClick: () => file.current?.click() }, "Upload SVG"), errors.map((t) => /* @__PURE__ */ react_default.createElement("div", { key: t, className: "text-danger small mt-1" }, t)));
  };

  // src/ui/components/GroupForm.tsx
  var coverEdit = (v, current2) => v.custom ? v.cover : current2 ? null : void 0;
  var coverReady = (v, current2) => !v.custom || !!v.cover || !!current2;
  var MAX_COVER = 1e7;
  var ACCEPT = ".svg,.png,.jpg,.jpeg,.gif,image/svg+xml,image/png,image/jpeg,image/gif";
  var dataUrl = (f) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
  var UploadImage = ({ onImage }) => {
    const file = useRef(null);
    const [error, setError] = useState(null);
    const read = async (e) => {
      const f = e.target.files?.[0];
      e.target.value = "";
      if (!f) return;
      if (f.size > MAX_COVER) return setError("Image is over 10 MB");
      const url = await dataUrl(f);
      if (!await loadIcon(url)) return setError("Not an image");
      setError(null);
      onImage(url);
    };
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("input", { ref: file, type: "file", accept: ACCEPT, hidden: true, onChange: read }), /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: () => file.current?.click() }, "Upload image"), error && /* @__PURE__ */ react_default.createElement("div", { className: "text-danger small mt-1" }, error));
  };
  var ColourInput = ({ value, onChange }) => /* @__PURE__ */ react_default.createElement(Form.Control, { type: "color", "aria-label": "Colour", className: "gm-colour", value, onChange: (e) => onChange(e.target.value) });
  var MODES = [
    ["main", "Same as the main group"],
    ["shade", "A different shade of the main group's colour"],
    ["custom", "Custom"]
  ];
  var CoverFields = ({ id, value, onChange, base, sub, used }) => {
    const list = useIcons();
    const own = value.picture;
    const shown2 = resolve(own, base);
    const first = useRef(shown2.icon).current;
    const icons2 = useMemo(() => iconChoices(list, [shown2.icon, first].filter((i) => faIcon(i) || isUpload(i))).filter((c) => isUpload(c.icon) || faIcon(c.icon)), [list, shown2.icon]);
    const set2 = (p) => {
      const n = { icon: own?.icon ?? null, colour: own?.colour ?? null, shade: own?.shade, ...p };
      onChange({ ...value, picture: n.icon || n.colour ? n : null });
    };
    const mode = !own?.colour ? "main" : own.shade ? "shade" : "custom";
    const shade2 = useRef(null);
    if (mode === "shade") shade2.current = { of: base.colour, colour: own.colour };
    const pick = (m) => {
      if (m === "main") return set2({ colour: null, shade: false });
      if (m === "custom") return set2({ colour: shown2.colour, shade: false });
      const kept = shade2.current?.of === base.colour ? shade2.current.colour : null;
      set2({ colour: kept ?? shadeOf(base.colour, used), shade: true });
    };
    return /* @__PURE__ */ react_default.createElement("div", { className: "gm-picture" }, /* @__PURE__ */ react_default.createElement(
      Form.Check,
      {
        id: `${id}-custom`,
        type: "checkbox",
        label: "Custom cover image",
        checked: value.custom,
        onChange: () => onChange({ ...value, custom: !value.custom })
      }
    ), /* @__PURE__ */ react_default.createElement("div", { className: "gm-setting-text" }, "Upload a custom cover image instead of drawing a cover. This image won't be replaced by Group Hierarchy Manager."), value.custom ? /* @__PURE__ */ react_default.createElement("div", { className: "gm-setting-show" }, /* @__PURE__ */ react_default.createElement(UploadImage, { onImage: (cover) => onChange({ ...value, cover }) })) : /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Form.Label, { className: "mt-3" }, "Icon"), /* @__PURE__ */ react_default.createElement("div", { className: "gm-icons" }, icons2.map(({ icon: n, label }) => /* @__PURE__ */ react_default.createElement(Button, { key: n, size: "sm", title: label, "aria-label": label, "aria-pressed": shown2.icon === n, variant: shown2.icon === n ? "primary" : "secondary", onClick: () => set2({ icon: n }) }, /* @__PURE__ */ react_default.createElement(IconImage, { icon: n }))), /* @__PURE__ */ react_default.createElement(EmojiPicker, { value: faIcon(shown2.icon) || isUpload(shown2.icon) ? null : shown2.icon, onPick: (icon) => set2({ icon }) })), /* @__PURE__ */ react_default.createElement(Form.Label, { className: "mt-3" }, "Colour"), sub ? MODES.map(([m, label]) => /* @__PURE__ */ react_default.createElement(Form.Check, { key: m, id: `${id}-colour-${m}`, name: `${id}-colour`, type: "radio", label, checked: mode === m, onChange: () => pick(m) })) : /* @__PURE__ */ react_default.createElement(ColourInput, { value: shown2.colour, onChange: (colour) => set2({ colour }) }), sub && mode === "custom" && /* @__PURE__ */ react_default.createElement("div", { className: "gm-setting-show" }, /* @__PURE__ */ react_default.createElement(ColourInput, { value: shown2.colour, onChange: (colour) => set2({ colour, shade: false }) }))));
  };
  var CoverPreview = ({ name, picture, cover, className = "gm-cover-preview" }) => {
    const [url, setUrl] = useState("");
    useEffect(() => {
      let live = true;
      if (cover) setUrl(cover);
      else drawCover({ name: name || " ", picture }).then((u) => live && setUrl(u));
      return () => {
        live = false;
      };
    }, [name, picture.icon, picture.colour, cover]);
    return url ? /* @__PURE__ */ react_default.createElement("img", { className, src: url, alt: "" }) : null;
  };
  var GroupForm = ({ value, onChange, onEnter: onEnter2, nameError, picture = true, current: current2, base, sub, used, children }) => {
    const image = value.custom ? value.cover ?? current2 : null;
    return /* @__PURE__ */ react_default.createElement("div", { className: "gm-form" }, /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Name"), /* @__PURE__ */ react_default.createElement(
      Form.Control,
      {
        className: "text-input",
        autoFocus: true,
        value: value.name,
        isInvalid: !!nameError,
        onKeyDown: onEnter2,
        onChange: (e) => onChange({ ...value, name: e.target.value })
      }
    ), nameError && /* @__PURE__ */ react_default.createElement(Form.Control.Feedback, { type: "invalid" }, nameError)), children, /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Description"), /* @__PURE__ */ react_default.createElement(Form.Control, { as: "textarea", rows: 2, className: "text-input", value: value.description, onChange: (e) => onChange({ ...value, description: e.target.value }) })), picture && /* @__PURE__ */ react_default.createElement("div", { className: "gm-picture-wrap" }, /* @__PURE__ */ react_default.createElement(CoverFields, { id: "gm-cover", value, onChange: (c) => onChange({ ...value, ...c }), base, sub, used }), (!value.custom || image) && /* @__PURE__ */ react_default.createElement(CoverPreview, { name: value.name, picture: resolve(value.picture, base), cover: image })));
  };

  // src/ui/components/PillSelect.tsx
  var PillSelect = ({ options, value, onChange, label }) => {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState("");
    const [moved, setMoved] = useState(null);
    const box = useRef(null);
    const field = useRef(null);
    const search = q.trim().toLocaleLowerCase();
    const left = options.filter((o) => !value.includes(o.id) && o.name.toLocaleLowerCase().includes(search));
    const best = search ? left.find((o) => o.name.toLocaleLowerCase() === search) ?? left[0] : void 0;
    const cur = (left.find((o) => o.id === moved) ?? best)?.id ?? null;
    const show = (o) => {
      setOpen(o);
      setMoved(null);
      if (!o) setQ("");
    };
    useEscape(open, () => show(false));
    const add = (id) => {
      onChange([...value, id]);
      setQ("");
      setMoved(null);
    };
    const onKey = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (open && cur) add(cur);
      } else if (e.key === "Backspace" && !q && value.length) {
        onChange(value.slice(0, -1));
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!open) return show(true);
        const n = left.findIndex((o) => o.id === cur);
        const next = left[e.key === "ArrowDown" ? Math.min(n + 1, left.length - 1) : Math.max(n - 1, 0)];
        if (!next) return;
        setMoved(next.id);
        document.querySelector(`.gm-pill-menu [data-id="${next.id}"]`)?.scrollIntoView({ block: "nearest" });
      }
    };
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(
      "div",
      {
        ref: box,
        className: "gm-pills text-input",
        onClick: () => {
          field.current?.focus();
          show(true);
        }
      },
      value.map((id) => {
        const name = options.find((o) => o.id === id)?.name ?? id;
        return /* @__PURE__ */ react_default.createElement("span", { key: id, className: "gm-chip gm-pill" }, name, /* @__PURE__ */ react_default.createElement(
          "button",
          {
            type: "button",
            "aria-label": `Remove ${name}`,
            onMouseDown: (e) => e.preventDefault(),
            onClick: (e) => {
              e.stopPropagation();
              onChange(value.filter((x) => x !== id));
            }
          },
          "\xD7"
        ));
      }),
      /* @__PURE__ */ react_default.createElement(
        "input",
        {
          ref: field,
          "aria-label": label,
          value: q,
          onChange: (e) => {
            setQ(e.target.value);
            setMoved(null);
            setOpen(true);
          },
          onKeyDown: onKey,
          onBlur: () => show(false)
        }
      )
    ), /* @__PURE__ */ react_default.createElement(Overlay, { key: value.length, target: box.current, show: open && left.length > 0, placement: "bottom-start", transition: false, popperConfig: { strategy: "fixed" } }, ({ placement: _p, arrowProps: _a, show: _s, popper: _o, ...props }) => /* @__PURE__ */ react_default.createElement("div", { ...props, className: "dropdown-menu show gm-pill-menu", style: { ...props.style, width: box.current?.offsetWidth }, onMouseDown: (e) => e.preventDefault() }, left.map((o) => /* @__PURE__ */ react_default.createElement("button", { type: "button", tabIndex: -1, key: o.id, "data-id": o.id, className: `gm-gs-item gm-gs-sub${o.id === cur ? " gm-gs-cur" : ""}`, onClick: () => add(o.id) }, o.name)))));
  };

  // src/ui/modals/groups.tsx
  var onEnter = (run, ok = true) => (e) => {
    if (e.key === "Enter" && ok) {
      e.preventDefault();
      run();
    }
  };
  var baseFor = (lib, parentId, name) => parentId ? pictureOf(lib, lib.groups[parentId]) : { ...defaultPicture(name), colour: freeColour(lib, name) };
  var subColours = (lib, mainId, skip) => subsOf(lib, mainId).flatMap((s) => s.id !== skip && s.picture?.colour ? [s.picture.colour] : []);
  var pictureEdit = (g, v, base) => samePicture(v.picture, g.picture) ? void 0 : g.parentId || !v.picture ? v.picture : resolve(v.picture, base);
  var NewGroupModal = ({ onHide, onSaved, parentId = null, lockParent, library }) => {
    const { lib, error } = useLibrary(library);
    const saver = useSaver();
    const [parent, setParent] = useState(parentId);
    const [v, setV] = useState({ name: "", description: "", picture: null, custom: false });
    const base = useMemo(() => lib ? baseFor(lib, parent, v.name) : defaultPicture(""), [lib, parent, v.name]);
    const changeParent = (id) => {
      setParent(id);
      if (!lib || !v.picture?.shade) return;
      const colour = id ? shadeOf(pictureOf(lib, lib.groups[id]).colour, subColours(lib, id)) : null;
      setV({ ...v, picture: colour || v.picture.icon ? { icon: v.picture.icon, colour, shade: !!colour } : null });
    };
    const covers = currentSettings()?.covers === true;
    const taken = lib && v.name.trim() ? findSibling(lib, parent, v.name) : null;
    const nameError = badName(v.name) ?? (taken && `"${taken.name}" already exists`);
    const ok = !!v.name.trim() && !nameError && coverReady(v, null);
    const save = () => saver.run(
      (ctx) => createGroup(ctx, { name: v.name, parentId: parent, description: v.description, picture: !covers ? null : parent ? v.picture : resolve(v.picture, base), cover: covers && coverEdit(v, null) || void 0 }),
      (r) => {
        onSaved?.(r.library, { created: r.value });
        onHide();
      },
      // made from inside another window: that one isn't finished yet
      (r) => library ? null : `${r.library.groups[r.value].name} created`
    );
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: lockParent && parent && lib ? `New sub-group in ${lib.groups[parent]?.name}` : "New group",
        onHide,
        dirty: !!v.name || !!v.description || !!v.picture || v.custom || parent !== parentId,
        saver,
        loading: !lib,
        loadError: error,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: save, disabled: !ok }, "Create"))
      },
      lib && /* @__PURE__ */ react_default.createElement(
        GroupForm,
        {
          value: v,
          onEnter: onEnter(save, ok),
          nameError,
          picture: covers,
          base,
          sub: !!parent,
          used: parent ? subColours(lib, parent) : void 0,
          onChange: setV
        },
        !lockParent && /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Main group"), /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value: parent, onChange: changeParent, only: "mains", none: "No main group" }))
      )
    );
  };
  var byKey = (g) => g.hasCover && (!g.coverKey || g.coverKey === CUSTOM_COVER) ? g.coverUrl : null;
  function useUploaded(covers) {
    const [found, setFound] = useState([]);
    const uploaded = (g) => found.includes(g.id) ? g.coverUrl : byKey(g);
    const look = async (g) => {
      if (!covers || uploaded(g)) return !!uploaded(g);
      const mine = await isReplaced(client, g).catch(() => false);
      if (mine) setFound((f) => [...f, g.id]);
      return mine;
    };
    return { uploaded, look };
  }
  var MassEditGroupsModal = ({ onHide, onSaved, mainId }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [rows, setRows] = useState({});
    const [open, setOpen] = useState(null);
    const [rowError, setRowError] = useState(null);
    const covers = currentSettings()?.covers === true;
    const { uploaded, look } = useUploaded(covers);
    const order = useMemo(() => lib ? groupsInScope(lib, mainId) : [], [lib, mainId]);
    useEffect(() => {
      if (!lib) return;
      const r = {};
      for (const id of order) {
        const g = lib.groups[id];
        r[id] = { id, name: shortName(lib, g), description: g.description, picture: g.picture, custom: !!uploaded(g) };
      }
      setRows(r);
    }, [lib, order]);
    const set2 = (id, p) => {
      if (rowError?.id === id) setRowError(null);
      setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }));
    };
    const toggle = async (g) => {
      if (open === g.id) return setOpen(null);
      if (!uploaded(g) && await look(g)) set2(g.id, { custom: true });
      setOpen(g.id);
    };
    const baseOf = (g) => g.parentId ? now(lib.groups[g.parentId]) : defaultPicture(g.name);
    const now = (g) => resolve(rows[g.id] ? rows[g.id].picture : g.picture, baseOf(g));
    const edits = () => {
      if (!lib) return [];
      const out = [];
      for (const id of order) {
        const g = lib.groups[id], r = rows[id];
        if (!r) continue;
        const e = { id };
        if (r.name.trim() !== shortName(lib, g)) e.name = r.name;
        if (r.description !== g.description) e.description = r.description;
        const picture = pictureEdit(g, r, baseOf(g)), cover = coverEdit(r, uploaded(g));
        if (picture !== void 0) e.picture = picture;
        if (cover !== void 0) e.cover = cover;
        if (Object.keys(e).length > 1) out.push(e);
      }
      return out;
    };
    const changed = edits();
    const ready = !lib || Object.values(rows).every((r) => coverReady(r, uploaded(lib.groups[r.id])));
    const clashes = lib ? nameClashes(lib, Object.fromEntries(changed.filter((e) => e.name !== void 0).map((e) => [e.id, e.name]))) : [];
    const slashed = changed.find((e) => e.name !== void 0 && badName(e.name));
    const clashFor = (id) => {
      const bad = changed.find((e) => e.id === id)?.name;
      if (bad !== void 0 && badName(bad)) return badName(bad);
      const c = clashes.find((x) => x.forId === id);
      return c && lib ? `"${shortName(lib, lib.groups[c.withId])}" already exists` : rowError?.id === id ? rowError.text : null;
    };
    const save = () => saver.run(
      (ctx) => editGroups(ctx, changed),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      () => groupsSaved(changed.length),
      (e) => {
        if (!(e instanceof ClashError) || !e.forId || !rows[e.forId]) return false;
        setRowError({ id: e.forId, text: e.message });
        document.getElementById(`gm-row-${e.forId}`)?.scrollIntoView({ block: "center" });
        return true;
      }
    );
    const enter = onEnter(save, changed.length > 0 && !clashes.length && !slashed && ready);
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: mainId && lib ? `Mass-edit groups in ${lib.groups[mainId]?.name}` : "Mass-edit groups",
        size: "xl",
        onHide,
        saver,
        loading: !lib,
        loadError: error,
        dirty: changed.length > 0,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: save, disabled: !changed.length || clashes.length > 0 || !!slashed || !ready }, "Save"))
      },
      lib && /* @__PURE__ */ react_default.createElement(GmTable, { className: `gm-mass${covers ? " gm-covers" : ""}` }, /* @__PURE__ */ react_default.createElement("thead", null, /* @__PURE__ */ react_default.createElement("tr", null, covers && /* @__PURE__ */ react_default.createElement("th", null, "Cover"), /* @__PURE__ */ react_default.createElement("th", null, "Name"), /* @__PURE__ */ react_default.createElement("th", null, "Description"))), /* @__PURE__ */ react_default.createElement("tbody", null, order.map((id) => {
        const g = lib.groups[id], r = rows[id];
        if (!r) return null;
        const current2 = uploaded(g);
        const image = r.custom ? r.cover ?? current2 : null;
        const picture = now(g);
        const redrawn = !!r.cover || r.custom !== !!current2 || !r.custom && !samePicture(picture, pictureOf(lib, g));
        return /* @__PURE__ */ react_default.createElement(react_default.Fragment, { key: id }, /* @__PURE__ */ react_default.createElement("tr", { id: `gm-row-${id}`, className: g.parentId ? "gm-sub-row" : "gm-main-row" }, covers && /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement(Button, { size: "sm", variant: "secondary", className: "gm-swatch", "aria-label": `Cover of ${g.name}`, style: { background: picture.colour }, onClick: () => toggle(g) }, redrawn ? /* @__PURE__ */ react_default.createElement(CoverPreview, { className: "", name: r.name.trim() || g.name, picture, cover: image }) : g.coverUrl ? /* @__PURE__ */ react_default.createElement("img", { src: g.coverUrl, alt: "" }) : "\xA0")), /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement(
          Form.Control,
          {
            size: "sm",
            className: "text-input",
            value: r.name,
            isInvalid: !!clashFor(id),
            onKeyDown: enter,
            onChange: (e) => set2(id, { name: e.target.value })
          }
        ), clashFor(id) && /* @__PURE__ */ react_default.createElement(Form.Control.Feedback, { type: "invalid" }, clashFor(id))), /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement(Form.Control, { size: "sm", className: "text-input", value: r.description, onKeyDown: enter, onChange: (e) => set2(id, { description: e.target.value }) }))), covers && open === id && /* @__PURE__ */ react_default.createElement("tr", null, /* @__PURE__ */ react_default.createElement("td", { colSpan: 3 }, /* @__PURE__ */ react_default.createElement(
          CoverFields,
          {
            id: `gm-cover-${id}`,
            value: r,
            onChange: ({ picture: picture2, cover, custom }) => set2(id, { picture: picture2, cover, custom }),
            base: baseOf(g),
            sub: !!g.parentId,
            used: g.parentId ? subColours(lib, g.parentId, id) : void 0
          }
        ))));
      })))
    );
  };
  var EditGroupModal = ({ onHide, onSaved, groupId: first, among }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [groupId, setGroupId] = useState(first);
    const [v, setV] = useState(null);
    const g = lib?.groups[groupId];
    const covers = currentSettings()?.covers === true;
    const { uploaded, look } = useUploaded(covers);
    const asked = useRef(first);
    const show = async (l, id) => {
      asked.current = id;
      const x = l.groups[id], custom = await look(x);
      if (asked.current !== id) return;
      setGroupId(id);
      setV({ name: shortName(l, x), description: x.description, picture: x.picture, custom });
    };
    useEffect(() => {
      if (lib && g && !v) show(lib, groupId);
    }, [lib]);
    const current2 = g ? uploaded(g) : null;
    const base = lib && g?.parentId ? pictureOf(lib, lib.groups[g.parentId]) : defaultPicture(g?.name ?? "");
    const edit = { id: groupId };
    if (lib && g && v) {
      if (v.name.trim() !== shortName(lib, g)) edit.name = v.name;
      if (v.description !== g.description) edit.description = v.description;
      const picture = pictureEdit(g, v, base), cover = coverEdit(v, current2);
      if (picture !== void 0) edit.picture = picture;
      if (cover !== void 0) edit.cover = cover;
    }
    const taken = lib && g && v && edit.name !== void 0 && v.name.trim() ? findSibling(lib, g.parentId, v.name, g.id) : null;
    const nameError = edit.name !== void 0 && badName(edit.name) || taken && `"${taken.name}" already exists`;
    const ok = !!v?.name.trim() && Object.keys(edit).length > 1 && !nameError && coverReady(v, current2);
    const save = () => saver.run(
      (ctx) => editGroups(ctx, [edit]),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      (r) => `${r.library.groups[edit.id].name} saved`
    );
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: g ? `Edit ${g.parentId ? "sub-group" : "group"} ${g.name}` : "Edit",
        onHide,
        saver,
        loading: !lib || !v,
        loadError: error,
        dirty: Object.keys(edit).length > 1,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: save, disabled: !ok }, "Save"))
      },
      lib && v && /* @__PURE__ */ react_default.createElement(
        SubPick,
        {
          lib,
          among,
          value: groupId,
          dirty: Object.keys(edit).length > 1,
          onChange: (id) => show(lib, id)
        }
      ),
      lib && v && /* @__PURE__ */ react_default.createElement(
        GroupForm,
        {
          key: groupId,
          value: v,
          onEnter: onEnter(save, ok),
          nameError,
          picture: covers,
          current: current2,
          base,
          sub: !!g?.parentId,
          used: g?.parentId ? subColours(lib, g.parentId, groupId) : void 0,
          onChange: setV
        }
      )
    );
  };
  var parentOf2 = (lib, from) => lib?.groups[lib.groups[from?.[0] ?? ""]?.parentId ?? ""]?.name;
  var MoveGroupModal = ({ onHide, onSaved, groupId, from }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [id, setId] = useState(groupId ?? null);
    const [target, setTarget] = useState("");
    const [clash, setClash] = useState(null);
    const [rename, setRename] = useState("");
    const [suggested, setSuggested] = useState("");
    const g = lib && id ? lib.groups[id] : null;
    const fits = (gid, t) => !lib || !gid || !t ? true : t === TOP ? !!lib.groups[gid].parentId : t !== gid && t !== lib.groups[gid].parentId;
    const targets = lib ? mains(lib).filter((m) => !g || m.id !== g.id && m.id !== g.parentId).map((m) => m.id) : [];
    const subsError = g && !g.parentId && g.subIds.length > 0 ? "A main group with sub-groups can't be moved, as it can't become a sub-group" : null;
    const parentId = target === TOP ? null : target || void 0;
    const edited = !!clash && rename !== suggested;
    const taken = lib && g && clash && rename.trim() ? findSibling(lib, parentId ?? null, rename, g.id) : null;
    const openClash = (withId) => {
      const base = shortName(lib, g);
      let n = 2;
      while (findSibling(lib, parentId ?? null, `${base} ${n}`, g.id)) n++;
      setClash(withId);
      setRename(`${base} ${n}`);
      setSuggested(`${base} ${n}`);
    };
    const clashIn = (p) => lib && g ? findSibling(lib, p, shortName(lib, g), g.id) : null;
    const save = (onClash) => {
      const sib = !onClash && parentId !== void 0 ? clashIn(parentId) : null;
      if (sib) return openClash(sib.id);
      return saver.run(
        (ctx) => moveGroup(ctx, { id, parentId, onClash }),
        (r) => {
          onSaved?.(r.library, { movedTo: onClash === "merge" ? clash : id });
          onHide();
        },
        (r) => groupMoved(lib, r.library, id, onClash === "merge" ? clash : void 0),
        (e) => {
          if (!(e instanceof ClashError) || clash) return false;
          openClash(e.withId);
          return true;
        },
        onClash === "merge"
      );
    };
    const renameError = badName(rename) ?? (taken && `"${taken.name}" already exists`);
    const renameOk = !!rename.trim() && !renameError;
    const renameButton = /* @__PURE__ */ react_default.createElement(Button, { variant: edited ? "primary" : "secondary", onClick: () => save({ rename }), disabled: !renameOk }, "Rename");
    const mergeButton = /* @__PURE__ */ react_default.createElement(Button, { variant: edited ? "secondary" : "primary", onClick: () => save("merge") }, "Merge");
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        className: "gm-pair",
        title: groupId && g ? `Move sub-group ${g.name}` : parentOf2(lib, from) ? `Move a sub-group in ${parentOf2(lib, from)}` : "Move",
        onHide,
        dirty: id !== (groupId ?? null) || !!target,
        saver,
        loading: !lib,
        loadError: error,
        footer: clash ? /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, { label: "Back", back: () => setClash(null) }), renameButton, mergeButton) : /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: () => save(), disabled: !g || parentId === void 0 || !!subsError }, "Move"))
      },
      lib && !clash && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(
        GroupPreview,
        {
          lib,
          move: true,
          fromId: subsError ? null : id,
          intoId: target || null,
          left: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Group"), groupId && !from ? /* @__PURE__ */ react_default.createElement("div", { className: "form-control-plaintext" }, /* @__PURE__ */ react_default.createElement("b", null, g?.name)) : /* @__PURE__ */ react_default.createElement(
            GroupSelect,
            {
              lib,
              value: id,
              base: groupId,
              onChange: (x) => {
                const v = x ?? groupId ?? null;
                setId(v);
                if (!fits(v, target)) setTarget("");
              },
              ids: from,
              counts: true
            }
          ), subsError && /* @__PURE__ */ react_default.createElement("div", { className: "text-danger small mt-1" }, subsError)),
          right: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "To"), /* @__PURE__ */ react_default.createElement(
            GroupSelect,
            {
              lib,
              value: target || null,
              onChange: (v) => setTarget(v ?? ""),
              only: "mains",
              ids: targets,
              counts: true,
              extra: !g || g.parentId ? { value: TOP, label: `Main group${clashIn(null) ? ` (has ${shortName(lib, g)})` : ""}` } : void 0,
              mark: (t) => g && clashIn(t) ? ` (has ${shortName(lib, g)})` : null
            }
          ))
        }
      )),
      lib && clash && g && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("p", null, '"', lib.groups[clash].name, '" already exists.'), /* @__PURE__ */ react_default.createElement(GroupPreview, { lib, fromId: g.id, intoId: clash, left: /* @__PURE__ */ react_default.createElement("b", null, g.name), right: /* @__PURE__ */ react_default.createElement("b", null, lib.groups[clash].name) }), /* @__PURE__ */ react_default.createElement(Form.Group, { className: "mt-3" }, /* @__PURE__ */ react_default.createElement(Form.Label, null, "New name"), /* @__PURE__ */ react_default.createElement(
        Form.Control,
        {
          className: "text-input",
          value: rename,
          isInvalid: !!renameError,
          onKeyDown: onEnter(() => save({ rename }), edited && renameOk),
          onChange: (e) => setRename(e.target.value)
        }
      ), renameError && /* @__PURE__ */ react_default.createElement(Form.Control.Feedback, { type: "invalid" }, renameError)))
    );
  };
  var MergeConfirm = ({ lib, plan, fromId, intoId, fixes, onFix }) => {
    const top = useRef(null);
    const [open, setOpen] = useState(false);
    useLayoutEffect(() => {
      const body = top.current?.closest(".modal-body");
      if (body) body.scrollTop = 0;
    }, []);
    const before = plan.duplicates.filter((d) => wasInSeveral(lib, plan, fromId, intoId, d));
    const table = (list) => /* @__PURE__ */ react_default.createElement(GmTable, { className: "gm-dups" }, /* @__PURE__ */ react_default.createElement("thead", null, /* @__PURE__ */ react_default.createElement("tr", null, /* @__PURE__ */ react_default.createElement("th", null, "Scene"), /* @__PURE__ */ react_default.createElement("th", null, "Sub-groups"))), /* @__PURE__ */ react_default.createElement("tbody", null, list.map((d) => /* @__PURE__ */ react_default.createElement("tr", { key: d.sceneId }, /* @__PURE__ */ react_default.createElement("td", null, sceneLabel(lib.scenes[d.sceneId])), /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement(PillSelect, { label: `Sub-groups of ${sceneLabel(lib.scenes[d.sceneId])}`, options: plan.subs, value: fixes[d.sceneId] ?? d.subIds, onChange: (ids2) => onFix(d.sceneId, ids2) }))))));
    const fresh = plan.duplicates.filter((d) => !before.includes(d));
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("p", { ref: top }, "You're now merging ", /* @__PURE__ */ react_default.createElement("b", null, lib.groups[fromId].name), " into ", /* @__PURE__ */ react_default.createElement("b", null, lib.groups[intoId].name)), fresh.length > 0 && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("p", null, "After the merge, these scenes will be in several sub-groups"), table(fresh)), before.length > 0 && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt mb-3" }, /* @__PURE__ */ react_default.createElement(SectionHeader, { title: `Already in several sub-groups (${before.length})`, open, onToggle: () => setOpen(!open) })), open && table(before)));
  };
  var MergeGroupsModal = ({ onHide, onSaved, groupId, from, label = "Group" }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [own, setOwn] = useState(groupId ?? null);
    const [other, setOther] = useState(null);
    const [swapped, setSwapped] = useState(false);
    const [b, a] = swapped ? [other, own] : [own, other];
    const swap = () => {
      if (groupId || from) return setSwapped(!swapped);
      setOwn(other);
      setOther(own);
    };
    const twins = (id) => {
      const me = lib && id ? lib.groups[id] : null;
      if (!lib || !me?.parentId) return [];
      const n = shortName(lib, me).toLocaleLowerCase();
      return Object.values(lib.groups).filter((o) => o.id !== me.id && o.parentId && shortName(lib, o).toLocaleLowerCase() === n).sort((x, y) => compare(x.name, y.name)).map((o) => o.id);
    };
    const onlyTwin = (id) => twins(id).length === 1 ? twins(id)[0] : null;
    useEffect(() => {
      if (!lib || other || !own) return;
      setOther(onlyTwin(own));
    }, [lib, own]);
    const [counts, setCounts] = useState(false);
    const hasSubs = [a, b].some((id) => id && lib?.groups[id]?.subIds.length);
    const pickOwn = (x) => {
      const v = x ?? groupId ?? null;
      setOwn(v);
      if (!v) return setOther(other === onlyTwin(own) ? null : other);
      const fits = lib && v && other && !(swapped ? mergeError(lib, other, v) : mergeError(lib, v, other));
      if (!fits || other === onlyTwin(own)) setOther(onlyTwin(v));
    };
    const intoSide = { only: b && lib?.groups[b]?.subIds.length ? "mains" : void 0, off: (id) => id === b ? "" : null };
    const fromSide = {
      off: (id) => id === a ? "" : a && lib && mergeError(lib, id, a) ? "not mergable because it has sub-groups" : null
    };
    const ownField = lib && /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value: own, onChange: pickOwn, ids: from, base: groupId, counts: true, ...swapped ? intoSide : fromSide });
    const otherField = lib && /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value: other, onChange: setOther, first: twins(own), counts: true, ...swapped ? fromSide : intoSide });
    const [plan, setPlan] = useState(null);
    const pair = `${b}>${a}`;
    const [fixed, setFixed] = useState({ pair, scenes: {} });
    const fixes = fixed.pair === pair ? fixed.scenes : {};
    const next = () => {
      const p = mergePlan(lib, b, a);
      if (p.subs.length) setPlan(p);
      else save();
    };
    const save = () => saver.run(
      (ctx) => mergeGroups(ctx, { aId: a, bId: b, ...Object.keys(fixes).length ? { scenes: fixes } : {} }),
      (r) => {
        onSaved?.(r.library, { movedTo: a });
        onHide();
      },
      (r) => `${shortName(lib, lib.groups[b])} merged into ${r.library.groups[a].name}`,
      void 0,
      true
    );
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        className: "gm-pair",
        title: plan && lib ? `Merge ${lib.groups[b].name} into ${lib.groups[a].name}` : groupId && own && lib ? `Merge sub-group ${lib.groups[own]?.name}` : parentOf2(lib, from) ? `Merge sub-groups in ${parentOf2(lib, from)}` : "Merge",
        onHide,
        dirty: !!plan || Object.keys(fixes).length > 0 || swapped || own !== (groupId ?? null) || other !== onlyTwin(own),
        saver,
        loading: !lib,
        loadError: error,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, hasSubs && !plan && /* @__PURE__ */ react_default.createElement(Form.Check, { id: "gm-merge-counts", className: "mr-auto", type: "checkbox", label: "Show scene count in sub-groups", checked: counts, onChange: () => setCounts(!counts) }), plan && /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: () => setPlan(null) }, "Back"), /* @__PURE__ */ react_default.createElement(CloseButton, { asks: !!plan }), /* @__PURE__ */ react_default.createElement(Button, { onClick: (e) => plan ? e.detail < 2 && save() : next(), disabled: !a || !b || a === b }, "Merge"))
      },
      lib && plan && /* @__PURE__ */ react_default.createElement(MergeConfirm, { lib, plan, fromId: b, intoId: a, fixes, onFix: (id, subIds) => setFixed({ pair, scenes: { ...fixes, [id]: subIds } }) }),
      lib && !plan && /* @__PURE__ */ react_default.createElement(
        GroupPreview,
        {
          lib,
          fromId: b,
          intoId: a,
          counts,
          left: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, swapped ? "Group" : label), swapped ? otherField : ownField, b && /* @__PURE__ */ react_default.createElement("div", { className: "text-danger small mt-1" }, "Will be deleted")),
          middle: /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", className: "gm-swap", title: "Swap", disabled: !a && !b || !!a && !!b && !!mergeError(lib, a, b), onClick: swap }, /* @__PURE__ */ react_default.createElement(FontAwesomeIcon, { icon: PluginApi.libraries.FontAwesomeSolid.faRightLeft })),
          right: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Merge into"), swapped ? ownField : otherField)
        }
      )
    );
  };
  var DeleteGroupsModal = ({ onHide, onSaved, mainId, groupId, among }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [ids2, setIds] = useState(groupId ? [groupId] : []);
    const [to, setTo] = useState(void 0);
    const covers = currentSettings()?.covers === true;
    const order = useMemo(() => lib && !groupId ? groupsInScope(lib, mainId) : [], [lib, mainId, groupId]);
    const keptMains = lib ? [...new Set(ids2.map((id) => lib.groups[id]?.parentId).filter((id) => !!id && !ids2.includes(id)))] : [];
    const hasMain = keptMains.length > 0;
    const usable = to === void 0 ? false : to === null || (to === TO_MAIN ? hasMain : !ids2.includes(to));
    const target = usable ? to : hasMain ? TO_MAIN : null;
    const toggle = (g) => {
      const own = [g.id, ...subsOf(lib, g.id).map((s) => s.id)];
      setIds(ids2.includes(g.id) ? ids2.filter((id) => !own.includes(id) && id !== g.parentId) : [.../* @__PURE__ */ new Set([...ids2, ...own])]);
    };
    const save = () => saver.run(
      (ctx) => deleteGroups(ctx, ids2, target),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      () => groupsDeleted(ids2.length),
      void 0,
      true
    );
    const roots = lib ? ids2.map((id) => lib.groups[id]).filter((g) => !g.parentId || !ids2.includes(g.parentId)) : [];
    const withSubs = roots.some((g) => subsOf(lib, g.id).length);
    const from = roots.length === 1 ? /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, "from ", /* @__PURE__ */ react_default.createElement("b", null, roots[0].name), " ", withSubs && "and its sub-groups ") : roots.length ? `from ${roots.length} groups ${withSubs ? "and their sub-groups " : ""}` : null;
    const left = lib && ids2.length ? noGroupLeft(afterDelete(lib, ids2, target).filter((s) => !s.groupIds.length).length) : null;
    const moveTo = lib && /* @__PURE__ */ react_default.createElement("div", { className: "gm-delete-to" }, /* @__PURE__ */ react_default.createElement("span", null, "Move scenes ", from, "to"), /* @__PURE__ */ react_default.createElement(
      GroupSelect,
      {
        lib,
        value: target,
        onChange: setTo,
        ids: Object.keys(lib.groups).filter((id) => !ids2.includes(id)),
        none: "<No group (ungrouped)>",
        extra: hasMain ? { value: TO_MAIN, label: keptMains.length === 1 ? `${lib.groups[keptMains[0]].name} (main group)` : "<Their main group>" } : void 0,
        counts: true
      }
    ), left && /* @__PURE__ */ react_default.createElement("div", { className: "gm-delete-left text-danger" }, left));
    const main = mainId && lib?.groups[mainId];
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: groupId && lib ? `Delete sub-group ${lib.groups[ids2[0]]?.name}` : main ? `Delete groups in ${main.name}` : "Delete groups",
        size: groupId ? "lg" : "xl",
        className: "gm-delete",
        onHide,
        saver,
        loading: !lib,
        loadError: error,
        dirty: !groupId && ids2.length > 0 || to !== void 0,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, !groupId && moveTo, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { variant: "danger", onClick: save, disabled: !ids2.length }, "Delete"))
      },
      groupId && lib && /* @__PURE__ */ react_default.createElement(SubPick, { lib, among, value: ids2[0], onChange: (id) => setIds([id]) }),
      groupId && moveTo,
      order.length > 0 && lib && /* @__PURE__ */ react_default.createElement(GmTable, { className: `gm-mass${covers ? " gm-covers" : ""}` }, /* @__PURE__ */ react_default.createElement("thead", null, /* @__PURE__ */ react_default.createElement("tr", null, /* @__PURE__ */ react_default.createElement("th", null), covers && /* @__PURE__ */ react_default.createElement("th", null, "Cover"), /* @__PURE__ */ react_default.createElement("th", null, "Name"), /* @__PURE__ */ react_default.createElement("th", null, "Description"))), /* @__PURE__ */ react_default.createElement("tbody", null, order.map((id) => {
        const g = lib.groups[id];
        return /* @__PURE__ */ react_default.createElement("tr", { key: id, className: g.parentId ? "gm-sub-row" : "gm-main-row", onClick: () => toggle(g) }, /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement("input", { type: "checkbox", "aria-label": g.name, checked: ids2.includes(id), onChange: () => toggle(g), onClick: (e) => e.stopPropagation() })), covers && /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement("span", { className: "gm-swatch", style: { background: pictureOf(lib, g).colour } }, g.coverUrl && /* @__PURE__ */ react_default.createElement("img", { src: g.coverUrl, alt: "" }))), /* @__PURE__ */ react_default.createElement("td", null, shortName(lib, g)), /* @__PURE__ */ react_default.createElement("td", null, g.description));
      })))
    );
  };

  // src/ui/selection.tsx
  var ids = [];
  var none = () => void 0;
  var shown = null;
  var listeners2 = /* @__PURE__ */ new Set();
  var set = (v) => {
    if (v.join() === ids.join()) return;
    ids = v;
    listeners2.forEach((l) => l());
  };
  var setShown = (v) => {
    if (JSON.stringify(v) === JSON.stringify(shown)) return;
    shown = v;
    listeners2.forEach((l) => l());
  };
  var clearTicked = () => none();
  function useCurrent(get) {
    const [v, setV] = useState(get);
    useEffect(() => {
      const l = () => setV(get());
      listeners2.add(l);
      l();
      return () => void listeners2.delete(l);
    }, []);
    return v;
  }
  var useTicked = () => useCurrent(() => ids);
  var useShown = () => useCurrent(() => shown);
  function findToolbar(node) {
    if (Array.isArray(node)) {
      for (const n of node) {
        const f = findToolbar(n);
        if (f) return f;
      }
      return null;
    }
    if (!react_default.isValidElement(node)) return null;
    const p = node.props;
    return p.listSelect?.selectedIds && typeof p.listSelect.onSelectNone === "function" ? p : findToolbar(p.children);
  }
  function shownIn({ filter: f }) {
    const { groups: _own, ...filter } = f?.makeFilter?.() ?? {};
    const q = f?.searchTerm ?? "";
    return q || Object.keys(filter).length ? { q, filter } : null;
  }
  var ReadTicks = ({ list }) => {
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
      []
    );
    return null;
  };

  // src/ui/components/FindScenes.tsx
  var pickedOf = (picks, from, among) => among.filter((id) => picks.some((p) => p.sceneId === id && p.from === from));
  var withPicks = (picks, from, among, ids2) => [
    ...picks.filter((p) => p.from !== from || !among.includes(p.sceneId)),
    ...ids2.map((sceneId) => ({ sceneId, from }))
  ];
  var FindScenes = ({ lib, from, onFrom, groups, loose, only, to = null, narrow = (p) => p, picks, onPicks, off }) => {
    const found = useMemo(() => from ? sortScenes(lib, scenesIn(lib, from, loose)).filter((id) => !only || only.includes(id)) : [], [lib, from, loose, only]);
    const gone = leaving(lib, to, narrow(picks));
    const main = from && (lib.groups[from].parentId ?? from);
    const pills = (id) => lib.scenes[id].groupIds.filter((g) => lib.groups[g]?.parentId === main).map((g) => ({ name: shortName(lib, lib.groups[g]), gone: !!gone[id]?.includes(g) }));
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, onFrom && /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Group"), /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value: from, onChange: onFrom, ...groups, counts: true })), from && !found.length && /* @__PURE__ */ react_default.createElement("p", { className: "mb-0" }, noScenes(!!lib.groups[from].parentId, loose)), found.length > 0 && /* @__PURE__ */ react_default.createElement("div", { className: "gm-here-list" }, /* @__PURE__ */ react_default.createElement(SceneList, { lib, ids: found, off, pills, picked: pickedOf(picks, from, found), onChange: (ids2) => onPicks(withPicks(picks, from, found, ids2)) })));
  };
  var ChosenScenes = ({ lib, to, picks, onPicks }) => {
    const chosen = sortScenes(lib, [...new Set(picks.map((p) => p.sceneId))]);
    if (!chosen.length) return null;
    return /* @__PURE__ */ react_default.createElement("div", { className: "gm-here-chosen" }, /* @__PURE__ */ react_default.createElement("h6", null, "To move", to && ` into ${to}`, " (", chosen.length, ")"), /* @__PURE__ */ react_default.createElement("div", { className: "gm-here-pills" }, chosen.map((id) => /* @__PURE__ */ react_default.createElement("span", { key: id, className: "gm-chip gm-pill" }, sceneLabel(lib.scenes[id]), /* @__PURE__ */ react_default.createElement("button", { type: "button", "aria-label": `Remove ${sceneLabel(lib.scenes[id])}`, onClick: () => onPicks(picks.filter((p) => p.sceneId !== id)) }, "\xD7")))));
  };

  // src/ui/components/MoveConfirm.tsx
  var length = (sec) => {
    const t = Math.round(sec), two = (n) => String(n).padStart(2, "0");
    return t >= 3600 ? `${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}` : `${Math.floor(t / 60)}:${two(t % 60)}`;
  };
  var MoveConfirm = ({ lib, to, ids: ids2, leaves }) => {
    const [info, setInfo] = useState({});
    const [error, setError] = useState(null);
    useEffect(() => {
      sceneInfo(ids2).then(setInfo, (e) => setError(errorText(e)));
    }, []);
    const groups = (id) => lib.scenes[id].groupIds.map((g) => lib.groups[g]).filter(Boolean).sort((a, b) => compare(a.name, b.name));
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(GmTable, { className: "gm-here-confirm" }, /* @__PURE__ */ react_default.createElement("thead", null, /* @__PURE__ */ react_default.createElement("tr", null, /* @__PURE__ */ react_default.createElement("th", null, "Name"), /* @__PURE__ */ react_default.createElement("th", null, "Length"), /* @__PURE__ */ react_default.createElement("th", null, "Description"), /* @__PURE__ */ react_default.createElement("th", null, "Current group"))), /* @__PURE__ */ react_default.createElement("tbody", null, ids2.map((id) => /* @__PURE__ */ react_default.createElement("tr", { key: id }, /* @__PURE__ */ react_default.createElement("td", null, sceneLabel(lib.scenes[id])), /* @__PURE__ */ react_default.createElement("td", null, info[id] && length(info[id].seconds)), /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement("div", { className: "gm-here-text" }, info[id]?.description)), /* @__PURE__ */ react_default.createElement("td", null, groups(id).map((g, n) => /* @__PURE__ */ react_default.createElement(react_default.Fragment, { key: g.id }, n > 0 && ", ", /* @__PURE__ */ react_default.createElement("span", { className: leaves[id]?.includes(g.id) ? "text-danger gm-struck" : "" }, g.name)))))))), error && /* @__PURE__ */ react_default.createElement("p", { className: "text-danger" }, error), /* @__PURE__ */ react_default.createElement("p", { className: "mb-0" }, "Move ", ids2.length === 1 ? "this scene" : "these scenes", " into ", /* @__PURE__ */ react_default.createElement("b", null, to), "?"));
  };

  // src/ui/modals/marks.tsx
  var has = (picks, sceneId, from) => picks.some((p) => p.sceneId === sceneId && p.from === from);
  var count = (n) => `${n} ${n === 1 ? "scene" : "scenes"}`;
  var MarkScenesModal = ({ groupId: first, among, loose, onHide }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [groupId, setGroupId] = useState(first);
    const [picked, setPicked] = useState([]);
    const [busy, setBusy] = useState(false);
    const scenes = useMemo(() => lib ? sortScenes(lib, scenesIn(lib, groupId, loose)) : [], [lib, groupId]);
    const toGroup = (id) => {
      setGroupId(id);
      setPicked([]);
    };
    const save = () => {
      setBusy(true);
      saver.setError(null);
      markScenes(client, lib, groupId, picked).then(
        () => {
          onHide();
          toast(scenesMarked(picked.length));
        },
        (e) => {
          saver.setError(errorText(e));
          setBusy(false);
        }
      );
    };
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: lib ? `Mark scenes in ${lib.groups[groupId]?.name} for moving` : "Mark for moving",
        onHide,
        dirty: picked.length > 0,
        saver,
        busy: busy || null,
        loading: !lib,
        loadError: error,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: save, disabled: !picked.length }, "Mark"))
      },
      lib && /* @__PURE__ */ react_default.createElement(SubPick, { lib, among, value: groupId, onChange: toGroup, dirty: picked.length > 0 }),
      lib && /* @__PURE__ */ react_default.createElement(MarkTable, { key: groupId, lib, groupId, ids: scenes, picked, onChange: setPicked })
    );
  };
  var MarkTable = ({ lib, groupId, ids: ids2, picked, onChange }) => {
    const [closed, setClosed] = useState([]);
    const sections = groupsInScope(lib, groupId).map((id) => ({ id, name: shortName(lib, lib.groups[id]), sub: !!lib.groups[id].parentId, scenes: ids2.filter((s) => lib.scenes[s].groupIds.includes(id)) })).filter((s) => s.scenes.length);
    const set2 = (among, on) => onChange([...picked.filter((id) => !among.includes(id)), ...on ? among : []]);
    const all = ids2.length > 0 && picked.length === ids2.length;
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Form.Check, { id: "gm-all", type: "checkbox", label: "All", className: "mb-2", disabled: !ids2.length, checked: all, onChange: () => set2(ids2, !all) }), /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt gm-mark" }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-scene-row gm-mark-head" }, /* @__PURE__ */ react_default.createElement("div", null, "Name"), /* @__PURE__ */ react_default.createElement("div", { className: "gm-scene-group" }, "Sub-group")), sections.map((s) => {
      const on = s.scenes.filter((id) => picked.includes(id)).length, open = !closed.includes(s.id);
      return /* @__PURE__ */ react_default.createElement(react_default.Fragment, { key: s.id }, /* @__PURE__ */ react_default.createElement(
        SectionHeader,
        {
          title: `${s.name} (${s.scenes.length})`,
          open,
          onToggle: () => setClosed(open ? [...closed, s.id] : closed.filter((x) => x !== s.id)),
          check: { checked: on === s.scenes.length, some: on > 0, onChange: (x) => set2(s.scenes, x) },
          many: true
        }
      ), open && s.scenes.map((id) => /* @__PURE__ */ react_default.createElement(SceneCheck, { key: id, id: `gm-s-${s.id}-${id}`, scene: lib.scenes[id], group: s.sub ? s.name : "", checked: picked.includes(id), onToggle: () => set2([id], !picked.includes(id)) })));
    })));
  };
  var groupNames = (lib, sceneId) => lib.scenes[sceneId].groupIds.map((id) => lib.groups[id]?.name).filter(Boolean).sort().join(", ");
  var batchName = (lib, b) => b.from ? lib.groups[b.from].name : groupNames(lib, b.sceneIds[0]) || "No group";
  var MoveHereModal = ({ groupId: first, among, onHide, onSaved }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [groupId, setGroupId] = useState(first);
    const [marks, setMarks] = useState(null);
    const [tab, setTab] = useState("marked");
    const [find, setFind] = useState(null);
    const [picks, setPicks] = useState([]);
    const [closed, setClosed] = useState([]);
    const [confirm, setConfirm] = useState(false);
    const [loadError, setLoadError] = useState(null);
    useEffect(() => {
      if (!lib) return;
      client.getMarks().then(
        (m) => {
          const live = liveMarks(m, lib.scenes, parentsIn(lib));
          setMarks(live);
          if (!live.length) setTab("find");
        },
        (e) => setLoadError(errorText(e))
      );
    }, [lib]);
    const here = (id) => !!lib && lib.scenes[id].groupIds.includes(groupId);
    const pickTo = (id) => {
      setGroupId(id);
      setPicks((ps) => ps.filter((p) => !lib.scenes[p.sceneId].groupIds.includes(id)));
      if (find === id) setFind(null);
    };
    const setFrom = (from, among2, ids2) => setPicks((ps) => withPicks(ps, from, among2, ids2));
    const free = (b) => b.sceneIds.filter((id) => !here(id));
    const unmark = async (b, ids2) => {
      saver.setError(null);
      try {
        await client.setMarks(removeMarks(await client.getMarks(), b.id, ids2));
      } catch (e) {
        return saver.setError(errorText(e));
      }
      setMarks((m) => m && removeMarks(m, b.id, ids2));
      setFrom(b.from, ids2, []);
    };
    const save = () => saver.run(
      (ctx) => moveScenesHere(ctx, { toId: groupId, picks }),
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      (r) => scenesMoved(r.log.scenes.length, target)
    );
    const target = lib?.groups[groupId]?.name ?? "";
    const chosen = lib ? sortScenes(lib, [...new Set(picks.map((p) => p.sceneId))]) : [];
    const allFree = (marks ?? []).flatMap((b) => free(b).map((sceneId) => ({ sceneId, from: b.from })));
    const allPicked = allFree.length > 0 && allFree.every((p) => has(picks, p.sceneId, p.from));
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        className: "gm-pair gm-here",
        title: `Bring scenes into ${target}`,
        onHide,
        dirty: picks.length > 0,
        saver,
        loading: !lib || !marks,
        loadError: error ?? loadError,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, confirm && /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: () => setConfirm(false) }, "Back"), /* @__PURE__ */ react_default.createElement(CloseButton, { asks: confirm }), /* @__PURE__ */ react_default.createElement(Button, { onClick: (e) => confirm ? e.detail < 2 && save() : setConfirm(true), disabled: !picks.length }, "Move"))
      },
      lib && marks && !confirm && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(SubPick, { lib, among, value: groupId, onChange: pickTo, label: "To" }), /* @__PURE__ */ react_default.createElement(Nav, { variant: "tabs", className: "mb-3", activeKey: tab, onSelect: (k) => setTab(k) }, /* @__PURE__ */ react_default.createElement(Nav.Item, null, /* @__PURE__ */ react_default.createElement(Nav.Link, { eventKey: "marked" }, "Marked for moving")), /* @__PURE__ */ react_default.createElement(Nav.Item, null, /* @__PURE__ */ react_default.createElement(Nav.Link, { eventKey: "find" }, "Find scenes"))), tab === "marked" && (marks.length ? /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(
        Form.Check,
        {
          id: "gm-marked-all",
          type: "checkbox",
          label: "All",
          className: "mb-2",
          disabled: !allFree.length,
          checked: allPicked,
          onChange: () => marks.forEach((b) => setFrom(b.from, b.sceneIds, allPicked ? [] : free(b)))
        }
      ), /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt gm-here-list" }, marks.map((b) => {
        const on = pickedOf(picks, b.from, free(b)), open = !closed.includes(b.id);
        const name = `${batchName(lib, b)}, ${count(b.sceneIds.length)}`;
        return /* @__PURE__ */ react_default.createElement(react_default.Fragment, { key: b.id }, /* @__PURE__ */ react_default.createElement(
          SectionHeader,
          {
            title: name,
            open,
            onToggle: () => setClosed(open ? [...closed, b.id] : closed.filter((x) => x !== b.id)),
            check: { checked: on.length > 0 && on.length === free(b).length, some: on.length > 0, disabled: !free(b).length, onChange: (all) => setFrom(b.from, b.sceneIds, all ? free(b) : []) },
            onRemove: () => unmark(b, b.sceneIds),
            many: true
          }
        ), open && b.sceneIds.map((id) => /* @__PURE__ */ react_default.createElement(
          SceneCheck,
          {
            key: id,
            id: `gm-m-${b.id}-${id}`,
            scene: lib.scenes[id],
            disabled: here(id),
            checked: on.includes(id),
            onToggle: () => setFrom(b.from, [id], on.includes(id) ? [] : [id]),
            onRemove: () => unmark(b, [id])
          }
        )));
      }))) : /* @__PURE__ */ react_default.createElement("p", null, "No scenes are marked for moving")), tab === "find" && /* @__PURE__ */ react_default.createElement(FindScenes, { lib, from: find, onFrom: setFind, groups: { exclude: [groupId].filter((id) => lib.groups[id].parentId) }, to: groupId, picks, onPicks: setPicks, off: here }), /* @__PURE__ */ react_default.createElement(ChosenScenes, { lib, to: target, picks, onPicks: setPicks })),
      lib && confirm && /* @__PURE__ */ react_default.createElement(MoveConfirm, { lib, to: target, ids: chosen, leaves: leaving(lib, groupId, picks) })
    );
  };

  // src/ui/jobs.ts
  var PENDING = "pending:";
  var isPending = (id) => id.startsWith(PENDING);
  var Jobs = class {
    constructor(d) {
      this.d = d;
      this.tail = Promise.resolve();
      this.running = 0;
      this.n = 0;
      this.made = {};
      this.failedMake = {};
      this.scenes = /* @__PURE__ */ new Set();
      /** the running save's step, for the closing overlay */
      this.progress = null;
    }
    queue(job) {
      this.running++;
      const step = (name, done, total) => {
        this.progress = { name, done, total };
        this.d.onChange?.();
      };
      this.tail = this.tail.then(() => job(step)).catch(() => void 0).then(() => {
        this.running--;
        this.progress = null;
        this.d.onChange?.();
      });
    }
    /** + : the placeholder goes into the scene's picks at once, and `made` resolves when the group exists (or failed) */
    create(mainId, name) {
      const placeholder = PENDING + ++this.n;
      const made = new Promise(
        (resolve2) => this.queue(async (step) => {
          try {
            const r = await this.d.create(mainId, name, step);
            this.made[placeholder] = r.id;
            resolve2(r);
          } catch (e) {
            const error = this.d.errorText(e);
            this.failedMake[placeholder] = { name, error };
            resolve2({ error });
          }
        })
      );
      return { placeholder, made };
    }
    /** The real ids for a pick list. A group whose create failed (or isn't made yet) throws. */
    resolve(ids2) {
      return ids2.map((id) => {
        if (!isPending(id)) return id;
        const f = this.failedMake[id];
        if (f) throw new Error(`Could not create "${f.name}": ${f.error}`);
        const m = this.made[id];
        if (!m) throw new Error("A new group is still being created");
        return m;
      });
    }
    /** The picks to show again after a failed save: made groups by their id, failed ones dropped. */
    clean(ids2) {
      return ids2.flatMap((id) => !isPending(id) ? [id] : this.made[id] ? [this.made[id]] : []);
    }
    /** Save and next: saves after everything already queued */
    save(edit) {
      this.scenes.add(edit.sceneId);
      this.d.onChange?.();
      this.queue(async (step) => {
        try {
          await this.d.save({ ...edit, groupIds: this.resolve(edit.groupIds) }, step);
          this.scenes.delete(edit.sceneId);
          this.d.onSaved?.(edit.sceneId);
        } catch (e) {
          this.scenes.delete(edit.sceneId);
          this.d.onFailed?.(edit, this.d.errorText(e));
        }
      });
    }
    /** this scene is saving or waiting to save */
    has(sceneId) {
      return this.scenes.has(sceneId);
    }
    /** scene saves still running or waiting */
    get saving() {
      return this.scenes.size;
    }
    /** the scene being saved, or the first one waiting */
    get current() {
      return this.scenes.values().next().value ?? null;
    }
    get busy() {
      return this.running > 0;
    }
    /** resolves once everything queued so far has finished */
    idle() {
      return this.tail;
    }
  };

  // src/ui/modals/scenes.tsx
  var MIXED = "mixed";
  var StudioSelect = ({ lib, value, onChange, size, mixed }) => /* @__PURE__ */ react_default.createElement(Form.Control, { as: "select", size, className: "input-control", "aria-label": "Studio", value: mixed ? MIXED : value ?? "", onChange: (e) => onChange(e.target.value || null) }, mixed && /* @__PURE__ */ react_default.createElement("option", { value: MIXED, disabled: true, hidden: true }), /* @__PURE__ */ react_default.createElement("option", { value: "" }, "<empty studio>"), Object.values(lib.studios).sort((a, b) => compare(a.name, b.name)).map((s) => /* @__PURE__ */ react_default.createElement("option", { key: s.id, value: s.id }, s.name)));
  var groupsOf = (row) => [...new Set(row.groupIds.filter((id) => id !== null))];
  var rowOf = (s) => ({ title: s.title, studioId: s.studioId, groupIds: s.groupIds });
  var SceneEditRow = react_default.memo(({ lib, scene: s, row, set: set2, onKey }) => {
    const [adding, setAdding] = useState(false);
    const groups = (groupIds) => set2(s.id, { ...row, groupIds });
    const put = (i, id) => groups(row.groupIds.map((g, n) => n === i ? id : g));
    const others = (...mine) => [...s.groupIds, ...groupsOf(row)].filter((g) => !mine.includes(g));
    return /* @__PURE__ */ react_default.createElement("tr", null, /* @__PURE__ */ react_default.createElement("td", { className: "gm-file" }, /* @__PURE__ */ react_default.createElement("div", null, /* @__PURE__ */ react_default.createElement("img", { className: "gm-thumb", src: screenshot(s.id), alt: "", loading: "lazy" }), s.file)), /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement(Form.Control, { size: "sm", className: "text-input", "aria-label": "Title", value: row.title, onKeyDown: onKey, onChange: (e) => set2(s.id, { ...row, title: e.target.value }) })), /* @__PURE__ */ react_default.createElement("td", null, /* @__PURE__ */ react_default.createElement(StudioSelect, { size: "sm", lib, value: row.studioId, onChange: (studioId) => set2(s.id, { ...row, studioId }) })), /* @__PURE__ */ react_default.createElement("td", { className: "gm-row-groups" }, /* @__PURE__ */ react_default.createElement("div", null, /* @__PURE__ */ react_default.createElement("div", null, row.groupIds.map((id, i) => {
      const was = s.groupIds[i];
      const own = was ? { base: was, none: "Remove from this group", noneLabel: `Removed from ${lib.groups[was]?.name}`, onClear: () => put(i, was) } : { onClear: () => groups(row.groupIds.filter((_, n) => n !== i)) };
      return /* @__PURE__ */ react_default.createElement(GroupSelect, { key: was ?? `new-${i}`, lib, value: id, onChange: (x) => put(i, x), exclude: others(was, id), first: was ? nearby(lib, was) : [], ...own });
    }), adding && /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value: null, startOpen: true, onClosed: () => setAdding(false), onChange: (x) => x && groups([...row.groupIds, x]), exclude: others() })), /* @__PURE__ */ react_default.createElement(Button, { size: "sm", variant: "secondary", className: "gm-tile-add", title: "Add a group", onClick: () => setAdding(true) }, "+"))));
  });
  var MassEditScenesModal = ({ onHide, onSaved, groupId: first, among, ticked, loose, onUsed }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [groupId, setGroupId] = useState(first);
    const [rows, setRows] = useState({});
    const scenes = useMemo(() => lib ? sortScenes(lib, scenesIn(lib, groupId, loose)).filter((id) => !ticked?.length || ticked.includes(id)).map((id) => lib.scenes[id]) : [], [lib, groupId]);
    useEffect(() => setRows(Object.fromEntries(scenes.map((s) => [s.id, rowOf(s)]))), [scenes]);
    const regrouped = (s) => groupsOf(rows[s.id]).join() !== s.groupIds.join();
    const edits = scenes.filter((s) => rows[s.id] && (rows[s.id].title !== s.title || rows[s.id].studioId !== s.studioId || regrouped(s))).map((s) => ({ id: s.id, title: rows[s.id].title, studioId: rows[s.id].studioId, groupIds: regrouped(s) ? groupsOf(rows[s.id]) : void 0 }));
    const set2 = useCallback((id, row) => setRows((all) => ({ ...all, [id]: row })), []);
    const save = () => saver.run(
      async (ctx) => {
        const r = await editScenes(ctx, edits);
        onUsed?.();
        return r;
      },
      (r) => {
        onSaved?.(r.library);
        onHide();
      },
      (r) => scenesSaved(r.log.scenes.length)
    );
    const { n, more } = useGrowing(scenes.length, groupId);
    const studios = new Set(scenes.map((s) => rows[s.id]?.studioId ?? null));
    const allStudios = (studioId) => setRows((all) => Object.fromEntries(Object.entries(all).map(([id, r]) => [id, { ...r, studioId }])));
    const enter = useRef(() => void 0);
    enter.current = onEnter(save, edits.length > 0);
    const onKey = useCallback((e) => enter.current(e), []);
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: lib ? `Mass-edit scenes in ${lib.groups[groupId]?.name}` : "Mass-edit scenes",
        size: "xl",
        onHide,
        saver,
        loading: !lib,
        loadError: error,
        dirty: edits.length > 0,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: save, disabled: !edits.length }, "Save"))
      },
      lib && !ticked?.length && /* @__PURE__ */ react_default.createElement(SubPick, { lib, among, value: groupId, onChange: setGroupId, dirty: edits.length > 0 }),
      lib && /* @__PURE__ */ react_default.createElement(GmTable, { className: "gm-mass-scenes" }, /* @__PURE__ */ react_default.createElement("thead", null, /* @__PURE__ */ react_default.createElement("tr", null, /* @__PURE__ */ react_default.createElement("th", null, "File"), /* @__PURE__ */ react_default.createElement("th", null, "Title"), /* @__PURE__ */ react_default.createElement("th", null, "Studio"), /* @__PURE__ */ react_default.createElement("th", null, "Group")), scenes.length > 1 && /* @__PURE__ */ react_default.createElement("tr", { className: "gm-for-all" }, /* @__PURE__ */ react_default.createElement("th", { colSpan: 2 }, "All ", scenes.length, " scenes"), /* @__PURE__ */ react_default.createElement("th", null, /* @__PURE__ */ react_default.createElement(StudioSelect, { size: "sm", lib, value: studios.size === 1 ? [...studios][0] : null, mixed: studios.size > 1, onChange: allStudios })), /* @__PURE__ */ react_default.createElement("th", null))), /* @__PURE__ */ react_default.createElement("tbody", null, scenes.slice(0, n).map((s) => rows[s.id] && /* @__PURE__ */ react_default.createElement(SceneEditRow, { key: s.id, lib, scene: s, row: rows[s.id], set: set2, onKey })))),
      more
    );
  };
  var NEW = "new";
  function useDestination(lib, near) {
    const [to, setTo] = useState(null);
    const [main, setMain] = useState(null);
    const [name, setName] = useState("");
    useEffect(() => {
      if (lib && near && !main) setMain(lib.groups[near]?.parentId ?? near);
    }, [lib, near]);
    const isNew = to === NEW;
    const taken = lib && isNew && main && name.trim() ? findSibling(lib, main, name) : null;
    const nameError = badName(name) ?? (taken && `"${taken.name}" already exists`);
    return {
      to,
      setTo,
      main,
      setMain,
      name,
      setName,
      isNew,
      nameError,
      ready: isNew ? !!main && !!name.trim() && !nameError : !!to,
      /** for the action */
      input: () => isNew ? { newGroup: { name, parentId: main } } : { toId: to },
      /** its full name, "" until it has one */
      label: !lib ? "" : isNew ? main && name.trim() ? `${lib.groups[main].name}/${name.trim()}` : "" : to ? lib.groups[to].name : ""
    };
  }
  var Fixed = ({ text }) => /* @__PURE__ */ react_default.createElement("div", { className: "form-control-plaintext" }, /* @__PURE__ */ react_default.createElement("b", null, text));
  var FromTo = ({ lib, to: d, near, exclude, onKey, children }) => /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("div", { className: "gm-from-to" }, /* @__PURE__ */ react_default.createElement("div", null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "From"), children), /* @__PURE__ */ react_default.createElement("div", { className: "gm-mt-arrow" }, "\u2192"), /* @__PURE__ */ react_default.createElement("div", null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "To"), /* @__PURE__ */ react_default.createElement(
    GroupSelect,
    {
      lib,
      value: d.to,
      onChange: d.setTo,
      exclude: exclude ?? [near].filter((id) => !!id && !!lib.groups[id].parentId),
      extra: { value: NEW, label: "New sub-group" },
      first: near ? nearby(lib, near).filter((id) => !exclude?.includes(id)) : [],
      counts: true
    }
  ))), d.isNew && /* @__PURE__ */ react_default.createElement("div", { className: "gm-ab-pick" }, /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Main group"), /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value: d.main, onChange: d.setMain, only: "mains", counts: true })), /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Name"), /* @__PURE__ */ react_default.createElement(Form.Control, { className: "text-input", autoFocus: true, value: d.name, isInvalid: !!d.nameError, onKeyDown: onKey, onChange: (e) => d.setName(e.target.value) }), d.nameError && /* @__PURE__ */ react_default.createElement(Form.Control.Feedback, { type: "invalid" }, d.nameError))));
  var MoveScenesModal = ({ onHide, onSaved, groupId, among, ticked: preset = [], loose, only, several = [], onUsed }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const [ticked, setTicked] = useState(() => preset.map((sceneId) => ({ sceneId, from: groupId })));
    const [from, setFrom] = useState(groupId);
    const [confirm, setConfirm] = useState(false);
    const dest = useDestination(lib, groupId);
    const { to } = dest;
    useEffect(() => {
      if (!lib) return;
      const own = new Set(scenesIn(lib, groupId, loose));
      setTicked((t) => t.filter((p) => own.has(p.sceneId)));
    }, [lib]);
    const there = (id) => !!lib && !!to && lib.scenes[id].groupIds.includes(to);
    const picks = ticked.filter((p) => lib?.scenes[p.sceneId] && !there(p.sceneId));
    const changed = ticked.map((p) => p.sceneId + p.from).sort().join() !== preset.map((id) => id + groupId).sort().join();
    const main = !!lib && !lib.groups[groupId]?.parentId;
    const froms = !lib ? [] : main ? [groupId, ...lib.groups[groupId].subIds] : among ?? [];
    const ready = picks.length > 0 && dest.ready;
    const narrow = (ps) => lib ? narrowPicks(lib, ps, groupId, several) : ps;
    const chosen = lib ? sortScenes(lib, [...new Set(picks.map((p) => p.sceneId))]) : [];
    const pickFrom = (id) => {
      setFrom(id ?? groupId);
      if (!main && to === (id ?? groupId)) dest.setTo(null);
    };
    const target = useRef(null);
    const save = () => saver.run(
      async (ctx) => {
        const r = await moveScenes(ctx, { picks: narrow(picks), ...dest.input() });
        target.current = r.value;
        onUsed?.();
        return r;
      },
      (r) => {
        onSaved?.(r.library, { movedTo: target.current ?? void 0 });
        onHide();
      },
      (r) => scenesMoved(r.log.scenes.length, r.library.groups[r.value].name)
    );
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        className: "gm-pair gm-here",
        title: lib ? `Move scenes from ${lib.groups[from]?.name}` : "Move scenes",
        onHide,
        dirty: changed || !!to,
        saver,
        loading: !lib,
        loadError: error,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, confirm && /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: () => setConfirm(false) }, "Back"), /* @__PURE__ */ react_default.createElement(CloseButton, { asks: confirm }), /* @__PURE__ */ react_default.createElement(Button, { onClick: (e) => confirm ? e.detail < 2 && save() : setConfirm(true), disabled: !ready }, "Move"))
      },
      lib && confirm && /* @__PURE__ */ react_default.createElement(MoveConfirm, { lib, to: dest.label, ids: chosen, leaves: leaving(lib, dest.isNew ? null : to, narrow(picks)) }),
      lib && !confirm && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(FromTo, { lib, to: dest, near: groupId, exclude: main ? [] : [from], onKey: onEnter(() => setConfirm(true), ready) }, froms.length > 1 && !loose && !only ? /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value: from, onChange: pickFrom, ids: froms, base: groupId, counts: true }) : /* @__PURE__ */ react_default.createElement(Fixed, { text: several.length ? several.map((id) => lib.groups[id]?.name).join(", ") : lib.groups[groupId].name + (loose ? " (main group only)" : "") })), /* @__PURE__ */ react_default.createElement(FindScenes, { lib, from, loose, only, to: dest.isNew ? null : to, narrow, picks, onPicks: setTicked, off: there }), /* @__PURE__ */ react_default.createElement(ChosenScenes, { lib, to: dest.label, picks, onPicks: setTicked }))
    );
  };
  var ALL = "all";
  var MoveSceneModal = ({ sceneId, onHide }) => {
    const { lib, error } = useLibrary();
    const saver = useSaver();
    const own = lib?.scenes[sceneId]?.groupIds.filter((id) => lib.groups[id]) ?? [];
    const [from, setFrom] = useState(null);
    const only = own.length === 1 ? own[0] : from === ALL ? null : from;
    const dest = useDestination(lib, only ?? own[0] ?? null);
    const ready = dest.ready && dest.to !== only && (own.length < 2 || !!from);
    const save = () => saver.run(
      (ctx) => moveScenes(ctx, { picks: [{ sceneId, from: only }], ...dest.input() }),
      onHide,
      (r) => scenesMoved(r.log.scenes.length, r.library.groups[r.value].name)
    );
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        className: "gm-pair",
        title: lib?.scenes[sceneId] ? `Move scene ${sceneLabel(lib.scenes[sceneId])}` : "Move scene",
        onHide,
        dirty: !!dest.to || !!from,
        saver,
        loading: !lib,
        loadError: error,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: save, disabled: !ready }, "Move"))
      },
      lib && /* @__PURE__ */ react_default.createElement(FromTo, { lib, to: dest, near: only ?? own[0] ?? null, exclude: only ? [only] : [], onKey: onEnter(save, ready) }, own.length > 1 ? /* @__PURE__ */ react_default.createElement(GroupSelect, { lib, value: from, onChange: setFrom, ids: own, extra: { value: ALL, label: "All its groups" } }) : /* @__PURE__ */ react_default.createElement(Fixed, { text: own.length ? lib.groups[own[0]].name : "No group" }))
    );
  };
  var SceneVideo = ({ sceneId }) => {
    const [src, setSrc] = useState(null);
    useEffect(() => {
      let live = true;
      PluginApi.utils.StashService.getClient().query({ query: PluginApi.libraries.Apollo.gql`query($id: ID!) { findScene(id: $id) { paths { stream screenshot } } }`, variables: { id: sceneId }, fetchPolicy: "no-cache" }).then((r) => live && setSrc(r.data.findScene.paths));
      return () => {
        live = false;
      };
    }, [sceneId]);
    return src ? /* @__PURE__ */ react_default.createElement("video", { key: sceneId, className: "gm-video", src: src.stream, poster: src.screenshot, controls: true, autoPlay: true, muted: true }) : /* @__PURE__ */ react_default.createElement("div", { className: "gm-video" });
  };
  var typing = (t) => t instanceof HTMLElement && !!t.closest("input, textarea, select, button, a");
  var newJobs = () => new Jobs({
    create: async (mainId, name, step) => {
      const r = await createGroup(makeCtx(step), { name, parentId: mainId });
      return { id: r.value, library: r.library };
    },
    save: async () => void 0,
    errorText
  });
  var SceneGroupsModal = ({ onHide, onSaved, sceneId, queue, library }) => {
    const { lib, error, setLib } = useLibrary(library);
    const saver = useSaver();
    const scene2 = lib?.scenes[sceneId];
    const [title, setTitle] = useState("");
    const [studio, setStudio] = useState(null);
    const [tree, setTree] = useState([]);
    const [newMain, setNewMain] = useState(false);
    const [askSkip, setAskSkip] = useState(false);
    const [askDelete, setAskDelete] = useState(false);
    const body = useRef(null);
    const own = useRef(null);
    if (!queue && !own.current) own.current = newJobs();
    const jobs = queue?.jobs ?? own.current;
    const live = useRef(true);
    useEffect(
      () => () => {
        live.current = false;
      },
      []
    );
    useEffect(() => {
      if (queue && library) setLib(library);
    }, [library]);
    useEffect(() => {
      if (!scene2) return;
      const f = queue?.failed;
      setTitle(f ? f.edit.title : scene2.title);
      setStudio(f ? f.edit.studioId : scene2.studioId);
      setTree(f ? jobs.clean(f.edit.groupIds).filter((id) => lib.groups[id]) : scene2.groupIds);
      if (f) saver.setError(f.error);
    }, [sceneId, !!scene2]);
    useEffect(() => {
      const el2 = body.current?.closest(".modal-body");
      if (!el2 || !queue) return;
      el2.scrollTop = queue.scroll.current;
      const h = () => queue.scroll.current = el2.scrollTop;
      el2.addEventListener("scroll", h);
      return () => el2.removeEventListener("scroll", h);
    }, [!!scene2]);
    const dirty = !!scene2 && (title !== scene2.title || studio !== scene2.studioId || [...tree].sort().join() !== [...scene2.groupIds].sort().join());
    const save = () => {
      if (queue) return queue.onSave({ sceneId, groupIds: tree, title, studioId: studio });
      saver.run(
        async (ctx) => {
          await jobs.idle();
          return setSceneGroups(ctx, { sceneId, groupIds: jobs.resolve(tree), title, studioId: studio });
        },
        (r) => {
          onSaved?.(r.library);
          onHide();
        },
        (r) => r.log.scenes.length ? "Scene saved" : null
      );
    };
    const del = () => {
      setAskDelete(false);
      saver.run(
        async (ctx) => {
          await jobs.idle();
          return deleteScene(ctx, lib, sceneId);
        },
        (r) => {
          queue?.onLibrary(r.library);
          queue?.onDelete();
        },
        void 0,
        void 0,
        true
      );
    };
    const enter = useRef(() => {
    });
    enter.current = () => dirty && !saver.saving && !newMain && !askSkip && !askDelete && !queue?.closing && save();
    useEffect(() => {
      if (!queue) return;
      const h = (e) => {
        if (e.key !== "Enter" || e.defaultPrevented || typing(e.target)) return;
        e.preventDefault();
        enter.current();
      };
      window.addEventListener("keydown", h);
      return () => window.removeEventListener("keydown", h);
    }, []);
    if (lib && !scene2) return null;
    const create = async (mainId, name) => {
      const { placeholder, made } = jobs.create(mainId, name);
      setTree((t) => [...t, placeholder]);
      const r = await made;
      if ("error" in r) {
        if (live.current) setTree((t) => t.filter((x) => x !== placeholder));
        return r.error;
      }
      if (live.current) {
        setTree((t) => t.map((x) => x === placeholder ? r.id : x));
        setLib(r.library);
      }
      queue?.onLibrary(r.library);
      return null;
    };
    const openNewMain = async () => {
      await jobs.idle();
      setNewMain(true);
    };
    const created = (l, info) => {
      setLib(l);
      queue?.onLibrary(l);
      const id = info?.created;
      if (id) setTree((t) => [...t, id]);
    };
    const mark = {};
    if (scene2) {
      for (const g of tree) if (!scene2.groupIds.includes(g)) mark[g] = "add";
      for (const g of scene2.groupIds) if (!tree.includes(g)) mark[g] = "remove";
    }
    const last = !!queue && queue.index === queue.ids.length - 1;
    const counts = queue && [queue.saved && `${queue.saved} saved`, queue.skipped && `${queue.skipped} skipped`].filter(Boolean).join(", ");
    const saving = jobs.current ? lib?.scenes[jobs.current] : null;
    const footer = queue ? /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("span", { className: "mr-auto gm-queue-status" }, queue.index + 1, " of ", queue.ids.length, counts && ` (${counts})`, saving && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Spinner, { animation: "border", size: "sm", className: "mx-2" }), /* @__PURE__ */ react_default.createElement("span", { className: "gm-queue-file" }, "saving ", saving.file || sceneLabel(saving)))), /* @__PURE__ */ react_default.createElement(Button, { variant: "danger", onClick: () => setAskDelete(true) }, "Delete"), askDelete && /* @__PURE__ */ react_default.createElement(
      ConfirmModal,
      {
        text: `Deleting will remove this scene from Stash and delete ${scene2?.files ? `all ${scene2.files} of its video files` : "its video file"} from disk. Would you still like to delete?`,
        label: "Delete",
        onConfirm: del,
        onCancel: () => setAskDelete(false)
      }
    ), /* @__PURE__ */ react_default.createElement(CloseButton, { label: "Stop", asks: true }), /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: () => dirty ? setAskSkip(true) : queue.onSkip() }, "Skip"), askSkip && /* @__PURE__ */ react_default.createElement(
      ConfirmModal,
      {
        text: "Skipping will discard any changes to the current scene. Would you still like to skip?",
        label: "Skip",
        onConfirm: queue.onSkip,
        onCancel: () => setAskSkip(false)
      }
    ), /* @__PURE__ */ react_default.createElement(Button, { onClick: save, disabled: !dirty }, last ? "Save last scene" : "Save and next")) : /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: save, disabled: !dirty }, "Save"));
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: !scene2 ? "" : !queue ? `Manage group(s): ${sceneLabel(scene2)}` : queue.scope ? `${queue.scope}: ${sceneLabel(scene2)}` : sceneLabel(scene2),
        size: "xl",
        className: "gm-scene-modal",
        onHide,
        saver,
        loading: !lib,
        loadError: error,
        footer,
        dirty,
        busy: queue?.closing ? jobs.progress ?? true : null
      },
      lib && scene2 && /* @__PURE__ */ react_default.createElement("div", { className: "gm-scene", ref: body }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-scene-side" }, queue && /* @__PURE__ */ react_default.createElement(SceneVideo, { sceneId }), /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Title"), /* @__PURE__ */ react_default.createElement(Form.Control, { className: "text-input", value: title, onKeyDown: onEnter(() => enter.current()), onChange: (e) => setTitle(e.target.value) })), /* @__PURE__ */ react_default.createElement(Form.Group, null, /* @__PURE__ */ react_default.createElement(Form.Label, null, "Studio"), /* @__PURE__ */ react_default.createElement(StudioSelect, { lib, value: studio, onChange: setStudio })), /* @__PURE__ */ react_default.createElement(Form.Label, null, "Group(s)"), !tree.length && !scene2.groupIds.length && /* @__PURE__ */ react_default.createElement("div", { className: "text-muted" }, "0 groups"), /* @__PURE__ */ react_default.createElement(GroupTree, { lib, ids: [.../* @__PURE__ */ new Set([...tree, ...scene2.groupIds])], mark, onRemove: (id) => setTree(tree.filter((x) => x !== id)), onRemoveAll: () => setTree([]) })), /* @__PURE__ */ react_default.createElement("div", { className: "gm-scene-main" }, /* @__PURE__ */ react_default.createElement("h5", { className: "gm-scene-head" }, "Assign group(s) to scene"), /* @__PURE__ */ react_default.createElement(GroupPicker, { lib, selected: tree, onChange: setTree, onCreate: create, onNewMain: openNewMain }))),
      newMain && /* @__PURE__ */ react_default.createElement(NewGroupModal, { library: lib, onHide: () => setNewMain(false), onSaved: created })
    );
  };
  var SKIPPED = "gm-skipped";
  var skipped = () => {
    try {
      const v = JSON.parse(localStorage.getItem(SKIPPED) ?? "[]");
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  };
  var setSkipped = (ids2) => localStorage.setItem(SKIPPED, JSON.stringify(ids2));
  var ReviewQueue = ({ onHide, onSaved, title = "Review ungrouped scenes", scope, scenes, onUsed }) => {
    const { lib: first, error } = useLibrary();
    const [lib, setLib] = useState(null);
    const [ids2, setIds] = useState(null);
    const [index, setIndex] = useState(0);
    const [failed, setFailed] = useState(null);
    const [closing, setClosing] = useState(false);
    const [, redraw] = useState(0);
    const scroll = useRef(0);
    const done = useRef({ saved: /* @__PURE__ */ new Set(), skipped: /* @__PURE__ */ new Set() }).current;
    const idsRef = useRef([]);
    const failedRef = useRef(failed);
    failedRef.current = failed;
    const finished = useRef(false);
    const jobsRef = useRef(null);
    if (!jobsRef.current)
      jobsRef.current = new Jobs({
        create: async (mainId, name, step) => {
          const r = await createGroup(makeCtx(step), { name, parentId: mainId });
          return { id: r.value, library: r.library };
        },
        save: async (edit, step) => {
          const r = await setSceneGroups(makeCtx(step), edit, "queueSave");
          onSaved?.(r.library);
        },
        errorText,
        onSaved: (id) => {
          done.saved.add(id);
          done.skipped.delete(id);
          if (!scenes) setSkipped(skipped().filter((x) => x !== id));
        },
        onFailed: (edit, e) => {
          setFailed({ edit, error: e });
          setIndex(idsRef.current.indexOf(edit.sceneId));
          setClosing(false);
          finished.current = false;
        },
        onChange: () => redraw((n) => n + 1)
      });
    const jobs = jobsRef.current;
    useEffect(() => {
      if (first && !ids2) {
        setLib(first);
        const order = scenes ? scenes(first) : ungroupedScenes(first, skipped());
        idsRef.current = order;
        setIds(order);
      }
    }, [first, ids2]);
    const next = () => {
      setFailed(null);
      let i = index + 1;
      while (i < idsRef.current.length && jobs.has(idsRef.current[i])) i++;
      if (i >= idsRef.current.length) {
        finished.current = true;
        setClosing(true);
      } else setIndex(i);
    };
    useEffect(() => {
      if (!closing) return;
      let on = true;
      (async () => {
        while (jobs.busy) await jobs.idle();
        if (!on || failedRef.current) return;
        await refreshStash();
        if (!on) return;
        onHide();
        if (finished.current) onUsed?.();
        const text = scenesSaved(done.saved.size);
        toastSaved(text);
      })();
      return () => {
        on = false;
      };
    }, [closing]);
    useEffect(() => {
      if (ids2 && !ids2.length) onHide();
    }, [ids2]);
    const saver = useSaver();
    if (error || !ids2) return /* @__PURE__ */ react_default.createElement(GmModal, { title, onHide, saver, loading: !error, loadError: error });
    if (!ids2.length) return null;
    return /* @__PURE__ */ react_default.createElement(
      SceneGroupsModal,
      {
        key: ids2[index] + (failed ? "-failed" : ""),
        sceneId: ids2[index],
        library: lib,
        onHide: () => setClosing(true),
        queue: {
          ids: ids2,
          index,
          jobs,
          onSave: (edit) => {
            jobs.save(edit);
            next();
          },
          onDelete: () => {
            setSkipped(skipped().filter((x) => x !== ids2[index]));
            next();
          },
          saved: done.saved.size,
          skipped: done.skipped.size,
          onSkip: () => {
            done.skipped.add(ids2[index]);
            if (!scenes) setSkipped([...skipped().filter((x) => x !== ids2[index]), ids2[index]]);
            next();
          },
          onLibrary: setLib,
          scope,
          failed: failed && failed.edit.sceneId === ids2[index] ? failed : null,
          closing,
          scroll
        }
      }
    );
  };

  // src/ui/menus.tsx
  var Mount = ({ selector, className, after, onPlaced, children }) => {
    const [el2, setEl] = useState(null);
    useEffect(() => {
      const host = document.createElement("div");
      host.className = className;
      const attach = () => {
        const at = document.querySelector(selector);
        if (at && after && host.previousElementSibling !== at) {
          at.after(host);
          onPlaced?.(host);
        } else if (at && !after && host.parentElement !== at) at.appendChild(host);
        setEl(at ? host : null);
      };
      attach();
      const mo = new MutationObserver(attach);
      mo.observe(document.body, { childList: true, subtree: true });
      return () => {
        mo.disconnect();
        host.remove();
      };
    }, [selector, className, after]);
    useEffect(() => {
      if (el2) onPlaced?.(el2);
    }, [el2]);
    return el2 ? createPortal(children, el2) : null;
  };
  function useGoTo() {
    const history = PluginApi.libraries.ReactRouterDOM.useHistory();
    return (path) => history.push(path);
  }
  function useFollow() {
    const goTo = useGoTo();
    return (l, info) => {
      if (info?.movedTo && l.groups[info.movedTo]) goTo(pageUrl(info.movedTo));
    };
  }
  var Label = ({ text }) => /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(FontAwesomeIcon, { icon: PluginApi.libraries.FontAwesomeSolid.faLayerGroup, className: "mr-2" }), text);
  function useCount(filter) {
    const [n, setN] = useState(null);
    const key = JSON.stringify(filter);
    const load = () => {
      if (filter) countScenes(filter).then(setN, () => setN(null));
    };
    useEffect(load, [key]);
    return [n, load];
  }
  function useMarked() {
    const [n, setN] = useState(null);
    return [n, () => void countMarked().then(setN, () => setN(null))];
  }
  var some2 = (ids2) => !ids2.length ? "scenes" : ids2.length === 1 ? "1 scene" : `${ids2.length} scenes`;
  var scenesOf = (groupId, ticked, loose = false) => (l) => scenesIn(l, groupId, loose).filter((id) => !ticked.length || ticked.includes(id));
  async function markTicked(groupId, ticked, subs, loose) {
    try {
      const lib = await client.loadLibrary();
      const ids2 = scenesOf(groupId, ticked, loose)(lib);
      if (ids2.length) await markIn(client, lib, subs.length ? subs.map((from) => ({ from, sceneIds: ids2.filter((id) => lib.scenes[id].groupIds.includes(from)) })) : [{ from: groupId, sceneIds: ids2 }]);
      clearTicked();
      const text = scenesMarked(ids2.length);
      if (text) toast(text);
    } catch (e) {
      toast(errorText(e), true);
    }
  }
  function useShownIds(filter, q) {
    const [ids2, setIds] = useState(null);
    const key = JSON.stringify([filter, q]);
    const now = useRef(key);
    now.current = key;
    const load = () => {
      if (filter) sceneIds(filter, q).then((v) => now.current === key && setIds(v), () => now.current === key && setIds(null));
    };
    useEffect(() => {
      setIds(null);
      load();
    }, [key]);
    return [ids2, load];
  }
  var byScript = (e) => e?.isTrusted === false;
  var POPPER = { strategy: "fixed" };
  var Menu = ({
    id,
    text,
    variant = "info",
    disabled,
    title,
    onSelect,
    onOpen,
    children
  }) => {
    const [show, setShow] = useState(false);
    return /* @__PURE__ */ react_default.createElement(
      Dropdown,
      {
        title,
        show,
        onSelect,
        onToggle: (o, e) => {
          if (!o && byScript(e)) return;
          if (o) onOpen?.();
          setShow(o);
        }
      },
      /* @__PURE__ */ react_default.createElement(Dropdown.Toggle, { variant, className: "gm-entry", id, disabled }, /* @__PURE__ */ react_default.createElement(Label, { text })),
      /* @__PURE__ */ react_default.createElement(Dropdown.Menu, { className: "gm-menu bg-secondary text-white", popperConfig: POPPER }, children)
    );
  };
  var Item = ({ k, disabled, children }) => /* @__PURE__ */ react_default.createElement(Dropdown.Item, { eventKey: k, className: "text-white", disabled }, children);
  var NARROW = window.matchMedia("(max-width: 575px)");
  function useNarrow() {
    const [narrow, setNarrow] = useState(NARROW.matches);
    useEffect(() => {
      const l = () => setNarrow(NARROW.matches);
      NARROW.addEventListener("change", l);
      return () => NARROW.removeEventListener("change", l);
    }, []);
    return narrow;
  }
  var NestedMenu = ({ id, text, onSelect, onOpen, menus }) => {
    const [show, setShow] = useState(false);
    const [at, setAt] = useState(null);
    const going = useRef(false);
    const go = (to) => {
      going.current = true;
      setTimeout(() => going.current = false);
      setAt(to);
    };
    return /* @__PURE__ */ react_default.createElement(
      Dropdown,
      {
        show,
        onToggle: (o, e) => {
          if (going.current || !o && byScript(e)) return;
          if (o) {
            setAt(null);
            onOpen();
          }
          setShow(o);
        },
        onSelect: (k) => {
          if (k === "back") go(null);
          else if (k?.startsWith("menu-")) go(Number(k.slice(5)));
          else onSelect(k);
        }
      },
      /* @__PURE__ */ react_default.createElement(Dropdown.Toggle, { variant: "info", className: "gm-entry", id }, /* @__PURE__ */ react_default.createElement(Label, { text })),
      /* @__PURE__ */ react_default.createElement(Dropdown.Menu, { className: "gm-menu gm-nested bg-secondary text-white", popperConfig: POPPER }, at === null ? menus.map(([name], i) => /* @__PURE__ */ react_default.createElement(Item, { key: name, k: `menu-${i}` }, name)) : /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Item, { k: "back" }, "\u2190 Back"), /* @__PURE__ */ react_default.createElement(Dropdown.Divider, null), menus[at][1]))
    );
  };
  var GroupActionsMenu = () => {
    const [open, setOpen] = useState(null);
    const [ungrouped, recount] = useCount({ groups: { modifier: "IS_NULL" } });
    const goTo = useGoTo();
    const follow = useFollow();
    const close = () => setOpen(null);
    const reviewed = () => {
      close();
      recount();
    };
    const created = (l, info) => {
      if (info?.created && l.groups[info.created]) goTo(pageUrl(info.created));
    };
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Menu, { id: "gm-group-actions", text: "Actions", onSelect: setOpen, onOpen: recount }, /* @__PURE__ */ react_default.createElement(Item, { k: "new" }, "New group"), /* @__PURE__ */ react_default.createElement(Item, { k: "mass" }, "Mass-edit groups"), /* @__PURE__ */ react_default.createElement(Item, { k: "move" }, "Move"), /* @__PURE__ */ react_default.createElement(Item, { k: "merge" }, "Merge"), /* @__PURE__ */ react_default.createElement(Item, { k: "delete" }, "Delete groups"), /* @__PURE__ */ react_default.createElement(Dropdown.Divider, null), /* @__PURE__ */ react_default.createElement(Item, { k: "review", disabled: ungrouped === 0 }, "Review ungrouped scenes", ungrouped !== null ? ` (${ungrouped})` : "")), open === "new" && /* @__PURE__ */ react_default.createElement(NewGroupModal, { onHide: close, onSaved: created }), open === "mass" && /* @__PURE__ */ react_default.createElement(MassEditGroupsModal, { onHide: close }), open === "move" && /* @__PURE__ */ react_default.createElement(MoveGroupModal, { onHide: close, onSaved: follow }), open === "merge" && /* @__PURE__ */ react_default.createElement(MergeGroupsModal, { label: "Group", onHide: close, onSaved: follow }), open === "delete" && /* @__PURE__ */ react_default.createElement(DeleteGroupsModal, { onHide: close }), open === "review" && /* @__PURE__ */ react_default.createElement(ReviewQueue, { onHide: reviewed }));
  };
  var ActionsMenu = ({ main, sub, subs, several, loose }) => {
    const [open, setOpen] = useState(null);
    const at = sub ? { ...sub, sub: true, loose: false } : { ...main, sub: false, loose };
    const [on, setOn] = useState(at);
    const goTo = useGoTo();
    const follow = useFollow();
    const count2 = (depth) => ({ groups: { value: [at.id], modifier: "INCLUDES", depth } });
    const [own, recountOwn] = useCount(sub || loose ? null : count2(0));
    const [all, recountAll] = useCount(loose ? looseFilter(main.id, subs) : count2(-1));
    const [marked, recountMarked] = useMarked();
    const ticked = useTicked();
    const narrow = useNarrow();
    const shown2 = useShown();
    const narrowed = several.length > 0 || !!shown2;
    const place = loose ? looseFilter(main.id, subs) : { groups: { value: several.length ? several : [at.id], modifier: "INCLUDES", depth: -1 } };
    const [found, refind] = useShownIds(narrowed ? { ...shown2?.filter, ...place } : null, shown2?.q ?? "");
    const chosen = ticked.length ? ticked : narrowed ? found ?? [] : [];
    const nothing = narrowed && !ticked.length ? !found?.length : false;
    const [use, setUse] = useState([]);
    const [only, setOnly] = useState();
    const close = () => setOpen(null);
    const select = (k) => {
      if (k === "mark" && chosen.length) return void markTicked(at.id, chosen, several, loose);
      setUse(chosen);
      setOnly(narrowed ? found ?? void 0 : void 0);
      setOn(at);
      setOpen(k);
    };
    const n = (c) => c !== null ? ` (${c})` : "";
    const saved = (l) => {
      if (!l.groups[main.id]) goTo(PAGE);
      else if (on.sub && l.groups[on.id]?.parentId !== main.id) goTo(pageUrl(main.id));
    };
    const created = (l, info) => {
      if (info?.created && l.groups[info.created]) goTo(pageUrl(main.id, [info.created]));
    };
    const among = on.sub ? subs : void 0;
    const scenes = { groupId: on.id, among, onHide: close, onSaved: saved };
    const withTicks = { ...scenes, loose: on.loose, ticked: use, onUsed: clearTicked };
    const none2 = nothing || all === 0;
    const review = { scope: on.name, onHide: close };
    const groupText = sub ? "Sub-group Actions" : "Group Actions";
    const sceneText = ticked.length ? `Scene Actions (${ticked.length})` : "Scene Actions";
    const recount = () => {
      recountOwn();
      recountAll();
      recountMarked();
      refind();
    };
    const groupItems = /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Item, { k: "new" }, "New sub-group"), /* @__PURE__ */ react_default.createElement(Item, { k: "edit" }, sub ? "Edit sub-group" : "Edit group"), !sub && /* @__PURE__ */ react_default.createElement(Item, { k: "mass" }, "Mass-edit groups"), /* @__PURE__ */ react_default.createElement(Item, { k: "move", disabled: !subs.length }, sub ? "Move sub-group" : "Move a sub-group"), /* @__PURE__ */ react_default.createElement(Item, { k: "merge", disabled: !subs.length }, sub ? "Merge sub-group" : "Merge sub-groups"), /* @__PURE__ */ react_default.createElement(Item, { k: "delete" }, sub ? "Delete sub-group" : "Delete groups"));
    const sceneItems = /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Item, { k: "scenes", disabled: none2 }, "Mass-edit ", some2(chosen)), /* @__PURE__ */ react_default.createElement(Item, { k: "movescenes", disabled: none2 }, "Move ", some2(chosen)), /* @__PURE__ */ react_default.createElement(Item, { k: "mark", disabled: none2 }, chosen.length ? `Mark ${some2(chosen)} for moving` : "Mark for moving"), /* @__PURE__ */ react_default.createElement(Item, { k: "here" }, "Bring scenes here", marked !== null ? ` (${marked} marked)` : ""), /* @__PURE__ */ react_default.createElement(Dropdown.Divider, null), chosen.length || nothing ? /* @__PURE__ */ react_default.createElement(Item, { k: "reviewall", disabled: nothing }, "Review ", some2(chosen)) : sub ? /* @__PURE__ */ react_default.createElement(Item, { k: "reviewall", disabled: all === 0 }, "Review scenes in sub-group", n(all)) : loose ? /* @__PURE__ */ react_default.createElement(Item, { k: "reviewall", disabled: all === 0 }, "Review scenes without a sub-group", n(all)) : !subs.length ? /* @__PURE__ */ react_default.createElement(Item, { k: "reviewall", disabled: all === 0 }, "Review scenes in group", n(all)) : /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Item, { k: "review", disabled: own === 0 }, "Review scenes in group", n(own)), /* @__PURE__ */ react_default.createElement(Item, { k: "reviewall", disabled: all === 0 }, "Review scenes in group and its sub-groups", n(all))));
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, narrow ? /* @__PURE__ */ react_default.createElement(NestedMenu, { id: "gm-all-actions", text: "Actions", onSelect: select, onOpen: recount, menus: [[groupText, groupItems], [sceneText, sceneItems]] }) : /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Menu, { id: "gm-actions", text: groupText, onSelect: select }, groupItems), /* @__PURE__ */ react_default.createElement(Menu, { id: "gm-view-actions", text: sceneText, onSelect: select, onOpen: recount }, sceneItems)), open === "new" && /* @__PURE__ */ react_default.createElement(NewGroupModal, { parentId: main.id, lockParent: true, onHide: close, onSaved: created }), open === "edit" && /* @__PURE__ */ react_default.createElement(EditGroupModal, { groupId: on.id, among, onHide: close, onSaved: saved }), open === "mass" && /* @__PURE__ */ react_default.createElement(MassEditGroupsModal, { mainId: main.id, onHide: close }), open === "move" && /* @__PURE__ */ react_default.createElement(MoveGroupModal, { groupId: on.sub ? on.id : void 0, from: subs, onHide: close, onSaved: follow }), open === "merge" && /* @__PURE__ */ react_default.createElement(MergeGroupsModal, { groupId: on.sub ? on.id : void 0, from: subs, label: "Sub-group", onHide: close, onSaved: follow }), open === "delete" && /* @__PURE__ */ react_default.createElement(DeleteGroupsModal, { ...on.sub ? { groupId: on.id, among } : { mainId: on.id }, onHide: close, onSaved: saved }), open === "scenes" && /* @__PURE__ */ react_default.createElement(MassEditScenesModal, { ...withTicks }), open === "movescenes" && /* @__PURE__ */ react_default.createElement(MoveScenesModal, { ...withTicks, only, several }), open === "mark" && /* @__PURE__ */ react_default.createElement(MarkScenesModal, { groupId: on.id, among, loose: on.loose, onHide: close }), open === "here" && /* @__PURE__ */ react_default.createElement(MoveHereModal, { ...scenes }), open === "review" && /* @__PURE__ */ react_default.createElement(ReviewQueue, { title: `Review scenes in ${on.name}`, scenes: (l) => groupScenes(l, on.id), ...review }), open === "reviewall" && /* @__PURE__ */ react_default.createElement(ReviewQueue, { title: `Review scenes in ${on.name}${on.sub || use.length ? "" : on.loose ? " without a sub-group" : subs.length ? " and its sub-groups" : ""}`, scenes: scenesOf(on.id, use, on.loose), onUsed: clearTicked, ...review }));
  };
  var SceneButton = ({ scene: scene2 }) => {
    const [open, setOpen] = useState(null);
    const [marked, setMarked] = useState(false);
    const recount = () => void client.getMarks().then((m) => setMarked(m.some((b) => b.from === null && b.sceneIds.includes(scene2.id))), () => void 0);
    const close = () => setOpen(null);
    const select = (k) => {
      if (k !== "mark") return setOpen(k);
      markScene(client, scene2.id).then(
        () => toast(scenesMarked(1)),
        (e) => toast(errorText(e), true)
      );
    };
    return /* @__PURE__ */ react_default.createElement(Mount, { selector: ".scene-tabs > div:first-child", className: "gm-scene-button" }, /* @__PURE__ */ react_default.createElement(Menu, { id: "gm-scene-actions", text: "Scene Actions", onSelect: select, onOpen: recount }, /* @__PURE__ */ react_default.createElement(Item, { k: "manage" }, "Manage group(s)"), /* @__PURE__ */ react_default.createElement(Item, { k: "move" }, "Move scene"), /* @__PURE__ */ react_default.createElement(Item, { k: "mark", disabled: marked }, marked ? "Marked for moving" : "Mark for moving")), open === "manage" && /* @__PURE__ */ react_default.createElement(SceneGroupsModal, { sceneId: scene2.id, onHide: close }), open === "move" && /* @__PURE__ */ react_default.createElement(MoveSceneModal, { sceneId: scene2.id, onHide: close }));
  };

  // src/actions/settings.ts
  var MAIN_GROUPS = "Main groups";
  var mainGroupsFilter = () => ({
    mode: "GROUPS",
    name: MAIN_GROUPS,
    find_filter: { q: "", sort: "name", direction: "ASC", per_page: 40 },
    object_filter: { containing_groups: { modifier: "IS_NULL", value: { items: [], excluded: [], depth: 0 } } },
    ui_options: { display_mode: 0, zoom_index: 1 }
  });
  function isOurDefault(f) {
    const c = f?.object_filter?.containing_groups;
    return !!f && f.name === MAIN_GROUPS && c?.modifier === "IS_NULL";
  }
  function looksMade2(f) {
    const o = f.object_filter ?? {};
    return Object.keys(o).join() === "containing_groups" && o.containing_groups?.modifier === "IS_NULL" && f.find_filter?.sort === "name" && !f.find_filter.q;
  }
  async function applyMainGroups(client2, on, replace = false) {
    let changed = false;
    const cur = await client2.getGroupsDefault();
    const saved = (await client2.groupFilters()).filter((f) => f.name === MAIN_GROUPS);
    const was = await client2.getMainFilter();
    const own = saved.filter((f) => was ? f.id === was.id : looksMade2(f));
    const now = { ...was, id: own[0]?.id };
    if (on) {
      if (!cur || replace && !isOurDefault(cur)) {
        if (cur) {
          now.before = cur;
          await client2.setMainFilter(now);
        }
        await client2.setGroupsDefault(mainGroupsFilter());
        changed = true;
      }
      if (!saved.length) {
        now.id = await client2.saveGroupFilter(mainGroupsFilter());
        changed = true;
      }
    } else {
      if (isOurDefault(cur)) {
        await client2.setGroupsDefault(was?.before ?? null);
        changed = true;
      }
      delete now.before;
      delete now.id;
      for (const f of own) {
        await client2.deleteFilter(f.id);
        changed = true;
      }
    }
    if (JSON.stringify(now) !== JSON.stringify(was)) await client2.setMainFilter(now);
    return changed;
  }
  async function coversTurnedOn(client2, s) {
    const seen = await client2.getCoversSeen();
    if (s.covers === true) return !seen;
    if (seen) await client2.setCoversSeen(false);
    return false;
  }

  // src/ui/modals/setup.tsx
  var EXAMPLE = [
    ["Music", "faMusic", ["Live", "Piano", "Covers"]],
    ["Travel", "faPlane", ["Beach", "Hiking"]]
  ];
  var Cover = ({ name, picture, small }) => {
    const [url, setUrl] = useState("");
    useEffect(() => {
      let live = true;
      drawCover({ name, picture }).then((u) => live && setUrl(u));
      return () => {
        live = false;
      };
    }, [name]);
    return /* @__PURE__ */ react_default.createElement("img", { className: small ? "gm-ex-cover gm-ex-small" : "gm-ex-cover", src: url || void 0, alt: "" });
  };
  var Example = () => /* @__PURE__ */ react_default.createElement("div", { className: "gm-example" }, EXAMPLE.map(([main, icon, subs]) => {
    const picture = { ...defaultPicture(main), icon };
    return /* @__PURE__ */ react_default.createElement("div", { key: main, className: "gm-ex-main" }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-ex-row" }, /* @__PURE__ */ react_default.createElement(Cover, { name: main, picture }), /* @__PURE__ */ react_default.createElement("b", null, main)), subs.map((s) => /* @__PURE__ */ react_default.createElement("div", { key: s, className: "gm-ex-row gm-ex-sub" }, /* @__PURE__ */ react_default.createElement(Cover, { name: s, picture, small: true }), main, "/", s)));
  }));
  var COVERS = "Group Hierarchy Manager handles cover images";
  var ITEMS = [
    { key: "covers", label: COVERS, text: "Draws a cover for each group, based on name, icon and colour when a group is new or changed." },
    { key: "menuItem", label: "Add Group Hierarchy to menu", text: "Add Group Hierarchy to the top menu in Stash" },
    { key: "onlyMainGroups", label: "Stash's Groups page shows only main groups", text: "If using the native Group page in Stash, this setting will add a filter to remove sub-groups. So you can only navigate to a sub-group via its main group." }
  ];
  var initial = (s) => ({
    covers: s?.covers === true,
    menuItem: s?.menuItem !== false,
    onlyMainGroups: s?.onlyMainGroups !== false
  });
  var drawn = (r) => coversDrawn(r.value, r.skipped);
  var runRedraw = (saver, how, done = () => void 0) => saver.run((ctx) => drawAllCovers({ ...ctx, covers: true }, how), done, drawn, void 0, how === "all" && "The change log doesn't work, so your old covers can't be kept. Would you still like to continue?");
  function useApply(onDone) {
    const saver = useSaver();
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState(null);
    const apply = async (v, icons2) => {
      const before = currentSettings();
      setBusy(true);
      setErr(null);
      try {
        if (icons2) await storeIcons(icons2);
        await client.setCoversSeen(v.covers);
        await storeSettings({ ...before, ...v });
        if (await applyMainGroups(client, v.onlyMainGroups, before?.onlyMainGroups === false)) await refreshStash();
      } catch (e) {
        setErr(errorText(e));
        setBusy(false);
        return;
      }
      setBusy(false);
      if (v.covers && before?.covers !== true) saver.run((ctx) => drawAllCovers({ ...ctx, covers: true }, "drawn"), () => onDone(), (r) => join("Settings saved", coversDrawn(r.value)));
      else {
        onDone();
        if (icons2 || JSON.stringify(initial(before)) !== JSON.stringify(v)) toast("Settings saved");
      }
    };
    const redraw = (how) => runRedraw(saver, how);
    return { saver, busy, err, apply, redraw };
  }
  var SetupModal = ({ onHide, onDone }) => {
    const [opened] = useState(() => initial(currentSettings()));
    const [v, setV] = useState(opened);
    const [example, setExample] = useState(false);
    const { saver, busy, err, apply, redraw } = useApply(onDone);
    const [saved, setSaved] = useState(null);
    const [icons2, setIcons] = useState(null);
    const [iconError, setIconError] = useState(null);
    useEffect(() => {
      loadIcons().then(
        (l) => {
          setSaved(l);
          setIcons(l);
        },
        (e) => setIconError(errorText(e))
      );
    }, []);
    const changed = JSON.stringify(icons2) !== JSON.stringify(saved);
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: "Group Hierarchy Manager settings",
        dirty: changed || ITEMS.some((it) => v[it.key] !== opened[it.key]),
        size: "xl",
        onHide,
        saver,
        busy: busy || null,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CloseButton, null), /* @__PURE__ */ react_default.createElement(Button, { onClick: () => apply(v, changed && icons2 ? icons2 : void 0) }, "Save"))
      },
      ITEMS.map((it) => /* @__PURE__ */ react_default.createElement("div", { key: it.key, className: "gm-setting" }, /* @__PURE__ */ react_default.createElement(
        Form.Check,
        {
          id: `gm-set-${it.key}`,
          type: "checkbox",
          label: /* @__PURE__ */ react_default.createElement("b", null, it.label),
          checked: v[it.key],
          onChange: () => setV({ ...v, [it.key]: !v[it.key] })
        }
      ), /* @__PURE__ */ react_default.createElement("div", { className: "gm-setting-text" }, it.text, it.key === "covers" && !opened.covers && " Will draw all covers on save. Your own covers are kept.", it.key === "covers" && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, " ", /* @__PURE__ */ react_default.createElement(Button, { variant: "link", className: "gm-see-example", "aria-expanded": example, onClick: () => setExample(!example) }, "See example"))), it.key === "covers" && example && /* @__PURE__ */ react_default.createElement("div", { className: "gm-setting-show gm-example-box" }, /* @__PURE__ */ react_default.createElement(Example, null)), it.key === "covers" && opened.covers && v.covers && /* @__PURE__ */ react_default.createElement("div", { className: "gm-setting-show" }, /* @__PURE__ */ react_default.createElement(
        ConfirmButton,
        {
          label: "Re-draw all cover images",
          confirm: "Keep covers from elsewhere",
          onConfirm: () => redraw("drawn"),
          other: { label: "Replace every cover", onConfirm: () => redraw("all") }
        }
      )))),
      v.covers && icons2 && /* @__PURE__ */ react_default.createElement(IconSettings, { value: icons2, onChange: (change) => setIcons((l) => change(l)) }),
      (err || iconError) && /* @__PURE__ */ react_default.createElement(Alert, { variant: "danger" }, err || iconError)
    );
  };
  var questionMounted = false;
  var CoversQuestion = () => {
    const [show, setShow] = useState(false);
    useEffect(() => {
      if (questionMounted) return;
      questionMounted = true;
      loadSettings().then(
        async (s2) => {
          if (!askCovers(s2)) return;
          setShow(true);
          await storeSettings({ ...s2, coversAsked: (s2.coversAsked ?? 0) + 1 });
        },
        () => void 0
      );
    }, []);
    const hide2 = () => setShow(false);
    const { saver, busy, err, apply } = useApply(hide2);
    if (!show) return null;
    const s = currentSettings();
    const answer = (covers) => apply({ covers, menuItem: s?.menuItem !== false, onlyMainGroups: s?.onlyMainGroups !== false });
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: "Group Hierarchy Manager: draw group covers?",
        size: "lg",
        onHide: hide2,
        saver,
        busy: busy || null,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: () => answer(false) }, "No thanks"), /* @__PURE__ */ react_default.createElement(Button, { onClick: () => answer(true) }, "Draw covers"))
      },
      /* @__PURE__ */ react_default.createElement("p", null, "We recommend turning this on now. The plugin will draw a cover for each group, based on name, icon and colour. Your own covers are kept. Sub-groups get the same colour as their main group. The first time can take a while, but after that only new and changed groups get a new cover. You can always change this later with the cog on the Group Hierarchy page, or in Stash under ", /* @__PURE__ */ react_default.createElement("i", null, "Settings \u2192 Plugins \u2192 Group Hierarchy Manager"), "."),
      /* @__PURE__ */ react_default.createElement("p", { className: "gm-example-caption" }, "Example of drawn group covers with this plugin's tree hierarchy:"),
      /* @__PURE__ */ react_default.createElement("div", { className: "gm-example-box" }, /* @__PURE__ */ react_default.createElement(Example, null)),
      err && /* @__PURE__ */ react_default.createElement(Alert, { variant: "danger" }, err)
    );
  };
  var watching = false;
  var CoversTurnedOn = () => {
    const [show, setShow] = useState(false);
    const saver = useSaver();
    useEffect(() => {
      if (watching) return;
      watching = true;
      let busy = false;
      let was = true;
      const look = async () => {
        const here = window.location.pathname.endsWith("/settings");
        if (busy || !(here || was)) return;
        was = here;
        busy = true;
        try {
          const s = await client.getSettings();
          if (JSON.stringify(s) !== JSON.stringify(currentSettings())) await loadSettings();
          if (await coversTurnedOn(client, s)) setShow(true);
        } catch {
        }
        busy = false;
      };
      look();
      const t = setInterval(look, 1500);
      return () => {
        clearInterval(t);
        watching = false;
      };
    }, []);
    if (!show) return null;
    const close = async () => {
      await client.setCoversSeen(true).catch(() => void 0);
      setShow(false);
    };
    const redraw = (how) => runRedraw(saver, how, close);
    return /* @__PURE__ */ react_default.createElement(
      GmModal,
      {
        title: "Re-draw cover images?",
        size: "lg",
        onHide: close,
        saver,
        footer: /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(Button, { variant: "secondary", onClick: close }, "No"), /* @__PURE__ */ react_default.createElement(
          ConfirmButton,
          {
            label: "Re-draw",
            variant: "primary",
            confirm: "Keep covers from elsewhere",
            onConfirm: () => redraw("drawn"),
            other: { label: "Replace every cover", onConfirm: () => redraw("all") }
          }
        ))
      },
      /* @__PURE__ */ react_default.createElement("p", null, "You turned on ", /* @__PURE__ */ react_default.createElement("b", null, COVERS), ". New and changed groups will now get a cover, based on name, icon and colour."),
      /* @__PURE__ */ react_default.createElement("div", { className: "gm-example-box mb-3" }, /* @__PURE__ */ react_default.createElement(Example, null)),
      /* @__PURE__ */ react_default.createElement("p", { className: "mb-0" }, "Would you like to re-draw the covers of all current groups in the same style?")
    );
  };
  var RedrawInStash = () => {
    const saver = useSaver();
    const p = saver.progress;
    return /* @__PURE__ */ react_default.createElement("div", { className: "gm-stash-redraw" }, /* @__PURE__ */ react_default.createElement(
      ConfirmButton,
      {
        label: "Re-draw all cover images",
        confirm: "Keep covers from elsewhere",
        disabled: saver.saving,
        onConfirm: () => runRedraw(saver, "drawn"),
        other: { label: "Replace every cover", onConfirm: () => runRedraw(saver, "all") }
      }
    ), saver.saving && /* @__PURE__ */ react_default.createElement(ProgressBar, { animated: true, now: p?.total ? p.done / p.total * 100 : 0 }), /* @__PURE__ */ react_default.createElement(NoLogQuestion, { saver }), saver.error && /* @__PURE__ */ react_default.createElement("span", { className: "text-danger" }, saver.error));
  };

  // src/ui/cardSubs.ts
  var current = null;
  var listeners3 = /* @__PURE__ */ new Set();
  function setCardSubs(v) {
    current = v;
    listeners3.forEach((l) => l());
  }
  function useCardSubs() {
    const [v, setV] = useState(current);
    useEffect(() => {
      const l = () => setV(current);
      listeners3.add(l);
      l();
      return () => void listeners3.delete(l);
    }, []);
    return v;
  }

  // src/ui/components/SubsList.tsx
  var EDGE = 8;
  var SubsList = ({ off, toggle, children }) => {
    const box = useRef(null);
    const list = useRef(null);
    const place = (wide) => {
      const el2 = list.current;
      const more = el2.lastElementChild;
      const pills = [...el2.children].slice(0, -1);
      const show = (n) => {
        pills.forEach((p, i) => p.hidden = i >= n);
        more.hidden = n === pills.length;
        const rest = pills.length - n;
        more.textContent = `Show ${rest} remaining ${rest === 1 ? "sub-group" : "sub-groups"}`;
        return el2.offsetHeight;
      };
      el2.removeAttribute("style");
      const at = box.current.getBoundingClientRect();
      const nav = document.querySelector(".top-nav")?.getBoundingClientRect();
      const low2 = nav && nav.top > window.innerHeight / 2;
      const top = (nav && !low2 ? Math.max(nav.bottom, 0) : 0) + EDGE;
      const bottom = (low2 ? nav.top : window.innerHeight) - EDGE;
      const page = document.documentElement.clientWidth;
      const room = bottom - top, widest = page - 2 * EDGE;
      let width = Math.min(el2.offsetWidth, widest);
      el2.style.width = `${width}px`;
      const left = at.left - width >= EDGE || at.right + width > page - EDGE;
      let height = show(pills.length);
      if (height > room && wide) {
        while (height > room && width < widest) {
          width = Math.min(width + 32, widest);
          el2.style.width = `${width}px`;
          height = el2.offsetHeight;
        }
      } else if (height > room) {
        let fits = 1, not = pills.length;
        while (not - fits > 1) {
          const n = fits + not >> 1;
          if (show(n) > room) not = n;
          else fits = n;
        }
        height = show(fits);
      }
      height = Math.min(height, room);
      el2.style.maxHeight = `${room}px`;
      const up = wide || at.bottom + height > bottom;
      const y = up ? Math.max(bottom - height, top) : at.bottom;
      let x = at.right - width;
      if (up) x = left ? at.left - width : at.right;
      el2.style.left = `${Math.max(EDGE, Math.min(x, page - EDGE - width)) - at.left}px`;
      el2.style.top = `${y - at.top}px`;
    };
    return /* @__PURE__ */ react_default.createElement(
      "div",
      {
        ref: box,
        className: "gm-main-more",
        onPointerEnter: (e) => {
          if (off || e.pointerType !== "mouse") return;
          list.current.classList.add("gm-show");
          place(false);
        },
        onPointerLeave: () => list.current?.classList.remove("gm-show")
      },
      toggle,
      !off && /* @__PURE__ */ react_default.createElement("div", { ref: list, className: "gm-finder gm-main-subs" }, children, /* @__PURE__ */ react_default.createElement("button", { type: "button", className: "gm-chip gm-chip-more", onClick: () => place(true) }))
    );
  };

  // src/ui/masonry.ts
  function placeCards(cards, columns, gap, bottom, keep = /* @__PURE__ */ new Map()) {
    const ends = Array(columns).fill(0);
    const places = cards.map((c, i) => {
      const own = i % columns;
      const row = cards.slice(i - own, i - own + columns);
      const height = Math.max(...row.map((x) => x.height)) + c.extra;
      let column = keep.get(c.id) ?? own;
      if (!keep.has(c.id) && ends[own] + height > bottom) {
        const best = Math.min(...ends);
        if (ends[own] - best > 1) column = ends.indexOf(best);
      }
      const y = ends[column];
      ends[column] = y + height + gap;
      return { column, y };
    });
    return { places, height: Math.max(0, ...ends.map((e) => e - gap)) };
  }

  // src/ui/useCards.ts
  var MS = 150;
  var sizeOf = (el2) => [el2.clientWidth, window.innerHeight, Math.round(el2.getBoundingClientRect().top + window.scrollY)].join();
  function useCards() {
    const ref2 = useRef(null);
    const now = useRef(/* @__PURE__ */ new Map());
    const click = useRef(null);
    const size = useRef("");
    const last = useRef("");
    const ending = useRef(0);
    const ro = useRef(null);
    const watched = useRef(/* @__PURE__ */ new WeakSet());
    const place = () => {
      const el2 = ref2.current;
      if (!el2) return;
      const style = getComputedStyle(el2);
      if (style.display !== "grid") return;
      const columns = style.gridTemplateColumns.split(" ").length;
      const gapY = parseFloat(style.rowGap);
      const width = `(100% - ${columns - 1} * var(--gm-gap)) / ${columns}`;
      const els = [...el2.children];
      els.forEach((c) => {
        c.style.width = `calc(${width})`;
        const head = c.firstElementChild;
        if (!watched.current.has(head)) watched.current.add(head), ro.current?.observe(head);
      });
      const cards = els.map((c) => {
        const grow = c.querySelector(".gm-main-grow");
        return {
          id: c.dataset.id,
          height: c.firstElementChild.getBoundingClientRect().height + c.offsetHeight - c.clientHeight,
          extra: grow?.classList.contains("gm-main-open") ? grow.firstElementChild.getBoundingClientRect().height : 0
        };
      });
      const at = click.current ? cards.findIndex((c) => c.id === click.current) : -1;
      const keep = new Map(cards.slice(0, at + 1).flatMap((c) => now.current.has(c.id) ? [[c.id, now.current.get(c.id)]] : []));
      const under = parseFloat(getComputedStyle(el2.parentElement).paddingBottom) || 0;
      const bottom = window.innerHeight - (el2.getBoundingClientRect().top + window.scrollY) - under;
      const key = JSON.stringify([el2.clientWidth, columns, Math.round(bottom), cards]);
      if (key === last.current) return void (click.current = null);
      last.current = key;
      const { places, height } = placeCards(cards, columns, gapY, bottom, keep);
      if (at >= 0) {
        window.clearTimeout(ending.current);
        ending.current = window.setTimeout(() => el2.classList.remove("gm-moving"), MS + 50);
      } else if (size.current !== sizeOf(el2)) el2.classList.remove("gm-moving");
      size.current = sizeOf(el2);
      els.forEach((c, i) => {
        c.style.left = `calc(${places[i].column} * (${width} + var(--gm-gap)))`;
        c.style.transform = `translateY(${places[i].y}px)`;
        const grow = c.querySelector(".gm-main-grow");
        if (grow) grow.style.height = `${cards[i].extra}px`;
      });
      el2.style.height = `${height}px`;
      now.current = new Map(cards.map((c, i) => [c.id, places[i].column]));
      click.current = null;
    };
    const latest = useRef(place);
    latest.current = place;
    useLayoutEffect(place);
    useEffect(() => {
      let width = ref2.current?.clientWidth ?? 0, narrowed = 0;
      const again = () => {
        if (!ref2.current) return;
        const wider = ref2.current.clientWidth - width;
        if (wider > 0 && wider <= 20 && Date.now() - narrowed < 500) return;
        if (wider < 0) narrowed = Date.now();
        width = ref2.current.clientWidth;
        latest.current();
      };
      const watch = ro.current = new ResizeObserver(again);
      if (ref2.current) {
        watch.observe(ref2.current);
        for (const c of ref2.current.children) watch.observe(c.firstElementChild);
      }
      watch.observe(document.body);
      window.addEventListener("resize", again);
      return () => {
        watch.disconnect();
        window.removeEventListener("resize", again);
        window.clearTimeout(ending.current);
      };
    }, []);
    return {
      ref: ref2,
      clicked: (id) => {
        click.current = id;
        ref2.current?.classList.add("gm-moving");
      }
    };
  }

  // src/ui/openCards.ts
  var KEY = "gm-open-cards";
  function savedOpen() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      return v === "all" ? v : Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  }
  function saveOpen(v) {
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
    }
  }
  var isOpen = (v, id) => v === "all" || v.includes(id);
  function toggleCard(v, id, ids2) {
    if (isOpen(v, id)) return ids2.filter((x) => x !== id && isOpen(v, x));
    const next = ids2.filter((x) => x === id || isOpen(v, x));
    return next.length === ids2.length ? "all" : next;
  }

  // src/ui/sizes.ts
  var KEYS = { groups: "gm-size-groups", scenes: "gm-size-scenes" };
  var NORMAL = 1;
  function savedSize(what) {
    try {
      const n = Number(localStorage.getItem(KEYS[what]) ?? NORMAL);
      return [0, 1, 2, 3].includes(n) ? n : NORMAL;
    } catch {
      return NORMAL;
    }
  }
  function saveSize(what, size) {
    try {
      localStorage.setItem(KEYS[what], String(size));
    } catch {
    }
  }

  // src/ui/page.tsx
  var GROUPS = `{ findGroups(filter: { per_page: -1, sort: "name", direction: ASC }) { groups { id name synopsis front_image_path scene_count(depth: -1) containing_groups { group { id name } } } } }`;
  function useGroups() {
    const { gql: gql2, useQuery } = PluginApi.libraries.Apollo;
    const doc = react_default.useMemo(() => gql2(GROUPS), []);
    const { data } = useQuery(doc, { fetchPolicy: "cache-and-network" });
    return data?.findGroups.groups ?? null;
  }
  var COUNT = "query($f: SceneFilterType) { findScenes(scene_filter: $f, filter: { per_page: 0 }) { count } }";
  function useSceneCount(filter) {
    const { gql: gql2, useQuery } = PluginApi.libraries.Apollo;
    const doc = react_default.useMemo(() => gql2(COUNT), []);
    const { data } = useQuery(doc, { variables: { f: filter }, skip: !filter, fetchPolicy: "cache-and-network" });
    return data?.findScenes.count ?? null;
  }
  var by = (a, b) => compare(a.name, b.name);
  var isMain = (g) => !g.containing_groups.length;
  var subsOf2 = (all, id) => all.filter((g) => parentOf(g) === id).sort(by);
  var GroupManagerPage = () => {
    const { useLocation, useHistory, Link } = PluginApi.libraries.ReactRouterDOM;
    const { pathname, search } = useLocation();
    const history = useHistory();
    const at = parsePage(pathname);
    const all = useGroups();
    const [size, setSize] = useState(() => savedSize("groups"));
    const [q, setQ] = useState("");
    const [open, setOpen] = useState(savedOpen);
    const [peek, setPeek] = useState([]);
    const view = all && at ? resolvePage(all, at) : null;
    useEffect(() => {
      if (at && view && at.id !== view.main) history.replace(pageUrl(view.main, view.subs) + search);
    }, [at?.id, view?.main]);
    const { LoadingIndicator } = PluginApi.components;
    if (!all) return /* @__PURE__ */ react_default.createElement(LoadingIndicator, null);
    const mains2 = all.filter(isMain).sort(by);
    const withSubs = mains2.filter((m) => subsOf2(all, m.id).length).map((m) => m.id);
    const words = q.trim().toLocaleLowerCase();
    const main = view && all.find((g) => g.id === view.main);
    const picked = view?.subs ?? [];
    const loose = !!view?.loose;
    const names = picked.map((id) => all.find((g) => g.id === id)).filter((g) => !!g);
    const openCards = (v) => {
      setOpen(v);
      saveOpen(v);
    };
    const about = names.length === 1 ? names[0].synopsis : names.length || loose ? null : main?.synopsis;
    return /* @__PURE__ */ react_default.createElement("div", { className: "gm-page", onInput: keepSize }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-page-bar" }, main && /* @__PURE__ */ react_default.createElement("h2", null, /* @__PURE__ */ react_default.createElement(Link, { to: PAGE }, "All groups"), " \u203A ", picked.length || loose ? /* @__PURE__ */ react_default.createElement(Link, { to: pageUrl(main.id) }, main.name) : main.name, names.length > 0 && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, " \u203A ", names.map((g) => shortName2(main.name, g.name)).join(", ")), loose && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, " \u203A ", MAIN_ONLY)), !at && /* @__PURE__ */ react_default.createElement("input", { type: "search", className: "form-control text-input gm-search", placeholder: "Search", "aria-label": "Search groups", value: q, onChange: (e) => {
      setQ(e.target.value);
      setPeek([]);
    } }), !at && withSubs.length > 0 && /* @__PURE__ */ react_default.createElement("label", { className: "gm-show-subs" }, /* @__PURE__ */ react_default.createElement("input", { type: "checkbox", checked: withSubs.every((id) => isOpen(open, id)), onChange: (e) => {
      openCards(e.target.checked ? "all" : []);
      setPeek(e.target.checked ? "all" : []);
    } }), " Show sub-groups"), !at && /* @__PURE__ */ react_default.createElement(SizeSlider, { size, onChange: setSize }), main ? /* @__PURE__ */ react_default.createElement(ActionsMenu, { main, sub: names.length === 1 ? names[0] : null, subs: subsOf2(all, main.id).map((g) => g.id), several: picked.length > 1 ? picked : [], loose }) : !at && /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(SettingsButton, null), /* @__PURE__ */ react_default.createElement(GroupActionsMenu, null))), about && /* @__PURE__ */ react_default.createElement("p", { className: "gm-about" }, about), at && !main && /* @__PURE__ */ react_default.createElement("p", null, "No group with id ", at.id, "."), main ? /* @__PURE__ */ react_default.createElement(GroupView, { all, main, picked: loose ? [LOOSE] : picked }) : !at && /* @__PURE__ */ react_default.createElement(MainTiles, { all, mains: mains2, size, q: words, open, peek, onToggle: (id, searching) => searching ? setPeek(toggleCard(peek, id, withSubs)) : openCards(toggleCard(open, id, withSubs)) }));
  };
  var MAIN_ONLY = "Scenes in main group only";
  var keepSize = (e) => {
    const el2 = e.target;
    if (el2.matches(".gm-page input.zoom-slider:not(.gm-size)")) saveSize("scenes", Number(el2.value));
  };
  var SizeSlider = ({ size, onChange }) => /* @__PURE__ */ react_default.createElement("div", { className: "zoom-slider-container gm-size-box" }, /* @__PURE__ */ react_default.createElement(
    "input",
    {
      type: "range",
      className: "zoom-slider form-control-range gm-size",
      "aria-label": "Card size",
      min: 0,
      max: 3,
      value: size,
      onChange: (e) => {
        onChange(Number(e.target.value));
        saveSize("groups", Number(e.target.value));
      }
    }
  ));
  var SettingsButton = () => {
    const [open, setOpen] = useState(false);
    const close = () => setOpen(false);
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement("button", { type: "button", className: "btn btn-info gm-entry gm-cog", title: "Settings", "aria-label": "Settings", onClick: () => setOpen(true) }, /* @__PURE__ */ react_default.createElement(FontAwesomeIcon, { icon: PluginApi.libraries.FontAwesomeSolid.faGear })), open && /* @__PURE__ */ react_default.createElement(SetupModal, { onHide: close, onDone: close }));
  };
  var WIDTHS = ["11.5rem", "16rem", "21rem", "26.5rem"];
  var MainTiles = ({ all, mains: mains2, size, q, open, peek, onToggle }) => {
    const { Link } = PluginApi.libraries.ReactRouterDOM;
    const found = (m) => q ? subsOf2(all, m.id).filter((s) => shortName2(m.name, s.name).toLocaleLowerCase().includes(q)) : [];
    const list = mains2.filter((m) => !q || m.name.toLocaleLowerCase().includes(q) || found(m).length);
    const { ref: ref2, clicked } = useCards();
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, !list.length && q && /* @__PURE__ */ react_default.createElement("p", { className: "gm-no-scenes" }, "No groups"), /* @__PURE__ */ react_default.createElement("div", { ref: ref2, className: "gm-mains", style: { "--gm-size": WIDTHS[size] } }, list.map((m) => {
      const subs = topSubs(subsOf2(all, m.id));
      const n = subs.length;
      const hits = found(m);
      const full = n > 0 && isOpen(hits.length ? peek : open, m.id);
      const pills = (gs) => gs.map((s) => /* @__PURE__ */ react_default.createElement(Link, { key: s.id, to: pageUrl(s.id), className: "gm-chip" }, shortName2(m.name, s.name)));
      return /* @__PURE__ */ react_default.createElement("div", { key: m.id, "data-id": m.id, className: "gm-main card group-card" }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-main-head" }, /* @__PURE__ */ react_default.createElement(Link, { to: pageUrl(m.id), className: "gm-main-link" }, m.front_image_path && /* @__PURE__ */ react_default.createElement("img", { src: m.front_image_path, alt: "" })), /* @__PURE__ */ react_default.createElement("div", { className: "gm-main-text" }, /* @__PURE__ */ react_default.createElement(Link, { to: pageUrl(m.id), className: "gm-main-link" }, /* @__PURE__ */ react_default.createElement("b", null, m.name), /* @__PURE__ */ react_default.createElement("span", null, m.scene_count, " ", m.scene_count === 1 ? "scene" : "scenes", ` \u2022 ${n === 0 ? "No sub-groups" : `${n} ${n === 1 ? "sub-group" : "sub-groups"}`}`)), n > 0 && /* @__PURE__ */ react_default.createElement(
        SubsList,
        {
          off: full,
          toggle: /* @__PURE__ */ react_default.createElement(
            "button",
            {
              type: "button",
              className: "btn btn-secondary btn-sm gm-main-caret",
              "aria-label": `Sub-groups of ${m.name}`,
              "aria-expanded": full,
              onClick: () => {
                clicked(m.id);
                onToggle(m.id, hits.length > 0);
              }
            },
            /* @__PURE__ */ react_default.createElement(FontAwesomeIcon, { icon: PluginApi.libraries.FontAwesomeSolid[full ? "faCaretUp" : "faCaretDown"] })
          )
        },
        pills(subs)
      ))), n > 0 && /* @__PURE__ */ react_default.createElement("div", { className: full || hits.length ? "gm-main-grow gm-main-open" : "gm-main-grow" }, /* @__PURE__ */ react_default.createElement("div", { className: full || !hits.length ? "gm-finder gm-main-all" : "gm-finder gm-found" }, pills(full || !hits.length ? subs : hits))));
    })));
  };
  var topSubs = (subs) => [...subs].sort((a, b) => b.scene_count - a.scene_count || by(a, b));
  var refocus = null;
  var focusPill = (host) => {
    if (!refocus || Date.now() > refocus.until || document.activeElement !== document.body) return;
    host.querySelector(`[data-pill="${CSS.escape(refocus.pill)}"]`)?.focus({ preventScroll: true });
  };
  var GroupView = ({ all, main, picked }) => {
    const history = PluginApi.libraries.ReactRouterDOM.useHistory();
    const subs = subsOf2(all, main.id);
    const loose = picked.includes(LOOSE);
    const looseCount = useSceneCount(loose ? looseFilter(main.id, subs.map((s) => s.id)) : null);
    const shown2 = picked.length && !loose ? all.filter((g) => picked.includes(g.id)) : [main];
    const named = loose || picked.length === 1 ? [] : subs.filter((s) => !picked.length || picked.includes(s.id));
    useEffect(() => {
      setCardSubs(named.length ? { main: main.id, subs: new Map(named.map((s) => [s.id, shortName2(main.name, s.name)])) } : null);
      return () => setCardSubs(null);
    }, [main.id, named.map((s) => s.id + s.name).join()]);
    const go = (id) => (e) => {
      e.preventDefault();
      refocus = e.detail === 0 ? { pill: id ?? "all", until: Date.now() + 3e3 } : null;
      history.push(pageUrl(main.id, pickSub(picked, id, e.shiftKey)));
    };
    const chip = (id, text, on, title) => /* @__PURE__ */ react_default.createElement("a", { key: id ?? "all", title, "data-pill": id ?? "all", href: history.createHref({ pathname: pageUrl(main.id, id ? [id] : []) }), onClick: go(id), onMouseDown: (e) => e.shiftKey && e.preventDefault(), className: on ? "gm-chip gm-chip-on" : "gm-chip" }, text);
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, subs.length > 0 && /* @__PURE__ */ react_default.createElement(Mount, { selector: ".gm-page .pagination-index-container", className: "gm-band-host", after: true, onPlaced: focusPill }, /* @__PURE__ */ react_default.createElement("div", { className: "gm-finder gm-band" }, chip(null, "All scenes", !picked.length), chip(LOOSE, MAIN_ONLY, loose), /* @__PURE__ */ react_default.createElement("div", { className: "gm-band-break" }), subs.map((s) => chip(s.id, `${shortName2(main.name, s.name)} (${s.scene_count})`, picked.includes(s.id), "Shift-click to pick several")))), /* @__PURE__ */ react_default.createElement(Scenes, { key: shown2.map((g) => g.id).join(",") + (loose ? LOOSE : ""), groups: shown2, without: loose ? subs : [] }), (loose ? looseCount === 0 : shown2.every((g) => !g.scene_count)) && /* @__PURE__ */ react_default.createElement("p", { className: "gm-no-scenes" }, picked.length > 1 ? "No scenes in these sub-groups" : noScenes(picked.length > 0, loose)));
  };
  var SCENES_VIEW = "group_manager_scenes";
  var Scenes = ({ groups, without }) => {
    const { useLocation, useHistory } = PluginApi.libraries.ReactRouterDOM;
    const { pathname, search } = useLocation();
    const history = useHistory();
    useEffect(() => {
      const size = savedSize("scenes");
      if (search && size !== NORMAL && !new URLSearchParams(search).has("z")) history.replace(`${pathname}${search}&z=${size}`);
    }, [search]);
    const loading = PluginApi.hooks.useLoadComponents([PluginApi.loadableComponents.SceneList]);
    const { FilteredSceneList, LoadingIndicator } = PluginApi.components;
    const hook = react_default.useCallback(
      (f) => {
        const c = f.makeCriterion("groups");
        c.modifier = "INCLUDES";
        c.value = { items: groups.map((g) => ({ id: g.id, label: g.name })), excluded: without.map((g) => ({ id: g.id, label: g.name })), depth: without.length ? 0 : -1 };
        f.criteria = [...f.criteria.filter((x) => x.criterionOption.type !== "groups"), c];
        return f;
      },
      [[...groups, ...without].map((g) => g.id).join(",")]
    );
    if (loading) return /* @__PURE__ */ react_default.createElement(LoadingIndicator, null);
    return /* @__PURE__ */ react_default.createElement(FilteredSceneList, { filterHook: hook, alterQuery: true, view: SCENES_VIEW });
  };
  var MenuItem = () => {
    const s = useSettings();
    const { NavLink } = PluginApi.libraries.ReactRouterDOM;
    if (s?.menuItem === false) return null;
    return /* @__PURE__ */ react_default.createElement("div", { className: "col-4 col-sm-3 col-md-2 col-lg-auto nav-link gm-nav" }, /* @__PURE__ */ react_default.createElement(
      NavLink,
      {
        to: PAGE,
        activeClassName: "active",
        className: "minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center btn btn-primary"
      },
      /* @__PURE__ */ react_default.createElement(FontAwesomeIcon, { icon: PluginApi.libraries.FontAwesomeSolid.faLayerGroup, className: "fa-icon nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0" }),
      /* @__PURE__ */ react_default.createElement("span", null, "Group Hierarchy")
    ));
  };
  var CardSubs = ({ scene: scene2 }) => {
    const v = useCardSubs();
    if (!v) return null;
    const names = (scene2.groups ?? []).map((g) => v.subs.get(g.group.id)).filter((n) => !!n);
    return names.length ? /* @__PURE__ */ react_default.createElement("div", { className: "gm-card-subs" }, names.map((n) => /* @__PURE__ */ react_default.createElement("span", { key: n, className: "gm-chip" }, n))) : null;
  };

  // src/index.tsx
  loadSettings().then(async (s) => {
    if (await applyMainGroups(client, s.onlyMainGroups !== false)) await refreshSettings();
  }).catch(() => void 0);
  var { patch } = PluginApi;
  PluginApi.register.route(PAGE, GroupManagerPage);
  patch.before("MainNavBar.MenuItems", (props) => {
    const items = react_default.Children.toArray(props.children);
    const at = items.findIndex((c) => react_default.isValidElement(c) && c.props.eventKey === "/groups");
    items.splice(at < 0 ? items.length : at + 1, 0, /* @__PURE__ */ react_default.createElement(MenuItem, { key: "gm-menu-item" }));
    return [{ ...props, children: items }];
  });
  patch.after("MainNavBar.UtilityItems", (...args) => {
    const result = args[args.length - 1];
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, result, /* @__PURE__ */ react_default.createElement(CoversQuestion, { key: "gm-covers-question" }), /* @__PURE__ */ react_default.createElement(CoversTurnedOn, { key: "gm-covers-turned-on" }));
  });
  patch.instead("PluginSettings", (props, ...rest) => {
    const original = rest[rest.length - 1];
    if (props.pluginID !== "group-manager") return original(props);
    return /* @__PURE__ */ react_default.createElement(StashSettings, { ...props, original });
  });
  var StashSettings = ({ original, ...props }) => {
    const { plugins } = PluginApi.hooks.useSettings();
    const isCovers = (s) => s.name === "covers";
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, original({ ...props, settings: props.settings.filter(isCovers) }), plugins[props.pluginID]?.covers === true && /* @__PURE__ */ react_default.createElement(RedrawInStash, null), original({ ...props, settings: props.settings.filter((s) => !isCovers(s)) }));
  };
  patch.after("SceneCard.Details", (...args) => {
    const props = args[0];
    const result = args[args.length - 1];
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(CardSubs, { key: "gm-card-subs", scene: props.scene }), result);
  });
  patch.before("SceneCard.Popovers", (props) => [
    window.location.pathname.includes(PAGE) ? { ...props, scene: { ...props.scene, groups: [] } } : props
  ]);
  patch.after("FilteredSceneList", (...args) => {
    const props = args[0];
    const result = args[args.length - 1];
    if (props.view !== SCENES_VIEW) return result;
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, /* @__PURE__ */ react_default.createElement(ReadTicks, { key: "gm-ticks", list: result }), result);
  });
  patch.after("ScenePage", (...args) => {
    const props = args[0];
    const result = args[args.length - 1];
    return /* @__PURE__ */ react_default.createElement(react_default.Fragment, null, result, /* @__PURE__ */ react_default.createElement(SceneButton, { key: props.scene.id, scene: props.scene }));
  });
})();
