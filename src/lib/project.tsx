"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { arrangeWall, type ArrangeOptions } from "./arrange";
import { segmentName, SHAPE_ROLES } from "./room";
import {
  clampBox,
  defaultTvSize,
  findSpot,
  fitPrint,
  newId,
  normalizeRotation,
  resizeAroundCenter,
  tvBox,
  yForCenter,
} from "./geometry";
import { noteWallAssets } from "./assets";
import { boot } from "./boot";
import { saveProjectRecord } from "./prints-db";
import type { SavedProjectFile, SavedSegment, SavedWorkspace } from "./storage";
import {
  CABINET_COLOR,
  DEFAULT_WALL,
  SHELF_COLOR,
  type BlankItem,
  type Box,
  type CabinetItem,
  type LibraryPhoto,
  type PhotoItem,
  type ShelfItem,
  type TvItem,
  type Unit,
  type ViewMode,
  type Wall,
  type WallItem,
  type WallRole,
  type WallShape,
  type WindowItem,
} from "./types";

type Segment = {
  id: string;
  role: WallRole;
  name: string;
  wall: Wall;
  items: WallItem[];
};

type Snapshot = {
  segments: Segment[];
  shape: WallShape;
  activeSegmentId: string;
};

type State = {
  wall: Wall;
  items: WallItem[];
  selectedId: string | null;
  selectedIds: string[];
  area: Box | null;
  view: ViewMode;
  showGaps: boolean;
  unit: Unit;
  past: Snapshot[];
  future: Snapshot[];
  activeId: string;
  name: string;
  shape: WallShape;
  segments: Segment[];
  activeSegmentId: string;
  docs: SavedProjectFile[];
};

type ItemPatch = Partial<Omit<PhotoItem, "id" | "type">> &
  Partial<Omit<TvItem, "id" | "type">> &
  Partial<Omit<WindowItem, "id" | "type">> &
  Partial<Omit<ShelfItem, "id" | "type">> &
  Partial<Omit<CabinetItem, "id" | "type">> &
  Partial<Omit<BlankItem, "id" | "type">>;

type Action =
  | { type: "hydrate"; saved: SavedWorkspace }
  | { type: "switchProject"; id: string }
  | { type: "newProject" }
  | { type: "setShape"; shape: WallShape }
  | { type: "selectSegment"; id: string }
  | { type: "commit" }
  | { type: "discardIfNoChange" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "setView"; view: ViewMode }
  | { type: "setShowGaps"; showGaps: boolean }
  | { type: "setUnit"; unit: Unit }
  | { type: "setWall"; patch: Partial<Wall> }
  | { type: "select"; id: string | null }
  | { type: "selectPhotos"; ids: string[] }
  | { type: "selectArea"; area: Box | null }
  | { type: "hangPrint"; print: LibraryPhoto; x: number; y: number }
  | { type: "hangPrints"; prints: LibraryPhoto[] }
  | { type: "addTv"; diagonal: number }
  | { type: "addWindow" }
  | { type: "addShelf" }
  | { type: "addCabinet" }
  | { type: "addBlank" }
  | { type: "patch"; id: string; patch: ItemPatch }
  | { type: "patchPhotos"; ids: string[]; patch: ItemPatch }
  | { type: "move"; id: string; x: number; y: number }
  | { type: "nudge"; id: string; dx: number; dy: number }
  | { type: "remove"; id: string }
  | { type: "removePhotos"; ids: string[] }
  | { type: "duplicate"; id: string }
  | { type: "clear" }
  | { type: "randomize"; options: ArrangeOptions };

const initialSegment: Segment = {
  id: "wall",
  role: "back",
  name: "Wall",
  wall: { ...DEFAULT_WALL },
  items: [],
};

const initialState: State = {
  wall: initialSegment.wall,
  items: [],
  selectedId: null,
  selectedIds: [],
  area: null,
  view: "2d",
  showGaps: true,
  unit: "in",
  past: [],
  future: [],
  activeId: "wall",
  name: "The wall",
  shape: "single",
  segments: [initialSegment],
  activeSegmentId: initialSegment.id,
  docs: [],
};

function liveSegments(state: State): Segment[] {
  return state.segments.map((segment) => (segment.id === state.activeSegmentId ? { ...segment, wall: state.wall, items: state.items } : segment));
}

function writeSegments(state: State, segments: Segment[]): State {
  const active = segments.find((segment) => segment.id === state.activeSegmentId) ?? segments[0];
  return { ...state, segments, activeSegmentId: active.id, wall: active.wall, items: active.items };
}

function currentProject(state: State): SavedProjectFile {
  return {
    id: state.activeId,
    name: state.name,
    shape: state.shape,
    unit: state.unit,
    showGaps: state.showGaps,
    view: state.view,
    walls: liveSegments(state).map(savedSegment),
  };
}

