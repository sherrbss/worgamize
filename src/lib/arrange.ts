import { clampBox } from "./geometry";
import type { Box, FrameStyle, PhotoItem, Wall, WallItem } from "./types";

export type ArrangeSpacing = "tight" | "balanced" | "open";
export type ArrangeAlignment = "offset" | "columns" | "aligned";
export type ArrangeRhythm = "anchor" | "mixed" | "even";
export type ArrangeFrames = "keep" | "accent" | "varied";
export type ArrangeSize = "small" | "medium" | "large" | "mixed";

export type ArrangeOptions = {
  spacing: ArrangeSpacing;
  alignment: ArrangeAlignment;
  rhythm: ArrangeRhythm;
  frames: ArrangeFrames;
  seed: number;
  size?: ArrangeSize;
  bounds?: Box;
};

const MIN_GAP = 2;

const GAP: Record<ArrangeSpacing, number> = {
  tight: 2,
  balanced: 3.5,
  open: 6,
};

const FRAMES: FrameStyle[] = ["black", "oak", "white"];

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
  const inside = eligible.filter((photo) => overlapArea(photo, region) > 0);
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
  if (rhythm === "anchor") {
    const [hero, ...rest] = photos;
    shuffle(rest, rng);
    return hero ? [hero, ...rest] : rest;
  }
  if (rhythm === "even") {
    const copy = [...photos];
    for (let index = 0; index < copy.length - 1; index += 1) {
      if (rng() < 0.5) [copy[index], copy[index + 1]] = [copy[index + 1], copy[index]];
    }
    return copy;
  }
  const copy = [...photos];
  shuffle(copy, rng);
  return copy;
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
type Axis = "rows" | "columns";
type Rng = () => number;

function seatPhotos(photos: PhotoItem[], fixed: WallItem[], wall: Wall, preferred: number, options: ArrangeOptions, rng: Rng) {
  const regions = openRegions(wall, fixed, MIN_GAP);
  const groups = assignRegions(photos, regions, preferred, rng);
  const placed = groups.flatMap((group) => layoutRegion(group.photos, group.region, preferred, options, rng));
  return enforce(placed, fixed, wall, MIN_GAP);
}

function openRegions(wall: Wall, fixed: WallItem[], pad: number) {
  const blockers = fixed.map((item) => inflate(item, pad));
  const regions = freeRects(wall, blockers, pad).filter((rect) => rect.width >= 8 && rect.height >= 8);
  if (regions.length) return regions.sort((a, b) => b.width * b.height - a.width * a.height);
  const inset = Math.min(pad, wall.width / 4, wall.height / 4);
  return [{ x: inset, y: inset, width: Math.max(1, wall.width - inset * 2), height: Math.max(1, wall.height - inset * 2) }];
}

function assignRegions(photos: PhotoItem[], regions: Rect[], gap: number, rng: Rng) {
  if (regions.length <= 1) return [{ region: regions[0], photos }];
  const caps = regions.map((region) => capacity(region, photos, gap));
  const total = caps.reduce((sum, cap) => sum + cap, 0) || 1;
  const targets = caps.map((cap) => Math.min(cap, Math.floor((photos.length * cap) / total)));
  let leftover = photos.length - targets.reduce((sum, count) => sum + count, 0);
  const order = caps.map((cap, index) => index).sort((a, b) => caps[b] - caps[a] || a - b);
  for (const index of order) {
    if (leftover <= 0) break;
    if (targets[index] < caps[index]) {
      targets[index] += 1;
      leftover -= 1;
    }
  }
  if (leftover > 0) targets[order[0]] += leftover;

  const start = Math.floor(rng() * regions.length);
  const assigned: { region: Rect; photos: PhotoItem[] }[] = [];
  let cursor = 0;
  for (let step = 0; step < regions.length; step += 1) {
    const index = (start + step) % regions.length;
    const count = targets[index];
    if (count <= 0) continue;
    assigned.push({ region: regions[index], photos: photos.slice(cursor, cursor + count) });
    cursor += count;
  }
  if (cursor < photos.length && assigned.length) assigned[0].photos = assigned[0].photos.concat(photos.slice(cursor));
  return assigned.length ? assigned : [{ region: regions[0], photos }];
}

