"use client";

import { useRef, useState, type ReactNode } from "react";
import { printsInArea, type ArrangeAlignment, type ArrangeBalance, type ArrangeFrames, type ArrangeOptions, type ArrangeRhythm, type ArrangeSize, type ArrangeSpacing, type ArrangeStagger } from "@/lib/arrange";
import { colorsForAssets } from "@/lib/palette";
import { useProject } from "@/lib/project";
import type { Box, WallItem } from "@/lib/types";
import { cn } from "./ui";

const ALIGN_HINT: Record<ArrangeAlignment, string> = {
  offset: "Pieces sit close. A frame does not share a top or bottom with the one beside it.",
  columns: "Prints share a vertical center. Neighboring columns rise and fall.",
  aligned: "Each row shares a center line. The sizes still vary.",
};

const SPACING_HINT: Record<ArrangeSpacing, string> = {
  tight: "Pieces sit 2 inches apart.",
  balanced: "About 3.5 inches between pieces.",
  open: "About 6 inches between pieces, still spread across the wall.",
};

const RHYTHM_HINT: Record<ArrangeRhythm, string> = {
  anchor: "The largest print sits near the middle. The others fill open spaces around it.",
  mixed: "Sizes are mixed, and each print drops into an open spot.",
  even: "Similar sizes sit next to each other.",
};

const FRAME_HINT: Record<ArrangeFrames, string> = {
  keep: "Frame colors stay as they are.",
  accent: "One color shows up more. Only prints that already use a wall frame change.",
  varied: "Colors mix from piece to piece. Only prints that already use a wall frame change.",
};

const STAGGER_HINT: Record<ArrangeStagger, string> = {
  soft: "Tops and bottoms can sit near each other.",
  offset: "A frame beside another sits higher or lower, so the edges do not line up.",
  wild: "Heights jump from piece to piece. Rows do not read as a line.",
};

const BALANCE_HINT: Record<ArrangeBalance, string> = {
  loose: "Similar sizes can gather toward one side.",
  even: "Each size shows up on the left and the right.",
  strict: "Small frames sit between larger ones, across the whole wall.",
};