function listedProjects(state: State): SavedProjectFile[] {
  const current = currentProject(state);
  if (!state.docs.length) return [current];
  const known = state.docs.some((doc) => doc.id === state.activeId);
  const next = state.docs.map((doc) => (doc.id === state.activeId ? current : doc));
  return known ? next : [...next, current];
}

function nextProjectName(docs: SavedProjectFile[]) {
  const names = new Set(docs.map((doc) => doc.name));
  if (!names.has("The wall")) return "The wall";
  let count = 2;
  while (names.has(`Project ${count}`)) count += 1;
  return `Project ${count}`;
}

function savedSegment(segment: Segment): SavedSegment {
  return { id: segment.id, role: segment.role, name: segment.name, wall: segment.wall, items: segment.items };
}

function segmentFromSaved(saved: SavedSegment, shape: WallShape): Segment {
  const wall = saved.wall;
  return {
    id: saved.id,
    role: saved.role,
    name: segmentName(saved.role, shape),
    wall,
    items: saved.items.flatMap((item) => {
      try {
        return [clampBox(normalizeItem(item), wall)];
      } catch {
        return [];
      }
    }),
  };
}

function openProject(state: State, doc: SavedProjectFile): State {
  const segments = doc.walls.map((wall) => segmentFromSaved(wall, doc.shape));
  const active = segments.find((segment) => segment.role === "back") ?? segments[0];
  return {
    ...state,
    activeId: doc.id,
    name: doc.name,
    shape: doc.shape,
    segments,
    activeSegmentId: active.id,
    wall: active.wall,
    items: active.items,
    unit: doc.unit,
    showGaps: doc.showGaps,
    view: doc.view,
    selectedId: null,
    selectedIds: [],
    area: null,
    past: [],
    future: [],
  };
}

function freshSegment(role: WallRole, like: Wall, shape: WallShape): Segment {
  return {
    id: newId(),
    role,
    name: segmentName(role, shape),
    wall: {
      width: role === "back" ? like.width : 96,
      height: like.height,
      color: like.color,
    },
    items: [],
  };
}

function reshape(segments: Segment[], shape: WallShape): Segment[] {
  const roles = SHAPE_ROLES[shape];
  const backSource = segments.find((segment) => segment.role === "back") ?? segments[0];
  const byRole = new Map(segments.map((segment) => [segment.role, segment]));
  const next = new Map<WallRole, Segment>();
  for (const role of roles) {
    const existing = role === "back" ? backSource : byRole.get(role);
    if (existing && (role === "back" || existing.role === role)) {
      next.set(role, { ...existing, role, name: segmentName(role, shape) });
    } else {
      next.set(role, freshSegment(role, backSource.wall, shape));
    }
  }
  const back = next.get("back");
  if (!back) return [...next.values()];
  let items = back.items;
  const wall = back.wall;
  for (const segment of segments) {
    const kept = next.get(segment.role);
    if (kept && kept.id === segment.id) continue;
    if (segment.role === "back" && segment.id === back.id) continue;
    for (const item of segment.items) {
      items = [...items, findSpot(clampBox({ ...item }, wall), wall, items)];
    }
  }
  next.set("back", { ...back, items });
  return roles.map((role) => next.get(role)).filter((segment): segment is Segment => segment != null);
}

function solo(id: string | null) {
  return { selectedId: id, selectedIds: id ? [id] : [], area: null as Box | null };
}

function take(state: State): Snapshot {
  return {
    shape: state.shape,
    activeSegmentId: state.activeSegmentId,
    segments: liveSegments(state).map((segment) => ({
      ...segment,
      wall: { ...segment.wall },
      items: segment.items.map((item) => ({ ...item })),
    })),
  };
}

function push(state: State): State {
  return { ...state, past: [...state.past, take(state)].slice(-80), future: [] };
}

function same(snapshot: Snapshot, state: State) {
  const live = liveSegments(state);
  if (snapshot.shape !== state.shape || snapshot.activeSegmentId !== state.activeSegmentId || snapshot.segments.length !== live.length) return false;
  return snapshot.segments.every((segment, index) => {
    const next = live[index];
    if (!next || segment.id !== next.id || segment.role !== next.role) return false;
    if (segment.wall.width !== next.wall.width || segment.wall.height !== next.wall.height || segment.wall.color !== next.wall.color) return false;
    if (segment.items.length !== next.items.length) return false;
    const items = new Map(next.items.map((item) => [item.id, item]));
    return segment.items.every((item) => {
      const current = items.get(item.id);
      return current ? itemFieldsEqual(item, current) : false;
    });
  });
}

