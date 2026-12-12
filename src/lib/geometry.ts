import type { Box, FrameStyle, Gap, Guide, PhotoItem, Unit, Wall, WallItem } from "./types";
import { TV_SIZES } from "./types";

export function clamp(n: number, min: number, max: number) {
  if (max < min) return min;
  return Math.min(max, Math.max(min, n));
}

export function normalizeRotation(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const turns = ((value % 360) + 360) % 360;
  const rounded = Math.round(turns);
  return rounded === 360 ? 0 : rounded;
}

export function photoRotation(item: { rotation?: number | null }) {
  return normalizeRotation(item.rotation);
}

export function occupiedBox(item: Box & { rotation?: number | null }): Box {
  const rotation = photoRotation(item);
  if (!rotation || rotation === 180) return { x: item.x, y: item.y, width: item.width, height: item.height };
  if (rotation === 90 || rotation === 270) {
    const width = item.height;
    const height = item.width;
    const centerX = item.x + item.width / 2;
    const centerY = item.y + item.height / 2;
    return { x: centerX - width / 2, y: centerY - height / 2, width, height };
  }
  const rad = (rotation * Math.PI) / 180;
  const cosine = Math.abs(Math.cos(rad));
  const sine = Math.abs(Math.sin(rad));
  const width = item.width * cosine + item.height * sine;
  const height = item.width * sine + item.height * cosine;
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}

export function clampBox<T extends Box>(box: T, wall: Wall): T {
  const width = clamp(box.width, 1, wall.width);
  const height = clamp(box.height, 1, wall.height);
  const next = { ...box, width, height };
  const footprint = occupiedBox(next);
  const roomX = wall.width - footprint.width;
  const roomY = wall.height - footprint.height;
  const footX = roomX >= 0 ? clamp(footprint.x, 0, roomX) : roomX / 2;
  const footY = roomY >= 0 ? clamp(footprint.y, 0, roomY) : roomY / 2;
  return { ...next, x: next.x + (footX - footprint.x), y: next.y + (footY - footprint.y) };
}

export function yForCenter(centerFromFloor: number, height: number, wallHeight: number) {
  return clamp(centerFromFloor - height / 2, 0, Math.max(0, wallHeight - height));
}

export function tvBox(diagonal: number) {
  const hyp = Math.hypot(16, 9);
  const screenW = (diagonal * 16) / hyp;
  const screenH = (diagonal * 9) / hyp;
  const bezel = diagonal >= 75 ? 0.5 : 0.42;
  return {
    width: screenW + bezel * 2,
    height: screenH + bezel * 2,
    screenW,
    screenH,
    bezel,
  };
}

export function defaultTvSize(wall: Wall) {
  const fits = (size: number) => {
    const box = tvBox(size);
    return box.width <= wall.width && box.height <= wall.height;
  };
  if (fits(65)) return 65;
  const sizes = [...TV_SIZES].reverse();
  return sizes.find(fits) ?? null;
}

export function defaultPrintSize(aspect: number) {
  const safe = aspect > 0 ? aspect : 1;
  const longEdge = 20;
  if (safe >= 1) return { width: longEdge, height: longEdge / safe };
  return { width: longEdge * safe, height: longEdge };
}

export function fitPrint(width: number, height: number, wall: Wall) {
  let nextWidth = Math.max(1, width);
  let nextHeight = Math.max(1, height);
  if (nextWidth > wall.width || nextHeight > wall.height) {
    const scale = Math.min(wall.width / nextWidth, wall.height / nextHeight);
    nextWidth *= scale;
    nextHeight *= scale;
  }
  return { width: nextWidth, height: nextHeight };
}

export function photoIsFramed(item: { framed?: boolean; frame: FrameStyle }) {
  return item.framed !== false && item.frame !== "none";
}

export function frameInsets(width: number, height: number, framed: boolean, mat: boolean) {
  const short = Math.min(width, height);
  const frame = framed ? clamp(short * 0.045, 0.35, 1.35) : 0;
  const matting = framed && mat ? clamp(short * 0.075, 0.45, 2.2) : 0;
  return { frame, mat: matting };
}

