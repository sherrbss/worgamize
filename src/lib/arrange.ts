import { clampBox, occupiedBox, photoIsFramed } from "./geometry";
import { paletteDistance, toneDistance, type PhotoColors, type Rgb } from "./palette";
import type { Box, FrameStyle, PhotoItem, Wall, WallItem } from "./types";

export type ArrangeSpacing = "tight" | "balanced" | "open";
export type ArrangeAlignment = "offset" | "columns" | "aligned";
export type ArrangeRhythm = "anchor" | "mixed" | "even";
export type ArrangeFrames = "keep" | "accent" | "varied";
export type ArrangeSize = "small" | "medium" | "large" | "mixed";
export type ArrangeStagger = "soft" | "offset" | "wild";
export type ArrangeBalance = "loose" | "even" | "strict";

export type ArrangeOptions = {
  spacing: ArrangeSpacing;
  alignment: ArrangeAlignment;
  rhythm: ArrangeRhythm;
  frames: ArrangeFrames;
  stagger?: ArrangeStagger;
  balance?: ArrangeBalance;
  seed: number;
  size?: ArrangeSize;
  bounds?: Box;
  colors?: Record<string, PhotoColors>;
};

const MIN_GAP = 2;

const GAP: Record<ArrangeSpacing, number> = {
  tight: 2,
  balanced: 3.5,
  open: 6,
};

const FRAMES: FrameStyle[] = ["black", "oak", "white"];

const WALL_FRAME: Record<string, Rgb> = {
  black: [23, 23, 23],
  oak: [138, 87, 50],
  white: [244, 240, 232],
};

export function staysPut(item: WallItem) {
  return item.type !== "photo" || item.locked === true;
}

export function arrangeWall(items: WallItem[], wall: Wall, options: ArrangeOptions): WallItem[] {
  if (options.bounds) return arrangeWithin(items, wall, options.bounds, options);
  const free = items.filter((item): item is PhotoItem => item.type === "photo" && item.locked !== true);
  if (!free.length) return items;

  const fixed = items.filter(staysPut);
  const rng = mulberry32(options.seed);
  const gap = Math.max(MIN_GAP, GAP[options.spacing]);
  const ordered = varyOrder(orderPhotos(free, options.rhythm), options.rhythm, rng);
  const styled = applyFrames(ordered, options.frames, rng);
  const placed = seatPhotos(styled, fixed, wall, gap, options, rng);
  const byId = new Map(placed.map((photo) => [photo.id, photo]));
  return items.map((item) => byId.get(item.id) ?? item);
}

export function printsInArea(items: WallItem[], wall: Wall, bounds: Box, size: ArrangeSize = "mixed") {
  const region = clipRegion(bounds, wall);
  if (!region) return [];
  const unlocked = items.filter((item): item is PhotoItem => item.type === "photo" && item.locked !== true);
  const eligible = photosOfSize(unlocked, size);
  const inside = eligible.filter((photo) => overlapArea(occupiedBox(photo), region) > 0);
  return inside.length ? inside : importsFor(eligible, region);
}

