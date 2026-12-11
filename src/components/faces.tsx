"use client";

import type { CSSProperties } from "react";
import { displayUrl } from "@/lib/assets";
import { frameInsets, photoIsFramed, seamTone, tvBox } from "@/lib/geometry";
import type { CabinetItem, PaneLayout, PhotoItem, ShelfItem, TvItem, WallItem, WindowItem } from "@/lib/types";

export function PhotoFace({ item, scale }: { item: PhotoItem; scale: number }) {
  const framed = photoIsFramed(item);
  const insets = frameInsets(item.width, item.height, framed, item.mat);
  const frame = frameBackground(framed ? item.frame : "none");
  const padFrame = insets.frame * scale;
  const padMat = insets.mat * scale;

  return (
    <div
      className="h-full w-full overflow-hidden"
      style={{
        background: frame.background,
        padding: padFrame,
        boxShadow: frame.shadow,
      }}
    >
      <div className="h-full w-full" style={{ background: "#f4f0e6", padding: padMat }}>
        <PhotoImage assetId={item.assetId} />
      </div>
    </div>
  );
}

function PhotoImage({ assetId }: { assetId: string }) {
  const src = displayUrl(assetId);
  if (!src) return null;
  return (
    // Object URLs from the local library, so a plain img is the right fit.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" draggable={false} decoding="async" className="h-full w-full object-fill" />
  );
}

function frameBackground(frame: PhotoItem["frame"]): { background: string; shadow: string } {
  if (frame === "oak") {
    return {
      background: "linear-gradient(145deg, #6d4524 0%, #c4894f 36%, #8d5a32 68%, #5a381c 100%)",
      shadow: "0 14px 30px rgba(40,30,20,0.2)",
    };
  }
  if (frame === "white") {
    return {
      background: "#f7f4ee",
      shadow: "0 14px 30px rgba(40,30,20,0.16), inset 0 0 0 1px rgba(30,24,18,0.14)",
    };
  }
  if (frame === "black") {
    return {
      background: "#171717",
      shadow: "0 16px 32px rgba(20,16,12,0.28)",
    };
  }
  return {
    background: "transparent",
    shadow: "0 10px 24px rgba(40,30,20,0.16)",
  };
}

export function TvFace({ item, scale }: { item: TvItem; scale: number }) {
  const spec = tvBox(item.diagonal);
  const bezel = Math.max(4, (spec.bezel / spec.width) * item.width * scale);
  return (
    <div className="relative h-full w-full bg-[#101010] shadow-[0_18px_36px_rgba(0,0,0,0.28)]">
      <div
        className="absolute overflow-hidden"
        style={{
          inset: bezel,
          background: "linear-gradient(160deg, #46566a 0%, #12181f 38%, #24313d 70%, #0d1217 100%)",
        }}
      >
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.18) 47%, transparent 62%)" }}
        />
        <div aria-hidden className="absolute inset-x-0 bottom-[8%] text-center font-mono text-[10px] tracking-[0.16em] text-white/70">
          {item.diagonal}&quot;
        </div>
      </div>
      <span
        className="absolute left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-emerald-400"
        style={{ bottom: Math.max(2, bezel * 0.35) }}
      />
    </div>
  );
}

const PANE_GRIDS: Record<PaneLayout, { cols: number; rows: number }> = {
  "1": { cols: 1, rows: 1 },
  "2": { cols: 2, rows: 1 },
  "4": { cols: 2, rows: 2 },
  "6": { cols: 3, rows: 2 },
};

export function WindowFace({ item, scale }: { item: WindowItem; scale: number }) {
  const casing = Math.max(4, 1.45 * scale);
  const mullion = Math.max(2, 0.45 * scale);
  const sill = item.sill ? Math.max(5, 1.35 * scale) : 0;
  const grid = PANE_GRIDS[item.panes];
  const panes = grid.cols * grid.rows;
  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-0 bg-[#f7f4ee] shadow-[0_14px_28px_rgba(40,30,20,0.16),inset_0_0_0_1px_rgba(30,24,18,0.08)]" style={{ padding: casing }}>
        <div className="relative h-full w-full" style={{ paddingBottom: sill }}>
          <div
            className="grid h-full w-full bg-[#f7f4ee]"
            style={{
              gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
              gap: mullion,
            }}
          >
            {Array.from({ length: panes }, (_, index) => (
              <div key={index} style={{ background: sky, boxShadow: "inset 0 0 0 1px rgba(70,90,110,0.18)" }} />
            ))}
          </div>
        </div>
      </div>
      {item.sill ? (
        <div
          className="absolute bg-[#f3efe6] shadow-[0_6px_10px_rgba(40,30,20,0.08)]"
          style={{ left: -casing * 0.35, right: -casing * 0.35, height: sill, bottom: casing * 0.15 }}
        />
      ) : null}
    </div>
  );
}

const sky = "linear-gradient(180deg, #b7cfe0 0%, #d7e6ef 56%, #efe4d0 56.6%, #e4d0b4 100%)";

const blankHatch =
  "repeating-linear-gradient(-45deg, transparent, transparent 5px, rgba(125,120,112,0.38) 5px, rgba(125,120,112,0.38) 6px)";

export function PieceFace({ item, scale }: { item: Exclude<WallItem, PhotoItem>; scale: number }) {
  if (item.type === "tv") return <TvFace item={item} scale={scale} />;
  if (item.type === "window") return <WindowFace item={item} scale={scale} />;
  if (item.type === "shelf") return <ShelfFace item={item} />;
  if (item.type === "cabinet") return <CabinetFace item={item} />;
  return <BlankFace />;
}

export function ShelfFace({ item }: { item: ShelfItem }) {
  return (
    <div className="h-full w-full shadow-[0_8px_16px_rgba(40,30,20,0.16)]" style={{ background: item.color }}>
      <div className="h-px w-full bg-white/50" />
    </div>
  );
}

export function CabinetFace({ item }: { item: CabinetItem }) {
  const seam = seamTone(item.color);
  return (
    <div className="relative h-full w-full shadow-[0_12px_24px_rgba(40,30,20,0.16)]" style={{ background: item.color }}>
      <div className="absolute top-[8%] bottom-[14%] left-1/2 w-px -translate-x-1/2" style={{ background: seam }} />
      <div className="absolute inset-x-0 bottom-0 h-[10%]" style={{ background: seam, opacity: 0.55 }} />
    </div>
  );
}

export function BlankFace() {
  return (
    <div
      className="h-full w-full"
      style={{
        backgroundColor: "#f3f0e8",
        backgroundImage: blankHatch,
        boxShadow: "inset 0 0 0 1px rgba(80,74,66,0.22)",
      }}
    />
  );
}

export function pieceStyle(item: { x: number; y: number; width: number; height: number }, scale: number): CSSProperties {
  return {
    position: "absolute",
    left: item.x * scale,
    bottom: item.y * scale,
    width: item.width * scale,
    height: item.height * scale,
  };
}
