"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useCatalog } from "@/lib/catalog";
import { computeGaps, measureColor, settlePosition } from "@/lib/geometry";
import { currentPrintDrag, endPrintDrag, isPrintDrag, printIdFromDrop, subscribePrintDrag } from "@/lib/print-drag";
import { useProject } from "@/lib/project";
import type { Guide, WallItem } from "@/lib/types";
import { PhotoFace, PieceFace } from "./faces";
import { GapOverlay, WallDimensions } from "./Measurements";
import { cn } from "./ui";

export function Canvas2D() {
  const project = useProject();
  const catalog = useCatalog();
  const viewportRef = useRef<HTMLDivElement>(null);
  const wallRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [guides, setGuides] = useState<Guide[]>([]);
  const [dragging, setDragging] = useState(false);
  const [space, setSpace] = useState(false);
  const [dropOver, setDropOver] = useState(false);
  const draggingPrint = useSyncExternalStore(subscribePrintDrag, currentPrintDrag, () => null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const itemsRef = useRef(project.items);
  const wallStateRef = useRef(project.wall);
  const unitRef = useRef(project.unit);
  const startDragRef = useRef<(event: React.PointerEvent<HTMLDivElement>, item: WallItem) => void>(() => {});

  useLayoutEffect(() => {
    itemsRef.current = project.items;
    wallStateRef.current = project.wall;
    unitRef.current = project.unit;
    zoomRef.current = zoom;
    panRef.current = pan;
  });

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      setViewport({ width: node.clientWidth, height: node.clientHeight });
    });
    observer.observe(node);
    setViewport({ width: node.clientWidth, height: node.clientHeight });
    return () => observer.disconnect();
  }, []);

  const base = useMemo(() => {
    if (!viewport.width || !viewport.height) return 4;
    const gutter = 88;
    return Math.min(
      (viewport.width - gutter * 2) / project.wall.width,
      (viewport.height - gutter * 2) / project.wall.height,
    );
  }, [project.wall.height, project.wall.width, viewport.height, viewport.width]);

  const scale = base * zoom;
  const wallWidth = project.wall.width * scale;
  const wallHeight = project.wall.height * scale;
  const left = (viewport.width - wallWidth) / 2 + pan.x;
  const top = (viewport.height - wallHeight) / 2 + pan.y;

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const cx = event.clientX - rect.left;
      const cy = event.clientY - rect.top;
      const oldZoom = zoomRef.current;
      const next = clampZoom(oldZoom * Math.exp(-event.deltaY * 0.0012));
      const ratio = next / oldZoom;
      const currentWallW = wallStateRef.current.width * base * oldZoom;
      const currentWallH = wallStateRef.current.height * base * oldZoom;
      const originLeft = (rect.width - currentWallW) / 2 + panRef.current.x;
      const originTop = (rect.height - currentWallH) / 2 + panRef.current.y;
      const nextLeft = cx - (cx - originLeft) * ratio;
      const nextTop = cy - (cy - originTop) * ratio;
      const nextPan = {
        x: nextLeft - (rect.width - currentWallW * ratio) / 2,
        y: nextTop - (rect.height - currentWallH * ratio) / 2,
      };
      zoomRef.current = next;
      panRef.current = nextPan;
      setZoom(next);
      setPan(nextPan);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [base]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" && !isTyping(event.target)) {
        event.preventDefault();
        setSpace(true);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") setSpace(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  function fit() {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function startPan(event: React.PointerEvent) {
    const origin = { x: event.clientX, y: event.clientY, pan: panRef.current };
    const move = (ev: PointerEvent) => {
      const next = { x: origin.pan.x + ev.clientX - origin.x, y: origin.pan.y + ev.clientY - origin.y };
      panRef.current = next;
      setPan(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDragging(false);
    };
    setDragging(true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function startDrag(event: React.PointerEvent, item: WallItem) {
    if (event.button !== 0 || space) return;
    event.stopPropagation();
    event.preventDefault();
    project.commit();
    project.select(item.id);
    const wallNode = wallRef.current;
    if (!wallNode) return;
    const grab = pointOnWall(event.clientX, event.clientY, wallNode.getBoundingClientRect(), wallStateRef.current);
    const offsetX = grab.x - item.x;
    const offsetY = grab.y - item.y;
    setDragging(true);

    const move = (ev: PointerEvent) => {
      const rect = wallNode.getBoundingClientRect();
      const point = pointOnWall(ev.clientX, ev.clientY, rect, wallStateRef.current);
      const current = itemsRef.current.find((entry) => entry.id === item.id) ?? item;
      const others = itemsRef.current.filter((entry) => entry.id !== item.id);
      const pxPerInch = rect.width / wallStateRef.current.width;
      const settled = settlePosition(
        { ...current, x: point.x - offsetX, y: point.y - offsetY },
        others,
        wallStateRef.current,
        unitRef.current,
        pxPerInch,
        ev.altKey,
      );
      setGuides(settled.guides);
      project.moveItem(item.id, settled.x, settled.y);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setGuides([]);
      setDragging(false);
      project.discardIfNoChange();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  useLayoutEffect(() => {
    startDragRef.current = startDrag;
  });

  const onPiecePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>, item: WallItem) => {
    startDragRef.current(event, item);
  }, []);

  const gaps = useMemo(
    () => (project.showGaps ? computeGaps(project.items, project.wall) : []),
    [project.items, project.showGaps, project.wall],
  );
  const color = measureColor(project.wall.color);

  return (
    <div
      ref={viewportRef}
      className={cn("relative h-full min-h-0 overflow-hidden bg-[#e6e1d6]", (dragging || space) && "cursor-grabbing")}
      onDragOver={(event) => {
        if (!isPrintDrag(event.dataTransfer)) return;
        const rect = wallRef.current?.getBoundingClientRect();
        const inside = !!rect && pointInside(event.clientX, event.clientY, rect);
        setDropOver((current) => (current === inside ? current : inside));
        if (!inside) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (!isPrintDrag(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        setDropOver(false);
        const id = printIdFromDrop(event.dataTransfer);
        endPrintDrag();
        const print = catalog.prints.find((entry) => entry.id === id);
        const wallNode = wallRef.current;
        if (!print || !wallNode) return;
        const rect = wallNode.getBoundingClientRect();
        if (!pointInside(event.clientX, event.clientY, rect)) return;
        const point = pointOnWall(event.clientX, event.clientY, rect, wallStateRef.current);
        project.hangPrint(print, point.x, point.y);
      }}
      onPointerDown={(event) => {
        if (event.button === 1 || space) {
          event.preventDefault();
          startPan(event);
          return;
        }
        if (event.target === event.currentTarget) startPan(event);
      }}
      onDoubleClick={(event) => {
        if (event.target === event.currentTarget) fit();
      }}
    >
      <div
        ref={wallRef}
        className="absolute"
        style={{
          left,
          top,
          width: wallWidth,
          height: wallHeight,
          outline: draggingPrint && dropOver ? "2px solid #a24b2c" : undefined,
          outlineOffset: 6,
        }}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) project.select(null);
        }}
      >
        <div
          className="wall-surface absolute inset-0"
          style={{ backgroundColor: project.wall.color }}
          onPointerDown={() => project.select(null)}
        >
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#f7f4ee]/80"
            style={{ height: Math.min(wallHeight * 0.45, 3.5 * scale), boxShadow: "inset 0 1px 0 rgba(40,30,20,0.06)" }}
          />
        </div>
        {project.items.map((item) => (
          <WallPiece
            key={item.id}
            item={item}
            scale={scale}
            selected={item.id === project.selectedId}
            onPointerDown={onPiecePointerDown}
          />
        ))}
        {guides.map((guide) =>
          guide.axis === "x" ? (
            <div
              key={`x-${guide.at}`}
              className="pointer-events-none absolute top-0 bottom-0 border-l border-dashed border-[#a24b2c]"
              style={{ left: guide.at * scale }}
            />
          ) : (
            <div
              key={`y-${guide.at}`}
              className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-[#a24b2c]"
              style={{ bottom: guide.at * scale }}
            >
              {guide.at === 48 || guide.at === 58 ? (
                <span className="measure-pill absolute top-0 left-1 -translate-y-1/2">{guide.at}&quot;</span>
              ) : null}
            </div>
          ),
        )}
        {project.showGaps ? (
          <GapOverlay gaps={gaps} wall={project.wall} unit={project.unit} color={color} selectedId={project.selectedId} />
        ) : null}
        <WallDimensions wall={project.wall} unit={project.unit} />
        {draggingPrint && dropOver ? (
          <div className="pointer-events-none absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#221f1b] px-3 py-1 text-xs text-[#f6f3ed]">
            Drop to hang
          </div>
        ) : null}
        {project.items.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center px-8 text-center">
            <p className="max-w-xs text-sm leading-6 text-[#746d64]">Drag a print from the library, or add a piece.</p>
          </div>
        ) : null}
      </div>

      <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-[#f6f3ed]/95 p-1 shadow-[0_8px_24px_rgba(40,30,20,0.08)] ring-1 ring-black/5">
        <ZoomButton label="Zoom out" onClick={() => setZoom((value) => clampZoom(value / 1.15))}>
          −
        </ZoomButton>
        <span className="w-12 text-center font-mono text-[11px] text-[#221f1b]">{Math.round(zoom * 100)}%</span>
        <ZoomButton label="Zoom in" onClick={() => setZoom((value) => clampZoom(value * 1.15))}>
          +
        </ZoomButton>
        <button type="button" onClick={fit} className="rounded-full px-2.5 py-1 text-xs text-[#221f1b] hover:bg-[#ece7de]">
          Fit
        </button>
      </div>
      <p className="pointer-events-none absolute right-3 bottom-3 text-[11px] text-[#746d64]">
        {draggingPrint ? "Drop a print on the wall" : "Scroll to zoom · drag the margin to pan"}
      </p>
    </div>
  );
}

function ZoomButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid h-7 w-7 place-items-center rounded-full text-sm hover:bg-[#ece7de]">
      {children}
    </button>
  );
}

