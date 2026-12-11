"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { noteLibraryAssets, rememberAsset } from "./assets";
import { boot } from "./boot";
import { defaultPrintSize, newId } from "./geometry";
import { readImageFiles } from "./images";
import { deletePrintRecord, putAssets, putPrints, savePrint } from "./prints-db";
import type { LibraryPhoto } from "./types";

type CatalogSnapshot = {
  ready: boolean;
  prints: LibraryPhoto[];
  warning: string | null;
  focusId: string | null;
};

const serverSnapshot: CatalogSnapshot = { ready: false, prints: [], warning: null, focusId: null };
let snapshot: CatalogSnapshot = serverSnapshot;
const listeners = new Set<() => void>();
const dirty = new Set<string>();
let started = false;
let saveTimer: number | null = null;

function emit(next: CatalogSnapshot) {
  snapshot = next;
  if (next.ready) noteLibraryAssets(next.prints.map((print) => print.id));
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function ensureLoaded() {
  if (started || typeof indexedDB === "undefined") return;
  started = true;
  boot().then(
    (result) => emit({ ready: true, prints: result.prints, warning: null, focusId: null }),
    () => emit({ ready: true, prints: [], warning: "The library couldn’t be read from this browser.", focusId: null }),
  );
}

function scheduleSave() {
  if (saveTimer != null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    const saving = snapshot.prints.filter((print) => dirty.has(print.id));
    saving.forEach((print) => dirty.delete(print.id));
    for (const print of saving) {
      void savePrint(print).catch(() => {
        emit({ ...snapshot, warning: "This library is too large to save in the browser. It will stay until you refresh." });
      });
    }
  }, 300);
}

function mutate(id: string, recipe: (print: LibraryPhoto) => LibraryPhoto) {
  const prints = snapshot.prints.map((print) => (print.id === id ? recipe(print) : print));
  dirty.add(id);
  emit({ ...snapshot, prints, warning: null });
  scheduleSave();
}

export async function addPrintFiles(files: File[]) {
  if (!snapshot.ready) return { added: 0, skipped: 0 };
  const { images, skipped } = await readImageFiles(files);
  if (!images.length) return { added: 0, skipped };
  const createdAt = Date.now();
  const assets = images.map((image) => ({
    id: newId(),
    preview: image.preview,
    display: image.display,
    aspect: image.aspect,
    name: image.name,
  }));
  try {
    await putAssets(assets.map(({ id, preview, display, aspect }) => ({ id, preview, display, aspect })));
  } catch {
    return { added: 0, skipped: skipped + images.length };
  }
  for (const asset of assets) rememberAsset(asset.id, asset.preview, asset.display);
  const prints = assets.map((asset, index) => {
    const size = defaultPrintSize(asset.aspect);
    const print: LibraryPhoto = {
      id: asset.id,
      name: asset.name,
      description: "",
      aspect: asset.aspect,
      lockAspect: true,
      framed: true,
      width: size.width,
      height: size.height,
      createdAt: createdAt - index,
    };
    return print;
  });
  let warning: string | null = null;
  try {
    await putPrints(prints);
  } catch {
    warning = "This library is too large to save in the browser. It will stay until you refresh.";
    for (const print of prints) dirty.add(print.id);
  }
  emit({
    ...snapshot,
    prints: [...prints, ...snapshot.prints],
    warning,
    focusId: prints[0]?.id ?? snapshot.focusId,
  });
  if (warning) scheduleSave();
  return { added: prints.length, skipped };
}

export function updateLibraryPrint(id: string, patch: { name?: string; description?: string; lockAspect?: boolean; framed?: boolean }) {
  mutate(id, (print) => {
    const lockAspect = patch.lockAspect ?? print.lockAspect;
    const aspect = patch.lockAspect && !print.lockAspect ? print.width / Math.max(print.height, 0.01) : print.aspect;
    return {
      ...print,
      name: patch.name != null ? patch.name.slice(0, 80) : print.name,
      description: patch.description != null ? patch.description.slice(0, 400) : print.description,
      lockAspect,
      aspect,
      framed: patch.framed ?? print.framed !== false,
    };
  });
}

export function resizeLibraryPrint(id: string, size: { width?: number; height?: number }) {
  mutate(id, (print) => resizePrint(print, size));
}

export function removeLibraryPrint(id: string) {
  dirty.delete(id);
  emit({
    ...snapshot,
    prints: snapshot.prints.filter((print) => print.id !== id),
    focusId: snapshot.focusId === id ? null : snapshot.focusId,
  });
  void deletePrintRecord(id).catch(() => {
    emit({ ...snapshot, warning: "Couldn’t remove that print from this browser’s library." });
  });
}

export function useCatalog() {
  useEffect(() => {
    ensureLoaded();
  }, []);
  const current = useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot);
  return useMemo(
    () => ({
      ...current,
      addFiles: addPrintFiles,
      updatePrint: updateLibraryPrint,
      resizePrint: resizeLibraryPrint,
      removePrint: removeLibraryPrint,
    }),
    [current],
  );
}

function resizePrint(print: LibraryPhoto, size: { width?: number; height?: number }): LibraryPhoto {
  const width = Math.min(240, Math.max(2, size.width ?? print.width));
  const height = Math.min(240, Math.max(2, size.height ?? print.height));
  return { ...print, width, height };
}
