"use client";

import { useState, type ReactNode } from "react";
import { fromDisplay, toDisplay } from "@/lib/geometry";
import { useProject } from "@/lib/project";
import type { Unit } from "@/lib/types";

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-0.5 rounded-full bg-[#ece7de] p-0.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-full px-3 py-1 text-sm transition-colors",
              active ? "bg-white text-[#221f1b] shadow-[0_1px_2px_rgba(40,30,20,0.12)]" : "text-[#746d64] hover:text-[#221f1b]",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function LengthField({
  label,
  inches,
  onChange,
  min = 0,
  max,
  history = true,
}: {
  label: string;
  inches: number;
  onChange: (inches: number) => void;
  min?: number;
  max?: number;
  history?: boolean;
}) {
  const { unit, commit, discardIfNoChange } = useProject();
  const [draft, setDraft] = useState<{ unit: Unit; text: string } | null>(null);
  const shown = draft?.unit === unit ? draft.text : String(toDisplay(inches, unit));

  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">{label}</span>
      <span className="flex items-center gap-2 rounded-lg border border-[#e3ddd3] bg-white px-2.5 focus-within:border-[#a24b2c]">
        <input
          className="w-full min-w-0 bg-transparent py-2 text-sm text-[#221f1b] outline-none"
          inputMode="decimal"
          value={shown}
          onFocus={(event) => {
            if (history) commit();
            setDraft({ unit, text: event.currentTarget.value });
            event.currentTarget.select();
          }}
          onChange={(event) => {
            const text = event.target.value;
            setDraft({ unit, text });
            const value = Number(text);
            if (!Number.isFinite(value)) return;
            let next = fromDisplay(value, unit);
            if (next < min) next = min;
            if (max != null && next > max) next = max;
            onChange(next);
          }}
          onBlur={() => {
            setDraft(null);
            if (history) discardIfNoChange();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        <span className="shrink-0 text-xs text-[#746d64]">{unit}</span>
      </span>
    </label>
  );
}

export function CanvasViewToggle({ dimUnlocked, onDimUnlocked }: { dimUnlocked: boolean; onDimUnlocked: (value: boolean) => void }) {
  const { view, setView } = useProject();
  return (
    <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
      <button
        type="button"
        aria-pressed={dimUnlocked}
        title="Show locked pieces and fade the rest"
        onClick={() => onDimUnlocked(!dimUnlocked)}
        className={cn(
          "rounded-full px-3 py-1 text-sm shadow-[0_8px_24px_rgba(40,30,20,0.12)] ring-1 ring-black/5",
          dimUnlocked ? "bg-[#221f1b] text-[#f6f3ed]" : "bg-[#f6f3ed] text-[#221f1b] hover:bg-white",
        )}
      >
        Locked
      </button>
      <div className="rounded-full shadow-[0_8px_24px_rgba(40,30,20,0.12)]">
        <Segmented
          label="Plan or room"
          value={view}
          onChange={setView}
          options={[
            { value: "2d", label: "2D" },
            { value: "3d", label: "3D" },
          ]}
        />
      </div>
    </div>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1.5 block text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">{children}</span>;
}

export function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-full text-[#221f1b] hover:bg-[#ece7de] disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}
