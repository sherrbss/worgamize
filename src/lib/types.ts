export type Unit = "in" | "cm";
export type ViewMode = "2d" | "3d";
export type WallShape = "single" | "l-left" | "l-right" | "u";
export type WallRole = "left" | "back" | "right";
export type FrameStyle = "none" | "black" | "oak" | "white";
export type PaneLayout = "1" | "2" | "4" | "6";

export type Wall = {
  width: number;
  height: number;
  color: string;
};

export type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ItemBase = Box & {
  id: string;
};

export type PhotoItem = ItemBase & {
  type: "photo";
  name: string;
  description: string;
  assetId: string;
  aspect: number;
  lockAspect: boolean;
  frame: FrameStyle;
  framed: boolean;
  mat: boolean;
  locked: boolean;
  rotation: number;
};

export type LibraryPhoto = {
  id: string;
  name: string;
  description: string;
  aspect: number;
  lockAspect: boolean;
  framed: boolean;
  width: number;
  height: number;
  createdAt: number;
};

export type TvItem = ItemBase & {
  type: "tv";
  diagonal: number;
};

export type WindowItem = ItemBase & {
  type: "window";
  panes: PaneLayout;
  sill: boolean;
};

export type ShelfItem = ItemBase & {
  type: "shelf";
  depth: number;
  color: string;
};

export type CabinetItem = ItemBase & {
  type: "cabinet";
  depth: number;
  color: string;
};

export type BlankItem = ItemBase & {
  type: "blank";
  depth: number;
};

export type WallItem = PhotoItem | TvItem | WindowItem | ShelfItem | CabinetItem | BlankItem;

export type Guide = {
  axis: "x" | "y";
  at: number;
};

export type Gap = {
  id: string;
  orientation: "h" | "v";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distance: number;
  touches: string[];
};

export const WALL_COLORS = [
  { name: "Plaster", value: "#f3efe7" },
  { name: "White", value: "#f7f6f3" },
  { name: "Fog", value: "#e3e0d8" },
  { name: "Sage", value: "#c9d2c4" },
  { name: "Clay", value: "#d7b5a0" },
  { name: "Dusk", value: "#b7c3c9" },
  { name: "Ink", value: "#2c3338" },
] as const;

export const TV_SIZES = [32, 43, 50, 55, 65, 75, 83, 85, 98] as const;

export const SHELF_COLOR = "#c4a574";
export const CABINET_COLOR = "#f4f0e8";

export const PIECE_COLORS = [
  { name: "Oak", value: "#c4a574" },
  { name: "Walnut", value: "#6b4632" },
  { name: "White", value: "#f4f0e8" },
  { name: "Ink", value: "#2c3338" },
  { name: "Sage", value: "#c9d2c4" },
] as const;

export const DEFAULT_WALL: Wall = {
  width: 144,
  height: 96,
  color: "#f3efe7",
};