export function toDisplay(inches: number, unit: Unit) {
  const value = unit === "cm" ? inches * 2.54 : inches;
  const places = unit === "cm" ? 1 : 2;
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function fromDisplay(value: number, unit: Unit) {
  return unit === "cm" ? value / 2.54 : value;
}

export function formatInches(value: number) {
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  const eighths = Math.round(abs * 8);
  const nearest = eighths / 8;
  if (Math.abs(abs - nearest) > 0.03) {
    const rounded = Math.round(abs * 100) / 100;
    return `${sign}${trimNumber(rounded)}"`;
  }
  const whole = Math.floor(eighths / 8);
  const rem = eighths % 8;
  const frac = ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"][rem];
  if (!frac) return `${sign}${whole}"`;
  if (!whole) return `${sign}${frac}"`;
  return `${sign}${whole} ${frac}"`;
}

export function formatLength(inches: number, unit: Unit) {
  if (unit === "cm") {
    const cm = Math.round(inches * 25.4) / 10;
    return `${trimNumber(cm)} cm`;
  }
  return formatInches(inches);
}

export function formatPair(width: number, height: number, unit: Unit) {
  if (unit === "cm") {
    return `${trimNumber(toDisplay(width, "cm"))} × ${trimNumber(toDisplay(height, "cm"))} cm`;
  }
  return `${trimNumber(toDisplay(width, "in"))} × ${trimNumber(toDisplay(height, "in"))} in`;
}

export function formatFeet(inches: number) {
  const sign = inches < 0 ? "−" : "";
  const total = Math.abs(inches);
  const feet = Math.floor(total / 12);
  const rest = Math.round((total - feet * 12) * 10) / 10;
  if (feet <= 0) return `${sign}${trimNumber(rest)} in`;
  if (rest === 0) return `${sign}${feet} ft`;
  return `${sign}${feet} ft ${trimNumber(rest)} in`;
}

function trimNumber(value: number) {
  return String(Math.round(value * 100) / 100);
}

export function quantize(inches: number, unit: Unit) {
  if (unit === "cm") {
    const mm = Math.round(inches * 25.4);
    return mm / 25.4;
  }
  return Math.round(inches * 8) / 8;
}

export function nudgeStep(unit: Unit, coarse: boolean) {
  if (unit === "cm") return (coarse ? 5 : 1) / 2.54;
  return coarse ? 2 : 0.5;
}

export function snapThreshold(pxPerInch: number) {
  return clamp(8 / Math.max(pxPerInch, 0.01), 0.2, 1.15);
}

export function snapPosition(
  item: Box & { rotation?: number | null },
  others: Array<Box & { rotation?: number | null }>,
  wall: Wall,
  threshold: number,
): { x: number; y: number; guides: Guide[]; snappedX: boolean; snappedY: boolean } {
  const self = occupiedBox(item);
  const peers = others.map((other) => occupiedBox(other));
  const xTargets: { value: number; guide: number }[] = [
    { value: 0, guide: 0 },
    { value: (wall.width - self.width) / 2, guide: wall.width / 2 },
    { value: wall.width - self.width, guide: wall.width },
  ];
  const yTargets: { value: number; guide: number }[] = [
    { value: 0, guide: 0 },
    { value: (wall.height - self.height) / 2, guide: wall.height / 2 },
    { value: wall.height - self.height, guide: wall.height },
  ];

  for (const line of [48, 58]) {
    const y = line - self.height / 2;
    if (y >= -0.01 && y <= wall.height - self.height + 0.01) {
      yTargets.push({ value: y, guide: line });
    }
  }

  for (const other of peers) {
    xTargets.push(
      { value: other.x, guide: other.x },
      { value: other.x + other.width - item.width, guide: other.x + other.width },
      { value: other.x + other.width / 2 - item.width / 2, guide: other.x + other.width / 2 },
      { value: other.x + other.width, guide: other.x + other.width },
      { value: other.x - self.width, guide: other.x },
    );
    yTargets.push(
      { value: other.y, guide: other.y },
      { value: other.y + other.height - self.height, guide: other.y + other.height },
      { value: other.y + other.height / 2 - self.height / 2, guide: other.y + other.height / 2 },
      { value: other.y + other.height, guide: other.y + other.height },
      { value: other.y - self.height, guide: other.y },
    );
  }

  const sx = pickTarget(self.x, xTargets, threshold);
  const sy = pickTarget(self.y, yTargets, threshold);
  let x = sx.value;
  let y = sy.value;
  let guideX = sx.guide;
  let guideY = sy.guide;
  const maxX = Math.max(0, wall.width - self.width);
  const maxY = Math.max(0, wall.height - self.height);
  if (x < 0 || x > maxX) {
    x = clamp(x, 0, maxX);
    guideX = null;
  }
  if (y < 0 || y > maxY) {
    y = clamp(y, 0, maxY);
    guideY = null;
  }

  const guides: Guide[] = [];
  if (guideX != null) guides.push({ axis: "x", at: guideX });
  if (guideY != null) guides.push({ axis: "y", at: guideY });
  const origin = footprintOrigin(item, x, y);
  return { x: origin.x, y: origin.y, guides, snappedX: guideX != null, snappedY: guideY != null };
}

function pickTarget(
  value: number,
  targets: { value: number; guide: number }[],
  threshold: number,
) {
  let bestDelta = threshold;
  let best: { value: number; guide: number } | null = null;
  for (const target of targets) {
    const delta = Math.abs(value - target.value);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = target;
    }
  }
  if (!best) return { value, guide: null as number | null };
  return { value: best.value, guide: best.guide };
}