function layoutChanged(before: WallItem[], after: WallItem[]) {
  if (before.length !== after.length) return true;
  for (let index = 0; index < before.length; index += 1) {
    const current = before[index];
    const next = after[index];
    if (current.id !== next.id || current.x !== next.x || current.y !== next.y) return true;
    if (current.type === "photo" && next.type === "photo" && current.frame !== next.frame) return true;
  }
  return false;
}

function itemFieldsEqual(a: WallItem, b: WallItem) {
  if (a.type !== b.type || a.x !== b.x || a.y !== b.y || a.width !== b.width || a.height !== b.height) {
    return false;
  }
  if (a.type === "photo" && b.type === "photo") {
    return (
      a.assetId === b.assetId &&
      a.name === b.name &&
      a.description === b.description &&
      a.frame === b.frame &&
      a.framed === b.framed &&
      a.mat === b.mat &&
      a.locked === b.locked &&
      a.lockAspect === b.lockAspect &&
      a.aspect === b.aspect &&
      a.rotation === b.rotation
    );
  }
  if (a.type === "tv" && b.type === "tv") return a.diagonal === b.diagonal;
  if (a.type === "window" && b.type === "window") return a.panes === b.panes && a.sill === b.sill;
  if ((a.type === "shelf" && b.type === "shelf") || (a.type === "cabinet" && b.type === "cabinet")) {
    return a.depth === b.depth && a.color === b.color;
  }
  if (a.type === "blank" && b.type === "blank") return a.depth === b.depth;
  return false;
}

function restore(state: State, snapshot: Snapshot): State {
  const segments = snapshot.segments.map((segment) => ({
    ...segment,
    wall: { ...segment.wall },
    items: segment.items.map((item) => ({ ...item })),
  }));
  const active = segments.find((segment) => segment.id === snapshot.activeSegmentId) ?? segments[0];
  const ids = new Set(segments.flatMap((segment) => segment.items.map((item) => item.id)));
  const selectedIds = state.selectedIds.filter((id) => ids.has(id));
  const selectedId = state.selectedId && ids.has(state.selectedId) ? state.selectedId : selectedIds.length === 1 ? selectedIds[0] : null;
  return {
    ...state,
    shape: snapshot.shape,
    segments,
    activeSegmentId: active?.id ?? state.activeSegmentId,
    wall: active?.wall ?? state.wall,
    items: active?.items ?? [],
    selectedId,
    selectedIds,
  };
}

function mapItems(state: State, fn: (item: WallItem, wall: Wall) => WallItem | null): State {
  let changed = false;
  const segments = liveSegments(state).map((segment) => {
    const items: WallItem[] = [];
    for (const item of segment.items) {
      const next = fn(item, segment.wall);
      if (next !== item) changed = true;
      if (next) items.push(next);
      else changed = true;
    }
    return { ...segment, items };
  });
  if (!changed) return state;
  return writeSegments(state, segments);
}