function arrangeWithin(items: WallItem[], wall: Wall, bounds: Box, options: ArrangeOptions): WallItem[] {
  const region = clipRegion(bounds, wall);
  if (!region) return items;
  const movers = printsInArea(items, wall, region, options.size ?? "mixed");
  if (!movers.length) return items;

  const moverIds = new Set(movers.map((photo) => photo.id));
  const fixed = items.filter((item) => !moverIds.has(item.id));
  const localWall: Wall = { width: region.width, height: region.height, color: wall.color };
  const toLocal = <T extends Box>(item: T): T => ({ ...item, x: item.x - region.x, y: item.y - region.y });
  const rng = mulberry32(options.seed >>> 0);
  const gap = Math.max(MIN_GAP, GAP[options.spacing]);
  const ordered = varyOrder(orderPhotos(movers.map(toLocal), options.rhythm), options.rhythm, rng);
  const styled = applyFrames(ordered, options.frames, rng);
  const placed = seatPhotos(styled, fixed.map(toLocal), localWall, gap, options, rng);
  const byId = new Map(
    placed.map((photo) => [photo.id, clampBox({ ...photo, x: photo.x + region.x, y: photo.y + region.y }, wall)]),
  );
  const accepted = new Map<string, PhotoItem>();
  const bySize = [...movers].sort((a, b) => b.width * b.height - a.width * a.height || a.name.localeCompare(b.name));
  for (const original of bySize) {
    const next = byId.get(original.id);
    if (!next) continue;
    const inside =
      next.x >= region.x - 0.05 &&
      next.y >= region.y - 0.05 &&
      next.x + next.width <= region.x + region.width + 0.05 &&
      next.y + next.height <= region.y + region.height + 0.05;
    const staying = movers.filter((photo) => photo.id !== original.id && !accepted.has(photo.id));
    if (inside && clearOf(next, [...fixed, ...staying, ...accepted.values()], MIN_GAP)) accepted.set(original.id, next);
  }
  return items.map((item) => accepted.get(item.id) ?? item);
}

function clipRegion(bounds: Box, wall: Wall): Rect | null {
  const x = clamp(bounds.x, 0, wall.width);
  const y = clamp(bounds.y, 0, wall.height);
  const width = clamp(bounds.x + bounds.width, 0, wall.width) - x;
  const height = clamp(bounds.y + bounds.height, 0, wall.height) - y;
  if (width < 6 || height < 6) return null;
  return { x, y, width, height };
}

function photosOfSize(photos: PhotoItem[], size: ArrangeSize) {
  if (size === "mixed" || photos.length < 2) return photos;
  const areas = photos.map((photo) => photo.width * photo.height);
  const min = Math.min(...areas);
  const max = Math.max(...areas);
  if (max <= min * 1.2) return photos;
  const ranked = [...photos].sort((a, b) => a.width * a.height - b.width * b.height || a.name.localeCompare(b.name));
  if (ranked.length === 2) {
    if (size === "small") return [ranked[0]];
    if (size === "large") return [ranked[1]];
    return ranked;
  }
  const smallEnd = Math.ceil(ranked.length / 3);
  const mediumEnd = Math.ceil((ranked.length * 2) / 3);
  if (size === "small") return ranked.slice(0, smallEnd);
  if (size === "medium") return ranked.slice(smallEnd, mediumEnd);
  return ranked.slice(mediumEnd);
}

function importsFor(eligible: PhotoItem[], region: Rect) {
  const fitting = eligible.filter((photo) => photo.width <= region.width - MIN_GAP && photo.height <= region.height - MIN_GAP);
  if (!fitting.length) return [];
  const cx = region.x + region.width / 2;
  const cy = region.y + region.height / 2;
  const ordered = [...fitting].sort((a, b) => {
    const da = Math.hypot(a.x + a.width / 2 - cx, a.y + a.height / 2 - cy);
    const db = Math.hypot(b.x + b.width / 2 - cx, b.y + b.height / 2 - cy);
    return da - db;
  });
  const avgW = ordered.reduce((sum, photo) => sum + photo.width, 0) / ordered.length;
  const avgH = ordered.reduce((sum, photo) => sum + photo.height, 0) / ordered.length;
  const cols = Math.max(1, Math.floor((region.width + MIN_GAP) / (avgW + MIN_GAP)));
  const rows = Math.max(1, Math.floor((region.height + MIN_GAP) / (avgH + MIN_GAP)));
  return ordered.slice(0, Math.max(1, cols * rows));
}

function orderPhotos(photos: PhotoItem[], rhythm: ArrangeRhythm) {
  const sorted = [...photos].sort((a, b) => b.width * b.height - a.width * a.height || a.name.localeCompare(b.name));
  if (rhythm === "anchor") {
    const [hero, ...rest] = sorted;
    return hero ? [hero, ...interleave(rest)] : [];
  }
  if (rhythm === "mixed") return interleave(sorted);
  return sorted;
}