function pointInside(clientX: number, clientY: number, rect: DOMRect) {
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

const WallPiece = memo(function WallPiece({
  item,
  scale,
  selected,
  onPointerDown,
}: {
  item: WallItem;
  scale: number;
  selected: boolean;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>, item: WallItem) => void;
}) {
  return (
    <div
      className={cn("absolute cursor-grab touch-none", selected && "z-20 ring-2 ring-[#a24b2c] ring-offset-2")}
      style={{
        left: item.x * scale,
        bottom: item.y * scale,
        width: item.width * scale,
        height: item.height * scale,
      }}
      onPointerDown={(event) => onPointerDown(event, item)}
    >
      {item.type === "photo" ? <PhotoFace item={item} scale={scale} /> : <PieceFace item={item} scale={scale} />}
      {item.type === "shelf" ? <span className="absolute inset-x-0 top-1/2 z-10 h-4 -translate-y-1/2" /> : null}
    </div>
  );
});

function pointOnWall(clientX: number, clientY: number, rect: DOMRect, wall: { width: number; height: number }) {
  return {
    x: ((clientX - rect.left) / rect.width) * wall.width,
    y: ((rect.bottom - clientY) / rect.height) * wall.height,
  };
}

function clampZoom(value: number) {
  return Math.min(5, Math.max(0.4, value));
}

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
}