function applyPatch(item: WallItem, patch: ItemPatch): WallItem {
  if (item.type === "photo") {
    return {
      ...item,
      name: patch.name ?? item.name,
      description: patch.description ?? item.description,
      assetId: patch.assetId ?? item.assetId,
      aspect: patch.aspect ?? item.aspect,
      lockAspect: patch.lockAspect ?? item.lockAspect,
      framed: patch.framed ?? item.framed,
      frame: patch.frame ?? item.frame,
      mat: patch.mat ?? item.mat,
      locked: patch.locked ?? item.locked,
      rotation: normalizeRotation(patch.rotation ?? item.rotation),
      x: patch.x ?? item.x,
      y: patch.y ?? item.y,
      width: patch.width ?? item.width,
      height: patch.height ?? item.height,
    };
  }
  if (item.type === "tv") {
    return {
      ...item,
      diagonal: patch.diagonal ?? item.diagonal,
      x: patch.x ?? item.x,
      y: patch.y ?? item.y,
      width: patch.width ?? item.width,
      height: patch.height ?? item.height,
    };
  }
  if (item.type === "shelf" || item.type === "cabinet") {
    const limits = item.type === "shelf" ? [4, 30] : [8, 36];
    return {
      ...item,
      color: paintColor(patch.color ?? item.color, item.type === "shelf" ? SHELF_COLOR : CABINET_COLOR),
      depth: clampNumber(patch.depth ?? item.depth, limits[0], limits[1]),
      x: patch.x ?? item.x,
      y: patch.y ?? item.y,
      width: patch.width ?? item.width,
      height: patch.height ?? item.height,
    };
  }
  if (item.type === "blank") {
    return {
      ...item,
      depth: clampNumber(patch.depth ?? item.depth, 0.25, 24),
      x: patch.x ?? item.x,
      y: patch.y ?? item.y,
      width: patch.width ?? item.width,
      height: patch.height ?? item.height,
    };
  }
  return {
    ...item,
    panes: patch.panes ?? item.panes,
    sill: patch.sill ?? item.sill,
    x: patch.x ?? item.x,
    y: patch.y ?? item.y,
    width: patch.width ?? item.width,
    height: patch.height ?? item.height,
  };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "hydrate": {
      const active = action.saved.projects.find((project) => project.id === action.saved.activeId) ?? action.saved.projects[0];
      return { ...openProject(initialState, active), docs: action.saved.projects };
    }
    case "switchProject": {
      if (action.id === state.activeId) return state;
      const docs = listedProjects(state);
      const target = docs.find((doc) => doc.id === action.id);
      if (!target) return state;
      return { ...openProject(state, target), docs };
    }
    case "newProject": {
      const docs = listedProjects(state);
      const segment = freshSegment("back", { ...DEFAULT_WALL }, "single");
      const fresh: SavedProjectFile = {
        id: newId(),
        name: nextProjectName(docs),
        shape: "single",
        unit: state.unit,
        showGaps: state.showGaps,
        view: state.view,
        walls: [savedSegment(segment)],
      };
      return { ...openProject(state, fresh), docs: [...docs, fresh] };
    }
    case "setShape": {
      if (action.shape === state.shape) return state;
      const base = push(state);
      const segments = reshape(liveSegments(base), action.shape);
      const active = segments.find((segment) => segment.id === base.activeSegmentId) ?? segments.find((segment) => segment.role === "back") ?? segments[0];
      return {
        ...base,
        shape: action.shape,
        ...solo(null),
        segments,
        activeSegmentId: active.id,
        wall: active.wall,
        items: active.items,
      };
    }
    case "selectSegment": {
      const live = liveSegments(state);
      const next = live.find((segment) => segment.id === action.id);
      if (!next || next.id === state.activeSegmentId) return state;
      return { ...state, segments: live, activeSegmentId: next.id, wall: next.wall, items: next.items, ...solo(null) };
    }
    case "commit":
      return push(state);
    case "discardIfNoChange": {
      const snapshot = state.past[state.past.length - 1];
      if (!snapshot || !same(snapshot, state)) return state;
      return { ...state, past: state.past.slice(0, -1) };
    }
    case "undo": {
      const snapshot = state.past[state.past.length - 1];
      if (!snapshot) return state;
      return { ...restore(state, snapshot), past: state.past.slice(0, -1), future: [...state.future, take(state)] };
    }
    case "redo": {
      const snapshot = state.future[state.future.length - 1];
      if (!snapshot) return state;
      return { ...restore(state, snapshot), past: [...state.past, take(state)], future: state.future.slice(0, -1) };
    }
    case "setView":
      return { ...state, view: action.view };
    case "setShowGaps":
      return { ...state, showGaps: action.showGaps };
    case "setUnit":
      return { ...state, unit: action.unit };
    case "setWall": {
      const wall: Wall = {
        width: clampNumber(action.patch.width ?? state.wall.width, 24, 480),
        height: clampNumber(action.patch.height ?? state.wall.height, 24, 480),
        color: action.patch.color ?? state.wall.color,
      };
      const segments = action.patch.color ? state.segments.map((segment) => ({ ...segment, wall: { ...segment.wall, color: wall.color } })) : state.segments;
      return { ...state, wall, segments, items: state.items.map((item) => clampBox(item, wall)) };
    }
    case "select": {
      if (!action.id) return { ...state, ...solo(null) };
      const live = liveSegments(state);
      const owner = live.find((segment) => segment.items.some((item) => item.id === action.id));
      if (!owner) return state;
      const base = owner.id === state.activeSegmentId ? state : { ...state, segments: live, activeSegmentId: owner.id, wall: owner.wall, items: owner.items };
      const item = base.items.find((entry) => entry.id === action.id);
      if (!item) return state;
      return {
        ...base,
        ...solo(action.id),
        items: [...base.items.filter((entry) => entry.id !== action.id), item],
      };
    }
    case "selectPhotos": {
      const live = liveSegments(state);
      const ids = action.ids.filter((id, index) => action.ids.indexOf(id) === index && live.some((segment) => segment.items.some((item) => item.id === id && item.type === "photo")));
      return {
        ...state,
        selectedIds: ids,
        selectedId: ids.length === 1 ? ids[0] : null,
        area: null,
      };
    }
    case "selectArea": {
      if (!action.area || action.area.width < 2 || action.area.height < 2) return { ...state, ...solo(null) };
      return { ...state, area: action.area, selectedId: null, selectedIds: [] };
    }
    case "hangPrint": {
      const fitted = fitPrint(action.print.width, action.print.height, state.wall);
      const base = push(state);
      const anchored = clampBox(
        {
          id: newId(),
          type: "photo" as const,
          name: action.print.name.trim() || "Photo",
          description: action.print.description.trim(),
          assetId: action.print.id,
          aspect: action.print.aspect > 0 ? action.print.aspect : fitted.width / Math.max(fitted.height, 1),
          lockAspect: action.print.lockAspect,
          framed: action.print.framed === false,
          frame: "black" as const,
          mat: action.print.framed === false,
          locked: false,
          rotation: 0,
          width: fitted.width,
          height: fitted.height,
          x: action.x - fitted.width / 2,
          y: action.y - fitted.height / 2,
        },
        state.wall,
      );
      const item = findSpot(anchored, state.wall, state.items);
      return { ...base, items: [...base.items, item], ...solo(item.id) };
    }
    case "addTv": {
      const box = tvBox(action.diagonal);
      if (box.width > state.wall.width || box.height > state.wall.height) return state;
      const base = push(state);
      const item: TvItem = findSpot(
        {
          id: newId(),
          type: "tv",
          diagonal: action.diagonal,
          width: box.width,
          height: box.height,
          x: (state.wall.width - box.width) / 2,
          y: yForCenter(state.wall.height < 84 ? state.wall.height / 2 : 48, box.height, state.wall.height),
        },
        state.wall,
        state.items,
      );
      return { ...base, items: [...base.items, item], ...solo(item.id) };
    }
    case "addWindow": {
      const base = push(state);
      const size = fitFace(36, 54, state.wall, 12, 12);
      const item: WindowItem = findSpot(
        {
          id: newId(),
          type: "window",
          panes: "6",
          sill: true,
          width: size.width,
          height: size.height,
          x: (state.wall.width - size.width) / 2,
          y: Math.min(32, Math.max(0, state.wall.height - size.height)),
        },
        state.wall,
        state.items,
      );
      return { ...base, items: [...base.items, item], ...solo(item.id) };
    }
    case "addShelf": {
      const base = push(state);
      const size = fitFace(48, 1.5, state.wall, 8, 1);
      const item: ShelfItem = findSpot(
        {
          id: newId(),
          type: "shelf",
          color: SHELF_COLOR,
          depth: 10,
          width: size.width,
          height: size.height,
          x: (state.wall.width - size.width) / 2,
          y: Math.min(54, Math.max(0, state.wall.height - size.height)),
        },
        state.wall,
        state.items,
      );
      return { ...base, items: [...base.items, item], ...solo(item.id) };
    }
    case "addCabinet": {
      const base = push(state);
      const tv = state.items.find((entry) => entry.type === "tv");
      const width = tv ? Math.max(tv.width, 36) : 60;
      const size = fitFace(width, 24, state.wall, 12, 8);
      const item: CabinetItem = findSpot(
        {
          id: newId(),
          type: "cabinet",
          color: CABINET_COLOR,
          depth: 18,
          width: size.width,
          height: size.height,
          x: tv ? tv.x + tv.width / 2 - size.width / 2 : (state.wall.width - size.width) / 2,
          y: 0,
        },
        state.wall,
        state.items,
      );
      return { ...base, items: [...base.items, item], ...solo(item.id) };
    }
    case "addBlank": {
      const base = push(state);
      const size = fitFace(24, 30, state.wall, 4, 4);
      const item: BlankItem = findSpot(
        {
          id: newId(),
          type: "blank",
          depth: 1,
          width: size.width,
          height: size.height,
          x: (state.wall.width - size.width) / 2,
          y: yForCenter(58, size.height, state.wall.height),
        },
        state.wall,
        state.items,
      );
      return { ...base, items: [...base.items, item], ...solo(item.id) };
    }
    case "patch":
      return mapItems(state, (item, wall) => (item.id === action.id ? clampBox(applyPatch(item, action.patch), wall) : item));
    case "patchPhotos": {
      const ids = new Set(action.ids);
      return mapItems(state, (item, wall) => {
        if (!ids.has(item.id) || item.type !== "photo") return item;
        const patch = { ...action.patch };
        if (patch.framed === true && patch.frame === undefined && item.frame === "none") {
          patch.frame = "black";
          if (patch.mat === undefined) patch.mat = true;
        }
        if (patch.framed === false && patch.mat === undefined) patch.mat = false;
        return clampBox(applyPatch(item, patch), wall);
      });
    }
    case "hangPrints": {
      if (!action.prints.length) return state;
      const base = push(state);
      let items = base.items;
      const added: string[] = [];
      const centerY = base.wall.height < 70 ? base.wall.height / 2 : 58;
      for (const print of action.prints) {
        const fitted = fitPrint(print.width, print.height, base.wall);
        const anchored = clampBox(
          {
            id: newId(),
            type: "photo" as const,
            name: print.name.trim() || "Photo",
            description: print.description.trim(),
            assetId: print.id,
            aspect: print.aspect > 0 ? print.aspect : fitted.width / Math.max(fitted.height, 1),
            lockAspect: print.lockAspect,
            framed: print.framed === false,
            frame: "black" as const,
            mat: print.framed === false,
            locked: false,
            rotation: 0,
            width: fitted.width,
            height: fitted.height,
            x: base.wall.width / 2 - fitted.width / 2,
            y: centerY - fitted.height / 2,
          },
          base.wall,
        );
        const item = findSpot(anchored, base.wall, items);
        items = [...items, item];
        added.push(item.id);
      }
      return {
        ...base,
        items,
        selectedIds: added,
        selectedId: added.length === 1 ? added[0] : null,
        area: null,
      };
    }
    case "move":
      return mapItems(state, (item, wall) => (item.id === action.id ? clampBox({ ...item, x: action.x, y: action.y }, wall) : item));
    case "nudge":
      return mapItems(state, (item, wall) => (item.id === action.id ? clampBox({ ...item, x: item.x + action.dx, y: item.y + action.dy }, wall) : item));
    case "remove": {
      const live = liveSegments(state);
      if (!live.some((segment) => segment.items.some((item) => item.id === action.id))) return state;
      const base = push(state);
      const next = mapItems(base, (item) => (item.id === action.id ? null : item));
      const selectedIds = next.selectedIds.filter((id) => id !== action.id);
      const selectedId = next.selectedId === action.id ? (selectedIds.length === 1 ? selectedIds[0] : null) : next.selectedId;
      return { ...next, selectedId, selectedIds };
    }
    case "removePhotos": {
      const ids = new Set(action.ids);
      const live = liveSegments(state);
      if (!live.some((segment) => segment.items.some((item) => ids.has(item.id)))) return state;
      const base = push(state);
      return { ...mapItems(base, (item) => (ids.has(item.id) ? null : item)), ...solo(null) };
    }
    case "duplicate": {
      const item = state.items.find((entry) => entry.id === action.id);
      if (!item) return state;
      const base = push(state);
      const copy = clampBox({ ...item, id: newId(), x: item.x + 3, y: item.y + 3 }, base.wall);
      return { ...base, items: [...base.items, copy], ...solo(copy.id) };
    }
    case "clear": {
      if (!state.items.length) return state;
      const base = push(state);
      return { ...base, items: [], ...solo(null) };
    }
    case "randomize": {
      const items = arrangeWall(state.items, state.wall, action.options);
      if (!layoutChanged(state.items, items)) return state;
      const base = push(state);
      return { ...base, items };
    }
    default:
      return state;
  }
}