function footprintOrigin(item: Box & { rotation?: number | null }, x: number, y: number) {
  const self = occupiedBox(item);
  return { x: item.x + (x - self.x), y: item.y + (y - self.y) };
}

export function settlePosition(
  item: Box,
  others: Box[],
  wall: Wall,
  unit: Unit,
  pxPerInch: number,
  free: boolean,
) {
  if (free) {
    return {
      ...clampBox(item, wall),
      guides: [] as Guide[],
    };
  }
  const snapped = snapPosition(item, others, wall, snapThreshold(pxPerInch));
  const x = snapped.snappedX ? snapped.x : quantize(snapped.x, unit);
  const y = snapped.snappedY ? snapped.y : quantize(snapped.y, unit);
  const settled = clampBox({ ...item, x, y }, wall);
  return { ...settled, guides: snapped.guides };
}

function footprintItem(item: WallItem): WallItem {
  const box = occupiedBox(item);
  if (box.x === item.x && box.y === item.y && box.width === item.width && box.height === item.height) return item;
  return { ...item, x: box.x, y: box.y, width: box.width, height: box.height };
}

function rangesOverlap(a0: number, a1: number, b0: number, b1: number) {
  return Math.min(a1, b1) - Math.max(a0, b0);
}

export function computeGaps(source: WallItem[], wall: Wall): Gap[] {
  const items = source.map(footprintItem);
  const gaps: Gap[] = [];

  for (const item of items) {
    let right: WallItem | null = null;
    let rightDist = Infinity;
    let leftBlocked = false;
    let above: WallItem | null = null;
    let aboveDist = Infinity;
    let belowBlocked = false;

    for (const other of items) {
      if (other.id === item.id) continue;
      const vertical = rangesOverlap(item.y, item.y + item.height, other.y, other.y + other.height);
      const verticalNeed = Math.min(1, item.height * 0.2, other.height * 0.2);
      if (vertical >= verticalNeed) {
        const dist = other.x - (item.x + item.width);
        if (dist >= -0.05 && dist < rightDist) {
          right = other;
          rightDist = dist;
        }
        if (other.x + other.width <= item.x + 0.05) leftBlocked = true;
      }

      const horizontal = rangesOverlap(item.x, item.x + item.width, other.x, other.x + other.width);
      const horizontalNeed = Math.min(1, item.width * 0.2, other.width * 0.2);
      if (horizontal >= horizontalNeed) {
        const dist = other.y - (item.y + item.height);
        if (dist >= -0.05 && dist < aboveDist) {
          above = other;
          aboveDist = dist;
        }
        if (other.y + other.height <= item.y + 0.05) belowBlocked = true;
      }
    }

    if (right && rightDist >= 0.2) {
      const top = Math.min(item.y + item.height, right.y + right.height);
      const bottom = Math.max(item.y, right.y);
      const y = (top + bottom) / 2;
      gaps.push({
        id: `h-${item.id}-${right.id}`,
        orientation: "h",
        x1: item.x + item.width,
        x2: right.x,
        y1: y,
        y2: y,
        distance: right.x - (item.x + item.width),
        touches: [item.id, right.id],
      });
    }

    if (!leftBlocked && item.x >= 0.2) {
      gaps.push({
        id: `edge-l-${item.id}`,
        orientation: "h",
        x1: 0,
        x2: item.x,
        y1: item.y + item.height / 2,
        y2: item.y + item.height / 2,
        distance: item.x,
        touches: [item.id],
      });
    }

    if (!right) {
      const dist = wall.width - (item.x + item.width);
      if (dist >= 0.2) {
        gaps.push({
          id: `edge-r-${item.id}`,
          orientation: "h",
          x1: item.x + item.width,
          x2: wall.width,
          y1: item.y + item.height / 2,
          y2: item.y + item.height / 2,
          distance: dist,
          touches: [item.id],
        });
      }
    }

    if (above && aboveDist >= 0.2) {
      const left = Math.max(item.x, above.x);
      const rightEdge = Math.min(item.x + item.width, above.x + above.width);
      const x = (left + rightEdge) / 2;
      gaps.push({
        id: `v-${item.id}-${above.id}`,
        orientation: "v",
        x1: x,
        x2: x,
        y1: item.y + item.height,
        y2: above.y,
        distance: above.y - (item.y + item.height),
        touches: [item.id, above.id],
      });
    }

    if (!belowBlocked && item.y >= 0.2) {
      gaps.push({
        id: `edge-b-${item.id}`,
        orientation: "v",
        x1: item.x + item.width / 2,
        x2: item.x + item.width / 2,
        y1: 0,
        y2: item.y,
        distance: item.y,
        touches: [item.id],
      });
    }

    if (!above) {
      const dist = wall.height - (item.y + item.height);
      if (dist >= 0.2) {
        gaps.push({
          id: `edge-t-${item.id}`,
          orientation: "v",
          x1: item.x + item.width / 2,
          x2: item.x + item.width / 2,
          y1: item.y + item.height,
          y2: wall.height,
          distance: dist,
          touches: [item.id],
        });
      }
    }
  }

  return gaps.filter((gap) => !gapCrossesItem(gap, items));
}

