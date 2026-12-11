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
import {
  clampBox,
  defaultTvSize,
  findSpot,
  fitPrint,
  newId,
  resizeAroundCenter,
  tvBox,
  yForCenter,
} from "./geometry";
import { noteWallAssets } from "./assets";
import { boot } from "./boot";
import { saveProjectRecord } from "./prints-db";
import type { SavedWall, SavedWorkspace } from "./storage";
import {
  CABINET_COLOR,
  DEFAULT_WALL,
  SHELF_COLOR,
  type BlankItem,
  type CabinetItem,
  type LibraryPhoto,
  type PhotoItem,
  type ShelfItem,
  type TvItem,
  type Unit,
  type ViewMode,
  type Wall,
  type WallItem,
  type WindowItem,
} from "./types";

type Snapshot = { wall: Wall; items: WallItem[] };

type State = {
  wall: Wall;
  items: WallItem[];
  selectedId: string | null;
  view: ViewMode;
  showGaps: boolean;
  unit: Unit;
  past: Snapshot[];
  future: Snapshot[];
  activeId: string;
  name: string;
  docs: SavedWall[];
};

type ItemPatch = Partial<Omit<PhotoItem, "id" | "type">> &
  Partial<Omit<TvItem, "id" | "type">> &
  Partial<Omit<WindowItem, "id" | "type">> &
  Partial<Omit<ShelfItem, "id" | "type">> &
  Partial<Omit<CabinetItem, "id" | "type">> &
  Partial<Omit<BlankItem, "id" | "type">>;

type Action =
  | { type: "hydrate"; saved: SavedWorkspace }
  | { type: "switchWall"; id: string }
  | { type: "newWall" }
  | { type: "commit" }
  | { type: "discardIfNoChange" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "setView"; view: ViewMode }
  | { type: "setShowGaps"; showGaps: boolean }
  | { type: "setUnit"; unit: Unit }
  | { type: "setWall"; patch: Partial<Wall> }
  | { type: "select"; id: string | null }
  | { type: "hangPrint"; print: LibraryPhoto; x: number; y: number }
  | { type: "addTv"; diagonal: number }
  | { type: "addWindow" }
  | { type: "addShelf" }
  | { type: "addCabinet" }
  | { type: "addBlank" }
  | { type: "patch"; id: string; patch: ItemPatch }
  | { type: "move"; id: string; x: number; y: number }
  | { type: "nudge"; id: string; dx: number; dy: number }
  | { type: "remove"; id: string }
  | { type: "duplicate"; id: string }
  | { type: "clear" };

const initialState: State = {
  wall: DEFAULT_WALL,
  items: [],
  selectedId: null,
  view: "2d",
  showGaps: true,
  unit: "in",
  past: [],
  future: [],
  activeId: "wall",
  name: "The wall",
  docs: [],
};

function currentWall(state: State): SavedWall {
  return {
    id: state.activeId,
    name: state.name,
    wall: state.wall,
    items: state.items,
    unit: state.unit,
    showGaps: state.showGaps,
    view: state.view,
  };
}

function listedWalls(state: State): SavedWall[] {
  const current = currentWall(state);
  if (!state.docs.length) return [current];
  const known = state.docs.some((doc) => doc.id === state.activeId);
  const next = state.docs.map((doc) => (doc.id === state.activeId ? current : doc));
  return known ? next : [...next, current];
}

function nextWallName(docs: SavedWall[]) {
  const names = new Set(docs.map((doc) => doc.name));
  if (!names.has("The wall")) return "The wall";
  let count = 2;
  while (names.has(`Wall ${count}`)) count += 1;
  return `Wall ${count}`;
}

function openWall(state: State, doc: SavedWall): State {
  return {
    ...state,
    activeId: doc.id,
    name: doc.name,
    wall: doc.wall,
    items: doc.items.map((item) => clampBox(normalizeItem(item), doc.wall)),
    unit: doc.unit,
    showGaps: doc.showGaps,
    view: doc.view,
    selectedId: null,
    past: [],
    future: [],
  };
}