function capacity(region: Rect, photos: PhotoItem[], gap: number) {
  const averageW = photos.reduce((sum, photo) => sum + photo.width, 0) / photos.length;
  const averageH = photos.reduce((sum, photo) => sum + photo.height, 0) / photos.length;
  const cols = Math.max(1, Math.floor((region.width + gap) / (averageW + gap)));
  const rows = Math.max(1, Math.floor((region.height + gap) / (averageH + gap)));
  return Math.max(1, cols * rows);
}

function layoutRegion(photos: PhotoItem[], region: Rect, preferred: number, options: ArrangeOptions, rng: Rng) {
  const axis: Axis = options.alignment === "columns" ? "columns" : "rows";
  for (const gap of [preferred, MIN_GAP]) {
    const placed = tryLayout(photos, region, gap, axis, options, rng);
    if (placed) return placed;
  }
  return photos.map((photo) => ({ ...photo, x: region.x, y: region.y }));
}

function tryLayout(photos: PhotoItem[], region: Rect, gap: number, axis: Axis, options: ArrangeOptions, rng: Rng) {
  const candidates = enumerate(photos, region, gap, axis, options.rhythm);
  if (!candidates.length) return null;
  const best = Math.max(...candidates.map((candidate) => candidate.fill));
  const pool = candidates.filter((candidate) => candidate.fill >= best - 0.12);
  return placeGroups(pool[Math.floor(rng() * pool.length)].groups, region, gap, axis, options.alignment, rng);
}

function enumerate(photos: PhotoItem[], region: Rect, gap: number, axis: Axis, rhythm: ArrangeRhythm) {
  const candidates: { groups: PhotoItem[][]; fill: number }[] = [];
  for (let parts = 1; parts <= photos.length; parts += 1) {
    for (const counts of splitCounts(photos.length, parts)) {
      const plain = takeCounts(photos, counts);
      const heroic = copyGroups(plain);
      if (rhythm === "anchor") seatHero(heroic);
      const groups = fits(heroic, region, gap, axis) ? heroic : fits(plain, region, gap, axis) ? plain : null;
      if (!groups) continue;
      candidates.push({ groups, fill: fillScore(groups, region, axis) });
    }
  }
  return candidates;
}

function splitCounts(total: number, parts: number) {
  if (parts < 1 || parts > total) return [];
  const base = Math.floor(total / parts);
  const extra = total % parts;
  const balanced = Array.from({ length: parts }, (_, index) => base + (index < extra ? 1 : 0));
  const unique = new Map<string, number[]>();
  const add = (counts: number[]) => {
    if (counts.some((count) => count < 1)) return;
    if (Math.max(...counts) - Math.min(...counts) > 2) return;
    unique.set(counts.join(","), counts);
  };
  add(balanced);
  add([...balanced].reverse());
  if (parts >= 2 && balanced[0] > 1) {
    const shifted = [...balanced];
    shifted[0] -= 1;
    shifted[parts - 1] += 1;
    add(shifted);
    add([...shifted].reverse());
  }
  return [...unique.values()];
}

function takeCounts(photos: PhotoItem[], counts: number[]) {
  const groups: PhotoItem[][] = [];
  let cursor = 0;
  for (const count of counts) {
    groups.push(photos.slice(cursor, cursor + count));
    cursor += count;
  }
  return groups;
}

function copyGroups(groups: PhotoItem[][]) {
  return groups.map((group) => [...group]);
}

