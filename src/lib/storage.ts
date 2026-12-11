import { DEFAULT_WALL, type FrameStyle, type Unit, type ViewMode, type Wall, type WallItem } from "./types";

export const LEGACY_PROJECT_KEY = "worgamize.wall.v1";

export type SavedProject = {
  wall: Wall;
  items: WallItem[];
  unit: Unit;
  showGaps: boolean;
  view: ViewMode;
};

export type SavedWall = SavedProject & {
  id: string;
  name: string;
};

export type SavedWorkspace = {
  activeId: string;
  walls: SavedWall[];
};

export type LegacyPhoto = Omit<WallItem & { type: "photo" }, "assetId"> & { src: string };

export type LegacyProject = Omit<SavedProject, "items"> & { items: Array<Exclude<WallItem, { type: "photo" }> | LegacyPhoto> };

export function readLegacyProject(): LegacyProject | null {
  try {
    const raw = localStorage.getItem(LEGACY_PROJECT_KEY);
    if (!raw) return null;
    return parseLegacyProject(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function parseWorkspace(value: unknown): SavedWorkspace | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { activeId?: unknown; walls?: unknown };
  if (Array.isArray(record.walls)) {
    const walls = record.walls.map(parseSavedWall).filter((wall): wall is SavedWall => wall != null);
    if (!walls.length) return null;
    const activeId = typeof record.activeId === "string" && walls.some((wall) => wall.id === record.activeId) ? record.activeId : walls[0].id;
    return { activeId, walls };
  }
  const single = parseProject(value);
  if (!single) return null;
  return { activeId: "wall", walls: [{ ...single, id: "wall", name: "The wall" }] };
}

export function parseProject(value: unknown): SavedProject | null {
  if (!value || typeof value !== "object") return null;
  const parsed = value as Partial<SavedProject>;
  if (!parsed.wall || !Array.isArray(parsed.items)) return null;
  return {
    wall: parseWall(parsed.wall),
    items: parsed.items.filter(isItem),
    unit: parsed.unit === "cm" ? "cm" : "in",
    showGaps: parsed.showGaps !== false,
    view: parsed.view === "3d" ? "3d" : "2d",
  };
}

export function dropLegacyProject() {
  localStorage.removeItem(LEGACY_PROJECT_KEY);
}

function parseLegacyProject(value: unknown): LegacyProject | null {
  if (!value || typeof value !== "object") return null;
  const parsed = value as Partial<LegacyProject>;
  if (!parsed.wall || !Array.isArray(parsed.items)) return null;
  return {
    wall: parseWall(parsed.wall),
    items: parsed.items.filter(isLegacyItem),
    unit: parsed.unit === "cm" ? "cm" : "in",
    showGaps: parsed.showGaps !== false,
    view: parsed.view === "3d" ? "3d" : "2d",
  };
}

function parseSavedWall(value: unknown): SavedWall | null {
  const project = parseProject(value);
  if (!project || !value || typeof value !== "object") return null;
  const raw = value as { id?: unknown; name?: unknown };
  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id : "wall";
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 48) : "The wall";
  return { ...project, id, name };
}

function parseWall(value: Partial<Wall> | undefined): Wall {
  return {
    width: numberIn(value?.width, 24, 480, DEFAULT_WALL.width),
    height: numberIn(value?.height, 24, 480, DEFAULT_WALL.height),
    color: typeof value?.color === "string" ? value.color : DEFAULT_WALL.color,
  };
}

function isItem(value: unknown): value is WallItem {
  if (!isBox(value)) return false;
  if (value.type === "photo") return typeof value.assetId === "string" && value.assetId.length > 0 && typeof value.aspect === "number";
  if (value.type === "tv") return typeof value.diagonal === "number";
  if (value.type === "window") return value.panes === "1" || value.panes === "2" || value.panes === "4" || value.panes === "6";
  if (value.type === "shelf" || value.type === "cabinet") return positive(value.depth) && typeof value.color === "string";
  if (value.type === "blank") return positive(value.depth);
  return false;
}

function isLegacyItem(value: unknown): value is LegacyProject["items"][number] {
  if (!isBox(value)) return false;
  if (value.type === "photo") {
    return typeof value.src === "string" && value.src.startsWith("data:image/") && typeof value.aspect === "number";
  }
  if (value.type === "tv") return typeof value.diagonal === "number";
  if (value.type === "window") return value.panes === "1" || value.panes === "2" || value.panes === "4" || value.panes === "6";
  return false;
}

function isBox(value: unknown): value is Boxed {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Boxed>;
  if (typeof item.id !== "string" || typeof item.type !== "string") return false;
  return [item.x, item.y, item.width, item.height].every((n) => typeof n === "number" && Number.isFinite(n));
}

type Boxed = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  assetId?: unknown;
  aspect?: unknown;
  src?: unknown;
  depth?: unknown;
  color?: unknown;
  diagonal?: unknown;
  panes?: unknown;
};

function positive(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function numberIn(value: unknown, min: number, max: number, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function frameOrDefault(value: unknown): FrameStyle {
  return value === "none" || value === "oak" || value === "white" || value === "black" ? value : "black";
}
