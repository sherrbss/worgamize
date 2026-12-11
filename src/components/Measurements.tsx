"use client";

import { formatLength } from "@/lib/geometry";
import type { Gap, Unit, Wall } from "@/lib/types";
import { cn } from "./ui";

export function GapOverlay({
  gaps,
  wall,
  unit,
  color,
  selectedId,
}: {
  gaps: Gap[];
  wall: Wall;
  unit: Unit;
  color: string;
  selectedId: string | null;
}) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {gaps.map((gap) => {
        const hot = selectedId != null && gap.touches.includes(selectedId);
        const label = formatLength(gap.distance, unit);
        if (gap.orientation === "h") {
          return (
            <div
              key={gap.id}
              className="absolute h-px"
              style={{
                left: `${(gap.x1 / wall.width) * 100}%`,
                width: `${((gap.x2 - gap.x1) / wall.width) * 100}%`,
                bottom: `${(gap.y1 / wall.height) * 100}%`,
                background: color,
              }}
            >
              <span className="absolute top-1/2 left-0 h-2 w-px -translate-y-1/2" style={{ background: color }} />
              <span className="absolute top-1/2 right-0 h-2 w-px -translate-y-1/2" style={{ background: color }} />
              <span className={cn("measure-pill absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", hot && "is-hot")}>{label}</span>
            </div>
          );
        }
        return (
          <div
            key={gap.id}
            className="absolute w-px"
            style={{
              left: `${(gap.x1 / wall.width) * 100}%`,
              bottom: `${(gap.y1 / wall.height) * 100}%`,
              height: `${((gap.y2 - gap.y1) / wall.height) * 100}%`,
              background: color,
            }}
          >
            <span className="absolute top-0 left-1/2 h-px w-2 -translate-x-1/2" style={{ background: color }} />
            <span className="absolute bottom-0 left-1/2 h-px w-2 -translate-x-1/2" style={{ background: color }} />
            <span className={cn("measure-pill absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", hot && "is-hot")}>{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function WallDimensions({ wall, unit }: { wall: Wall; unit: Unit }) {
  return (
    <>
      <div className="pointer-events-none absolute right-0 -bottom-8 left-0">
        <div className="absolute top-3 right-0 left-0 h-px bg-[#221f1b]/45" />
        <span className="absolute top-3 left-0 h-2 w-px -translate-y-1/2 bg-[#221f1b]/55" />
        <span className="absolute top-3 right-0 h-2 w-px -translate-y-1/2 bg-[#221f1b]/55" />
        <span className="measure-pill" style={{ position: "absolute", left: "50%", top: 3, transform: "translate(-50%, -50%)" }}>
          {formatLength(wall.width, unit)}
        </span>
      </div>
      <div className="pointer-events-none absolute top-0 -left-8 bottom-0 w-8">
        <div className="absolute top-0 right-3 bottom-0 w-px bg-[#221f1b]/45" />
        <span className="absolute top-0 right-3 h-px w-2 translate-x-1/2 bg-[#221f1b]/55" />
        <span className="absolute right-3 bottom-0 h-px w-2 translate-x-1/2 bg-[#221f1b]/55" />
        <span
          className="measure-pill"
          style={{ position: "absolute", right: 12, top: "50%", transform: "translate(50%, -50%) rotate(-90deg)" }}
        >
          {formatLength(wall.height, unit)}
        </span>
      </div>
    </>
  );
}
