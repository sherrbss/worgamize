import { deleteAssetRecord } from "./prints-db";

type Entry = { previewUrl: string; displayUrl: string };

const cache = new Map<string, Entry>();
const held = new Set<string>();
let libraryKeep = new Set<string>();
let wallKeep = new Set<string>();
let libraryReady = false;
let wallReady = false;
let sweepTimer: number | null = null;

export function rememberAsset(id: string, preview: Blob, display: Blob) {
  putCache(id, preview, display, true);
}

export function cacheAsset(id: string, preview: Blob, display: Blob) {
  putCache(id, preview, display, false);
}

export function previewUrl(id: string) {
  return cache.get(id)?.previewUrl ?? "";
}

export function displayUrl(id: string) {
  return cache.get(id)?.displayUrl ?? "";
}

export function noteLibraryAssets(ids: Iterable<string>) {
  libraryKeep = new Set(ids);
  for (const id of libraryKeep) held.delete(id);
  libraryReady = true;
  scheduleSweep();
}

export function noteWallAssets(ids: Iterable<string>) {
  wallKeep = new Set(ids);
  for (const id of wallKeep) held.delete(id);
  wallReady = true;
  scheduleSweep();
}

function putCache(id: string, preview: Blob, display: Blob, hold: boolean) {
  const existing = cache.get(id);
  if (existing) {
    URL.revokeObjectURL(existing.previewUrl);
    URL.revokeObjectURL(existing.displayUrl);
  }
  cache.set(id, {
    previewUrl: URL.createObjectURL(preview),
    displayUrl: URL.createObjectURL(display),
  });
  if (hold) held.add(id);
}

function forgetAsset(id: string) {
  const existing = cache.get(id);
  if (!existing) return;
  URL.revokeObjectURL(existing.previewUrl);
  URL.revokeObjectURL(existing.displayUrl);
  cache.delete(id);
  held.delete(id);
}

function scheduleSweep() {
  if (!libraryReady || !wallReady || typeof window === "undefined") return;
  if (sweepTimer != null) window.clearTimeout(sweepTimer);
  sweepTimer = window.setTimeout(() => {
    sweepTimer = null;
    const keep = new Set([...libraryKeep, ...wallKeep, ...held]);
    for (const id of [...cache.keys()]) {
      if (keep.has(id)) continue;
      forgetAsset(id);
      void deleteAssetRecord(id).catch(() => {});
    }
  }, 400);
}