function normalizeItem(item: WallItem): WallItem {
  if (item.type === "photo") {
    return {
      ...item,
      name: item.name || "Photo",
      description: typeof item.description === "string" ? item.description : "",
      aspect: item.aspect > 0 ? item.aspect : item.width / Math.max(item.height, 1),
      lockAspect: item.lockAspect !== false,
      framed: typeof item.framed === "boolean" ? item.framed : (item.frame ?? "black") !== "none",
      locked: item.locked === true,
      rotation: normalizeRotation(item.rotation),
      frame: item.frame ?? "black",
      mat: (typeof item.framed === "boolean" ? item.framed : (item.frame ?? "black") !== "none") && item.mat !== false,
    };
  }
  if (item.type === "window") {
    return { ...item, panes: item.panes ?? "6", sill: item.sill !== false };
  }
  if (item.type === "shelf") {
    return { ...item, depth: clampNumber(item.depth, 4, 30), color: paintColor(item.color, SHELF_COLOR) };
  }
  if (item.type === "cabinet") {
    return { ...item, depth: clampNumber(item.depth, 8, 36), color: paintColor(item.color, CABINET_COLOR) };
  }
  if (item.type === "blank") {
    return { ...item, depth: clampNumber(item.depth, 0.25, 24) };
  }
  return item;
}

