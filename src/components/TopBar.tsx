"use client";

import { useProject } from "@/lib/project";
import { IconButton, Segmented, cn } from "./ui";

export function TopBar({ surface, onSurface }: { surface: "design" | "gallery" | "guide"; onSurface: (surface: "design" | "gallery" | "guide") => void }) {
  const { showGaps, setShowGaps, unit, setUnit, undo, redo, canUndo, canRedo } = useProject();

  return (
    <header className="flex h-full items-center gap-4 border-b border-[#e3ddd3] bg-[#f6f3ed] px-4">
      <div className="flex min-w-[240px] items-baseline gap-2">
        <span className="font-display text-[1.65rem] leading-none tracking-tight text-[#221f1b]">Worgamize</span>
        <span className="text-sm text-[#746d64]">Gallery wall</span>
      </div>
      <div className="flex flex-1 justify-center">
        <Segmented
          label="Workspace"
          value={surface}
          onChange={onSurface}
          options={[
            { value: "design", label: "Design" },
            { value: "gallery", label: "Gallery" },
            { value: "guide", label: "Guide" },
          ]}
        />
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={showGaps}
          title="Toggle gap measurements (G)"
          onClick={() => setShowGaps(!showGaps)}
          className="flex items-center gap-2 rounded-full py-1 pr-1 pl-3 text-sm text-[#221f1b] hover:bg-[#ece7de]"
        >
          Gaps
          <span className={cn("flex h-5 w-9 rounded-full p-0.5 transition-colors", showGaps ? "bg-[#a24b2c]" : "bg-[#ddd6cb]")}>
            <span className={cn("h-4 w-4 rounded-full bg-white shadow-sm transition-transform", showGaps && "translate-x-4")} />
          </span>
        </button>
        <Segmented
          label="Units"
          value={unit}
          onChange={setUnit}
          options={[
            { value: "in", label: "in" },
            { value: "cm", label: "cm" },
          ]}
        />
        <div className="ml-1 flex items-center">
          <IconButton label="Undo" onClick={undo} disabled={!canUndo}>
            <UndoIcon />
          </IconButton>
          <IconButton label="Redo" onClick={redo} disabled={!canRedo}>
            <RedoIcon />
          </IconButton>
        </div>
      </div>
    </header>
  );
}

function UndoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4 7H11.2A2.8 2.8 0 0 1 14 9.8v0A2.7 2.7 0 0 1 11.3 12.5H8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M6.2 4.6 3.5 7l2.7 2.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RedoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M12 7H4.8A2.8 2.8 0 0 0 2 9.8v0A2.7 2.7 0 0 0 4.7 12.5H8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M9.8 4.6 12.5 7l-2.7 2.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
