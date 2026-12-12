"use client";

import { formatLength, formatPair, itemLabel, photoRotation, resizeAroundCenter, tvBox } from "@/lib/geometry";
import { useCatalog } from "@/lib/catalog";
import { useProject } from "@/lib/project";
import {
  PIECE_COLORS,
  TV_SIZES,
  type CabinetItem,
  type FrameStyle,
  type LibraryPhoto,
  type PaneLayout,
  type PhotoItem,
  type ShelfItem,
  type TvItem,
  type WallItem,
  type WindowItem,
} from "@/lib/types";
import type { ReactNode } from "react";
import { AreaRandomize } from "./ArrangePrints";
import { FieldLabel, LengthField, Segmented, cn } from "./ui";

export function Inspector({
  libraryPrint,
  onLibraryClose,
  onHangLibraryPrint,
  picking,
  onHangPicked,
  onDeletePicked,
}: {
  libraryPrint: LibraryPhoto | null;
  onLibraryClose: () => void;
  onHangLibraryPrint: (print: LibraryPhoto) => void;
  picking: string[] | null;
  onHangPicked: () => void;
  onDeletePicked: () => void;
}) {
  const project = useProject();
  const item = project.selected;
  const pickedPhotos = project.allItems.filter((entry): entry is PhotoItem => entry.type === "photo" && project.selectedIds.includes(entry.id));

  if (picking) {
    return <GalleryPickPanel ids={picking} onHang={onHangPicked} onDelete={onDeletePicked} />;
  }

  if (libraryPrint) {
    return <LibraryPrintPanel print={libraryPrint} onClose={onLibraryClose} onHang={onHangLibraryPrint} />;
  }

  if (project.area) {
    return (
      <aside className="min-h-0 overflow-y-auto border-l border-[#e3ddd3] bg-[#f6f3ed] px-5 py-5">
        <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Area</p>
        <h2 className="font-display text-[1.7rem] leading-tight text-[#221f1b]">This area</h2>
        <p className="mt-3 text-sm leading-6 text-[#746d64]">
          Randomize rearranges unlocked prints in this rectangle. Locked prints, TVs, windows, shelves, cabinets, and blank spaces stay put. Prints that do not fit stay where they are. If nothing unlocked is here, matching prints are brought in from the rest of the wall. Each run is a new arrangement, with at least 2 inches between pieces. Escape clears the area.
        </p>
        <div className="mt-2">
          <AreaRandomize bounds={project.area} />
        </div>
      </aside>
    );
  }

  if (pickedPhotos.length > 1) {
    return <PhotoSelection photos={pickedPhotos} />;
  }

  if (!item) {
    return (
      <aside className="min-h-0 overflow-y-auto border-l border-[#e3ddd3] bg-[#f6f3ed] px-5 py-5">
        <p className="font-display text-[1.7rem] leading-none text-[#221f1b]">Arrange</p>
        <p className="mt-3 text-sm leading-6 text-[#746d64]">
          Drag a print from the library onto the wall. Scroll to zoom the plan, and drag the empty margin to pan. Gap lines show the space between pieces, and from each piece to the wall. Lock the prints that should stay, then randomize the rest from the left sidebar.
        </p>
        <dl className="mt-6 space-y-2 text-sm text-[#221f1b]">
          <Shortcut keys="Shift-drag" text="Select several prints" />
          <Shortcut keys="⌘-drag" text="Mark an area" />
          <Shortcut keys="Arrows" text="Nudge the selection" />
          <Shortcut keys="Shift" text="Nudge farther" />
          <Shortcut keys="Alt" text="Drag without snapping" />
          <Shortcut keys="G" text="Show or hide gaps" />
          <Shortcut keys="2 / 3" text="Switch plan and room" />
          <Shortcut keys="⌫" text="Remove the selection" />
        </dl>
      </aside>
    );
  }

  return (
    <aside className="min-h-0 overflow-y-auto border-l border-[#e3ddd3] bg-[#f6f3ed] px-5 py-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">{item.type}</p>
          <h2 className="font-display text-[1.7rem] leading-tight text-[#221f1b]">{itemLabel(item)}</h2>
        </div>
        {item.type === "photo" ? (
          <button
            type="button"
            aria-pressed={item.locked}
            onClick={() => {
              project.commit();
              project.updateItem(item.id, { locked: !item.locked });
            }}
            className={cn(
              "mt-1 shrink-0 rounded-full px-3 py-1 text-xs",
              item.locked ? "bg-[#221f1b] text-[#f6f3ed]" : "bg-[#ece7de] text-[#221f1b] hover:bg-[#e3ddd3]",
            )}
          >
            {item.locked ? "Locked" : "Lock"}
          </button>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-[#746d64]">{sizeLine(item, project.unit)}</p>
      {item.type === "photo" && item.locked ? (
        <p className="mt-1 text-xs leading-5 text-[#746d64]">This print stays put when you randomize.</p>
      ) : null}
      {item.type !== "photo" ? <p className="mt-1 text-xs leading-5 text-[#746d64]">Stays put when you randomize prints.</p> : null}

      <div className="mt-5 flex flex-col gap-4">
        {item.type === "photo" ? <PhotoFields item={item} /> : null}
        {item.type === "tv" ? <TvFields item={item} /> : null}
        {item.type === "window" ? <WindowFields item={item} /> : null}
        {item.type === "shelf" || item.type === "cabinet" ? <FurnishingFields item={item} /> : null}
        {item.type === "blank" ? <BlankFields item={item} /> : null}

        <div>
          <FieldLabel>Position</FieldLabel>
          <div className="grid grid-cols-2 gap-2">
            <LengthField
              label="From left"
              inches={item.x}
              min={0}
              max={Math.max(0, project.wall.width - item.width)}
              onChange={(x) => project.updateItem(item.id, { x })}
            />
            <LengthField
              label="From floor"
              inches={item.y}
              min={0}
              max={Math.max(0, project.wall.height - item.height)}
              onChange={(y) => project.updateItem(item.id, { y })}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <SmallButton
            onClick={() => {
              project.commit();
              project.updateItem(item.id, { x: (project.wall.width - item.width) / 2 });
            }}
          >
            Center
          </SmallButton>
          <SmallButton
            onClick={() => {
              project.commit();
              project.updateItem(item.id, { y: Math.max(0, placeY(item, project.wall.height)) });
            }}
          >
            {placeLabel(item.type)}
          </SmallButton>
        </div>
      </div>

      <div className="mt-6 flex gap-2">
        <button
          type="button"
          className="rounded-full border border-[#e3ddd3] bg-white px-3 py-1.5 text-sm hover:border-[#cfc6b8]"
          onClick={() => project.duplicate(item.id)}
        >
          Duplicate
        </button>
        <button
          type="button"
          className="rounded-full px-3 py-1.5 text-sm text-[#9f2d2d] hover:bg-[#f8e8e4]"
          onClick={() => project.removeItem(item.id)}
        >
          Remove
        </button>
      </div>
    </aside>
  );
}

function LibraryPrintPanel({
  print,
  onClose,
  onHang,
}: {
  print: LibraryPhoto;
  onClose: () => void;
  onHang: (print: LibraryPhoto) => void;
}) {
  const catalog = useCatalog();
  const project = useProject();
  const tooBig = print.width > project.wall.width + 0.05 || print.height > project.wall.height + 0.05;

  return (
    <aside className="min-h-0 overflow-y-auto border-l border-[#e3ddd3] bg-[#f6f3ed] px-5 py-5">
      <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Print</p>
      <h2 className="font-display text-[1.7rem] leading-tight text-[#221f1b]">{print.name.trim() || "Photo"}</h2>
      <p className="mt-2 text-sm text-[#746d64]">{formatPair(print.width, print.height, project.unit)}</p>
      <div className="mt-5 flex flex-col gap-4">
        <label className="block">
          <FieldLabel>Name</FieldLabel>
          <input
            value={print.name}
            maxLength={80}
            className="w-full rounded-lg border border-[#e3ddd3] bg-white px-2.5 py-2 text-sm outline-none focus:border-[#a24b2c]"
            onChange={(event) => catalog.updatePrint(print.id, { name: event.target.value })}
            onBlur={() => {
              if (!print.name.trim()) catalog.updatePrint(print.id, { name: "Photo" });
            }}
          />
        </label>
        <label className="block">
          <FieldLabel>Description</FieldLabel>
          <textarea
            value={print.description}
            placeholder="Optional"
            rows={2}
            maxLength={400}
            className="w-full resize-none rounded-lg border border-[#e3ddd3] bg-white px-2.5 py-2 text-sm outline-none placeholder:text-[#b3ab9f] focus:border-[#a24b2c]"
            onChange={(event) => catalog.updatePrint(print.id, { description: event.target.value })}
          />
        </label>
        <div>
          <div className="mb-1.5">
            <FieldLabel>Size</FieldLabel>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <LengthField
              label="Width"
              inches={print.width}
              min={2}
              max={240}
              history={false}
              onChange={(width) => catalog.resizePrint(print.id, { width })}
            />
            <LengthField
              label="Height"
              inches={print.height}
              min={2}
              max={240}
              history={false}
              onChange={(height) => catalog.resizePrint(print.id, { height })}
            />
          </div>
          {tooBig ? (
            <p className="mt-1.5 text-xs leading-5 text-[#746d64]">Larger than this wall, so it will scale down when you hang it.</p>
          ) : null}
        </div>
        <label className="flex items-start gap-2 text-sm text-[#221f1b]">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={print.framed !== false}
            onChange={(event) => catalog.updatePrint(print.id, { framed: event.target.checked })}
          />
          <span>
            <span className="block">Already framed</span>
            <span className="block text-xs leading-5 text-[#746d64]">The photo already shows a frame. Hanging starts with the wall frame off.</span>
          </span>
        </label>
      </div>
      <div className="mt-6 flex gap-2">
        <button
          type="button"
          className="rounded-full bg-[#221f1b] px-3 py-1.5 text-sm text-[#f6f3ed]"
          onClick={() => onHang(print)}
        >
          Hang
        </button>
        <button
          type="button"
          className="rounded-full px-3 py-1.5 text-sm text-[#9f2d2d] hover:bg-[#f8e8e4]"
          onClick={() => {
            if (window.confirm("Remove this print from the library? Pieces already on the wall stay.")) {
              catalog.removePrint(print.id);
              onClose();
            }
          }}
        >
          Remove
        </button>
      </div>
    </aside>
  );
}

function RotationField({
  degrees,
  mixed = false,
  onChange,
}: {
  degrees: number;
  mixed?: boolean;
  onChange: (degrees: number) => void;
}) {
  const project = useProject();
  return (
    <div>
      <FieldLabel>Rotation</FieldLabel>
      <div className="flex items-center gap-3">
        <input
          type="range"
          aria-label="Rotation"
          min={0}
          max={360}
          step={1}
          value={mixed ? 0 : degrees}
          className="h-1 min-w-0 flex-1 accent-[#221f1b]"
          onFocus={() => project.commit()}
          onChange={(event) => onChange(Number(event.target.value))}
          onBlur={() => project.discardIfNoChange()}
        />
        <label className="flex items-center gap-1">
          <input
            aria-label="Degrees"
            inputMode="numeric"
            value={mixed ? "" : String(degrees)}
            placeholder={mixed ? "—" : undefined}
            className="w-14 rounded-lg border border-[#e3ddd3] bg-white px-2 py-1.5 text-right text-sm outline-none placeholder:text-[#b3ab9f] focus:border-[#a24b2c]"
            onFocus={(event) => {
              project.commit();
              event.currentTarget.select();
            }}
            onChange={(event) => {
              if (event.target.value.trim() === "") return;
              const next = Number(event.target.value);
              if (!Number.isFinite(next)) return;
              onChange(next);
            }}
            onBlur={() => project.discardIfNoChange()}
          />
          <span className="text-xs text-[#746d64]">°</span>
        </label>
      </div>
      <p className="mt-1.5 text-xs leading-5 text-[#746d64]">Clockwise, up to a full turn. Upright is 0°.</p>
    </div>
  );
}

function PhotoFields({ item }: { item: PhotoItem }) {
  const project = useProject();
  return (
    <>
      <label className="block">
        <FieldLabel>Name</FieldLabel>
        <input
          value={item.name}
          className="w-full rounded-lg border border-[#e3ddd3] bg-white px-2.5 py-2 text-sm outline-none focus:border-[#a24b2c]"
          onFocus={() => project.commit()}
          onChange={(event) => project.updateItem(item.id, { name: event.target.value })}
          onBlur={() => project.discardIfNoChange()}
        />
      </label>
      <label className="block">
        <FieldLabel>Description</FieldLabel>
        <textarea
          value={item.description ?? ""}
          placeholder="Optional"
          rows={2}
          maxLength={400}
          className="w-full resize-none rounded-lg border border-[#e3ddd3] bg-white px-2.5 py-2 text-sm outline-none placeholder:text-[#b3ab9f] focus:border-[#a24b2c]"
          onFocus={() => project.commit()}
          onChange={(event) => project.updateItem(item.id, { description: event.target.value })}
          onBlur={() => project.discardIfNoChange()}
        />
      </label>
      <div>
        <div className="mb-1.5">
          <FieldLabel>Outer size</FieldLabel>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <LengthField
            label="Width"
            inches={item.width}
            min={2}
            max={project.wall.width}
            onChange={(width) => project.resizePhoto(item.id, { width })}
          />
          <LengthField
            label="Height"
            inches={item.height}
            min={2}
            max={project.wall.height}
            onChange={(height) => project.resizePhoto(item.id, { height })}
          />
        </div>
      </div>
      <RotationField degrees={photoRotation(item)} onChange={(rotation) => project.updateItem(item.id, { rotation })} />
      <div>
        <label className="flex items-start gap-2 text-sm text-[#221f1b]">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={item.framed !== false && item.frame !== "none"}
            onChange={(event) => {
              const on = event.target.checked;
              project.commit();
              project.updateItem(item.id, {
                framed: on,
                frame: on && item.frame === "none" ? "black" : item.frame,
                mat: on,
              });
            }}
          />
          <span>
            <span className="block">Framed</span>
            <span className="block text-xs leading-5 text-[#746d64]">Adds a frame on the wall. You can leave this off for any photo.</span>
          </span>
        </label>
        {item.framed !== false && item.frame !== "none" ? (
          <>
            <div className="mt-3">
              <Segmented
                label="Frame"
                value={item.frame}
                onChange={(frame: FrameStyle) => {
                  project.commit();
                  project.updateItem(item.id, { frame, framed: true });
                }}
                options={[
                  { value: "black", label: "Black" },
                  { value: "oak", label: "Oak" },
                  { value: "white", label: "White" },
                ]}
              />
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm text-[#221f1b]">
              <input
                type="checkbox"
                checked={item.mat}
                onChange={(event) => {
                  project.commit();
                  project.updateItem(item.id, { mat: event.target.checked });
                }}
              />
              Mat
            </label>
          </>
        ) : null}
      </div>
    </>
  );
}

function TvFields({ item }: { item: TvItem }) {
  const project = useProject();
  const spec = tvBox(item.diagonal);
  return (
    <div>
      <FieldLabel>Screen size</FieldLabel>
      <div className="flex flex-wrap gap-1.5">
        {TV_SIZES.map((size) => {
          const box = tvBox(size);
          const fits = box.width <= project.wall.width && box.height <= project.wall.height;
          const active = item.diagonal === size;
          return (
            <button
              key={size}
              type="button"
              disabled={!fits}
              aria-pressed={active}
              title={fits ? `${size} inch TV` : "Too big for this wall"}
              onClick={() => {
                project.commit();
                project.setTvSize(item.id, size);
              }}
              className={cn(
                "rounded-full px-2.5 py-1 text-sm",
                active ? "bg-[#221f1b] text-white" : "bg-white text-[#221f1b] ring-1 ring-[#e3ddd3]",
                !fits && "opacity-35",
              )}
            >
              {size}&quot;
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs leading-5 text-[#746d64]">
        About {formatLength(spec.width, project.unit)} × {formatLength(spec.height, project.unit)} including a thin bezel. 16:9.
      </p>
    </div>
  );
}

function WindowFields({ item }: { item: WindowItem }) {
  const project = useProject();
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <LengthField
          label="Width"
          inches={item.width}
          min={8}
          max={project.wall.width}
          onChange={(width) => {
            const next = resizeAroundCenter(item, Math.max(8, width), item.height, project.wall);
            project.updateItem(item.id, { x: next.x, y: next.y, width: next.width, height: next.height });
          }}
        />
        <LengthField
          label="Height"
          inches={item.height}
          min={8}
          max={project.wall.height}
          onChange={(height) => {
            const next = resizeAroundCenter(item, item.width, Math.max(8, height), project.wall);
            project.updateItem(item.id, { x: next.x, y: next.y, width: next.width, height: next.height });
          }}
        />
      </div>
      <div>
        <FieldLabel>Panes</FieldLabel>
        <Segmented
          label="Panes"
          value={item.panes}
          onChange={(panes: PaneLayout) => {
            project.commit();
            project.updateItem(item.id, { panes });
          }}
          options={[
            { value: "1", label: "1" },
            { value: "2", label: "2" },
            { value: "4", label: "4" },
            { value: "6", label: "6" },
          ]}
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-[#221f1b]">
        <input
          type="checkbox"
          checked={item.sill}
          onChange={(event) => {
            project.commit();
            project.updateItem(item.id, { sill: event.target.checked });
          }}
        />
        Sill
      </label>
    </>
  );
}

function FurnishingFields({ item }: { item: ShelfItem | CabinetItem }) {
  const project = useProject();
  const shelf = item.type === "shelf";
  const widthMin = shelf ? 8 : 12;
  const heightMin = shelf ? 1 : 8;
  const depthMin = shelf ? 4 : 8;
  const depthMax = shelf ? 30 : 36;
  const heightMax = shelf ? Math.min(8, project.wall.height) : project.wall.height;

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <LengthField
          label="Width"
          inches={item.width}
          min={widthMin}
          max={project.wall.width}
          onChange={(width) => {
            const next = resizeAroundCenter(item, Math.max(widthMin, width), item.height, project.wall);
            project.updateItem(item.id, shelf ? { x: next.x, y: next.y, width: next.width, height: next.height } : { x: next.x, width: next.width });
          }}
        />
        <LengthField
          label="Height"
          inches={item.height}
          min={heightMin}
          max={heightMax}
          onChange={(height) => {
            const nextHeight = Math.max(heightMin, height);
            if (shelf) {
              const next = resizeAroundCenter(item, item.width, nextHeight, project.wall);
              project.updateItem(item.id, { x: next.x, y: next.y, width: next.width, height: next.height });
              return;
            }
            project.updateItem(item.id, { height: nextHeight });
          }}
        />
      </div>
      {shelf ? <p className="-mt-2 text-xs leading-5 text-[#746d64]">Height is the thickness of the board.</p> : null}
      <LengthField
        label="Depth"
        inches={item.depth}
        min={depthMin}
        max={depthMax}
        onChange={(depth) => project.updateItem(item.id, { depth })}
      />
      <ColorField color={item.color} onChange={(color) => project.updateItem(item.id, { color })} />
    </>
  );
}

function BlankFields({ item }: { item: Extract<WallItem, { type: "blank" }> }) {
  const project = useProject();
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <LengthField
          label="Width"
          inches={item.width}
          min={4}
          max={project.wall.width}
          onChange={(width) => {
            const next = resizeAroundCenter(item, Math.max(4, width), item.height, project.wall);
            project.updateItem(item.id, { x: next.x, y: next.y, width: next.width, height: next.height });
          }}
        />
        <LengthField
          label="Height"
          inches={item.height}
          min={4}
          max={project.wall.height}
          onChange={(height) => {
            const next = resizeAroundCenter(item, item.width, Math.max(4, height), project.wall);
            project.updateItem(item.id, { x: next.x, y: next.y, width: next.width, height: next.height });
          }}
        />
      </div>
      <LengthField
        label="Depth"
        inches={item.depth}
        min={0.25}
        max={24}
        onChange={(depth) => project.updateItem(item.id, { depth })}
      />
    </>
  );
}

function ColorField({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  const project = useProject();
  const shown = /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#f4f0e8";
  return (
    <div>
      <FieldLabel>Color</FieldLabel>
      <div className="flex flex-wrap items-center gap-1.5">
        {PIECE_COLORS.map((swatch) => {
          const active = shown.toLowerCase() === swatch.value.toLowerCase();
          return (
            <button
              key={swatch.name}
              type="button"
              title={swatch.name}
              aria-label={swatch.name}
              aria-pressed={active}
              onClick={() => {
                project.commit();
                onChange(swatch.value);
              }}
              className={cn("h-6 w-6 rounded-full border", active ? "border-[#221f1b]" : "border-black/10")}
              style={{ background: swatch.value, boxShadow: active ? "inset 0 0 0 2px white" : undefined }}
            />
          );
        })}
        <label className="relative h-6 w-6 cursor-pointer" title="Custom color">
          <span className="sr-only">Custom color</span>
          <input
            type="color"
            value={shown}
            aria-label="Custom color"
            className="color-input absolute inset-0 h-6 w-6 cursor-pointer opacity-0"
            onFocus={() => project.commit()}
            onChange={(event) => onChange(event.target.value)}
            onBlur={() => project.discardIfNoChange()}
          />
          <span className="pointer-events-none absolute inset-0 rounded-full border border-black/10" style={{ background: shown }} />
        </label>
      </div>
    </div>
  );
}

function sizeLine(item: WallItem, unit: Parameters<typeof formatPair>[2]) {
  const face = formatPair(item.width, item.height, unit);
  if (item.type === "shelf" || item.type === "cabinet" || item.type === "blank") {
    return `${face} · ${formatLength(item.depth, unit)} deep`;
  }
  return `${face} on the wall`;
}

function PhotoSelection({ photos }: { photos: PhotoItem[] }) {
  const project = useProject();
  const ids = photos.map((photo) => photo.id);
  const framedOn = photos.every((photo) => photo.framed !== false && photo.frame !== "none");
  const framedOff = photos.every((photo) => photo.framed === false || photo.frame === "none");
  const allLocked = photos.every((photo) => photo.locked);
  const someLocked = photos.some((photo) => photo.locked);

  return (
    <aside className="min-h-0 overflow-y-auto border-l border-[#e3ddd3] bg-[#f6f3ed] px-5 py-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Selection</p>
          <h2 className="font-display text-[1.7rem] leading-tight text-[#221f1b]">{photos.length} prints</h2>
        </div>
        <button
          type="button"
          aria-pressed={allLocked}
          onClick={() => {
            project.commit();
            project.updatePhotos(ids, { locked: !allLocked });
          }}
          className={cn(
            "mt-1 shrink-0 rounded-full px-3 py-1 text-xs",
            allLocked ? "bg-[#221f1b] text-[#f6f3ed]" : "bg-[#ece7de] text-[#221f1b] hover:bg-[#e3ddd3]",
          )}
        >
          {allLocked ? "Locked" : someLocked ? "Mixed" : "Lock"}
        </button>
      </div>
      <p className="mt-3 text-sm leading-6 text-[#746d64]">Framed, lock, and rotation apply to every print in this selection. Escape clears it.</p>
      <div className="mt-5">
        <RotationField
          degrees={photos.every((photo) => photoRotation(photo) === photoRotation(photos[0])) ? photoRotation(photos[0]) : 0}
          mixed={!photos.every((photo) => photoRotation(photo) === photoRotation(photos[0]))}
          onChange={(rotation) => project.updatePhotos(ids, { rotation })}
        />
      </div>
      <label className="mt-5 flex items-start gap-2 text-sm text-[#221f1b]">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={framedOn}
          ref={(node) => {
            if (node) node.indeterminate = !framedOn && !framedOff;
          }}
          onChange={(event) => {
            project.commit();
            project.updatePhotos(ids, { framed: event.target.checked, mat: event.target.checked });
          }}
        />
        <span>
          <span className="block">Framed</span>
          <span className="block text-xs leading-5 text-[#746d64]">Adds a frame on the wall. You can leave this off for any photo.</span>
        </span>
      </label>
      <button
        type="button"
        onClick={() => {
          if (window.confirm(`Remove ${photos.length} prints from the wall?`)) project.removePhotos(ids);
        }}
        className="mt-6 rounded-full bg-white px-3 py-1.5 text-sm text-[#a24b2c] ring-1 ring-[#e3ddd3] hover:ring-[#cfc6b8]"
      >
        Remove
      </button>
    </aside>
  );
}

function GalleryPickPanel({ ids, onHang, onDelete }: { ids: string[]; onHang: () => void; onDelete: () => void }) {
  const catalog = useCatalog();
  const count = catalog.prints.filter((print) => ids.includes(print.id)).length;
  return (
    <aside className="min-h-0 overflow-y-auto border-l border-[#e3ddd3] bg-[#f6f3ed] px-5 py-5">
      <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Gallery</p>
      <h2 className="font-display text-[1.7rem] leading-tight text-[#221f1b]">{count ? `${count} ${count === 1 ? "photo" : "photos"}` : "Select photos"}</h2>
      <p className="mt-3 text-sm leading-6 text-[#746d64]">
        Add the selected photos to the wall, or delete them from the library. Pieces already hung stay on the wall. Escape clears the selection and leaves select mode.
      </p>
      <div className="mt-6 flex flex-col items-start gap-2">
        <button
          type="button"
          disabled={count === 0}
          onClick={onHang}
          className="rounded-full bg-[#221f1b] px-3 py-1.5 text-sm text-[#f6f3ed] hover:bg-[#3a342c] disabled:pointer-events-none disabled:opacity-40"
        >
          Add to wall
        </button>
        <button
          type="button"
          disabled={count === 0}
          onClick={onDelete}
          className="rounded-full bg-white px-3 py-1.5 text-sm text-[#a24b2c] ring-1 ring-[#e3ddd3] hover:ring-[#cfc6b8] disabled:pointer-events-none disabled:opacity-40"
        >
          Delete
        </button>
      </div>
    </aside>
  );
}

function placeLabel(type: WallItem["type"]) {
  if (type === "window") return "Sill at 32″";
  if (type === "tv") return "Center at 48″";
  if (type === "shelf") return "Float at 54″";
  if (type === "cabinet") return "On the floor";
  return "Center at 58″";
}

function placeY(item: WallItem, wallHeight: number) {
  if (item.type === "window") return Math.min(32, wallHeight - item.height);
  if (item.type === "cabinet") return 0;
  if (item.type === "shelf") return Math.min(54, wallHeight - item.height);
  const center = item.type === "tv" ? 48 : 58;
  return center - item.height / 2;
}

function SmallButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-full bg-white px-3 py-1.5 text-sm ring-1 ring-[#e3ddd3] hover:ring-[#cfc6b8]">
      {children}
    </button>
  );
}

function Shortcut({ keys, text }: { keys: string; text: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[#746d64]">{text}</dt>
      <dd className="font-mono text-xs text-[#221f1b]">{keys}</dd>
    </div>
  );
}