function seatHero(groups: PhotoItem[][]) {
  let heroRow = 0;
  let heroIndex = 0;
  let best = -1;
  groups.forEach((group, row) => {
    group.forEach((photo, index) => {
      const area = photo.width * photo.height;
      if (area > best) {
        best = area;
        heroRow = row;
        heroIndex = index;
      }
    });
  });
  const midRow = Math.floor(groups.length / 2);
  const midIndex = Math.floor((groups[midRow]?.length ?? 1) / 2);
  const current = groups[midRow]?.[midIndex];
  const hero = groups[heroRow]?.[heroIndex];
  if (!current || !hero) return;
  groups[midRow][midIndex] = hero;
  groups[heroRow][heroIndex] = current;
}

function fits(groups: PhotoItem[][], box: Rect, gap: number, axis: Axis) {
  if (!groups.length || groups.some((group) => !group.length)) return false;
  if (axis === "rows") {
    const minHeight = groups.reduce((sum, group) => sum + band(group, "height"), 0) + gap * Math.max(0, groups.length - 1);
    if (minHeight > box.height + 0.2) return false;
    return groups.every((group) => span(group, "width") + gap * Math.max(0, group.length - 1) <= box.width + 0.2);
  }
  const minWidth = groups.reduce((sum, group) => sum + band(group, "width"), 0) + gap * Math.max(0, groups.length - 1);
  if (minWidth > box.width + 0.2) return false;
  return groups.every((group) => span(group, "height") + gap * Math.max(0, group.length - 1) <= box.height + 0.2);
}

function fillScore(groups: PhotoItem[][], box: Rect, axis: Axis) {
  const across = axis === "rows" ? groups.some((group) => group.length > 1) : groups.length > 1;
  const along = axis === "rows" ? groups.length > 1 : groups.some((group) => group.length > 1);
  const main = axis === "rows" ? box.width : box.height;
  const cross = axis === "rows" ? box.height : box.width;
  const mainSize = Math.max(...groups.flat().map((photo) => (axis === "rows" ? photo.width : photo.height)));
  const crossSize = Math.max(...groups.flat().map((photo) => (axis === "rows" ? photo.height : photo.width)));
  const mainFill = across ? 1 : Math.min(1, mainSize / Math.max(main, 1));
  const crossFill = along ? 1 : Math.min(1, crossSize / Math.max(cross, 1));
  return mainFill * 0.5 + crossFill * 0.5 + (across && along ? 0.25 : 0);
}

function placeGroups(groups: PhotoItem[][], box: Rect, gap: number, axis: Axis, alignment: ArrangeAlignment, rng: Rng) {
  if (groups.length === 1 && groups[0].length === 1) return [centerPiece(groups[0][0], box)];
  const ordered = rng() < 0.5 ? groups : [...groups].reverse();
  return axis === "columns" ? placeColumns(ordered, box, gap, rng) : placeRows(ordered, box, gap, alignment, rng);
}

function centerPiece(photo: PhotoItem, box: Rect): PhotoItem {
  const eye = Math.min(box.y + box.height * 0.62, box.y + 58);
  return {
    ...photo,
    x: box.x + Math.max(0, (box.width - photo.width) / 2),
    y: clamp(eye - photo.height / 2, box.y, Math.max(box.y, box.y + box.height - photo.height)),
  };
}

function placeRows(groups: PhotoItem[][], box: Rect, gap: number, alignment: ArrangeAlignment, rng: Rng) {
  const bands = groups.map((group) => band(group, "height"));
  const extra = Math.max(0, box.height - bands.reduce((sum, size) => sum + size, 0));
  const gaps = groups.length > 1 ? gapsFor(groups.length - 1, extra, gap, rng) : [];
  const liftWanted = alignment === "offset" ? Math.min(6, Math.max(2.5, extra * 0.18)) * (0.55 + rng() * 0.45) : 0;
  const liftHigh = rng() < 0.5;
  let y = groups.length === 1 && alignment !== "offset" ? box.y + extra / 2 : box.y;
  const placed: PhotoItem[] = [];

  groups.forEach((group, rowIndex) => {
    const sequence = alignment === "offset" && rowIndex % 2 === 1 ? [...group].reverse() : group;
    const gapAfter = gaps[rowIndex] ?? 0;
    const nextY = y + bands[rowIndex] + gapAfter;
    const xs = rowXs(sequence, box, gap, rng);
    sequence.forEach((photo, index) => {
      let photoY = y;
      if (groups.length === 1 && alignment === "offset") {
        const spare = Math.max(0, box.height - photo.height);
        photoY = (index % 2 === 1) === liftHigh ? box.y + spare : box.y;
      } else if (alignment === "aligned") {
        photoY = y + (bands[rowIndex] - photo.height) / 2;
      } else if (alignment === "offset" && (index % 2 === 1) === liftHigh) {
        const roomAbove = box.y + box.height - (y + photo.height);
        const roomToNext = rowIndex < groups.length - 1 ? nextY - gap - (y + photo.height) : roomAbove;
        photoY = y + Math.max(0, Math.min(liftWanted, roomAbove, roomToNext));
      }
      placed.push({ ...photo, x: xs[index], y: photoY });
    });
    y = nextY;
  });
  return placed;
}