function paintColor(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function fitFace(width: number, height: number, wall: Wall, minWidth: number, minHeight: number) {
  const maxW = Math.max(minWidth, wall.width - 4);
  const maxH = Math.max(minHeight, wall.height - 4);
  if (width <= maxW && height <= maxH) return { width, height };
  const fit = Math.min(maxW / width, maxH / height);
  return { width: Math.max(minWidth, width * fit), height: Math.max(minHeight, height * fit) };
}

function clampNumber(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

type ProjectApi = {
  wall: Wall;
  items: WallItem[];
  selectedId: string | null;
  selectedIds: string[];
  area: Box | null;
  selected: WallItem | null;
  view: ViewMode;
  showGaps: boolean;
  unit: Unit;
  canUndo: boolean;
  canRedo: boolean;
  persistWarning: string | null;
  projects: { id: string; name: string; shape: WallShape }[];
  activeProjectId: string;
  projectName: string;
  shape: WallShape;
  segments: Segment[];
  activeSegmentId: string;
  allItems: WallItem[];
  switchProject: (id: string) => void;
  newProject: () => void;
  setShape: (shape: WallShape) => void;
  selectSegment: (id: string) => void;
  setView: (view: ViewMode) => void;
  setShowGaps: (showGaps: boolean) => void;
  setUnit: (unit: Unit) => void;
  setWall: (patch: Partial<Wall>) => void;
  select: (id: string | null) => void;
  selectPhotos: (ids: string[]) => void;
  selectArea: (area: Box | null) => void;
  hangPrint: (print: LibraryPhoto, x: number, y: number) => void;
  hangPrints: (prints: LibraryPhoto[]) => void;
  addTv: (diagonal?: number) => string | null;
  addWindow: () => void;
  addShelf: () => void;
  addCabinet: () => void;
  addBlank: () => void;
  updateItem: (id: string, patch: ItemPatch) => void;
  updatePhotos: (ids: string[], patch: ItemPatch) => void;
  moveItem: (id: string, x: number, y: number) => void;
  resizePhoto: (id: string, size: { width?: number; height?: number }) => void;
  setTvSize: (id: string, diagonal: number) => void;
  commit: () => void;
  discardIfNoChange: () => void;
  removeItem: (id: string) => void;
  removePhotos: (ids: string[]) => void;
  duplicate: (id: string) => void;
  nudge: (id: string, dx: number, dy: number) => void;
  undo: () => void;
  redo: () => void;
  clear: () => void;
  randomize: (options: ArrangeOptions) => void;
};

const ProjectContext = createContext<ProjectApi | null>(null);

function subscribe() {
  return () => {};
}

function clientSnapshot() {
  return true;
}

function serverSnapshot() {
  return false;
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const isClient = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const [state, dispatch] = useReducer(reducer, initialState);
  const [persistWarning, setPersistWarning] = useState<string | null>(null);
  const [booted, setBooted] = useState(false);
  const stateRef = useRef(state);
  const saveReady = useRef(false);
  const loadedCount = useRef(0);

  useLayoutEffect(() => {
    stateRef.current = state;
    if (booted) saveReady.current = true;
  });

  useEffect(() => {
    if (!isClient) return;
    let cancelled = false;
    boot().then(
      (result) => {
        if (cancelled) return;
        loadedCount.current = result.workspace?.projects.reduce((sum, project) => sum + project.walls.reduce((count, wall) => count + wall.items.length, 0), 0) ?? 0;
        if (result.workspace) dispatch({ type: "hydrate", saved: result.workspace });
        if (result.warning) setPersistWarning(result.warning);
        if (result.persist) setBooted(true);
      },
      () => {
        if (cancelled) return;
        setPersistWarning("The wall couldn’t be read from this browser.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [isClient]);

  useEffect(() => {
    if (!booted) return;
    const ids = new Set<string>();
    const collect = (items: WallItem[]) => {
      for (const item of items) {
        if (item.type === "photo") ids.add(item.assetId);
      }
    };
    for (const segment of liveSegments(state)) collect(segment.items);
    for (const doc of state.docs) {
      if (doc.id === state.activeId) continue;
      for (const wall of doc.walls) collect(wall.items);
    }
    for (const snapshot of state.past) {
      for (const segment of snapshot.segments) collect(segment.items);
    }
    for (const snapshot of state.future) {
      for (const segment of snapshot.segments) collect(segment.items);
    }
    noteWallAssets(ids);
  }, [booted, state.activeId, state.activeSegmentId, state.docs, state.future, state.items, state.past, state.segments, state.wall]);

  useEffect(() => {
    if (!saveReady.current) return;
    const projects = listedProjects(state);
    const count = projects.reduce((sum, project) => sum + project.walls.reduce((items, wall) => items + wall.items.length, 0), 0);
    const edited = state.past.some((snap) => snap.segments.some((segment) => segment.items.length > 0)) || state.future.some((snap) => snap.segments.some((segment) => segment.items.length > 0));
    if (count === 0 && loadedCount.current > 0 && !edited) return;
    const timer = window.setTimeout(() => {
      saveProjectRecord({ activeId: state.activeId, projects: listedProjects(state) }).then(
        () => setPersistWarning(null),
        () => setPersistWarning("These walls couldn’t be saved in the browser. They’ll stay until you refresh."),
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [booted, state]);

  const commit = useCallback(() => dispatch({ type: "commit" }), []);
  const discardIfNoChange = useCallback(() => dispatch({ type: "discardIfNoChange" }), []);

  const api = useMemo<ProjectApi>(() => {
    const segments = liveSegments(state);
    const allItems = segments.flatMap((segment) => segment.items);
    const selected = allItems.find((item) => item.id === state.selectedId) ?? null;
    return {
      wall: state.wall,
      items: state.items,
      allItems,
      segments,
      activeSegmentId: state.activeSegmentId,
      shape: state.shape,
      selectedId: state.selectedId,
      selectedIds: state.selectedIds,
      area: state.area,
      selected,
      view: state.view,
      showGaps: state.showGaps,
      unit: state.unit,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      persistWarning,
      projects: listedProjects(state).map(({ id, name, shape }) => ({ id, name, shape })),
      activeProjectId: state.activeId,
      projectName: state.name,
      switchProject: (id) => dispatch({ type: "switchProject", id }),
      newProject: () => dispatch({ type: "newProject" }),
      setShape: (shape) => dispatch({ type: "setShape", shape }),
      selectSegment: (id) => dispatch({ type: "selectSegment", id }),
      setView: (view) => dispatch({ type: "setView", view }),
      setShowGaps: (showGaps) => dispatch({ type: "setShowGaps", showGaps }),
      setUnit: (unit) => dispatch({ type: "setUnit", unit }),
      setWall: (patch) => dispatch({ type: "setWall", patch }),
      select: (id) => dispatch({ type: "select", id }),
      selectPhotos: (ids) => dispatch({ type: "selectPhotos", ids }),
      selectArea: (area) => dispatch({ type: "selectArea", area }),
      hangPrint: (print, x, y) => dispatch({ type: "hangPrint", print, x, y }),
      hangPrints: (prints) => dispatch({ type: "hangPrints", prints }),
      addTv: (diagonal) => {
        const size = diagonal ?? defaultTvSize(stateRef.current.wall);
        if (!size) return "This wall is too small for a TV. Widen it, or pick a smaller set after enlarging the wall.";
        const box = tvBox(size);
        const wall = stateRef.current.wall;
        if (box.width > wall.width || box.height > wall.height) {
          return `A ${size}" TV needs about ${Math.ceil(box.width)}" × ${Math.ceil(box.height)}" of wall.`;
        }
        dispatch({ type: "addTv", diagonal: size });
        return null;
      },
      addWindow: () => dispatch({ type: "addWindow" }),
      addShelf: () => dispatch({ type: "addShelf" }),
      addCabinet: () => dispatch({ type: "addCabinet" }),
      addBlank: () => dispatch({ type: "addBlank" }),
      updateItem: (id, patch) => dispatch({ type: "patch", id, patch }),
      updatePhotos: (ids, patch) => dispatch({ type: "patchPhotos", ids, patch }),
      moveItem: (id, x, y) => dispatch({ type: "move", id, x, y }),
      resizePhoto: (id, size) => {
        const item = stateRef.current.items.find((entry) => entry.id === id);
        const wall = stateRef.current.wall;
        if (!item || item.type !== "photo") return;
        let width = Math.max(2, size.width ?? item.width);
        let height = Math.max(2, size.height ?? item.height);
        if (width > wall.width) width = wall.width;
        if (height > wall.height) height = wall.height;
        const next = resizeAroundCenter(item, width, height, wall);
        dispatch({ type: "patch", id, patch: { x: next.x, y: next.y, width: next.width, height: next.height } });
      },
      setTvSize: (id, diagonal) => {
        const item = stateRef.current.items.find((entry) => entry.id === id);
        const wall = stateRef.current.wall;
        if (!item || item.type !== "tv") return;
        const box = tvBox(diagonal);
        if (box.width > wall.width || box.height > wall.height) return;
        const next = resizeAroundCenter(item, box.width, box.height, wall);
        dispatch({
          type: "patch",
          id,
          patch: { diagonal, x: next.x, y: next.y, width: next.width, height: next.height },
        });
      },
      commit,
      discardIfNoChange,
      removeItem: (id) => dispatch({ type: "remove", id }),
      removePhotos: (ids) => dispatch({ type: "removePhotos", ids }),
      duplicate: (id) => dispatch({ type: "duplicate", id }),
      nudge: (id, dx, dy) => dispatch({ type: "nudge", id, dx, dy }),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      clear: () => dispatch({ type: "clear" }),
      randomize: (options) => dispatch({ type: "randomize", options }),
    };
  }, [commit, discardIfNoChange, persistWarning, state]);

  return <ProjectContext.Provider value={api}>{children}</ProjectContext.Provider>;
}

export function useProject() {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject must be used within ProjectProvider");
  return value;
}
