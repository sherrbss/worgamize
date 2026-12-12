"use client";

import { useRef, useState, type ReactNode } from "react";
import { previewUrl } from "@/lib/assets";
import { useCatalog } from "@/lib/catalog";
import { formatFeet, formatLength, formatPair, itemLabel } from "@/lib/geometry";
import { shapeLabel } from "@/lib/room";
import { useProject } from "@/lib/project";
import { WALL_COLORS, type WallItem, type WallShape } from "@/lib/types";
import { ArrangePrints, LockGlyph } from "./ArrangePrints";
import { PieceFace } from "./faces";
import { PrintLibrary } from "./PrintLibrary";
import { LengthField, cn } from "./ui";

const SHAPES: { value: WallShape; label: string }[] = [
  { value: "single", label: "Single" },
  { value: "l-left", label: "L left" },
  { value: "l-right", label: "L right" },
  { value: "u", label: "U" },
];

function ProjectList({ onOpen }: { onOpen: () => void }) {
  const project = useProject();
  return (
    <div className="px-4 pt-4">
      <p className="font-display text-[1.7rem] leading-none text-[#221f1b]">Projects</p>
      <p className="mt-2 text-sm leading-5 text-[#746d64]">A project is a room. Its walls can stand alone, or join as an L or a U.</p>
      <ul className="mt-4 flex flex-col gap-1">
        {project.projects.map((entry) => {
          const active = entry.id === project.activeProjectId;
          return (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => {
                  project.switchProject(entry.id);
                  onOpen();
                }}
                className={cn("w-full rounded-lg px-2.5 py-2 text-left", active ? "bg-[#f6e6dc]" : "hover:bg-[#ece7de]")}
              >
                <span className="block truncate text-sm text-[#221f1b]">{entry.name}</span>
                <span className="block text-xs text-[#746d64]">{shapeLabel(entry.shape)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className="mt-3 w-full rounded-full bg-[#221f1b] px-3 py-2 text-sm text-[#f6f3ed] hover:bg-[#3a342c]"
        onClick={() => {
          project.newProject();
          onOpen();
        }}
      >
        New project
      </button>
    </div>
  );
}

export function Library({ openId, onOpenPrint }: { openId: string | null; onOpenPrint: (id: string) => void }) {
  const project = useProject();
  const catalog = useCatalog();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const activeSegment = project.segments.find((segment) => segment.id === project.activeSegmentId) ?? project.segments[0];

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

  if (browsing) {
    return (
      <aside className="flex h-full min-h-0 flex-col overflow-hidden border-r border-[#e3ddd3] bg-[#f6f3ed]">
        <div className="min-h-0 flex-1 overflow-y-auto pb-4">
          <ProjectList onOpen={() => setBrowsing(false)} />
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden border-r border-[#e3ddd3] bg-[#f6f3ed]">
      <div className="shrink-0 px-4 pt-4">
        <p className="text-xs text-[#746d64]">
          <button type="button" className="text-[#a24b2c] underline-offset-2 hover:underline" onClick={() => setBrowsing(true)}>
            Projects
          </button>
          <span> / </span>
          <span className="text-[#221f1b]">{project.projectName}</span>
        </p>
        <h2 className="mt-1 truncate font-display text-[1.7rem] leading-none text-[#221f1b]">{project.projectName}</h2>
        <div className="mt-4">
          <span className="mb-1 block text-[10px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Shape</span>
          <div role="group" aria-label="Shape" className="grid grid-cols-4 gap-1">
            {SHAPES.map((shape) => {
              const active = shape.value === project.shape;
              return (
                <button
                  key={shape.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => project.setShape(shape.value)}
                  className={cn("rounded-md px-1 py-1 text-xs", active ? "bg-[#221f1b] text-[#f6f3ed]" : "bg-[#ece7de] text-[#221f1b] hover:bg-[#e3ddd3]")}
                >
                  {shape.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-xs leading-4 text-[#746d64]">{shapeLabel(project.shape)}. The plan shows the walls side by side. The room joins them.</p>
        </div>
        {project.segments.length > 1 ? (
          <div className="mt-3 flex gap-1">
            {project.segments.map((segment) => {
              const active = segment.id === project.activeSegmentId;
              return (
                <button
                  key={segment.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => project.selectSegment(segment.id)}
                  className={cn("rounded-full px-2.5 py-1 text-xs", active ? "bg-[#221f1b] text-[#f6f3ed]" : "bg-[#ece7de] text-[#221f1b] hover:bg-[#e3ddd3]")}
                >
                  {segment.name}
                </button>
              );
            })}
          </div>
        ) : null}
        <p className="mt-2 text-sm leading-5 text-[#746d64]">
          Width and height of {project.segments.length > 1 ? `the ${activeSegment?.name.toLowerCase()} wall` : "the wall you’re hanging on"}.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <LengthField key={`${project.activeProjectId}-${project.activeSegmentId}-width`} label="Width" inches={project.wall.width} min={24} max={480} onChange={(width) => project.setWall({ width })} />
          <LengthField key={`${project.activeProjectId}-${project.activeSegmentId}-height`} label="Height" inches={project.wall.height} min={24} max={480} onChange={(height) => project.setWall({ height })} />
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
      <ArrangePrints>
      <div className="border-t border-[#e3ddd3] px-4 py-3">
        <div className="flex items-baseline justify-between">
          <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">On the wall</p>
          <span className="text-xs text-[#746d64]">{project.allItems.length}</span>
        </div>
        {project.allItems.length === 0 ? (
          <p className="mt-3 text-sm leading-5 text-[#746d64]">Nothing hung yet. Drag a print from the library, or add a piece.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {[...project.allItems].reverse().map((item) => { 
              const segment = project.segments.find((entry) => entry.items.some((piece) => piece.id === item.id));
              return (
              <li key={item.id} className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => project.select(item.id)}
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left",
                    item.id === project.selectedId || project.selectedIds.includes(item.id) ? "bg-[#f6e6dc]" : "hover:bg-[#ece7de]",
                  )}
                >
                  <Thumbnail item={item} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-[#221f1b]">{itemLabel(item)}</span>
                    <span className="block text-xs text-[#746d64]">
                      {item.type === "shelf" || item.type === "cabinet" || item.type === "blank"
                        ? `${formatPair(item.width, item.height, project.unit)} · ${formatLength(item.depth, project.unit)} deep`
                        : formatPair(item.width, item.height, project.unit)}
                      {project.segments.length > 1 && segment ? ` · ${segment.name}` : ""}
                    </span>
                  </span>
                </button>
                <WallLock item={item} />
              </li>
              );
            })}
          </ul>
        )}
      </div>
      </ArrangePrints>
      <div className="shrink-0 border-t border-[#e3ddd3] px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs leading-5 text-[#746d64]">Prints and these projects stay in this browser.</p>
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

function WallLock({ item }: { item: WallItem }) {
  const project = useProject();
  if (item.type !== "photo") {
    return (
      <span title="Stays put when you randomize" className="grid h-8 w-8 shrink-0 place-items-center text-[#746d64]">
        <LockGlyph />
      </span>
    );
  }
  const locked = item.locked;
  return (
    <button
      type="button"
      aria-label={locked ? `Unlock ${item.name}` : `Lock ${item.name}`}
      aria-pressed={locked}
      title={locked ? "Unlock" : "Lock"}
      onClick={() => {
        project.commit();
        project.updateItem(item.id, { locked: !locked });
      }}
      className={cn(
        "grid h-8 w-8 shrink-0 place-items-center rounded-full",
        locked ? "bg-[#221f1b] text-[#f6f3ed]" : "text-[#746d64] hover:bg-[#ece7de] hover:text-[#221f1b]",
      )}
    >
      <LockGlyph />
    </button>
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