function varyOrder(photos: PhotoItem[], rhythm: ArrangeRhythm, rng: () => number) {
  if (photos.length < 2) return photos;
  if (rhythm === "even") {
    const copy = [...photos];
    for (let index = 0; index < copy.length - 1; index += 1) {
      if (rng() < 0.5) [copy[index], copy[index + 1]] = [copy[index + 1], copy[index]];
    }
    return copy;
  }
  if (rhythm === "anchor") {
    const [hero, ...rest] = photos;
    return hero ? [hero, ...mixByArea(rest, photos, rng)] : mixByArea(photos, photos, rng);
  }
  return mixByArea(photos, photos, rng);
}

function mixByArea(pool: PhotoItem[], all: PhotoItem[], rng: () => number) {
  const ranks = areaRanks(all);
  const buckets = [0, 1, 2].map((cls) => {
    const group = pool.filter((photo) => ranks.get(photo.id) === cls);
    shuffle(group, rng);
    return group;
  });
  const out: PhotoItem[] = [];
  let last = -1;
  while (buckets.some((group) => group.length)) {
    const different = buckets.map((group, index) => index).filter((index) => buckets[index].length && index !== last);
    const available = different.length ? different : buckets.map((group, index) => index).filter((index) => buckets[index].length);
    const choice = available[Math.floor(rng() * available.length)];
    const next = buckets[choice].pop();
    if (!next) break;
    out.push(next);
    last = choice;
  }
  return out;
}

const STAGGER_IN: Record<ArrangeStagger, number> = {
  soft: 4,
  offset: 8,
  wild: 14,
};

function staggerOf(options: ArrangeOptions): ArrangeStagger {
  return options.stagger ?? "offset";
}

function balanceOf(options: ArrangeOptions): ArrangeBalance {
  return options.balance ?? "even";
}

function minStagger(options: ArrangeOptions) {
  const base = STAGGER_IN[staggerOf(options)];
  if (options.alignment === "aligned") return staggerOf(options) === "wild" ? 4 : 1.25;
  return base;
}

function coarseClasses(photos: PhotoItem[]) {
  const ranks = new Map<string, number>();
  const sorted = [...photos].sort((a, b) => a.width * a.height - b.width * b.height || a.name.localeCompare(b.name));
  const runs: PhotoItem[][] = [];
  for (const photo of sorted) {
    const area = photo.width * photo.height;
    const run = runs[runs.length - 1];
    const start = run ? run[0].width * run[0].height : 0;
    if (!run || area > start * 1.8) runs.push([photo]);
    else run.push(photo);
  }
  const last = Math.max(1, runs.length - 1);
  runs.forEach((run, index) => {
    const t = runs.length === 1 ? 0.5 : index / last;
    const bucket = t < 0.34 ? 0 : t < 0.67 ? 1 : 2;
    for (const photo of run) ranks.set(photo.id, bucket);
  });
  return ranks;
}

function areaRanks(photos: PhotoItem[]) {
  return coarseClasses(photos);
}

function shuffle(photos: PhotoItem[], rng: () => number) {
  for (let index = photos.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [photos[index], photos[swap]] = [photos[swap], photos[index]];
  }
}

function interleave(sortedDesc: PhotoItem[]) {
  const mid = Math.ceil(sortedDesc.length / 2);
  const large = sortedDesc.slice(0, mid);
  const small = [...sortedDesc.slice(mid)].reverse();
  const out: PhotoItem[] = [];
  for (let index = 0; index < Math.max(large.length, small.length); index += 1) {
    if (large[index]) out.push(large[index]);
    if (small[index]) out.push(small[index]);
  }
  return out;
}

function applyFrames(photos: PhotoItem[], mode: ArrangeFrames, rng: () => number) {
  if (mode === "keep") return photos;
  const start = Math.floor(rng() * FRAMES.length);
  const primary = FRAMES[start];
  const secondary = FRAMES[(start + 1) % FRAMES.length];
  return photos.map((photo, index) => {
    if (photo.framed === false || photo.frame === "none") return photo;
    if (mode === "accent") return { ...photo, frame: index % 4 === 3 ? secondary : primary };
    const beat = index % 5;
    return { ...photo, frame: beat === 2 || beat === 4 ? secondary : primary };
  });
}