function rowXs(group: PhotoItem[], box: Rect, gap: number, rng: Rng) {
  if (group.length === 1) {
    const spare = Math.max(0, box.width - group[0].width);
    const slot = Math.floor(rng() * 3);
    if (slot === 0) return [box.x];
    if (slot === 2) return [box.x + spare];
    return [box.x + spare / 2];
  }
  const extra = Math.max(0, box.width - span(group, "width"));
  const gaps = gapsFor(group.length - 1, extra, gap, rng);
  const xs: number[] = [];
  let x = box.x;
  group.forEach((photo, index) => {
    xs.push(x);
    x += photo.width + (gaps[index] ?? 0);
  });
  return xs;
}

function placeColumns(groups: PhotoItem[][], box: Rect, gap: number, rng: Rng) {
  const bands = groups.map((group) => band(group, "width"));
  const extra = Math.max(0, box.width - bands.reduce((sum, size) => sum + size, 0));
  const gaps = groups.length > 1 ? gapsFor(groups.length - 1, extra, gap, rng) : [];
  const shift = Math.min(8, Math.max(2.5, box.height * 0.08) * (0.45 + rng() * 0.55));
  const shiftOdd = rng() < 0.5;
  let x = box.x;
  const placed: PhotoItem[] = [];
  groups.forEach((group, colIndex) => {
    const raised = groups.length > 1 && (colIndex % 2 === 1) === shiftOdd;
    const ys = group.length === 1 && groups.length > 1 ? [box.y + (raised ? Math.max(0, box.height - group[0].height) : 0)] : columnYs(group, box, gap, raised ? shift : 0, rng);
    group.forEach((photo, index) => {
      placed.push({ ...photo, x: x + (bands[colIndex] - photo.width) / 2, y: ys[index] });
    });
    x += bands[colIndex] + (gaps[colIndex] ?? 0);
  });
  return placed;
}

function columnYs(group: PhotoItem[], box: Rect, gap: number, shift: number, rng: Rng) {
  if (group.length === 1) {
    const spare = Math.max(0, box.height - group[0].height);
    const slot = Math.floor(rng() * 3);
    if (slot === 0) return [box.y];
    if (slot === 2) return [box.y + spare];
    return [box.y + spare / 2];
  }
  const content = span(group, "height");
  const usableShift = Math.max(0, Math.min(shift, box.height - content - gap * (group.length - 1)));
  const extra = Math.max(0, box.height - content - usableShift);
  const gaps = gapsFor(group.length - 1, extra, gap, rng);
  let y = box.y + usableShift;
  return group.map((photo, index) => {
    const at = y;
    y += photo.height + (gaps[index] ?? 0);
    return at;
  });
}

function gapsFor(count: number, total: number, minGap: number, rng: Rng) {
  if (count <= 0) return [];
  const floor = Math.min(minGap, Math.max(0, total / count));
  const spare = Math.max(0, total - floor * count);
  const style = Math.floor(rng() * 4);
  const weights = Array.from({ length: count }, (_, index) => {
    if (style === 1) return index % 2 === 0 ? 0.72 : 1.35;
    if (style === 2) return index === Math.floor((count - 1) / 2) ? 1.8 : 0.75;
    if (style === 3) return 0.7 + Math.abs(index - (count - 1) / 2) * 0.5;
    return 1;
  });
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  const gaps = weights.map((weight) => floor + (spare * weight) / sum);
  gaps[gaps.length - 1] += total - gaps.reduce((acc, gap) => acc + gap, 0);
  return gaps;
}

