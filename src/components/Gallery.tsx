"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { displayUrl } from "@/lib/assets";
import { useCatalog } from "@/lib/catalog";
import { formatPair } from "@/lib/geometry";
import { useProject } from "@/lib/project";
import type { LibraryPhoto } from "@/lib/types";

const GAP = 14;
const SCALE_KEY = "worgamize.gallery.scale";
const SCALE_EVENT = "worgamize-gallery-scale";

function clampScale(value: number) {
  if (!Number.isFinite(value)) return 100;
  const stepped = Math.round(value / 5) * 5;
  return Math.min(100, Math.max(30, stepped));
}

function readScale() {
  try {
    const raw = localStorage.getItem(SCALE_KEY);
    if (raw == null || raw.trim() === "") return 100;
    return clampScale(Number(raw));
  } catch {
    return 100;
  }
}

function writeScale(value: number) {
  const next = clampScale(value);
  try {
    localStorage.setItem(SCALE_KEY, String(next));
  } catch {
    // The slider still works for this visit when storage is blocked.
  }
  window.dispatchEvent(new Event(SCALE_EVENT));
}

function subscribeScale(onChange: () => void) {
  window.addEventListener(SCALE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SCALE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

type GallerySort = "added" | "name" | "width" | "height" | "size";

export function Gallery({
  onOpen,
  picking,
  picked,
  onTogglePicking,
  onTogglePrint,
}: {
  onOpen: (id: string) => void;
  picking: boolean;
  picked: string[];
  onTogglePicking: () => void;
  onTogglePrint: (id: string) => void;
}) {
  const catalog = useCatalog();
  const project = useProject();
  const frameRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [width, setWidth] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [sort, setSort] = useState<GallerySort>("added");
  const zoom = useSyncExternalStore(subscribeScale, readScale, () => 100);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    setWidth(node.clientWidth);
    return () => observer.disconnect();
  }, []);

  const rows = useMemo(
    () => packRows(sortedPrints(catalog.prints, sort), Math.max(0, width - 40), zoom / 100),
    [catalog.prints, sort, width, zoom],
  );
  const onWall = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of project.allItems) {
      if (item.type !== "photo") continue;
      counts.set(item.assetId, (counts.get(item.assetId) ?? 0) + 1);
    }
    return counts;
  }, [project.allItems]);

  async function onFiles(files: File[]) {
    const result = await catalog.addFiles(files);
    const message = !result.added && result.skipped
      ? "Couldn’t read those images."
      : result.skipped
        ? "A few files were skipped. The rest are in the gallery."
        : result.added
          ? result.added === 1
            ? "Added to the gallery."
            : `Added ${result.added} prints to the gallery.`
          : "The library is still opening.";
    setNotice(message);
    window.setTimeout(() => setNotice((current) => (current === message ? null : current)), 2600);
  }

  return (
    <div ref={frameRef} className="h-full min-h-0 overflow-y-auto bg-[#e6e1d6] px-5 py-5">
      <div className="mb-5 flex items-baseline justify-between gap-3">
        <div>
          <p className="font-display text-[1.7rem] leading-none text-[#221f1b]">Gallery</p>
          <p className="mt-2 text-sm text-[#746d64]">
            {catalog.ready
              ? `${catalog.prints.length} ${catalog.prints.length === 1 ? "print" : "prints"}, drawn at their sizes.`
              : "Opening the library…"}
          </p>
          {catalog.ready && onWall.size ? (
            <p className="mt-1 text-sm text-[#221f1b]">
              {onWall.size === 1 ? "1 is on the wall." : `${onWall.size} are on the wall.`}
            </p>
          ) : null}
          <button
            type="button"
            aria-pressed={picking}
            disabled={!catalog.ready}
            onClick={onTogglePicking}
            className={
              picking
                ? "mt-3 rounded-full bg-[#221f1b] px-3 py-1 text-sm text-[#f6f3ed]"
                : "mt-3 rounded-full bg-white px-3 py-1 text-sm text-[#221f1b] ring-1 ring-[#e3ddd3] hover:ring-[#cfc6b8] disabled:opacity-40"
            }
          >
            {picking ? "Selecting" : "Select"}
          </button>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-[#746d64]">
            Scale
            <input
              type="range"
              min={30}
              max={100}
              step={5}
              value={zoom}
              disabled={!catalog.ready}
              aria-valuetext={`${zoom}%`}
              onChange={(event) => writeScale(Number(event.target.value))}
              className="w-24 accent-[#a24b2c] disabled:opacity-40"
            />
            <span className="w-9 tabular-nums">{zoom}%</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-[#746d64]">
            Sort by
            <select
              value={sort}
              disabled={!catalog.ready}
              onChange={(event) => setSort(event.target.value as GallerySort)}
              className="rounded-lg border border-[#e3ddd3] bg-white px-2 py-1 text-sm text-[#221f1b] disabled:opacity-40"
            >
              <option value="added">Added at</option>
              <option value="name">Name</option>
              <option value="width">Width</option>
              <option value="height">Height</option>
              <option value="size">Size (area)</option>
            </select>
          </label>
          <button
            type="button"
            className="text-sm text-[#a24b2c] underline-offset-2 hover:underline disabled:opacity-40"
            disabled={!catalog.ready}
            onClick={() => inputRef.current?.click()}
          >
            Upload
          </button>
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) void onFiles(files);
        }}
      />
      {notice ? <p className="mb-3 text-xs text-[#a24b2c]">{notice}</p> : null}
      {catalog.warning ? <p className="mb-3 text-xs text-[#a24b2c]">{catalog.warning}</p> : null}
      {catalog.ready && catalog.prints.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full rounded-2xl border border-dashed border-[#d5cec3] bg-white/50 px-3 py-16 text-sm text-[#746d64] hover:border-[#a24b2c] hover:text-[#221f1b]"
        >
          Upload photos
        </button>
      ) : (
        <div className="flex flex-col gap-5">
          {rows.map((row) => (
            <div key={row.map((tile) => tile.print.id).join("-")} className="flex items-end gap-3.5">
              {row.map((tile) => (
                <button
                  key={tile.print.id}
                  type="button"
                  aria-pressed={picking && picked.includes(tile.print.id)}
                  onClick={() => (picking ? onTogglePrint(tile.print.id) : onOpen(tile.print.id))}
                  className="block shrink-0 text-left"
                  style={{ width: tile.width }}
                >
                  <span
                    className={
                      picking && picked.includes(tile.print.id)
                        ? "relative block overflow-hidden bg-white shadow-[0_10px_24px_rgba(40,30,20,0.16)] ring-2 ring-[#a24b2c] ring-offset-2"
                        : "relative block overflow-hidden bg-white shadow-[0_10px_24px_rgba(40,30,20,0.16)]"
                    }
                    style={{ height: tile.height }}
                  >
                    <TileImage id={tile.print.id} />
                    <OnWall count={onWall.get(tile.print.id) ?? 0} />
                  </span>
                  <span className="mt-1.5 block truncate text-sm text-[#221f1b]">{tile.print.name.trim() || "Photo"}</span>
                  <span className="block text-xs text-[#746d64]">{formatPair(tile.print.width, tile.print.height, project.unit)}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function OnWall({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="pointer-events-none absolute top-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-[#221f1b]/90 px-2 py-0.5 text-[11px] leading-4 text-[#f6f3ed]">
      {count === 1 ? "On wall" : `On wall ×${count}`}
    </span>
  );
}

function TileImage({ id }: { id: string }) {
  const src = displayUrl(id);
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" draggable={false} decoding="async" className="h-full w-full object-fill" />
  );
}

function sortedPrints(prints: LibraryPhoto[], sort: GallerySort) {
  return [...prints].sort((a, b) => {
    const byName = printName(a).localeCompare(printName(b), undefined, { sensitivity: "base", numeric: true });
    const newest = b.createdAt - a.createdAt;
    if (sort === "added") return newest || byName;
    if (sort === "name") return byName || newest;
    const delta = sort === "width" ? b.width - a.width : sort === "height" ? b.height - a.height : b.width * b.height - a.width * a.height;
    return delta || byName || newest;
  });
}

function printName(print: LibraryPhoto) {
  return print.name.trim() || "Photo";
}

function packRows(prints: LibraryPhoto[], inner: number, zoom: number) {
  if (!prints.length || inner < 48) return [];
  const maxW = Math.max(...prints.map((print) => print.width));
  const avgW = prints.reduce((sum, print) => sum + print.width, 0) / prints.length;
  const across = prints.length === 1 ? 1.4 : 3;
  let scale = (inner - GAP * (across - 1)) / (avgW * across);
  if (maxW * scale > inner) scale = inner / maxW;
  const minEdge = Math.min(...prints.map((print) => Math.max(print.width, print.height)));
  if (minEdge * scale < 88 && (88 / minEdge) * maxW <= inner) scale = 88 / minEdge;
  scale *= zoom;

  const rows: { print: LibraryPhoto; width: number; height: number }[][] = [];
  let row: { print: LibraryPhoto; width: number; height: number }[] = [];
  let used = 0;
  for (const print of prints) {
    const tile = {
      print,
      width: Math.round(Math.max(16, print.width * scale)),
      height: Math.round(Math.max(16, print.height * scale)),
    };
    if (row.length && used + GAP + tile.width > inner) {
      rows.push(row);
      row = [];
      used = 0;
    }
    row.push(tile);
    used += tile.width + (row.length > 1 ? GAP : 0);
  }
  if (row.length) rows.push(row);
  return rows;
}