type Rect = { x: number; y: number; width: number; height: number };
type Rng = () => number;

const PHI = (1 + Math.sqrt(5)) / 2;
const FIBONACCI = [1, 1, 2, 3, 5, 8, 13, 21, 34];

function seatPhotos(photos: PhotoItem[], fixed: WallItem[], wall: Wall, preferred: number, options: ArrangeOptions, rng: Rng) {
  const inset = Math.min(MIN_GAP, wall.width / 6, wall.height / 6);
  const region = { x: inset, y: inset, width: Math.max(1, wall.width - inset * 2), height: Math.max(1, wall.height - inset * 2) };
  const placed = spiralPlace(photos, region, fixed, preferred, wall, options, rng);
  return enforce(placed, fixed, wall, MIN_GAP);
}

function spiralPlace(photos: PhotoItem[], region: Rect, fixed: WallItem[], gap: number, wall: Wall, options: ArrangeOptions, rng: Rng) {
  const order = sizeRhythm(photos, options, rng);
  const cells = spiralCells(region, Math.max(4, order.length), rng);
  const placed: PhotoItem[] = [];
  for (let index = 0; index < order.length; index += 1) {
    const photo = order[index];
    const cell = options.rhythm === "anchor" && index === 0 ? centralCell(cells, region) : cells[index % cells.length];
    const spot = spotOnSpiral(photo, cell, index, placed, fixed, region, gap, options, rng) ?? sweepRegion(photo, cell, placed, fixed, region, gap, options, rng);
    const next = spot ?? findClear({ ...photo, x: cell.x, y: cell.y }, [...placed, ...fixed], wall, gap);
    placed.push({ ...photo, x: next.x, y: next.y });
  }
  return placed;
}

function sizeRhythm(photos: PhotoItem[], options: ArrangeOptions, rng: Rng) {
  const coarse = coarseClasses(photos);
  const buckets = [0, 1, 2].map((cls) => {
    const group = photos.filter((photo) => (coarse.get(photo.id) ?? 1) === cls);
    shuffle(group, rng);
    return group;
  });
  if (options.rhythm === "even" || balanceOf(options) === "loose") {
    return [2, 1, 0].flatMap((cls) => buckets[cls]);
  }
  const marks = new Set([1, 2, 3, 5, 8, 13, 21, 34, 55, 89]);
  const out: PhotoItem[] = [];
  if (options.rhythm === "anchor") {
    const hero = [...photos].sort((a, b) => b.width * b.height - a.width * a.height || a.name.localeCompare(b.name))[0];
    out.push(hero);
    for (const bucket of buckets) {
      const at = bucket.findIndex((photo) => photo.id === hero.id);
      if (at >= 0) bucket.splice(at, 1);
    }
  }
  let step = 1;
  while (out.length < photos.length) {
    const prefer = marks.has(step) ? 2 : step % 2 === 0 ? 0 : 1;
    const queue = [prefer, 0, 1, 2].map((cls) => buckets[cls]).find((bucket) => bucket.length);
    const next = queue?.pop();
    if (!next) break;
    out.push(next);
    step += 1;
  }
  return out;
}