function take(state: State): Snapshot {
  return {
    wall: { ...state.wall },
    items: state.items.map((item) => ({ ...item })),
  };
}

function push(state: State): State {
  return { ...state, past: [...state.past, take(state)].slice(-80), future: [] };
}

function same(snapshot: Snapshot, state: State) {
  if (
    snapshot.wall.width !== state.wall.width ||
    snapshot.wall.height !== state.wall.height ||
    snapshot.wall.color !== state.wall.color ||
    snapshot.items.length !== state.items.length
  ) {
    return false;
  }
  const current = new Map(state.items.map((item) => [item.id, item]));
  return snapshot.items.every((item) => {
    const next = current.get(item.id);
    return next ? itemFieldsEqual(item, next) : false;
  });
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
      a.lockAspect === b.lockAspect &&
      a.aspect === b.aspect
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
  const selectedStillThere = snapshot.items.some((item) => item.id === state.selectedId);
  return {
    ...state,
    wall: snapshot.wall,
    items: snapshot.items,
    selectedId: selectedStillThere ? state.selectedId : null,
  };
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
      const active = action.saved.walls.find((wall) => wall.id === action.saved.activeId) ?? action.saved.walls[0];
      return { ...openWall(initialState, active), docs: action.saved.walls };
    }
    case "switchWall": {
      if (action.id === state.activeId) return state;
      const docs = listedWalls(state);
      const target = docs.find((doc) => doc.id === action.id);
      if (!target) return state;
      return { ...openWall(state, target), docs };
    }
    case "newWall": {
      const docs = listedWalls(state);
      const fresh: SavedWall = {
        id: newId(),
        name: nextWallName(docs),
        wall: { ...DEFAULT_WALL },
        items: [],
        unit: state.unit,
        showGaps: state.showGaps,
        view: state.view,
      };
      return { ...openWall(state, fresh), docs: [...docs, fresh] };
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
      return { ...state, wall, items: state.items.map((item) => clampBox(item, wall)) };
    }
    case "select": {
      if (!action.id) return { ...state, selectedId: null };
      const item = state.items.find((entry) => entry.id === action.id);
      if (!item) return state;
      return {
        ...state,
        selectedId: action.id,
        items: [...state.items.filter((entry) => entry.id !== action.id), item],
      };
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
          width: fitted.width,
          height: fitted.height,
          x: action.x - fitted.width / 2,
          y: action.y - fitted.height / 2,
        },
        state.wall,
      );
      const item = findSpot(anchored, state.wall, state.items);
      return { ...base, items: [...base.items, item], selectedId: item.id };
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
      return { ...base, items: [...base.items, item], selectedId: item.id };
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
      return { ...base, items: [...base.items, item], selectedId: item.id };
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
      return { ...base, items: [...base.items, item], selectedId: item.id };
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
      return { ...base, items: [...base.items, item], selectedId: item.id };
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
      return { ...base, items: [...base.items, item], selectedId: item.id };
    }
    case "patch":
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id ? clampBox(applyPatch(item, action.patch), state.wall) : item,
        ),
      };
    case "move":
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id ? clampBox({ ...item, x: action.x, y: action.y }, state.wall) : item,
        ),
      };
    case "nudge":
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id ? clampBox({ ...item, x: item.x + action.dx, y: item.y + action.dy }, state.wall) : item,
        ),
      };
    case "remove": {
      const base = push(state);
      return {
        ...base,
        items: base.items.filter((item) => item.id !== action.id),
        selectedId: base.selectedId === action.id ? null : base.selectedId,
      };
    }
    case "duplicate": {
      const item = state.items.find((entry) => entry.id === action.id);
      if (!item) return state;
      const base = push(state);
      const copy = clampBox({ ...item, id: newId(), x: item.x + 3, y: item.y + 3 }, base.wall);
      return { ...base, items: [...base.items, copy], selectedId: copy.id };
    }
    case "clear": {
      if (!state.items.length) return state;
      const base = push(state);
      return { ...base, items: [], selectedId: null };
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
  selected: WallItem | null;
  view: ViewMode;
  showGaps: boolean;
  unit: Unit;
  canUndo: boolean;
  canRedo: boolean;
  persistWarning: string | null;
  walls: { id: string; name: string }[];
  activeWallId: string;
  wallName: string;
  switchWall: (id: string) => void;
  newWall: () => void;
  setView: (view: ViewMode) => void;
  setShowGaps: (showGaps: boolean) => void;
  setUnit: (unit: Unit) => void;
  setWall: (patch: Partial<Wall>) => void;
  select: (id: string | null) => void;
  hangPrint: (print: LibraryPhoto, x: number, y: number) => void;
  addTv: (diagonal?: number) => string | null;
  addWindow: () => void;
  addShelf: () => void;
  addCabinet: () => void;
  addBlank: () => void;
  updateItem: (id: string, patch: ItemPatch) => void;
  moveItem: (id: string, x: number, y: number) => void;
  resizePhoto: (id: string, size: { width?: number; height?: number }) => void;
  setTvSize: (id: string, diagonal: number) => void;
  commit: () => void;
  discardIfNoChange: () => void;
  removeItem: (id: string) => void;
  duplicate: (id: string) => void;
  nudge: (id: string, dx: number, dy: number) => void;
  undo: () => void;
  redo: () => void;
  clear: () => void;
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

  useLayoutEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    if (!isClient) return;
    let cancelled = false;
    boot().then(
      (result) => {
        if (cancelled) return;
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
    collect(state.items);
    for (const doc of state.docs) {
      if (doc.id !== state.activeId) collect(doc.items);
    }
    for (const snapshot of state.past) collect(snapshot.items);
    for (const snapshot of state.future) collect(snapshot.items);
    noteWallAssets(ids);
  }, [booted, state.activeId, state.docs, state.future, state.items, state.past]);

  useEffect(() => {
    if (!booted) return;
    const timer = window.setTimeout(() => {
      saveProjectRecord({ activeId: state.activeId, walls: listedWalls(state) }).then(
        () => setPersistWarning(null),
        () => setPersistWarning("These walls couldn’t be saved in the browser. They’ll stay until you refresh."),
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [booted, state]);

  const commit = useCallback(() => dispatch({ type: "commit" }), []);
  const discardIfNoChange = useCallback(() => dispatch({ type: "discardIfNoChange" }), []);

  const api = useMemo<ProjectApi>(() => {
    const selected = state.items.find((item) => item.id === state.selectedId) ?? null;
    return {
      wall: state.wall,
      items: state.items,
      selectedId: state.selectedId,
      selected,
      view: state.view,
      showGaps: state.showGaps,
      unit: state.unit,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      persistWarning,
      walls: listedWalls(state).map(({ id, name }) => ({ id, name })),
      activeWallId: state.activeId,
      wallName: state.name,
      switchWall: (id) => dispatch({ type: "switchWall", id }),
      newWall: () => dispatch({ type: "newWall" }),
      setView: (view) => dispatch({ type: "setView", view }),
      setShowGaps: (showGaps) => dispatch({ type: "setShowGaps", showGaps }),
      setUnit: (unit) => dispatch({ type: "setUnit", unit }),
      setWall: (patch) => dispatch({ type: "setWall", patch }),
      select: (id) => dispatch({ type: "select", id }),
      hangPrint: (print, x, y) => dispatch({ type: "hangPrint", print, x, y }),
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
      duplicate: (id) => dispatch({ type: "duplicate", id }),
      nudge: (id, dx, dy) => dispatch({ type: "nudge", id, dx, dy }),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      clear: () => dispatch({ type: "clear" }),
    };
  }, [commit, discardIfNoChange, persistWarning, state]);

  return <ProjectContext.Provider value={api}>{children}</ProjectContext.Provider>;
}

export function useProject() {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject must be used within ProjectProvider");
  return value;
}
