"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { previewUrl } from "@/lib/assets";
import { useCatalog } from "@/lib/catalog";
import { formatFeet, formatLength, formatPair, itemLabel } from "@/lib/geometry";
import { useProject } from "@/lib/project";
import { WALL_COLORS, type WallItem } from "@/lib/types";
import { PieceFace } from "./faces";
import { PrintLibrary } from "./PrintLibrary";
import { LengthField, cn } from "./ui";

function WallMenu() {
  const project = useProject();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex max-w-full items-center gap-1.5 font-display text-[1.7rem] leading-none text-[#221f1b]"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="truncate">{project.wallName}</span>
        <svg viewBox="0 0 12 12" aria-hidden="true" className="mt-1 h-3 w-3 shrink-0">
          <path d="M2.2 4.4 6 8.2l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div role="listbox" aria-label="Walls" className="absolute top-full left-0 z-30 mt-2 w-56 rounded-xl bg-white p-1 shadow-[0_12px_32px_rgba(40,30,20,0.16)] ring-1 ring-black/5">
          {project.walls.map((wall) => {
            const active = wall.id === project.activeWallId;
            return (
              <button
                key={wall.id}
                type="button"
                role="option"
                aria-selected={active}
                className={cn("flex w-full items-center rounded-lg px-2.5 py-2 text-left text-sm text-[#221f1b]", active ? "bg-[#f6e6dc]" : "hover:bg-[#f6f3ed]")}
                onClick={() => {
                  project.switchWall(wall.id);
                  setOpen(false);
                }}
              >
                <span className="truncate">{wall.name}</span>
              </button>
            );
          })}
          <div className="my-1 border-t border-[#e3ddd3]" />
          <button
            type="button"
            className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-sm text-[#221f1b] hover:bg-[#f6f3ed]"
            onClick={() => {
              project.newWall();
              setOpen(false);
            }}
          >
            New wall
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function Library({ openId, onOpenPrint }: { openId: string | null; onOpenPrint: (id: string) => void }) {
  const project = useProject();
  const catalog = useCatalog();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onFiles(files: File[]) {
    const result = await catalog.addFiles(files);
    const message = !result.added && result.skipped
      ? "Couldn’t read those images."
      : result.skipped
        ? "A few files were skipped. The rest are in the library."
        : result.added
          ? result.added === 1
            ? "Added to the library."
            : `Added ${result.added} prints to the library.`
          : "The library is still opening.";
    setNotice(message);
    window.setTimeout(() => setNotice((current) => (current === message ? null : current)), 2600);
  }

  return (
    <aside className="flex h-full min-h-0 flex-col border-r border-[#e3ddd3] bg-[#f6f3ed]">
      <div className="shrink-0 px-4 pt-4">
        <WallMenu />
        <p className="mt-2 text-sm leading-5 text-[#746d64]">Width and height of the wall you’re hanging on.</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <LengthField key={`${project.activeWallId}-width`} label="Width" inches={project.wall.width} min={24} max={480} onChange={(width) => project.setWall({ width })} />
          <LengthField key={`${project.activeWallId}-height`} label="Height" inches={project.wall.height} min={24} max={480} onChange={(height) => project.setWall({ height })} />
        </div>
        {project.unit === "in" ? (
          <p className="mt-2 text-xs text-[#746d64]">
            {formatFeet(project.wall.width)} × {formatFeet(project.wall.height)}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {WALL_COLORS.map((swatch) => {
            const active = project.wall.color.toLowerCase() === swatch.value.toLowerCase();
            return (
              <button
                key={swatch.name}
                type="button"
                title={swatch.name}
                aria-label={swatch.name}
                aria-pressed={active}
                onClick={() => {
                  project.commit();
                  project.setWall({ color: swatch.value });
                }}
                className={cn("h-6 w-6 rounded-full border", active ? "border-[#221f1b]" : "border-black/10")}
                style={{ background: swatch.value, boxShadow: active ? "inset 0 0 0 2px white" : undefined }}
              />
            );
          })}
          <label className="relative h-6 w-6 cursor-pointer" title="Custom color">
            <span className="sr-only">Custom wall color</span>
            <input
              type="color"
              value={toColorInput(project.wall.color)}
              aria-label="Custom wall color"
              className="color-input absolute inset-0 h-6 w-6 cursor-pointer opacity-0"
              onFocus={() => project.commit()}
              onChange={(event) => project.setWall({ color: event.target.value })}
              onBlur={() => project.discardIfNoChange()}
            />
            <span
              className="pointer-events-none absolute inset-0 rounded-full border border-black/10"
              style={{ background: conicGradient }}
            />
          </label>
        </div>

        <p className="mt-6 text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Add</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <AddTile label="Photo" hint="Library" onClick={() => inputRef.current?.click()}>
            <PhotoIcon />
          </AddTile>
          <AddTile
            label="TV"
            hint='65"'
            onClick={() => {
              const message = project.addTv();
              setNotice(message);
            }}
          >
            <TvIcon />
          </AddTile>
          <AddTile
            label="Window"
            hint="Any size"
            onClick={() => {
              project.addWindow();
              setNotice(null);
            }}
          >
            <WindowIcon />
          </AddTile>
          <AddTile
            label="Shelf"
            hint="Floating"
            onClick={() => {
              project.addShelf();
              setNotice(null);
            }}
          >
            <ShelfIcon />
          </AddTile>
          <AddTile
            label="Cabinet"
            hint="On the floor"
            onClick={() => {
              project.addCabinet();
              setNotice(null);
            }}
          >
            <CabinetIcon />
          </AddTile>
          <AddTile
            label="Blank"
            hint="Open space"
            onClick={() => {
              project.addBlank();
              setNotice(null);
            }}
          >
            <BlankIcon />
          </AddTile>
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
        {notice ? <p className="mt-2 text-xs leading-5 text-[#a24b2c]">{notice}</p> : null}
      </div>
      <PrintLibrary openId={openId} onOpen={onOpenPrint} onUpload={() => inputRef.current?.click()} />
      <div className="max-h-[34%] min-h-0 overflow-y-auto border-t border-[#e3ddd3] px-4 py-3">
        <div className="flex items-baseline justify-between">
          <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">On the wall</p>
          <span className="text-xs text-[#746d64]">{project.items.length}</span>
        </div>
        {project.items.length === 0 ? (
          <p className="mt-3 text-sm leading-5 text-[#746d64]">Nothing hung yet. Drag a print from the library, or add a piece.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {[...project.items].reverse().map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => project.select(item.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left",
                    item.id === project.selectedId ? "bg-[#f6e6dc]" : "hover:bg-[#ece7de]",
                  )}
                >
                  <Thumbnail item={item} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-[#221f1b]">{itemLabel(item)}</span>
                    <span className="block text-xs text-[#746d64]">
                      {item.type === "shelf" || item.type === "cabinet" || item.type === "blank"
                        ? `${formatPair(item.width, item.height, project.unit)} · ${formatLength(item.depth, project.unit)} deep`
                        : formatPair(item.width, item.height, project.unit)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t border-[#e3ddd3] px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs leading-5 text-[#746d64]">Prints and these walls stay in this browser.</p>
          <button
            type="button"
            className="shrink-0 text-xs text-[#746d64] underline-offset-2 hover:text-[#221f1b] hover:underline disabled:opacity-40"
            disabled={!project.items.length}
            onClick={() => {
              if (window.confirm("Clear every piece off the wall?")) project.clear();
            }}
          >
            Clear wall
          </button>
        </div>
        {project.persistWarning ? <p className="mt-1 text-xs leading-5 text-[#a24b2c]">{project.persistWarning}</p> : null}
      </div>
    </aside>
  );
}

function Thumbnail({ item }: { item: WallItem }) {
  if (item.type === "photo") {
    const src = previewUrl(item.assetId);
    return (
      <span className="grid h-11 w-11 shrink-0 overflow-hidden rounded-md bg-[#e7e2d8]">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" draggable={false} decoding="async" className="h-full w-full object-contain" />
        ) : null}
      </span>
    );
  }
  const scale = 40 / Math.max(item.width, item.height);
  return (
    <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md bg-[#e7e2d8]">
      <span
        className="relative"
        style={{
          width: item.width * scale,
          height: item.type === "shelf" ? Math.max(item.height * scale, 3) : item.height * scale,
        }}
      >
        <PieceFace item={item} scale={scale} />
      </span>
    </span>
  );
}

function AddTile({
  label,
  hint,
  onClick,
  children,
}: {
  label: string;
  hint: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-xl border border-[#e3ddd3] bg-white px-2.5 py-2.5 text-left hover:border-[#cfc6b8]"
    >
      <span className="text-[#221f1b]">{children}</span>
      <span>
        <span className="block text-sm text-[#221f1b]">{label}</span>
        <span className="block text-[11px] text-[#746d64]">{hint}</span>
      </span>
    </button>
  );
}

function toColorInput(color: string) {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#f3efe7";
}

const conicGradient = "conic-gradient(#f3efe7, #c9d2c4, #d7b5a0, #8aa4b5, #2c3338, #f3efe7)";

function PhotoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="2" y="3.5" width="14" height="11" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2.5 12.5 6.2 9l2.4 2.2 2.1-1.8L15.2 13" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function TvIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="2" y="4" width="14" height="9.5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M7 15.2h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function ShelfIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M2.5 8.2h13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M3.2 8.2v1.6M14.8 8.2v1.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function CabinetIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="2.5" y="3" width="13" height="12" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9 3.4v11.2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function BlankIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="12" height="12" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5 13 13 5M7.5 14.2 14.2 7.5M3.8 10.5l6.7-6.7" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

function WindowIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="3" y="2.5" width="12" height="12" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9 2.8v11.4M3.2 8.5h11.6" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
