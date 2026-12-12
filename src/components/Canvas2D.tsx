"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useCatalog } from "@/lib/catalog";
import { computeGaps, measureColor, photoRotation, settlePosition } from "@/lib/geometry";
import { planOf } from "@/lib/room";
import { currentPrintDrag, endPrintDrag, isPrintDrag, printIdFromDrop, subscribePrintDrag } from "@/lib/print-drag";
import { useProject } from "@/lib/project";
import type { Box, Guide, WallItem } from "@/lib/types";
import { PhotoFace, PieceFace } from "./faces";
import { GapOverlay, WallDimensions } from "./Measurements";
import { cn } from "./ui";

export function Canvas2D({ dimUnlocked = false }: { dimUnlocked?: boolean }) {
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
  const [marquee, setMarquee] = useState<(Box & { mode: "photos" | "area" }) | null>(null);
  const draggingPrint = useSyncExternalStore(subscribePrintDrag, currentPrintDrag, () => null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const itemsRef = useRef(project.items);
  const segmentsRef = useRef(project.segments);
  const wallStateRef = useRef(project.wall);
  const planRef = useRef({ width: project.wall.width, height: project.wall.height });
  const unitRef = useRef(project.unit);
  const startDragRef = useRef<(event: React.PointerEvent<HTMLDivElement>, item: WallItem) => void>(() => {});

  useLayoutEffect(() => {
    itemsRef.current = project.items;
    segmentsRef.current = project.segments;
    wallStateRef.current = project.wall;
    planRef.current = plan;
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

  const plan = useMemo(() => planOf(project.segments), [project.segments]);

  const base = useMemo(() => {
    if (!viewport.width || !viewport.height) return 4;
    const gutter = 88;
    return Math.min((viewport.width - gutter * 2) / plan.width, (viewport.height - gutter * 2) / plan.height);
  }, [plan.height, plan.width, viewport.height, viewport.width]);

  const scale = base * zoom;
  const wallWidth = plan.width * scale;
  const wallHeight = plan.height * scale;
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
      const currentWallW = planRef.current.width * base * oldZoom;
      const currentWallH = planRef.current.height * base * oldZoom;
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

  function marqueeMode(event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean; button: number }) {
    if (event.button !== 0 || space) return null;
    if (event.shiftKey) return "photos" as const;
    if (event.metaKey || event.ctrlKey) return "area" as const;
    return null;
  }

  function startMarquee(event: React.PointerEvent, mode: "photos" | "area") {
    const viewport = viewportRef.current;
    if (!viewport) return;
    event.stopPropagation();
    event.preventDefault();
    const origin = { x: event.clientX, y: event.clientY };
    let current = origin;
    const host = segmentFromPoint(origin.x, origin.y);
    const draw = (point: { x: number; y: number }) => {
      const frame = viewport.getBoundingClientRect();
      const box = clientBox(origin, point);
      setMarquee({
        mode,
        x: box.left - frame.left,
        y: box.top - frame.top,
        width: box.width,
        height: box.height,
      });
    };
    draw(origin);
    const move = (ev: PointerEvent) => {
      current = { x: ev.clientX, y: ev.clientY };
      draw(current);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setMarquee(null);
      const box = clientBox(origin, current);
      if (mode === "photos") {
        const ids: string[] = [];
        for (const segment of segmentsRef.current) {
          const node = segmentNode(segment.id);
          if (!node) continue;
          const local = overlapLocal(box, node.getBoundingClientRect(), segment.wall);
          if (!local) continue;
          for (const item of segment.items) {
            if (item.type === "photo" && boxesHit(item, local)) ids.push(item.id);
          }
        }
        project.selectPhotos(ids);
        return;
      }
      const hit = host ?? segmentFromPoint(current.x, current.y);
      const target = hit ? segmentsRef.current.find((segment) => segment.id === hit.id) : undefined;
      if (!hit || !target) return;
      const local = overlapLocal(box, hit.rect, target.wall);
      if (target.id !== project.activeSegmentId) project.selectSegment(target.id);
      project.selectArea(local && local.width >= 2 && local.height >= 2 ? local : null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function startDrag(event: React.PointerEvent, item: WallItem) {
    const mode = marqueeMode(event);
    if (mode) {
      startMarquee(event, mode);
      return;
    }
    if (event.button !== 0 || space) return;
    event.stopPropagation();
    event.preventDefault();
    project.commit();
    project.select(item.id);
    const segment = segmentsRef.current.find((entry) => entry.items.some((piece) => piece.id === item.id));
    const wallNode = segment ? segmentNode(segment.id) : wallRef.current;
    const wall = segment?.wall ?? wallStateRef.current;
    if (!wallNode) return;
    const grab = pointOnWall(event.clientX, event.clientY, wallNode.getBoundingClientRect(), wall);
    const offsetX = grab.x - item.x;
    const offsetY = grab.y - item.y;
    setDragging(true);

    const move = (ev: PointerEvent) => {
      const live = segmentsRef.current.find((entry) => entry.items.some((piece) => piece.id === item.id));
      const surface = live?.wall ?? wall;
      const rect = wallNode.getBoundingClientRect();
      const point = pointOnWall(ev.clientX, ev.clientY, rect, surface);
      const pieces = live?.items ?? itemsRef.current;
      const current = pieces.find((entry) => entry.id === item.id) ?? item;
      const others = pieces.filter((entry) => entry.id !== item.id);
      const pxPerInch = rect.width / surface.width;
      const settled = settlePosition(
        { ...current, x: point.x - offsetX, y: point.y - offsetY },
        others,
        surface,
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

  return (
    <div
      ref={viewportRef}
      className={cn("relative h-full min-h-0 overflow-hidden bg-[#e6e1d6]", (dragging || space) && "cursor-grabbing")}
      onDragOver={(event) => {
        if (!isPrintDrag(event.dataTransfer)) return;
        const inside = !!segmentFromPoint(event.clientX, event.clientY);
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
        const hit = segmentFromPoint(event.clientX, event.clientY);
        const target = hit ? segmentsRef.current.find((segment) => segment.id === hit.id) : undefined;
        if (!print || !hit || !target) return;
        const point = pointOnWall(event.clientX, event.clientY, hit.rect, target.wall);
        if (target.id !== project.activeSegmentId) project.selectSegment(target.id);
        project.hangPrint(print, point.x, point.y);
      }}
      onPointerDown={(event) => {
        if (event.button === 1 || space) {
          event.preventDefault();
          startPan(event);
          return;
        }
        const mode = marqueeMode(event);
        if (mode) {
          startMarquee(event, mode);
          return;
        }
        if (event.target === event.currentTarget) startPan(event);
      }}
      onDoubleClick={(event) => {
        if (event.target === event.currentTarget) fit();
      }}
    >
      <div ref={wallRef} className="absolute" style={{ left, top, width: wallWidth, height: wallHeight }}>
        {project.segments.map((segment, index) => {
          const active = segment.id === project.activeSegmentId;
          const tone = measureColor(segment.wall.color);
          const segmentGaps = project.showGaps ? computeGaps(segment.items, segment.wall) : [];
          return (
            <div
              key={segment.id}
              data-segment={segment.id}
              className={cn("absolute", active && project.segments.length > 1 && "ring-2 ring-[#a24b2c] ring-inset")}
              style={{
                left: plan.panels[index].x * scale,
                bottom: 0,
                width: segment.wall.width * scale,
                height: segment.wall.height * scale,
                outline: draggingPrint && dropOver ? "2px solid #a24b2c" : undefined,
                outlineOffset: 6,
              }}
            >
              <div
                className="wall-surface absolute inset-0"
                style={{ backgroundColor: segment.wall.color }}
                onPointerDown={(event) => {
                  const mode = marqueeMode(event);
                  if (mode) {
                    startMarquee(event, mode);
                    return;
                  }
                  if (!active) project.selectSegment(segment.id);
                  else project.select(null);
                }}
              >
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#f7f4ee]/80"
                  style={{ height: Math.min(segment.wall.height * scale * 0.45, 3.5 * scale), boxShadow: "inset 0 1px 0 rgba(40,30,20,0.06)" }}
                />
              </div>
              {project.segments.length > 1 ? (
                <span className="pointer-events-none absolute top-2 left-2 z-30 rounded-full bg-white/85 px-2 py-0.5 text-[11px] text-[#221f1b]">{segment.name}</span>
              ) : null}
              {segment.items.map((item) => (
                <WallPiece
                  key={item.id}
                  item={item}
                  scale={scale}
                  faded={dimUnlocked && !staysBright(item)}
                  selected={project.selectedIds.includes(item.id)}
                  onPointerDown={onPiecePointerDown}
                />
              ))}
              {active
                ? guides.map((guide) =>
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
                  )
                : null}
              {active && project.area ? <AreaMark box={project.area} scale={scale} dashed /> : null}
              {project.showGaps ? <GapOverlay gaps={segmentGaps} wall={segment.wall} unit={project.unit} color={tone} selectedId={project.selectedId} /> : null}
              <WallDimensions wall={segment.wall} unit={project.unit} />
              {segment.items.length === 0 ? (
                <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center">
                  <p className="max-w-xs text-sm leading-6 text-[#746d64]">Drag a print from the library, or add a piece.</p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {marquee ? (
        <div
          className={cn(
            "pointer-events-none absolute z-30 border-2 border-[#a24b2c]",
            marquee.mode === "area" ? "border-dashed bg-[#a24b2c]/10" : "bg-[#a24b2c]/15",
          )}
          style={{ left: marquee.x, top: marquee.y, width: Math.max(1, marquee.width), height: Math.max(1, marquee.height) }}
        />
      ) : null}
      {draggingPrint && dropOver ? (
        <div className="pointer-events-none absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#221f1b] px-3 py-1 text-xs text-[#f6f3ed]">
          Drop to hang
        </div>
      ) : null}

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

function segmentNode(id: string) {
  const node = document.querySelector(`[data-segment="${CSS.escape(id)}"]`);
  return node instanceof HTMLElement ? node : null;
}

function segmentFromPoint(clientX: number, clientY: number) {
  const nodes = document.querySelectorAll<HTMLElement>("[data-segment]");
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (!pointInside(clientX, clientY, rect)) continue;
    const id = node.dataset.segment;
    return { id: id ?? "", rect, node };
  }
  return null;
}

function clientBox(a: { x: number; y: number }, b: { x: number; y: number }) {
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  return { left, top, width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
}

function overlapLocal(box: { left: number; top: number; right: number; bottom: number }, wallRect: DOMRect, wall: { width: number; height: number }): Box | null {
  const left = Math.max(box.left, wallRect.left);
  const right = Math.min(box.right, wallRect.right);
  const top = Math.max(box.top, wallRect.top);
  const bottom = Math.min(box.bottom, wallRect.bottom);
  if (right - left < 0.5 || bottom - top < 0.5) return null;
  const x0 = ((left - wallRect.left) / wallRect.width) * wall.width;
  const x1 = ((right - wallRect.left) / wallRect.width) * wall.width;
  const y0 = ((wallRect.bottom - bottom) / wallRect.height) * wall.height;
  const y1 = ((wallRect.bottom - top) / wallRect.height) * wall.height;
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
}

function pointInside(clientX: number, clientY: number, rect: DOMRect) {
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

function AreaMark({ box, scale, dashed }: { box: Box; scale: number; dashed?: boolean }) {
  return (
    <div
      className={cn("pointer-events-none absolute z-30 border-2 border-[#a24b2c]", dashed ? "border-dashed bg-[#a24b2c]/10" : "bg-[#a24b2c]/15")}
      style={{
        left: box.x * scale,
        bottom: box.y * scale,
        width: Math.max(1, box.width * scale),
        height: Math.max(1, box.height * scale),
      }}
    />
  );
}

function boxBetween(a: { x: number; y: number }, b: { x: number; y: number }): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

function boxesHit(item: Box, box: Box) {
  const width = Math.max(box.width, 0.25);
  const height = Math.max(box.height, 0.25);
  return item.x < box.x + width && item.x + item.width > box.x && item.y < box.y + height && item.y + item.height > box.y;
}

function staysBright(item: WallItem) {
  return item.type !== "photo" || item.locked;
}

const WallPiece = memo(function WallPiece({
  item,
  scale,
  faded,
  selected,
  onPointerDown,
}: {
  item: WallItem;
  scale: number;
  faded: boolean;
  selected: boolean;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>, item: WallItem) => void;
}) {
  const rotation = item.type === "photo" ? photoRotation(item) : 0;
  return (
    <div
      className={cn("absolute cursor-grab touch-none transition-opacity", selected && "z-20 ring-2 ring-[#a24b2c] ring-offset-2")}
      style={{
        left: item.x * scale,
        bottom: item.y * scale,
        width: item.width * scale,
        height: item.height * scale,
        opacity: faded ? 0.2 : 1,
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
      }}
      onPointerDown={(event) => onPointerDown(event, item)}
    >
      {item.type === "photo" ? <PhotoFace item={item} scale={scale} /> : <PieceFace item={item} scale={scale} />}
      {item.type === "photo" && item.locked ? (
        <span
          className="pointer-events-none absolute top-0.5 right-0.5 grid h-4 w-4 place-items-center rounded-full bg-[#221f1b]/85 text-[#f6f3ed]"
          style={rotation ? { transform: `rotate(${-rotation}deg)` } : undefined}
        >
          <svg width="10" height="10" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <rect x="2.25" y="6" width="9.5" height="6.5" rx="1.25" stroke="currentColor" strokeWidth="1.4" />
            <path d="M4.25 6V4.4a2.75 2.75 0 0 1 5.5 0V6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </span>
      ) : null}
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