function spiralCells(region: Rect, count: number, rng: Rng) {
  const open: Rect[] = [{ ...region }];
  const cells: Rect[] = [];
  let dir = Math.floor(rng() * 4);
  let guard = 0;
  while (cells.length < count && open.length && guard < count * 4) {
    guard += 1;
    let pick = 0;
    for (let index = 1; index < open.length; index += 1) if (open[index].width * open[index].height > open[pick].width * open[pick].height) pick = index;
    const rect = open.splice(pick, 1)[0];
    if (rect.width < 12 || rect.height < 12) {
      cells.push(rect);
      continue;
    }
    const cut = goldenSlice(rect, dir, rng);
    cells.push(cut.piece);
    if (cut.rest.width >= 10 && cut.rest.height >= 10) open.push(cut.rest);
    dir = (dir + 1) % 4;
  }
  guard = 0;
  while (cells.length < count && guard < count) {
    guard += 1;
    let pick = 0;
    for (let index = 1; index < cells.length; index += 1) {
      if (cells[index].width * cells[index].height > cells[pick].width * cells[pick].height) pick = index;
    }
    const rect = cells[pick];
    if (rect.width < 18 || rect.height < 18) break;
    const cut = goldenSlice(rect, (dir + pick) % 4, rng);
    if (cut.rest.width < 8 || cut.rest.height < 8) break;
    cells.splice(pick, 1, cut.piece, cut.rest);
  }
  for (const rect of open) if (rect.width >= 8 && rect.height >= 8) cells.push(rect);
  return cells.length ? cells : [{ ...region }];
}

function goldenSlice(rect: Rect, dir: number, rng: Rng) {
  const portion = clamp(1 / PHI + (rng() - 0.5) * 0.1, 0.46, 0.7);
  const side = ((dir % 4) + 4) % 4;
  const alongX = side === 0 || side === 2;
  const splitX = alongX ? rect.width >= 20 || rect.height < 20 : rect.width >= 20 && rect.height < 20;
  if (splitX) {
    const width = Math.min(rect.width - 8, Math.max(8, rect.width * portion));
    const fromLeft = side !== 2;
    const piece = { x: fromLeft ? rect.x : rect.x + rect.width - width, y: rect.y, width, height: rect.height };
    const rest = {
      x: fromLeft ? rect.x + width : rect.x,
      y: rect.y,
      width: Math.max(1, rect.width - width),
      height: rect.height,
    };
    return { piece, rest };
  }
  const height = Math.min(rect.height - 8, Math.max(8, rect.height * portion));
  const fromBottom = side !== 3;
  const piece = { x: rect.x, y: fromBottom ? rect.y : rect.y + rect.height - height, width: rect.width, height };
  const rest = {
    x: rect.x,
    y: fromBottom ? rect.y + height : rect.y,
    width: rect.width,
    height: Math.max(1, rect.height - height),
  };
  return { piece, rest };
}

function centralCell(cells: Rect[], region: Rect) {
  const cx = region.x + region.width / 2;
  const cy = region.y + region.height / 2;
  return cells.reduce((best, cell) => {
    const distance = Math.hypot(cell.x + cell.width / 2 - cx, cell.y + cell.height / 2 - cy);
    const bestDistance = Math.hypot(best.x + best.width / 2 - cx, best.y + best.height / 2 - cy);
    return distance < bestDistance ? cell : best;
  });
}

function spotOnSpiral(
  photo: PhotoItem,
  cell: Rect,
  index: number,
  placed: PhotoItem[],
  fixed: WallItem[],
  region: Rect,
  gap: number,
  options: ArrangeOptions,
  rng: Rng,
) {
  const fib = FIBONACCI[index % FIBONACCI.length];
  const scale = staggerOf(options) === "soft" ? 0.45 : staggerOf(options) === "wild" ? 1.15 : 0.8;
  const shift = Math.min(18, fib * scale);
  const turn = Math.floor(index / 4) % 4;
  const anchors = [
    [0.62, 0.38],
    [0.38, 0.66],
    [0.72, 0.72],
    [0.28, 0.3],
    [0.5, 0.5],
  ];
  const spots: Array<{ x: number; y: number }> = [];
  for (let anchor = 0; anchor < anchors.length; anchor += 1) {
    const [fx, fy] = anchors[(anchor + turn) % anchors.length];
    const x = cell.x + (cell.width - photo.width) * fx;
    const y = cell.y + (cell.height - photo.height) * fy;
    spots.push({ x, y }, { x, y: y + shift }, { x, y: y - shift }, { x: x + shift * 0.6, y: y - shift * 0.45 });
  }
  return bestClear(photo, spots, placed, fixed, region, gap, options, rng);
}

