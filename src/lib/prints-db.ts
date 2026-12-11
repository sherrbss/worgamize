import type { LibraryPhoto } from "./types";
import type { SavedWorkspace } from "./storage";

const DB_NAME = "worgamize";
const DB_VERSION = 2;
const PRINTS = "prints";
const ASSETS = "assets";
const PROJECT = "project";
const PROJECT_ID = "wall";

export type StoredAsset = {
  id: string;
  preview: Blob;
  display: Blob;
  aspect: number;
};

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PRINTS)) db.createObjectStore(PRINTS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(ASSETS)) db.createObjectStore(ASSETS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(PROJECT)) db.createObjectStore(PROJECT, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the library"));
  });
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Library request failed"));
  });
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Library request failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Library request failed"));
  });
}

export async function loadRawPrints(): Promise<unknown[]> {
  const db = await openDb();
  try {
    return await requestToPromise(db.transaction(PRINTS, "readonly").objectStore(PRINTS).getAll());
  } finally {
    db.close();
  }
}

export async function loadPrints(): Promise<LibraryPhoto[]> {
  const raw = await loadRawPrints();
  return raw
    .map(normalizePrint)
    .filter((print): print is LibraryPhoto => print != null)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function savePrint(print: LibraryPhoto) {
  await putPrints([print]);
}

export async function putPrints(prints: LibraryPhoto[]) {
  if (!prints.length) return;
  const db = await openDb();
  try {
    const transaction = db.transaction(PRINTS, "readwrite");
    const store = transaction.objectStore(PRINTS);
    for (const print of prints) store.put(storedPrint(print));
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function deletePrintRecord(id: string) {
  const db = await openDb();
  try {
    await requestToPromise(db.transaction(PRINTS, "readwrite").objectStore(PRINTS).delete(id));
  } finally {
    db.close();
  }
}

export async function getAsset(id: string): Promise<StoredAsset | null> {
  const db = await openDb();
  try {
    const raw = await requestToPromise(db.transaction(ASSETS, "readonly").objectStore(ASSETS).get(id));
    return isAsset(raw) ? raw : null;
  } finally {
    db.close();
  }
}

export async function loadAssets(): Promise<StoredAsset[]> {
  const db = await openDb();
  try {
    const raw = await requestToPromise(db.transaction(ASSETS, "readonly").objectStore(ASSETS).getAll());
    return raw.filter(isAsset);
  } finally {
    db.close();
  }
}

export async function putAsset(asset: StoredAsset) {
  await putAssets([asset]);
}

export async function putAssets(assets: StoredAsset[]) {
  if (!assets.length) return;
  const db = await openDb();
  try {
    const transaction = db.transaction(ASSETS, "readwrite");
    const store = transaction.objectStore(ASSETS);
    for (const asset of assets) store.put(asset);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function deleteAssetRecord(id: string) {
  const db = await openDb();
  try {
    await requestToPromise(db.transaction(ASSETS, "readwrite").objectStore(ASSETS).delete(id));
  } finally {
    db.close();
  }
}

export async function loadProjectRecord(): Promise<unknown> {
  const db = await openDb();
  try {
    return await requestToPromise(db.transaction(PROJECT, "readonly").objectStore(PROJECT).get(PROJECT_ID));
  } finally {
    db.close();
  }
}

let projectWrite: Promise<void> = Promise.resolve();

export function saveProjectRecord(project: SavedWorkspace) {
  const write = projectWrite.then(() => putProject(project));
  projectWrite = write.catch(() => {});
  return write;
}

async function putProject(project: SavedWorkspace) {
  const db = await openDb();
  try {
    await requestToPromise(db.transaction(PROJECT, "readwrite").objectStore(PROJECT).put({ ...project, id: PROJECT_ID }));
  } finally {
    db.close();
  }
}

function storedPrint(print: LibraryPhoto): LibraryPhoto {
  return {
    id: print.id,
    name: print.name.slice(0, 80),
    description: print.description.slice(0, 400),
    aspect: print.aspect,
    lockAspect: print.lockAspect !== false,
    framed: print.framed !== false,
    width: Math.min(240, Math.max(2, print.width)),
    height: Math.min(240, Math.max(2, print.height)),
    createdAt: print.createdAt,
  };
}

function normalizePrint(value: unknown): LibraryPhoto | null {
  if (!value || typeof value !== "object") return null;
  const print = value as Partial<LibraryPhoto> & { src?: unknown };
  if (typeof print.id !== "string") return null;
  if (typeof print.src === "string") return null;
  if (![print.aspect, print.width, print.height].every((n) => typeof n === "number" && Number.isFinite(n) && n > 0)) return null;
  return {
    id: print.id,
    name: (print.name || "Photo").slice(0, 80),
    description: typeof print.description === "string" ? print.description.slice(0, 400) : "",
    aspect: print.aspect as number,
    lockAspect: print.lockAspect !== false,
    framed: print.framed !== false,
    width: Math.min(240, Math.max(2, print.width as number)),
    height: Math.min(240, Math.max(2, print.height as number)),
    createdAt: typeof print.createdAt === "number" ? print.createdAt : 0,
  };
}

function isAsset(value: unknown): value is StoredAsset {
  if (!value || typeof value !== "object") return false;
  const asset = value as Partial<StoredAsset>;
  return (
    typeof asset.id === "string" &&
    asset.preview instanceof Blob &&
    asset.display instanceof Blob &&
    typeof asset.aspect === "number" &&
    Number.isFinite(asset.aspect) &&
    asset.aspect > 0
  );
}