function band(group: PhotoItem[], side: "width" | "height") {
  return Math.max(...group.map((photo) => photo[side]));
}

function span(group: PhotoItem[], side: "width" | "height") {
  return group.reduce((sum, photo) => sum + photo[side], 0);
}

function enforce(photos: PhotoItem[], fixed: WallItem[], wall: Wall, minGap: number) {
  const settled: PhotoItem[] = [];
  const ordered = [...photos].sort((a, b) => b.width * b.height - a.width * a.height);
  for (const photo of ordered) {
    const inside = photo.x >= -0.05 && photo.y >= -0.05 && photo.x + photo.width <= wall.width + 0.05 && photo.y + photo.height <= wall.height + 0.05;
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
    for (let y = 0; y <= wall.height - photo.height; y += 2) {
      for (let x = 0; x <= wall.width - photo.width; x += 2) consider(x, y);
    }
  }
  return best;
}

function clearOf(box: Rect, obstacles: WallItem[], minGap: number) {
  return minClearance(box, obstacles) >= minGap - 0.05;
}

function minClearance(box: Rect, obstacles: WallItem[]) {
  if (!obstacles.length) return Infinity;
  return obstacles.reduce((gap, other) => Math.min(gap, clearance(box, other)), Infinity);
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

function freeRects(wall: Wall, blockers: Rect[], margin: number) {
  let rects: Rect[] = [{ x: margin, y: margin, width: Math.max(1, wall.width - margin * 2), height: Math.max(1, wall.height - margin * 2) }];
  for (const block of blockers) {
    const next: Rect[] = [];
    for (const rect of rects) next.push(...subtract(rect, block));
    rects = pruneRects(next);
  }
  return rects;
}

function subtract(rect: Rect, block: Rect) {
  if (overlapArea(rect, block) <= 0) return [rect];
  const y0 = Math.max(rect.y, block.y);
  const y1 = Math.min(rect.y + rect.height, block.y + block.height);
  const x0 = Math.max(rect.x, block.x);
  const x1 = Math.min(rect.x + rect.width, block.x + block.width);
  const pieces: Rect[] = [];
  if (y0 - rect.y > 0.5) pieces.push({ x: rect.x, y: rect.y, width: rect.width, height: y0 - rect.y });
  if (rect.y + rect.height - y1 > 0.5) pieces.push({ x: rect.x, y: y1, width: rect.width, height: rect.y + rect.height - y1 });
  if (x0 - rect.x > 0.5 && y1 - y0 > 0.5) pieces.push({ x: rect.x, y: y0, width: x0 - rect.x, height: y1 - y0 });
  if (rect.x + rect.width - x1 > 0.5 && y1 - y0 > 0.5) pieces.push({ x: x1, y: y0, width: rect.x + rect.width - x1, height: y1 - y0 });
  return pieces;
}

function pruneRects(rects: Rect[]) {
  const usable = rects.filter((rect) => rect.width >= 6 && rect.height >= 6);
  usable.sort((a, b) => b.width * b.height - a.width * a.height);
  const kept: Rect[] = [];
  for (const rect of usable) {
    if (kept.some((other) => contains(other, rect))) continue;
    kept.push(rect);
    if (kept.length >= 8) break;
  }
  return kept;
}

function contains(outer: Rect, inner: Rect) {
  return inner.x >= outer.x - 0.2 && inner.y >= outer.y - 0.2 && inner.x + inner.width <= outer.x + outer.width + 0.2 && inner.y + inner.height <= outer.y + outer.height + 0.2;
}

function inflate(box: Rect, pad: number) {
  return { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 };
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