export function ArrangePrints({ children }: { children?: ReactNode }) {
  const project = useProject();
  const [spacing, setSpacing] = useState<ArrangeSpacing>("balanced");
  const [alignment, setAlignment] = useState<ArrangeAlignment>("offset");
  const [stagger, setStagger] = useState<ArrangeStagger>("offset");
  const [rhythm, setRhythm] = useState<ArrangeRhythm>("anchor");
  const [balance, setBalance] = useState<ArrangeBalance>("even");
  const [frames, setFrames] = useState<ArrangeFrames>("keep");
  const free = project.items.filter((item) => item.type === "photo" && !item.locked).length;
  const runs = useRef(0);

  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-[#e3ddd3]">
      <div className="min-h-0 flex-1 overflow-y-auto">
    <div className="px-4 py-3">
      <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Randomize</p>
      <p className="mt-1 text-xs leading-4 text-[#746d64]">
        Locked prints stay put, along with TVs, windows, shelves, cabinets, and blank spaces. Each run spreads sizes across the wall, staggers tops and bottoms, and separates similar colors, including a frame that is part of the photo. Pieces stay at least 2 inches apart.
      </p>
      <OptionRow
        label="Alignment"
        value={alignment}
        onChange={setAlignment}
        options={[
          { value: "offset", label: "Offset" },
          { value: "columns", label: "Columns" },
          { value: "aligned", label: "Aligned" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{ALIGN_HINT[alignment]}</p>
      <OptionRow
        label="Stagger"
        value={stagger}
        onChange={setStagger}
        options={[
          { value: "soft", label: "Soft" },
          { value: "offset", label: "Offset" },
          { value: "wild", label: "Wild" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{STAGGER_HINT[stagger]}</p>
      <OptionRow
        label="Spacing"
        value={spacing}
        onChange={setSpacing}
        options={[
          { value: "tight", label: "Tight" },
          { value: "balanced", label: "Balanced" },
          { value: "open", label: "Open" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{SPACING_HINT[spacing]}</p>
      <OptionRow
        label="Sizes"
        value={rhythm}
        onChange={setRhythm}
        options={[
          { value: "anchor", label: "Anchor" },
          { value: "mixed", label: "Mixed" },
          { value: "even", label: "Even" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{RHYTHM_HINT[rhythm]}</p>
      <OptionRow
        label="Balance"
        value={balance}
        onChange={setBalance}
        options={[
          { value: "loose", label: "Loose" },
          { value: "even", label: "Even" },
          { value: "strict", label: "Strict" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{BALANCE_HINT[balance]}</p>
      <OptionRow
        label="Frames"
        value={frames}
        onChange={setFrames}
        options={[
          { value: "keep", label: "Keep" },
          { value: "accent", label: "Accent" },
          { value: "varied", label: "Varied" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{FRAME_HINT[frames]}</p>
    </div>
        {children}
      </div>
      <div className="shrink-0 border-t border-[#e3ddd3] px-4 py-2">
        <button
          type="button"
          disabled={free === 0}
          onClick={() => {
            runs.current += 1;
            void placeWithColors(project, { spacing, alignment, stagger, rhythm, balance, frames, seed: (Date.now() + runs.current * 997) >>> 0 });
          }}
          className="w-full rounded-full bg-[#221f1b] px-3 py-2 text-sm text-[#f6f3ed] hover:bg-[#3a342c] disabled:pointer-events-none disabled:opacity-40"
        >
          {free === 0 ? "Nothing to move" : `Randomize ${free} ${free === 1 ? "print" : "prints"}`}
        </button>
      </div>
    </div>
  );
}

function placeWithColors(project: { items: WallItem[]; randomize: (options: ArrangeOptions) => void }, options: ArrangeOptions) {
  const ids = project.items.flatMap((item) => (item.type === "photo" ? [item.assetId] : []));
  return colorsForAssets(ids).then((colors) => project.randomize({ ...options, colors }));
}

function OptionRow<T extends string>({
  label,
  value,
  onChange,
  options,
  columns = 3,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  columns?: 3 | 4;
}) {
  return (
    <div className="mt-2">
      <span className="mb-1 block text-[10px] font-medium tracking-[0.14em] text-[#746d64] uppercase">{label}</span>
      <div role="group" aria-label={label} className={cn("grid gap-1", columns === 4 ? "grid-cols-4" : "grid-cols-3")}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={cn(
                "rounded-md px-1 py-1 text-xs",
                active ? "bg-[#221f1b] text-[#f6f3ed]" : "bg-[#ece7de] text-[#221f1b] hover:bg-[#e3ddd3]",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function LockGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="2.25" y="6" width="9.5" height="6.5" rx="1.25" stroke="currentColor" strokeWidth="1.3" />
      <path d="M4.25 6V4.4a2.75 2.75 0 0 1 5.5 0V6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function AreaRandomize({ bounds }: { bounds: Box }) {
  const project = useProject();
  const [spacing, setSpacing] = useState<ArrangeSpacing>("balanced");
  const [alignment, setAlignment] = useState<ArrangeAlignment>("offset");
  const [stagger, setStagger] = useState<ArrangeStagger>("offset");
  const [rhythm, setRhythm] = useState<ArrangeRhythm>("mixed");
  const [balance, setBalance] = useState<ArrangeBalance>("even");
  const [frames, setFrames] = useState<ArrangeFrames>("keep");
  const [size, setSize] = useState<ArrangeSize>("mixed");
  const runs = useRef(0);
  const moving = printsInArea(project.items, project.wall, bounds, size).length;

  return (
    <div>
      <OptionRow
        label="Target size"
        value={size}
        onChange={setSize}
        columns={4}
        options={[
          { value: "small", label: "Small" },
          { value: "medium", label: "Med" },
          { value: "large", label: "Large" },
          { value: "mixed", label: "Mixed" },
        ]}
      />
      <OptionRow
        label="Alignment"
        value={alignment}
        onChange={setAlignment}
        options={[
          { value: "offset", label: "Offset" },
          { value: "columns", label: "Columns" },
          { value: "aligned", label: "Aligned" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{ALIGN_HINT[alignment]}</p>
      <OptionRow
        label="Stagger"
        value={stagger}
        onChange={setStagger}
        options={[
          { value: "soft", label: "Soft" },
          { value: "offset", label: "Offset" },
          { value: "wild", label: "Wild" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{STAGGER_HINT[stagger]}</p>
      <OptionRow
        label="Spacing"
        value={spacing}
        onChange={setSpacing}
        options={[
          { value: "tight", label: "Tight" },
          { value: "balanced", label: "Balanced" },
          { value: "open", label: "Open" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{SPACING_HINT[spacing]}</p>
      <OptionRow
        label="Grouping"
        value={rhythm}
        onChange={setRhythm}
        options={[
          { value: "anchor", label: "Anchor" },
          { value: "mixed", label: "Mixed" },
          { value: "even", label: "Even" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{RHYTHM_HINT[rhythm]}</p>
      <OptionRow
        label="Balance"
        value={balance}
        onChange={setBalance}
        options={[
          { value: "loose", label: "Loose" },
          { value: "even", label: "Even" },
          { value: "strict", label: "Strict" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{BALANCE_HINT[balance]}</p>
      <OptionRow
        label="Frames"
        value={frames}
        onChange={setFrames}
        options={[
          { value: "keep", label: "Keep" },
          { value: "accent", label: "Accent" },
          { value: "varied", label: "Varied" },
        ]}
      />
      <p className="mt-1 text-xs leading-4 text-[#746d64]">{FRAME_HINT[frames]}</p>
      <button
        type="button"
        disabled={moving === 0}
        onClick={() => {
          runs.current += 1;
          void placeWithColors(project, {
            spacing,
            alignment,
            stagger,
            rhythm,
            balance,
            frames,
            size,
            bounds,
            seed: (Date.now() + runs.current * 997) >>> 0,
          });
        }}
        className="mt-4 w-full rounded-full bg-[#221f1b] px-3 py-2 text-sm text-[#f6f3ed] hover:bg-[#3a342c] disabled:pointer-events-none disabled:opacity-40"
      >
        {moving === 0 ? "Nothing to move" : `Randomize ${moving} ${moving === 1 ? "print" : "prints"}`}
      </button>
    </div>
  );
}
