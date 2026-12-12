import { cacheAsset } from "./assets";
import { newId, normalizeRotation } from "./geometry";
import { blobsFromDataUrl, yieldToMain } from "./images";
import {
  getAsset,
  loadAssets,
  loadPrints,
  loadProjectRecord,
  loadRawPrints,
  putAsset,
  savePrint,
  saveProjectRecord,
} from "./prints-db";
import {
  dropLegacyProject,
  frameOrDefault,
  LEGACY_PROJECT_KEY,
  parseWorkspace,
  readLegacyProject,
  type LegacyPhoto,
  type SavedWorkspace,
} from "./storage";
import type { LibraryPhoto, PhotoItem, WallItem } from "./types";

const CHUNK = 8;

export type BootResult = {
  prints: LibraryPhoto[];
  workspace: SavedWorkspace | null;
  persist: boolean;
  warning: string | null;
};

let bootPromise: Promise<BootResult> | null = null;

export function boot(): Promise<BootResult> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve({ prints: [], workspace: null, persist: true, warning: null });
  }
  if (!bootPromise) {
    bootPromise = runBoot().catch((error: unknown) => {
      bootPromise = null;
      throw error;
    });
  }
  return bootPromise;
}

async function runBoot(): Promise<BootResult> {
  const srcToId = await migratePrints();
  const wall = await migrateWall(srcToId);
  const assets = await loadAssets();
  for (const asset of assets) cacheAsset(asset.id, asset.preview, asset.display);
  const prints = await loadPrints();
  const workspace = parseWorkspace(await loadProjectRecord());
  return { prints, workspace, persist: wall.persist, warning: wall.warning };
}

async function migratePrints() {
  const srcToId = new Map<string, string>();
  const raw = await loadRawPrints();
  let converted = 0;
  for (const value of raw) {
    const print = asLegacyPrint(value);
    if (!print) continue;
    if (converted > 0 && converted % CHUNK === 0) await yieldToMain();
    converted += 1;
    try {
      const existing = await getAsset(print.id);
      if (!existing) {
        const encoded = await blobsFromDataUrl(print.src);
        await putAsset({ id: print.id, preview: encoded.preview, display: encoded.display, aspect: encoded.aspect });
      }
      await savePrint({
        id: print.id,
        name: print.name,
        description: print.description,
        aspect: print.aspect,
        lockAspect: print.lockAspect,
        framed: print.framed,
        width: print.width,
        height: print.height,
        createdAt: print.createdAt,
      });
      srcToId.set(print.src, print.id);
    } catch {
      /* Leave the data URL in place so the next launch can try again. */
    }
  }
  return srcToId;
}

async function migrateWall(srcToId: Map<string, string>): Promise<{ persist: boolean; warning: string | null }> {
  let legacy: ReturnType<typeof readLegacyProject>;
  try {
    legacy = readLegacyProject();
  } catch {
    return { persist: false, warning: "The wall couldn’t be read from this browser." };
  }
  if (!legacy) {
    const raw = readRawLegacy();
    if (raw) dropLegacyProject();
    return { persist: true, warning: null };
  }
  const existing = parseWorkspace(await loadProjectRecord());
  if (existing) {
    dropLegacyProject();
    return { persist: true, warning: null };
  }
  try {
    const items: WallItem[] = [];
    let converted = 0;
    for (const item of legacy.items) {
      if (item.type !== "photo") {
        items.push(item);
        continue;
      }
      if (converted > 0 && converted % CHUNK === 0) await yieldToMain();
      converted += 1;
      const photo = await hangablePhoto(item, srcToId);
      if (photo) items.push(photo);
    }
    await saveProjectRecord({
      activeId: "wall",
      projects: [
        {
          id: "wall",
          name: "The wall",
          shape: "single",
          unit: legacy.unit,
          showGaps: legacy.showGaps,
          view: legacy.view,
          walls: [
            {
              id: "wall",
              role: "back",
              name: "Wall",
              wall: legacy.wall,
              items,
            },
          ],
        },
      ],
    });
    dropLegacyProject();
    return { persist: true, warning: null };
  } catch {
    return { persist: false, warning: "The wall couldn’t be read from this browser." };
  }
}

async function hangablePhoto(item: LegacyPhoto, srcToId: Map<string, string>): Promise<PhotoItem | null> {
  try {
    let assetId = srcToId.get(item.src);
    if (!assetId) {
      assetId = newId();
      const encoded = await blobsFromDataUrl(item.src);
      await putAsset({ id: assetId, preview: encoded.preview, display: encoded.display, aspect: encoded.aspect });
      srcToId.set(item.src, assetId);
    }
    return {
      id: item.id,
      type: "photo",
      name: item.name || "Photo",
      description: item.description || "",
      assetId,
      aspect: item.aspect > 0 ? item.aspect : item.width / Math.max(item.height, 1),
      lockAspect: item.lockAspect !== false,
      framed: typeof item.framed === "boolean" ? item.framed : frameOrDefault(item.frame) !== "none",
      frame: frameOrDefault(item.frame),
      mat: (typeof item.framed === "boolean" ? item.framed : frameOrDefault(item.frame) !== "none") && item.mat !== false,
      locked: item.locked === true,
      rotation: normalizeRotation(item.rotation),
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
    };
  } catch {
    return null;
  }
}

function readRawLegacy() {
  try {
    return localStorage.getItem(LEGACY_PROJECT_KEY);
  } catch {
    return null;
  }
}

function asLegacyPrint(value: unknown): (LibraryPhoto & { src: string }) | null {
  if (!value || typeof value !== "object") return null;
  const print = value as Partial<LibraryPhoto> & { src?: unknown };
  if (typeof print.id !== "string" || typeof print.src !== "string" || !print.src.startsWith("data:image/")) return null;
  if (![print.aspect, print.width, print.height].every((n) => typeof n === "number" && Number.isFinite(n) && n > 0)) return null;
  return {
    id: print.id,
    name: (print.name || "Photo").slice(0, 80),
    description: typeof print.description === "string" ? print.description.slice(0, 400) : "",
    src: print.src,
    aspect: print.aspect as number,
    lockAspect: print.lockAspect !== false,
    framed: print.framed !== false,
    width: Math.min(240, Math.max(2, print.width as number)),
    height: Math.min(240, Math.max(2, print.height as number)),
    createdAt: typeof print.createdAt === "number" ? print.createdAt : 0,
  };
}