function gapCrossesItem(gap: Gap, items: WallItem[]) {
  return items.some((item) => {
    if (gap.touches.includes(item.id)) return false;
    if (gap.orientation === "h") {
      const y = gap.y1;
      const left = Math.min(gap.x1, gap.x2);
      const right = Math.max(gap.x1, gap.x2);
      return y > item.y + 0.3 && y < item.y + item.height - 0.3 && item.x < right - 0.3 && item.x + item.width > left + 0.3;
    }
    const x = gap.x1;
    const bottom = Math.min(gap.y1, gap.y2);
    const top = Math.max(gap.y1, gap.y2);
    return x > item.x + 0.3 && x < item.x + item.width - 0.3 && item.y < top - 0.3 && item.y + item.height > bottom + 0.3;
  });
}

export function itemLabel(item: WallItem) {
  if (item.type === "photo") return item.name.trim() || "Photo";
  if (item.type === "tv") return `${item.diagonal}" TV`;
  if (item.type === "window") return "Window";
  if (item.type === "shelf") return "Shelf";
  if (item.type === "cabinet") return "Cabinet";
  return "Blank";
}

export function seamTone(color: string) {
  const hex = color.replace("#", "");
  if (hex.length < 6) return "#2a241e";
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance < 0.45 ? "#d9d3c8" : "#2a241e";
}

export function measureColor(wallColor: string) {
  const hex = wallColor.replace("#", "");
  if (hex.length < 6) return "#a24b2c";
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance < 0.42 ? "#f3d2c4" : "#a24b2c";
}

export function resizeAroundCenter(item: Box, width: number, height: number, wall: Wall) {
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  return clampBox({ ...item, width, height, x: cx - width / 2, y: cy - height / 2 }, wall);
}

