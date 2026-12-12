import { displayUrl, previewUrl } from "./assets";
import { getAsset } from "./prints-db";

export type Rgb = [number, number, number];

export type PhotoColors = {
  frame: Rgb;
  frameSolid: number;
  inner: Rgb;
  palette: Rgb[];
};

const cache = new Map<string, PhotoColors>();

export async function colorsForAssets(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  const colors: Record<string, PhotoColors> = {};
  let cursor = 0;
  async function worker() {
    while (cursor < unique.length) {
      const id = unique[cursor];
      cursor += 1;
      const sampled = await colorsForAsset(id);
      if (sampled) colors[id] = sampled;
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, unique.length) }, () => worker()));
  return colors;
}

async function colorsForAsset(id: string) {
  const cached = cache.get(id);
  if (cached) return cached;
  const known = previewUrl(id) || displayUrl(id);
  const made = known ? null : await blobUrl(id);
  const url = known || made;
  if (!url) return null;
  const colors = await sampleUrl(url);
  if (made) URL.revokeObjectURL(made);
  if (colors) cache.set(id, colors);
  return colors;
}

async function blobUrl(id: string) {
  const asset = await getAsset(id).catch(() => null);
  if (!asset) return null;
  return URL.createObjectURL(asset.preview.size ? asset.preview : asset.display);
}

function sampleUrl(url: string) {
  return new Promise<PhotoColors | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(readImage(image));
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

function readImage(image: CanvasImageSource & { width?: number; height?: number }) {
  const side = 72;
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, side, side);
  return colorsFromPixels(context.getImageData(0, 0, side, side).data, side);
}

type Sample = { edge: number; color: Rgb };

export function colorsFromPixels(data: Uint8ClampedArray, side: number): PhotoColors | null {
  const samples: Sample[] = [];
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const index = (y * side + x) * 4;
      if (data[index + 3] < 20) continue;
      const edge = Math.min(x, y, side - 1 - x, side - 1 - y) / side;
      samples.push({ edge, color: quantize(data[index], data[index + 1], data[index + 2]) });
    }
  }
  if (!samples.length) return null;
  const center = samples.filter((sample) => sample.edge >= 0.28).map((sample) => sample.color);
  const centerTone = mode(center.length ? center : samples.map((sample) => sample.color));
  const detected = detectFrame(samples, centerTone);
  const picture = samples.filter((sample) => sample.edge >= 0.22 && toneDistance(sample.color, detected.frame) > 0.16 && !isNeutralLight(sample.color)).map((sample) => sample.color);
  const palette = topColors(picture.length ? picture : center, 4, detected.frame);
  const inner = palette[0] ?? centerTone;
  return { frame: detected.frame, frameSolid: detected.solid, inner, palette: palette.length ? palette : [inner] };
}

function detectFrame(samples: Sample[], centerTone: Rgb) {
  const bands: Array<[number, number]> = [
    [0, 0.07],
    [0.06, 0.13],
    [0.12, 0.2],
    [0.18, 0.28],
  ];
  let frame: Rgb | null = null;
  let solid = 0;
  for (const [start, end] of bands) {
    const colors = samples.filter((sample) => sample.edge >= start && sample.edge < end).map((sample) => sample.color);
    if (colors.length < 12) continue;
    const color = mode(colors);
    const ring = uniformity(colors, color);
    const distinct = toneDistance(color, centerTone) >= 0.15;
    if (ring < 0.48 || !distinct) {
      if (frame && ring < 0.4) break;
      continue;
    }
    if (isNeutralLight(color)) {
      if (frame && !isNeutralLight(frame)) break;
      if (!frame) {
        frame = color;
        solid = ring;
      }
      continue;
    }
    frame = color;
    solid = ring;
  }
  if (frame) return { frame, solid };
  const outer = samples.filter((sample) => sample.edge < 0.08).map((sample) => sample.color);
  const color = mode(outer.length ? outer : samples.map((sample) => sample.color));
  const ring = uniformity(outer.length ? outer : [color], color);
  return { frame: color, solid: ring >= 0.55 ? ring : ring * 0.45 };
}

function isNeutralLight(color: Rgb) {
  const max = Math.max(...color);
  const min = Math.min(...color);
  return max >= 200 && max - min <= 36;
}

function uniformity(pixels: Rgb[], color: Rgb) {
  if (!pixels.length) return 0;
  const close = pixels.filter((pixel) => toneDistance(pixel, color) <= 0.18).length;
  return close / pixels.length;
}

function topColors(pixels: Rgb[], limit: number, avoid: Rgb) {
  const counts = new Map<string, { color: Rgb; count: number }>();
  for (const color of pixels) {
    if (toneDistance(color, avoid) <= 0.16) continue;
    const key = color.join(",");
    const hit = counts.get(key);
    if (hit) hit.count += 1;
    else counts.set(key, { color, count: 1 });
  }
  const ranked = [...counts.values()].sort((a, b) => b.count - a.count);
  const picked: Rgb[] = [];
  for (const hit of ranked) {
    if (picked.some((color) => toneDistance(color, hit.color) < 0.14)) continue;
    picked.push(hit.color);
    if (picked.length >= limit) break;
  }
  return picked;
}

function quantize(red: number, green: number, blue: number): Rgb {
  const step = (channel: number) => Math.round(channel / 18) * 18;
  return [step(red), step(green), step(blue)];
}

function mode(pixels: Rgb[]) {
  const counts = new Map<string, { color: Rgb; count: number }>();
  for (const color of pixels) {
    const key = color.join(",");
    const hit = counts.get(key);
    if (hit) hit.count += 1;
    else counts.set(key, { color, count: 1 });
  }
  let best = pixels[0];
  let count = 0;
  for (const hit of counts.values()) {
    if (hit.count > count) {
      best = hit.color;
      count = hit.count;
    }
  }
  return best;
}

export function toneDistance(a: Rgb, b: Rgb) {
  return Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 180);
}

export function paletteDistance(a: Rgb[], b: Rgb[]) {
  if (!a.length || !b.length) return 0.5;
  const span = (from: Rgb[], to: Rgb[]) => from.reduce((sum, color) => sum + Math.min(...to.map((other) => toneDistance(color, other))), 0) / from.length;
  return (span(a, b) + span(b, a)) / 2;
}

export function toneBucket(color: Rgb) {
  const [red, green, blue] = color;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const light = (max + min) / 2;
  if (max - min < 32) {
    if (light < 60) return "dark";
    if (light > 190) return "light";
    return "gray";
  }
  if (red >= green && red >= blue) return green > blue + 15 ? "warm" : "red";
  if (green >= red && green >= blue) return "green";
  return red > green + 15 ? "purple" : "blue";
}