function sweepRegion(
  photo: PhotoItem,
  home: Rect,
  placed: PhotoItem[],
  fixed: WallItem[],
  region: Rect,
  gap: number,
  options: ArrangeOptions,
  rng: Rng,
) {
  const step = Math.max(4, Math.min(10, Math.min(photo.width, photo.height) * 0.5));
  const spots: Array<{ x: number; y: number }> = [];
  for (let y = region.y; y <= region.y + region.height - photo.height; y += step) {
    for (let x = region.x; x <= region.x + region.width - photo.width; x += step) spots.push({ x, y });
  }
  spots.sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
  return bestClear(photo, spots.slice(0, 80), placed, fixed, region, gap, options, rng);
}

function bestClear(
  photo: PhotoItem,
  spots: Array<{ x: number; y: number }>,
  placed: PhotoItem[],
  fixed: WallItem[],
  region: Rect,
  gap: number,
  options: ArrangeOptions,
  rng: Rng,
) {
  const obstacles = [...placed, ...fixed];
  let best: { x: number; y: number; score: number } | null = null;
  for (const spot of spots) {
    const x = clamp(spot.x, region.x, region.x + region.width - photo.width);
    const y = clamp(spot.y, region.y, region.y + region.height - photo.height);
    const box = { x, y, width: photo.width, height: photo.height };
    if (!clearOf(box, obstacles, gap)) continue;
    const score = spiralScore(photo, box, placed, gap, options, rng);
    if (!best || score > best.score) best = { x, y, score };
  }
  return best;
}

function spiralScore(photo: PhotoItem, box: Rect, placed: PhotoItem[], gap: number, options: ArrangeOptions, rng: Rng) {
  const minOff = Math.max(1.5, minStagger(options));
  let score = rng() * 0.4;
  score += Math.min(24, Math.hypot(box.x - photo.x, box.y - photo.y)) * 0.22;
  if (options.alignment !== "aligned") {
    for (const other of placed) {
      if (!framesBeside(box, other, gap)) continue;
      score -= edgeClash(box, other, minOff);
      if (options.rhythm !== "even" && balanceOf(options) !== "loose" && Math.abs(other.width * other.height - photo.width * photo.height) / Math.max(other.width * other.height, photo.width * photo.height) < 0.28) {
        score -= balanceOf(options) === "strict" ? 5 : 2.5;
      }
      const look = colorGap(photo, other, options.colors);
      if (look != null) score += (look - 0.36) * 2.4;
    }
  }
  return score;
}

function framesBeside(a: Rect, b: Rect, gap: number) {
  const yOverlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const xOverlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const xGap = xOverlap > 0 ? 0 : Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width));
  return yOverlap > 1.5 && xGap <= gap + 8;
}

function edgeClash(box: Rect, other: Rect, minOff: number) {
  const top = Math.abs(box.y - other.y);
  const bottom = Math.abs(box.y + box.height - (other.y + other.height));
  const middle = Math.abs(box.y + box.height / 2 - (other.y + other.height / 2));
  let penalty = 0;
  if (top < minOff) penalty += ((minOff - top) / minOff) * 9;
  if (bottom < minOff) penalty += ((minOff - bottom) / minOff) * 9;
  if (middle < minOff * 0.7) penalty += 5;
  return penalty;
}

type Look = { frame: Rgb; frameWeight: number; palette: Rgb[] };

function lookOf(photo: PhotoItem, colors: ArrangeOptions["colors"]): Look | null {
  const sampled = colors?.[photo.assetId];
  const palette = sampled?.palette?.length ? sampled.palette : sampled ? [sampled.inner] : [];
  if (photoIsFramed(photo)) {
    return { frame: WALL_FRAME[photo.frame] ?? WALL_FRAME.black, frameWeight: 1, palette: palette.length ? palette : [WALL_FRAME[photo.frame] ?? WALL_FRAME.black] };
  }
  if (!sampled) return null;
  return { frame: sampled.frame, frameWeight: sampled.frameSolid >= 0.45 ? 1 : 0.35, palette: palette.length ? palette : [sampled.inner] };
}

