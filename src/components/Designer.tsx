"use client";

import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { displayUrl } from "@/lib/assets";
import { addPrintFiles, useCatalog } from "@/lib/catalog";
import { nudgeStep } from "@/lib/geometry";
import { ProjectProvider, useProject } from "@/lib/project";
import type { LibraryPhoto } from "@/lib/types";
import { Canvas2D } from "./Canvas2D";
import { Gallery } from "./Gallery";
import { Guide } from "./Guide";
import { Inspector } from "./Inspector";
import { Library } from "./Library";
import { TopBar } from "./TopBar";
import { CanvasViewToggle } from "./ui";

const Canvas3D = dynamic(() => import("./Canvas3D"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-[#746d64]">Opening the room…</div>,
});

export function Designer() {
  return (
    <ProjectProvider>
      <Shell />
    </ProjectProvider>
  );
}

function Shell() {
  const project = useProject();
  const catalog = useCatalog();
  const [surface, setSurface] = useState<"design" | "gallery" | "guide">("design");
  const [openId, setOpenId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [dropping, setDropping] = useState(false);
  const [dimUnlocked, setDimUnlocked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const projectRef = useRef(project);
  const openIdRef = useRef<string | null>(null);
  const surfaceRef = useRef(surface);
  const pickingRef = useRef(picking);
  const showNotice = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice((current) => (current === message ? null : current)), 2600);
  };
  const openPrint = catalog.prints.find((print) => print.id === openId) ?? null;

  useLayoutEffect(() => {
    projectRef.current = project;
    openIdRef.current = openPrint?.id ?? null;
    surfaceRef.current = surface;
    pickingRef.current = picking;
  });

  useEffect(() => {
    let nudging = false;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && openIdRef.current) {
        event.preventDefault();
        setOpenId(null);
        return;
      }
      if (isTyping(event.target)) return;
      if (openIdRef.current) return;
      const api = projectRef.current;
      if (event.key === "Escape") {
        if (surfaceRef.current === "gallery" && pickingRef.current) {
          event.preventDefault();
          setPicking(false);
          setPicked([]);
          return;
        }
        if (api.selectedIds.length || api.area) {
          event.preventDefault();
          api.select(null);
          return;
        }
      }
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) api.redo();
        else api.undo();
        return;
      }
      if (meta && event.key.toLowerCase() === "d" && api.selectedId) {
        event.preventDefault();
        api.duplicate(api.selectedId);
        return;
      }
      if (event.key.toLowerCase() === "g" && !meta) {
        api.setShowGaps(!api.showGaps);
        return;
      }
      if (event.key === "2" && !meta) {
        api.setView("2d");
        return;
      }
      if (event.key === "3" && !meta) {
        api.setView("3d");
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && api.selectedIds.length) {
        event.preventDefault();
        if (api.selectedIds.length === 1) api.removeItem(api.selectedIds[0]);
        else api.removePhotos(api.selectedIds);
        return;
      }
      if (!api.selectedId) return;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      if (!nudging) {
        api.commit();
        nudging = true;
      }
      const step = nudgeStep(api.unit, event.shiftKey);
      const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const dy = event.key === "ArrowDown" ? -step : event.key === "ArrowUp" ? step : 0;
      api.nudge(api.selectedId, dx, dy);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (!event.key.startsWith("Arrow")) return;
      if (nudging) projectRef.current.discardIfNoChange();
      nudging = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.items ?? [])].some((item) => item.kind === "file");
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDropping(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
    };
    const onDragLeave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDropping(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      depth = 0;
      setDropping(false);
      const files = [...event.dataTransfer.files];
      void addPrintFiles(files).then((result) => {
        if (!result.added && result.skipped) showNotice("Couldn’t read those images.");
        else if (result.added) showNotice(result.added === 1 ? "Added to the library." : `Added ${result.added} prints to the library.`);
        else showNotice("The library is still opening.");
      });
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  return (
    <div className="relative grid h-full min-h-0 min-w-[1100px] grid-cols-[292px_minmax(0,1fr)_320px] grid-rows-[60px_minmax(0,1fr)] overflow-hidden bg-[#e6e1d6] text-[#221f1b]">
      <div className="col-span-3">
        <TopBar surface={surface} onSurface={setSurface} />
      </div>
      {surface === "guide" ? (
        <div className="relative col-span-3 min-h-0">
          <Guide />
          {dropping ? (
            <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-2xl border-2 border-dashed border-[#a24b2c] bg-[#f6f3ed]/80 text-sm text-[#a24b2c]">
              Add to library
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <Library openId={openId} onOpenPrint={setOpenId} />
          <main className="relative min-h-0 min-w-0">
            {surface === "gallery" ? (
              <Gallery
                onOpen={setOpenId}
                picking={picking}
                picked={picked}
                onTogglePicking={() => {
                  setPicking((on) => {
                    if (!on) setOpenId(null);
                    else setPicked([]);
                    return !on;
                  });
                }}
                onTogglePrint={(id) => setPicked((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]))}
              />
            ) : project.view === "2d" ? (
              <Canvas2D dimUnlocked={dimUnlocked} />
            ) : (
              <Canvas3D dimUnlocked={dimUnlocked} />
            )}
            {surface === "design" ? <CanvasViewToggle dimUnlocked={dimUnlocked} onDimUnlocked={setDimUnlocked} /> : null}
            {dropping ? (
              <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-2xl border-2 border-dashed border-[#a24b2c] bg-[#f6f3ed]/80 text-sm text-[#a24b2c]">
                Add to library
              </div>
            ) : null}
            {notice ? <p className="absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-white px-3 py-1 text-xs text-[#a24b2c] shadow-sm">{notice}</p> : null}
          </main>
          <Inspector
            libraryPrint={picking ? null : openPrint}
            onLibraryClose={() => setOpenId(null)}
            onHangLibraryPrint={(print) => {
              const centerY = project.wall.height < 70 ? project.wall.height / 2 : 58;
              project.hangPrint(print, project.wall.width / 2, centerY);
              setOpenId(null);
              setSurface("design");
            }}
            picking={surface === "gallery" && picking ? picked : null}
            onHangPicked={() => {
              const prints = catalog.prints.filter((print) => picked.includes(print.id));
              if (!prints.length) return;
              project.hangPrints(prints);
              setPicking(false);
              setPicked([]);
              setSurface("design");
            }}
            onDeletePicked={() => {
              const ids = picked.filter((id) => catalog.prints.some((print) => print.id === id));
              if (!ids.length) return;
              const label = ids.length === 1 ? "this photo" : `${ids.length} photos`;
              if (!window.confirm(`Delete ${label} from the library? Pieces already on the wall stay.`)) return;
              for (const id of ids) catalog.removePrint(id);
              setPicked([]);
            }}
          />
          {openPrint ? <PrintStage print={openPrint} onClose={() => setOpenId(null)} /> : null}
        </>
      )}
    </div>
  );
}

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
}

function PrintStage({ print, onClose }: { print: LibraryPhoto; onClose: () => void }) {
  const src = displayUrl(print.id);
  const landscape = print.width >= print.height;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={print.name.trim() || "Photo"}
      className="absolute top-[60px] right-[320px] bottom-0 left-0 z-40"
    >
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-10">
        <div
          className="pointer-events-auto overflow-hidden bg-white shadow-[0_24px_60px_rgba(0,0,0,0.35)]"
          style={
            landscape
              ? { width: "min(72%, 880px)", aspectRatio: `${print.width} / ${print.height}` }
              : { height: "min(78%, 760px)", aspectRatio: `${print.width} / ${print.height}` }
          }
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={print.name.trim() || "Photo"} draggable={false} className="h-full w-full object-fill" />
          ) : null}
        </div>
      </div>
    </div>
  );
}
