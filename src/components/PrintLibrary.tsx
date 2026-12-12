"use client";

import { memo, useRef } from "react";
import { previewUrl } from "@/lib/assets";
import { formatPair } from "@/lib/geometry";
import { useCatalog } from "@/lib/catalog";
import { useProject } from "@/lib/project";
import { beginPrintDrag, endPrintDrag, PRINT_DRAG_TYPE } from "@/lib/print-drag";
import type { LibraryPhoto, Unit } from "@/lib/types";
import { cn } from "./ui";

export function PrintLibrary({
  openId,
  onOpen,
  onUpload,
}: {
  openId: string | null;
  onOpen: (id: string) => void;
  onUpload: () => void;
}) {
  const catalog = useCatalog();
  const project = useProject();

  return (
    <div className="min-h-44 flex-1 overflow-y-auto px-4">
      <div className="sticky top-0 z-10 -mx-4 bg-[#f6f3ed] px-4 pt-4 pb-2">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Library</p>
          <button
            type="button"
            className="text-xs text-[#a24b2c] underline-offset-2 hover:underline disabled:opacity-40"
            disabled={!catalog.ready}
            onClick={onUpload}
          >
            Upload
          </button>
        </div>
        <p className="mt-1 text-xs leading-5 text-[#746d64]">
          {catalog.ready ? "Click a print to view it, or drag it onto the wall." : "Opening the library…"}
        </p>
        {catalog.warning ? <p className="mt-1 text-xs leading-5 text-[#a24b2c]">{catalog.warning}</p> : null}
      </div>
      {catalog.ready && catalog.prints.length === 0 ? (
        <button
          type="button"
          onClick={onUpload}
          className="mt-2 w-full rounded-xl border border-dashed border-[#d5cec3] bg-white/60 px-3 py-6 text-sm text-[#746d64] hover:border-[#a24b2c] hover:text-[#221f1b]"
        >
          Upload photos
        </button>
      ) : (
        <ul className="flex flex-col gap-1 pb-3">
          {catalog.prints.map((print) => (
            <PrintRow key={print.id} print={print} active={print.id === openId} unit={project.unit} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </div>
  );
}

const PrintRow = memo(function PrintRow({
  print,
  active,
  unit,
  onOpen,
}: {
  print: LibraryPhoto;
  active: boolean;
  unit: Unit;
  onOpen: (id: string) => void;
}) {
  const dragged = useRef(false);
  const open = () => {
    if (dragged.current) return;
    onOpen(print.id);
  };

  return (
    <li className={cn("rounded-xl", active && "bg-white ring-1 ring-[#e3ddd3]")}>
      <div className="flex items-center gap-2 p-1.5">
        <button
          type="button"
          draggable
          title="Drag onto the wall"
          aria-label={`Drag ${print.name || "print"} onto the wall`}
          onClick={open}
          onDragStart={(event) => {
            dragged.current = true;
            event.dataTransfer.setData(PRINT_DRAG_TYPE, print.id);
            event.dataTransfer.effectAllowed = "copy";
            beginPrintDrag(print.id);
          }}
          onDragEnd={() => {
            endPrintDrag();
            window.setTimeout(() => {
              dragged.current = false;
            }, 0);
          }}
          className="h-12 w-12 shrink-0 cursor-grab overflow-hidden rounded-md bg-[#e7e2d8] active:cursor-grabbing"
        >
          <Preview id={print.id} />
        </button>
        <button type="button" onClick={() => onOpen(print.id)} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-sm text-[#221f1b]">{print.name.trim() || "Photo"}</span>
          <span className="block text-xs text-[#746d64]">{formatPair(print.width, print.height, unit)}</span>
        </button>
      </div>
    </li>
  );
});

function Preview({ id }: { id: string }) {
  const src = previewUrl(id);
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" draggable={false} decoding="async" className="h-full w-full object-contain" />
  );
}