function colorGap(a: PhotoItem, b: PhotoItem, colors: ArrangeOptions["colors"]) {
  const left = lookOf(a, colors);
  const right = lookOf(b, colors);
  if (!left || !right) return null;
  const frameDist = toneDistance(left.frame, right.frame);
  const palDist = paletteDistance(left.palette, right.palette);
  const weight = (left.frameWeight + right.frameWeight) / 2;
  const framePart = 0.3 + 0.3 * weight;
  return frameDist * framePart + palDist * (1 - framePart);
}

function enforce(photos: PhotoItem[], fixed: WallItem[], wall: Wall, minGap: number) {
  const settled: PhotoItem[] = [];
  const ordered = [...photos].sort((a, b) => b.width * b.height - a.width * a.height);
  for (const photo of ordered) {
    const foot = occupiedBox(photo);
    const inside = foot.x >= -0.05 && foot.y >= -0.05 && foot.x + foot.width <= wall.width + 0.05 && foot.y + foot.height <= wall.height + 0.05;
    if (inside && clearOf(photo, [...settled, ...fixed], minGap)) settled.push(photo);
    else settled.push(findClear(photo, [...settled, ...fixed], wall, minGap));
  }
  return settled;
}

function findClear(photo: PhotoItem, obstacles: WallItem[], wall: Wall, minGap: number) {
  let best = clampBox(photo, wall);
  let bestGap = minClearance(best, obstacles);
  let bestDistance = 0;
  let found = bestGap >= minGap - 0.05;
  const consider = (x: number, y: number) => {
    const next = clampBox({ ...photo, x, y }, wall);
    const gap = minClearance(next, obstacles);
    const distance = Math.hypot(next.x - photo.x, next.y - photo.y);
    if (gap >= minGap - 0.05 && (!found || distance < bestDistance)) {
      best = next;
      bestGap = gap;
      bestDistance = distance;
      found = true;
      return;
    }
    if (!found && gap > bestGap + 0.01) {
      best = next;
      bestGap = gap;
      bestDistance = distance;
    }
  };
  consider(photo.x, photo.y);
  for (let ring = 1; ring <= 20 && !found; ring += 1) {
    const turns = 8 + ring * 2;
    for (let turn = 0; turn < turns; turn += 1) {
      const angle = (turn / turns) * Math.PI * 2;
      consider(photo.x + Math.cos(angle) * minGap * ring, photo.y + Math.sin(angle) * minGap * ring);
    }
  }
  if (!found) {
    const foot = occupiedBox(photo);
    const shiftX = photo.x - foot.x;
    const shiftY = photo.y - foot.y;
    const limitY = Math.max(0, wall.height - foot.height);
    const limitX = Math.max(0, wall.width - foot.width);
    for (let y = 0; y <= limitY; y += 2) {
      for (let x = 0; x <= limitX; x += 2) consider(x + shiftX, y + shiftY);
    }
  }
  return best;
}

function clearOf(box: Rect, obstacles: WallItem[], minGap: number) {
  return minClearance(box, obstacles) >= minGap - 0.05;
}

function minClearance(box: Rect & { rotation?: number | null }, obstacles: WallItem[]) {
  if (!obstacles.length) return Infinity;
  const footprint = occupiedBox(box);
  return obstacles.reduce((gap, other) => Math.min(gap, clearance(footprint, occupiedBox(other))), Infinity);
}

function clearance(a: Rect, b: Rect) {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (overlapX > 0.05 && overlapY > 0.05) return -Math.min(overlapX, overlapY);
  const dx = overlapX > 0 ? 0 : Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width));
  const dy = overlapY > 0 ? 0 : Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height));
  if (dx === 0) return dy;
  if (dy === 0) return dx;
  return Math.hypot(dx, dy);
}

function overlapArea(a: Rect, b: Rect) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  return width * height;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let next = Math.imul(state ^ (state >>> 15), 1 | state);
    next = (next + Math.imul(next ^ (next >>> 7), 61 | next)) ^ next;
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