export function layoutPhotos(
  photos: { name: string; aspect: number; assetId: string }[],
  wall: Wall,
  existing: WallItem[],
): PhotoItem[] {
  const count = photos.length;
  if (!count) return [];
  let gap = 3;
  let margin = 4;
  let available = wall.width - margin * 2 - gap * (count - 1);
  if (available < count * 4) {
    gap = 1;
    margin = 1;
    available = wall.width - margin * 2 - gap * (count - 1);
  }

  const sized = photos.map((photo) => {
    const aspect = photo.aspect > 0 ? photo.aspect : 1;
    const longEdge = 20;
    const base =
      aspect >= 1
        ? { width: longEdge, height: longEdge / aspect }
        : { width: longEdge * aspect, height: longEdge };
    return { ...photo, aspect, ...base };
  });
  const sum = sized.reduce((total, photo) => total + photo.width, 0);
  const scale = available > 0 && sum > available ? available / sum : 1;

  const fitted = sized.map((photo) => {
    let width = Math.max(4, photo.width * scale);
    let height = Math.max(4, photo.height * scale);
    if (width > wall.width - 2 || height > wall.height - 2) {
      const fit = Math.min((wall.width - 2) / width, (wall.height - 2) / height);
      width *= fit;
      height *= fit;
    }
    return { ...photo, width, height };
  });

  const total = fitted.reduce((sumWidth, photo) => sumWidth + photo.width, 0) + gap * (count - 1);
  let cursor = clamp((wall.width - total) / 2, 0, Math.max(0, wall.width - total));
  let items: PhotoItem[] = fitted.map((photo) => {
    const item: PhotoItem = {
      id: newId(),
      type: "photo",
      name: photo.name,
      description: "",
      assetId: photo.assetId,
      aspect: photo.aspect,
      lockAspect: true,
      framed: true,
      frame: "black",
      mat: true,
      locked: false,
      rotation: 0,
      x: cursor,
      y: yForCenter(58, photo.height, wall.height),
      width: photo.width,
      height: photo.height,
    };
    cursor += photo.width + gap;
    return item;
  });

  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (!items.some((item) => overlapsAny(item, existing))) break;
    const lifted = items.map((item) => ({ ...item, y: item.y + 6 }));
    if (lifted.some((item) => item.y + item.height > wall.height)) {
      items = items.map((item) => clampBox({ ...item, x: item.x + 6 }, wall));
    } else {
      items = lifted.map((item) => clampBox(item, wall));
    }
  }

  return items.map((item) => clampBox(item, wall));
}

export function newId() {
  return crypto.randomUUID();
}

function overlapsAny(box: Box & { rotation?: number | null }, items: Array<Box & { rotation?: number | null }>) {
  const footprint = occupiedBox(box);
  return items.some((other) => overlaps(footprint, occupiedBox(other), 3));
}

function overlaps(a: Box, b: Box, margin = 0.4) {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width > b.x - margin &&
    a.y < b.y + b.height + margin &&
    a.y + a.height > b.y - margin
  );
}

export function findSpot<T extends Box>(preferred: T, wall: Wall, existing: Box[]): T {
  const width = Math.min(preferred.width, wall.width);
  const height = Math.min(preferred.height, wall.height);
  const base = { ...preferred, width, height };
  const spots = [{ x: base.x, y: base.y }];
  for (const other of existing) {
    spots.push(
      { x: other.x + other.width + 4, y: base.y },
      { x: other.x - width - 4, y: base.y },
      { x: base.x, y: other.y + other.height + 4 },
      { x: other.x + other.width + 4, y: other.y },
      { x: other.x - width - 4, y: other.y },
    );
  }
  for (let y = 4; y <= wall.height - height; y += 8) {
    spots.push({ x: 4, y }, { x: Math.max(4, wall.width - width - 4), y });
  }

  for (const spot of spots) {
    const placed = clampBox({ ...base, x: spot.x, y: spot.y }, wall);
    const moved = Math.abs(placed.x - spot.x) > 0.6 || Math.abs(placed.y - spot.y) > 0.6;
    if (moved) continue;
    if (!overlapsAny(placed, existing)) return placed;
  }
  return clampBox(base, wall);
}
