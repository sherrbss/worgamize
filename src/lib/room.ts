import type { Wall, WallRole, WallShape } from "./types";

export const SHAPE_ROLES: Record<WallShape, WallRole[]> = {
  single: ["back"],
  "l-left": ["left", "back"],
  "l-right": ["back", "right"],
  u: ["left", "back", "right"],
};

export const PLAN_GAP = 32;

export function segmentName(role: WallRole, shape: WallShape) {
  if (shape === "single") return "Wall";
  if (role === "left") return "Left";
  if (role === "right") return "Right";
  return "Back";
}

export function shapeLabel(shape: WallShape) {
  if (shape === "l-left") return "L, corner on the left";
  if (shape === "l-right") return "L, corner on the right";
  if (shape === "u") return "U shape";
  return "Single wall";
}

export function planOf(segments: { wall: Wall }[]) {
  let cursor = 0;
  const panels = segments.map((segment) => {
    const panel = { x: cursor };
    cursor += segment.wall.width + PLAN_GAP;
    return panel;
  });
  const width = Math.max(1, cursor - (segments.length ? PLAN_GAP : 0));
  const height = Math.max(1, ...segments.map((segment) => segment.wall.height));
  return { panels, width, height };
}

export function roomFrame(segments: { role: WallRole; wall: Wall }[]) {
  const back = segments.find((segment) => segment.role === "back") ?? segments[0];
  const left = segments.find((segment) => segment.role === "left");
  const right = segments.find((segment) => segment.role === "right");
  const depth = Math.max(left?.wall.width ?? 0, right?.wall.width ?? 0);
  const height = Math.max(1, ...segments.map((segment) => segment.wall.height));
  return { back, left, right, depth, width: back?.wall.width ?? 1, height };
}

export function wallPose(role: WallRole, frame: ReturnType<typeof roomFrame>) {
  if (role === "left") {
    const depth = frame.left?.wall.width ?? 0;
    return { position: [0, 0, depth] as [number, number, number], rotation: [0, Math.PI / 2, 0] as [number, number, number] };
  }
  if (role === "right") {
    return { position: [frame.width, 0, 0] as [number, number, number], rotation: [0, -Math.PI / 2, 0] as [number, number, number] };
  }
  return { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] };
}
