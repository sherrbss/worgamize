"use client";

import { Edges, OrbitControls, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Component, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { displayUrl } from "@/lib/assets";
import { useCatalog } from "@/lib/catalog";
import {
  Box3,
  CanvasTexture,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Sprite,
  Vector2,
  Vector3,
  type Camera,
  type Intersection,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { computeGaps, formatLength, frameInsets, measureColor, occupiedBox, photoIsFramed, photoRotation, seamTone, settlePosition, tvBox } from "@/lib/geometry";
import { roomFrame, wallPose } from "@/lib/room";
import { currentPrintDrag, endPrintDrag, printIdFromDrop, subscribePrintDrag } from "@/lib/print-drag";
import { useProject } from "@/lib/project";
import type { BlankItem, CabinetItem, Gap, Guide, PhotoItem, ShelfItem, TvItem, Wall, WallItem, WindowItem } from "@/lib/types";

let hangPrintAt: (clientX: number, clientY: number, id: string) => void = () => {};

const initialCamera = { fov: 32, near: 2, far: 4000, position: [80, 40, 240] as [number, number, number] };

export default function Canvas3D({ dimUnlocked = false }: { dimUnlocked?: boolean }) {
  const draggingPrint = useSyncExternalStore(subscribePrintDrag, currentPrintDrag, () => null);
  return (
    <div className="relative h-full min-h-0 bg-[#e6e1d6]">
      <Canvas shadows frameloop="demand" dpr={[1, 1.5]} camera={initialCamera} gl={{ antialias: true }}>
        <color attach="background" args={["#e4dfd6"]} />
        <Suspense fallback={null}>
          <Room dimUnlocked={dimUnlocked} />
        </Suspense>
      </Canvas>
      {draggingPrint ? (
        <div
          className="absolute inset-0 z-10"
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const id = printIdFromDrop(event.dataTransfer);
            endPrintDrag();
            if (id) hangPrintAt(event.clientX, event.clientY, id);
          }}
        />
      ) : null}
      <p className="pointer-events-none absolute bottom-3 left-3 z-20 text-[11px] text-[#746d64]">
        {draggingPrint ? "Drop on the wall to hang this print" : "Drag a piece to move it · drag empty space to look around"}
      </p>
    </div>
  );
}

function Room({ dimUnlocked }: { dimUnlocked: boolean }) {
  const project = useProject();
  const catalog = useCatalog();
  const controls = useRef<OrbitControlsImpl>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: string; offsetX: number; offsetY: number; segmentId: string } | null>(null);
  const plane = useMemo(() => new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial()), []);
  const raycaster = useMemo(() => new Raycaster(), []);
  const pointer = useMemo(() => new Vector2(), []);
  const pieceBox = useMemo(() => new Box3(), []);
  const { camera, gl, invalidate, size } = useThree();
  const projectRef = useRef(project);
  const catalogRef = useRef(catalog);
  const itemsRef = useRef(project.items);
  const wallRef = useRef(project.wall);
  const segmentsRef = useRef(project.segments);
  const groups = useRef(new Map<string, Group>());
  const unitRef = useRef(project.unit);
  const domRef = useRef<HTMLCanvasElement | null>(null);
  const frame = roomFrame(project.segments);
  const frameKey = project.segments.map((segment) => `${segment.role}:${segment.wall.width}x${segment.wall.height}`).join("|");
  const lean = frame.left && !frame.right ? 1 : frame.right && !frame.left ? -1 : 0;

  useLayoutEffect(() => {
    projectRef.current = project;
    catalogRef.current = catalog;
    itemsRef.current = project.items;
    segmentsRef.current = project.segments;
    wallRef.current = project.wall;
    unitRef.current = project.unit;
    domRef.current = gl.domElement;
    hangPrintAt = (clientX, clientY, id) => {
      const print = catalogRef.current.prints.find((entry) => entry.id === id);
      if (!print) return;
      let best: { id: string; x: number; y: number; distance: number } | null = null;
      for (const segment of segmentsRef.current) {
        const group = groups.current.get(segment.id) ?? null;
        placePlane(plane, segment.wall, group);
        const hit = hitWall({ clientX, clientY }, gl.domElement, camera, raycaster, pointer, plane, group);
        if (!hit || hit.x < 0 || hit.y < 0 || hit.x > segment.wall.width || hit.y > segment.wall.height) continue;
        if (!best || hit.distance < best.distance) best = { id: segment.id, x: hit.x, y: hit.y, distance: hit.distance };
      }
      if (!best) return;
      if (best.id !== projectRef.current.activeSegmentId) projectRef.current.selectSegment(best.id);
      projectRef.current.hangPrint(print, best.x, best.y);
    };
    return () => {
      hangPrintAt = () => {};
    };
  });

  useEffect(() => {
    const span = Math.max(frame.width, frame.height, frame.depth, 96);
    camera.near = 1;
    camera.far = span * 24;
    camera.updateProjectionMatrix();
    const fov = camera instanceof PerspectiveCamera ? camera.fov : 32;
    const vFov = (fov * Math.PI) / 180;
    const aspect = size.width / Math.max(1, size.height);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const lookX = frame.width * 0.5;
    const lookY = frame.height * 0.42;
    const lookZ = frame.depth * 0.12;
    const across = frame.depth > 0 ? Math.hypot(frame.width, frame.depth) : frame.width;
    const halfW = across * 0.62;
    const halfH = frame.height * 0.62;
    const dist = Math.max(halfH / Math.tan(vFov / 2), halfW / Math.tan(Math.max(0.2, hFov) / 2)) * 1.18;
    camera.position.set(lookX + dist * 0.22 * lean, lookY + dist * 0.06, lookZ + dist);
    camera.lookAt(lookX, lookY, lookZ);
    controls.current?.target.set(lookX, lookY, lookZ);
    controls.current?.update();
    invalidate();
  }, [camera, frame.depth, frame.height, frame.width, frameKey, invalidate, lean, size.height, size.width]);

  useEffect(() => {
    const element = gl.domElement;
    const move = (event: PointerEvent) => {
      const active = drag.current;
      if (!active) return;
      const segment = segmentsRef.current.find((entry) => entry.id === active.segmentId);
      if (!segment) return;
      const group = groups.current.get(segment.id) ?? null;
      placePlane(plane, segment.wall, group);
      const hit = hitWall(event, element, camera, raycaster, pointer, plane, group);
      if (!hit) return;
      const pieces = segment.items;
      const current = pieces.find((item) => item.id === active.id);
      if (!current) return;
      const settled = settlePosition(
        { ...current, x: hit.x - active.offsetX, y: hit.y - active.offsetY },
        pieces.filter((item) => item.id !== active.id),
        segment.wall,
        unitRef.current,
        8,
        event.altKey,
      );
      setGuides(settled.guides);
      projectRef.current.moveItem(active.id, settled.x, settled.y);
    };
    const up = () => {
      if (!drag.current) return;
      drag.current = null;
      setDragging(false);
      setGuides([]);
      if (controls.current) controls.current.enabled = true;
      element.style.cursor = "auto";
      projectRef.current.discardIfNoChange();
    };
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      if (!pointerHitsPiece(event, element, camera, raycaster, pointer, pieceBox, itemsRef.current)) return;
      if (controls.current) controls.current.enabled = false;
    };
    element.addEventListener("pointerdown", down, true);
    element.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      element.removeEventListener("pointerdown", down, true);
      element.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [camera, gl, pieceBox, plane, pointer, raycaster]);

  function beginDrag(item: WallItem, event: { nativeEvent: PointerEvent; stopPropagation: () => void }) {
    event.stopPropagation();
    const element = domRef.current;
    if (!element) return;
    const segment = segmentsRef.current.find((entry) => entry.items.some((piece) => piece.id === item.id));
    if (!segment) return;
    const group = groups.current.get(segment.id) ?? null;
    placePlane(plane, segment.wall, group);
    const hit = hitWall(event.nativeEvent, element, camera, raycaster, pointer, plane, group);
    if (!hit) return;
    projectRef.current.commit();
    projectRef.current.select(item.id);
    if (controls.current) controls.current.enabled = false;
    setDragging(true);
    element.style.cursor = "grabbing";
    drag.current = { id: item.id, offsetX: hit.x - item.x, offsetY: hit.y - item.y, segmentId: segment.id };
    try {
      element.setPointerCapture(event.nativeEvent.pointerId);
    } catch {
      /* The pointer can already be released. */
    }
  }

  const span = Math.max(frame.width, frame.height, frame.depth, 96);
  const floorWide = frame.depth < 1;

  return (
    <>
      <ambientLight intensity={0.62} />
      <hemisphereLight args={["#f7f1e6", "#cfc4b4", 0.38]} />
      <directionalLight
        position={[frame.width * 0.15, frame.height * 1.45, frame.depth + frame.width * 0.55]}
        intensity={2.35}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={12}
        shadow-camera-far={span * 6}
        shadow-camera-left={-span}
        shadow-camera-right={span * 1.4}
        shadow-camera-top={span}
        shadow-camera-bottom={-span * 0.4}
        shadow-bias={-0.002}
        shadow-normalBias={0.6}
      />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={floorWide ? [frame.width / 2, -0.02, 40] : [frame.width / 2, -0.02, frame.depth / 2]}
        receiveShadow
        onPointerDown={(event) => {
          event.stopPropagation();
          project.select(null);
        }}
      >
        <planeGeometry args={floorWide ? [frame.width * 3.2, frame.width * 2.2] : [frame.width + frame.depth + 160, frame.depth + 160]} />
        <meshStandardMaterial color="#d9d2c6" roughness={1} />
      </mesh>

      {project.segments.map((segment) => {
        const pose = wallPose(segment.role, frame);
        const line = measureColor(segment.wall.color);
        const gaps = project.showGaps ? computeGaps(segment.items, segment.wall) : [];
        const active = segment.id === project.activeSegmentId;
        return (
          <group
            key={segment.id}
            ref={(node) => {
              if (node) groups.current.set(segment.id, node);
              else groups.current.delete(segment.id);
            }}
            position={pose.position}
            rotation={pose.rotation}
          >
            <mesh
              position={[segment.wall.width / 2, segment.wall.height / 2, -2]}
              receiveShadow
              onPointerDown={(event) => {
                event.stopPropagation();
                if (!active) project.selectSegment(segment.id);
                else project.select(null);
              }}
            >
              <boxGeometry args={[segment.wall.width, segment.wall.height, 4]} />
              <meshStandardMaterial color={segment.wall.color} roughness={0.95} />
            </mesh>
            <mesh position={[segment.wall.width / 2, 2.1, 0.32]} receiveShadow>
              <boxGeometry args={[segment.wall.width, 4.2, 0.55]} />
              <meshStandardMaterial color="#f6f3ec" roughness={0.82} />
            </mesh>
            {segment.items.map((item) => (
              <group
                key={item.id}
                onPointerDown={(event) => beginDrag(item, event)}
                onPointerOver={(event) => {
                  event.stopPropagation();
                  if (!drag.current && domRef.current) domRef.current.style.cursor = "grab";
                }}
                onPointerOut={() => {
                  if (!drag.current && domRef.current) domRef.current.style.cursor = "auto";
                }}
              >
                <Dimmed active={dimUnlocked && !staysBright(item)}>
                  <PieceMesh item={item} selected={project.selectedIds.includes(item.id)} />
                </Dimmed>
              </group>
            ))}
            {active
              ? guides.map((guide) =>
                  guide.axis === "x" ? (
                    <DimLine key={`x-${guide.at}`} a={[guide.at, 0, 2.2]} b={[guide.at, segment.wall.height, 2.2]} color={line} />
                  ) : (
                    <DimLine key={`y-${guide.at}`} a={[0, guide.at, 2.2]} b={[segment.wall.width, guide.at, 2.2]} color={line} />
                  ),
                )
              : null}
            <WallDims wall={segment.wall} unit={project.unit} />
            {project.showGaps ? <GapDims gaps={gaps} unit={project.unit} color={line} selectedId={project.selectedId} /> : null}
          </group>
        );
      })}
      <OrbitControls
        ref={controls}
        enabled={!dragging}
        enableDamping
        dampingFactor={0.12}
        minPolarAngle={0.15}
        maxPolarAngle={Math.PI / 2 - 0.04}
        minDistance={20}
        maxDistance={span * 12}
      />
    </>
  );
}

const PhotoSlot = memo(function PhotoSlot({ item, selected }: { item: PhotoItem; selected: boolean }) {
  const url = displayUrl(item.assetId);
  const fallback = <Block item={item} depth={0.35} color="#e4ddd2" selected={selected} />;
  if (!url) return fallback;
  return (
    <Boundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <PhotoMesh item={item} url={url} selected={selected} />
      </Suspense>
    </Boundary>
  );
});

function PhotoMesh({ item, url, selected }: { item: PhotoItem; url: string; selected: boolean }) {
  const texture = useTexture(url, (loaded) => {
    loaded.colorSpace = SRGBColorSpace;
    loaded.needsUpdate = true;
  });
  const framed = photoIsFramed(item);
  const insets = frameInsets(item.width, item.height, framed, item.mat);
  const openingW = Math.max(0.4, item.width - insets.frame * 2 - insets.mat * 2);
  const openingH = Math.max(0.4, item.height - insets.frame * 2 - insets.mat * 2);
  const depth = framed ? 1.15 : 0.28;
  const color = !framed ? "#f7f4ee" : item.frame === "oak" ? "#8a5732" : item.frame === "white" ? "#f4f0e8" : "#171717";
  const z = 0.9 + depth / 2;

  return (
    <group position={[item.x + item.width / 2, item.y + item.height / 2, z]} rotation={[0, 0, (-photoRotation(item) * Math.PI) / 180]}>
      <mesh receiveShadow>
        <boxGeometry args={[item.width, item.height, depth]} />
        <meshStandardMaterial color={color} roughness={framed && item.frame === "oak" ? 0.5 : 0.8} metalness={framed && item.frame === "black" ? 0.14 : 0} />
      </mesh>
      {insets.mat > 0 ? (
        <mesh position={[0, 0, depth / 2 + 0.08]}>
          <planeGeometry args={[Math.max(0.2, item.width - insets.frame * 2), Math.max(0.2, item.height - insets.frame * 2)]} />
          <meshStandardMaterial color="#f6f1e6" roughness={0.95} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-2} />
        </mesh>
      ) : null}
      <mesh position={[0, 0, depth / 2 + 0.16]}>
        <planeGeometry args={[openingW, openingH]} />
        <meshBasicMaterial map={texture} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-4} />
      </mesh>
      {selected ? <SelectionFrame width={item.width} height={item.height} depth={depth} /> : null}
    </group>
  );
}

function staysBright(item: WallItem) {
  return item.type !== "photo" || item.locked;
}

function Dimmed({ active, children }: { active: boolean; children: ReactNode }) {
  const ref = useRef<Group>(null);
  const { invalidate } = useThree();
  useLayoutEffect(() => {
    if (fadeGroup(ref.current, active)) invalidate();
  });
  return <group ref={ref}>{children}</group>;
}

function fadeGroup(root: Object3D | null, active: boolean) {
  if (!root) return false;
  let changed = false;
  root.traverse((obj) => {
    const mesh = obj as Object3D & { material?: Material | Material[] };
    if (!mesh.material) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of list) {
      const data = material.userData as { baseOpacity?: number; baseTransparent?: boolean; baseDepthWrite?: boolean };
      if (data.baseOpacity == null) {
        data.baseOpacity = material.opacity;
        data.baseTransparent = material.transparent;
        data.baseDepthWrite = material.depthWrite;
      }
      const opacity = active && data.baseOpacity > 0 ? data.baseOpacity * 0.2 : data.baseOpacity;
      const transparent = active && data.baseOpacity > 0 ? true : (data.baseTransparent ?? false);
      const depthWrite = active && data.baseOpacity > 0 ? false : (data.baseDepthWrite ?? true);
      if (material.opacity === opacity && material.transparent === transparent && material.depthWrite === depthWrite) continue;
      material.opacity = opacity;
      material.transparent = transparent;
      material.depthWrite = depthWrite;
      material.needsUpdate = true;
      changed = true;
    }
  });
  return changed;
}

function PieceMesh({ item, selected }: { item: WallItem; selected: boolean }) {
  if (item.type === "photo") return <PhotoSlot item={item} selected={selected} />;
  if (item.type === "tv") return <TvMesh item={item} selected={selected} />;
  if (item.type === "window") return <WindowMesh item={item} selected={selected} />;
  if (item.type === "shelf") return <ShelfMesh item={item} selected={selected} />;
  if (item.type === "cabinet") return <CabinetMesh item={item} selected={selected} />;
  return <BlankMesh item={item} selected={selected} />;
}

function ShelfMesh({ item, selected }: { item: ShelfItem; selected: boolean }) {
  return <Volume item={item} color={item.color} selected={selected} />;
}

function CabinetMesh({ item, selected }: { item: CabinetItem; selected: boolean }) {
  const depth = item.depth;
  const kick = Math.min(4, item.height * 0.16);
  const tone = seamTone(item.color);
  return (
    <group position={[item.x + item.width / 2, item.y + item.height / 2, 0.9 + depth / 2]}>
      <VolumeBody item={item} color={item.color} />
      <mesh position={[0, -item.height / 2 + kick / 2, depth / 2 + 0.04]} castShadow>
        <boxGeometry args={[item.width, kick, 0.08]} />
        <meshStandardMaterial color={tone} roughness={0.86} />
      </mesh>
      <mesh position={[0, kick * 0.2, depth / 2 + 0.05]}>
        <boxGeometry args={[0.16, Math.max(0.4, item.height - kick - 1.2), 0.06]} />
        <meshStandardMaterial color={tone} roughness={0.8} />
      </mesh>
      {selected ? <SelectionFrame width={item.width} height={item.height} depth={depth} /> : null}
    </group>
  );
}

function BlankMesh({ item, selected }: { item: BlankItem; selected: boolean }) {
  const map = useMemo(() => {
    const texture = hatchTexture().clone();
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.colorSpace = SRGBColorSpace;
    texture.repeat.set(Math.max(1, item.width / 8), Math.max(1, item.height / 8));
    texture.needsUpdate = true;
    return texture;
  }, [item.width, item.height]);
  useEffect(() => () => map.dispose(), [map]);
  return <Volume item={item} color="#ffffff" map={map} selected={selected} />;
}

function Volume({
  item,
  color,
  map,
  selected,
}: {
  item: { x: number; y: number; width: number; height: number; depth: number };
  color: string;
  map?: CanvasTexture;
  selected: boolean;
}) {
  return (
    <group position={[item.x + item.width / 2, item.y + item.height / 2, 0.9 + item.depth / 2]}>
      <VolumeBody item={item} color={color} map={map} />
      {selected ? <SelectionFrame width={item.width} height={item.height} depth={item.depth} /> : null}
    </group>
  );
}

function VolumeBody({
  item,
  color,
  map,
}: {
  item: { width: number; height: number; depth: number };
  color: string;
  map?: CanvasTexture;
}) {
  return (
    <mesh castShadow receiveShadow>
      <boxGeometry args={[item.width, item.height, item.depth]} />
      <meshStandardMaterial color={color} map={map} roughness={map ? 0.92 : 0.62} />
    </mesh>
  );
}

let hatch: CanvasTexture | null = null;

function hatchTexture() {
  if (hatch) return hatch;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#f3f0e8";
    context.fillRect(0, 0, 128, 128);
    context.strokeStyle = "rgba(125, 120, 112, 0.55)";
    context.lineWidth = 2;
    for (let offset = -128; offset < 256; offset += 10) {
      context.beginPath();
      context.moveTo(offset, 128);
      context.lineTo(offset + 128, 0);
      context.stroke();
    }
  }
  hatch = new CanvasTexture(canvas);
  hatch.wrapS = RepeatWrapping;
  hatch.wrapT = RepeatWrapping;
  hatch.colorSpace = SRGBColorSpace;
  return hatch;
}

function TvMesh({ item, selected }: { item: TvItem; selected: boolean }) {
  const spec = tvBox(item.diagonal);
  const bezelX = (spec.bezel / spec.width) * item.width;
  const bezelY = (spec.bezel / spec.height) * item.height;
  const depth = 2.15;
  return (
    <group position={[item.x + item.width / 2, item.y + item.height / 2, 0.9 + depth / 2]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[item.width, item.height, depth]} />
        <meshStandardMaterial color="#141414" roughness={0.38} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0, depth / 2 + 0.02]}>
        <planeGeometry args={[Math.max(0.4, item.width - bezelX * 2), Math.max(0.4, item.height - bezelY * 2)]} />
        <meshStandardMaterial color="#1b242d" roughness={0.2} metalness={0.04} emissive="#0e1620" emissiveIntensity={0.6} />
      </mesh>
      {selected ? <SelectionFrame width={item.width} height={item.height} depth={depth} /> : null}
    </group>
  );
}

function WindowMesh({ item, selected }: { item: WindowItem; selected: boolean }) {
  const casing = 1.5;
  const depth = 1.15;
  const openingW = Math.max(0.4, item.width - casing * 2);
  const openingH = Math.max(0.4, item.height - casing * 2);
  const sky = useSky();
  const cols = item.panes === "6" ? 3 : item.panes === "1" ? 1 : 2;
  const rows = item.panes === "1" || item.panes === "2" ? 1 : 2;
  return (
    <group position={[item.x + item.width / 2, item.y + item.height / 2, 0.9]}>
      <mesh position={[0, 0, 0.2]}>
        <planeGeometry args={[openingW, openingH]} />
        <meshBasicMaterial map={sky} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.28]}>
        <planeGeometry args={[openingW, openingH]} />
        <meshStandardMaterial color="#e7f1f6" transparent opacity={0.3} roughness={0.04} />
      </mesh>
      <FrameBar position={[-item.width / 2 + casing / 2, 0, depth / 2]} size={[casing, item.height, depth]} />
      <FrameBar position={[item.width / 2 - casing / 2, 0, depth / 2]} size={[casing, item.height, depth]} />
      <FrameBar position={[0, item.height / 2 - casing / 2, depth / 2]} size={[openingW, casing, depth]} />
      <FrameBar position={[0, -item.height / 2 + casing / 2, depth / 2]} size={[openingW, casing, depth]} />
      {Array.from({ length: cols - 1 }, (_, index) => {
        const x = -openingW / 2 + (openingW / cols) * (index + 1);
        return <FrameBar key={`v-${index}`} position={[x, 0, 0.78]} size={[0.4, openingH, 0.28]} />;
      })}
      {rows > 1 ? <FrameBar position={[0, 0, 0.78]} size={[openingW, 0.4, 0.28]} /> : null}
      {item.sill ? (
        <mesh position={[0, -item.height / 2 + 0.45, 1.15]} castShadow>
          <boxGeometry args={[item.width + 1.6, 1.15, 2]} />
          <meshStandardMaterial color="#f4f0e8" roughness={0.7} />
        </mesh>
      ) : null}
      {selected ? <SelectionFrame width={item.width} height={item.height} depth={1.6} /> : null}
    </group>
  );
}

function Block({
  item,
  depth,
  color,
  selected,
}: {
  item: { x: number; y: number; width: number; height: number; rotation?: number | null };
  depth: number;
  color: string;
  selected: boolean;
}) {
  return (
    <mesh position={[item.x + item.width / 2, item.y + item.height / 2, 0.9 + depth / 2]} rotation={[0, 0, (-photoRotation(item) * Math.PI) / 180]}>
      <boxGeometry args={[item.width, item.height, depth]} />
      <meshStandardMaterial color={color} />
      {selected ? <SelectionFrame width={item.width} height={item.height} depth={depth} /> : null}
    </mesh>
  );
}

function FrameBar({ position, size }: { position: [number, number, number]; size: [number, number, number] }) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color="#f7f4ee" roughness={0.64} />
    </mesh>
  );
}

function SelectionFrame({ width, height, depth }: { width: number; height: number; depth: number }) {
  return (
    <mesh>
      <boxGeometry args={[width + 0.28, height + 0.28, depth + 0.18]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      <Edges color="#a24b2c" threshold={15} />
    </mesh>
  );
}

function GapDims({
  gaps,
  unit,
  color,
  selectedId,
}: {
  gaps: Gap[];
  unit: "in" | "cm";
  color: string;
  selectedId: string | null;
}) {
  return (
    <>
      {gaps.map((gap) => {
        const z = 2.5;
        const hot = selectedId != null && gap.touches.includes(selectedId);
        const mid: [number, number, number] =
          gap.orientation === "h" ? [(gap.x1 + gap.x2) / 2, gap.y1, z] : [gap.x1, (gap.y1 + gap.y2) / 2, z];
        return (
          <group key={gap.id}>
            <DimLine a={[gap.x1, gap.y1, z]} b={[gap.x2, gap.y2, z]} color={hot ? "#a24b2c" : color} />
            {gap.orientation === "h" ? (
              <>
                <DimLine a={[gap.x1, gap.y1 - 0.65, z]} b={[gap.x1, gap.y1 + 0.65, z]} color={color} />
                <DimLine a={[gap.x2, gap.y2 - 0.65, z]} b={[gap.x2, gap.y2 + 0.65, z]} color={color} />
              </>
            ) : (
              <>
                <DimLine a={[gap.x1 - 0.65, gap.y1, z]} b={[gap.x1 + 0.65, gap.y1, z]} color={color} />
                <DimLine a={[gap.x2 - 0.65, gap.y2, z]} b={[gap.x2 + 0.65, gap.y2, z]} color={color} />
              </>
            )}
            <Label position={mid} text={formatLength(gap.distance, unit)} hot={hot} />
          </group>
        );
      })}
    </>
  );
}

function WallDims({ wall, unit }: { wall: Wall; unit: "in" | "cm" }) {
  const z = 16;
  return (
    <>
      <DimLine a={[0, 0.35, z]} b={[wall.width, 0.35, z]} color="#221f1b" />
      <DimLine a={[0, 0.35, z - 1.4]} b={[0, 0.35, z + 1.4]} color="#221f1b" />
      <DimLine a={[wall.width, 0.35, z - 1.4]} b={[wall.width, 0.35, z + 1.4]} color="#221f1b" />
      <Label position={[wall.width / 2, 0.35, z]} text={formatLength(wall.width, unit)} />
      <DimLine a={[-7, 0, 1.4]} b={[-7, wall.height, 1.4]} color="#221f1b" />
      <DimLine a={[-8.2, 0, 1.4]} b={[-5.8, 0, 1.4]} color="#221f1b" />
      <DimLine a={[-8.2, wall.height, 1.4]} b={[-5.8, wall.height, 1.4]} color="#221f1b" />
      <Label position={[-7, wall.height / 2, 1.4]} text={formatLength(wall.height, unit)} />
    </>
  );
}

function DimLine({ a, b, color }: { a: [number, number, number]; b: [number, number, number]; color: string }) {
  const start = new Vector3(...a);
  const end = new Vector3(...b);
  const length = start.distanceTo(end);
  if (length < 0.04) return null;
  const mid = start.clone().add(end).multiplyScalar(0.5);
  const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), end.clone().sub(start).normalize());
  return (
    <mesh position={mid} quaternion={quaternion} renderOrder={8}>
      <cylinderGeometry args={[0.04, 0.04, length, 5]} />
      <meshBasicMaterial color={color} depthTest={false} />
    </mesh>
  );
}

function pieceDepth(item: WallItem) {
  if (item.type === "tv") return 3.3;
  if (item.type === "window") return 2.6;
  if (item.type === "shelf" || item.type === "cabinet" || item.type === "blank") return item.depth + 1.2;
  return 2.3;
}

function pointerHitsPiece(
  event: { clientX: number; clientY: number },
  element: HTMLCanvasElement,
  camera: Camera,
  raycaster: Raycaster,
  pointer: Vector2,
  box: Box3,
  items: WallItem[],
) {
  const rect = element.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  for (const item of items) {
    const depth = pieceDepth(item);
    const padY = item.type === "shelf" ? Math.max(0.15, (2.4 - item.height) / 2) : 0.15;
    const footprint = occupiedBox(item);
    box.min.set(footprint.x - 0.15, footprint.y - padY, 0.75);
    box.max.set(footprint.x + footprint.width + 0.15, footprint.y + footprint.height + padY, 0.75 + depth);
    if (raycaster.ray.intersectsBox(box)) return true;
  }
  return false;
}

const labelPoint = new Vector3();
const localHit = new Vector3();

function Label({ position, text, hot = false }: { position: [number, number, number]; text: string; hot?: boolean }) {
  const texture = useMemo(() => makeLabelTexture(text, hot), [hot, text]);
  const ref = useRef<Sprite>(null);
  useLayoutEffect(() => () => texture.dispose(), [texture]);
  useFrame(({ camera }) => {
    const sprite = ref.current;
    if (!sprite) return;
    sprite.getWorldPosition(labelPoint);
    const distance = camera.position.distanceTo(labelPoint);
    const height = Math.max(2.4, distance * 0.042);
    const image = texture.image as { width: number; height: number };
    const aspect = image.width / image.height;
    sprite.scale.set(height * aspect, height, 1);
  });
  return (
    <sprite ref={ref} position={position} renderOrder={20}>
      <spriteMaterial map={texture} depthTest={false} transparent />
    </sprite>
  );
}

function makeLabelTexture(text: string, hot: boolean) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const font = "600 28px ui-monospace, SFMono-Regular, Menlo, monospace";
  const scratch = document.createElement("canvas").getContext("2d");
  scratch!.font = font;
  const width = Math.ceil(scratch!.measureText(text).width + 36);
  canvas.width = width;
  canvas.height = 48;
  if (!context) return new CanvasTexture(canvas);
  context.font = font;
  context.fillStyle = hot ? "#a24b2c" : "rgba(255,252,247,0.95)";
  context.beginPath();
  context.roundRect(1, 1, width - 2, 46, 23);
  context.fill();
  if (!hot) {
    context.strokeStyle = "rgba(40,30,20,0.12)";
    context.stroke();
  }
  context.fillStyle = hot ? "#fffaf6" : "#221f1b";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, width / 2, 25);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function placePlane(plane: Mesh, wall: Wall, group: Group | null) {
  plane.position.set(wall.width / 2, wall.height / 2, 0.05);
  plane.rotation.set(0, 0, 0);
  plane.scale.set(wall.width, wall.height, 1);
  plane.updateMatrix();
  if (group) {
    group.updateWorldMatrix(true, false);
    plane.matrixWorld.multiplyMatrices(group.matrixWorld, plane.matrix);
  } else {
    plane.matrixWorld.copy(plane.matrix);
  }
}

function hitWall(
  event: { clientX: number; clientY: number },
  element: HTMLCanvasElement,
  camera: Camera,
  raycaster: Raycaster,
  pointer: Vector2,
  plane: Mesh,
  group: Group | null,
) {
  const rect = element.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits: Intersection[] = [];
  plane.raycast(raycaster, hits);
  hits.sort((a, b) => a.distance - b.distance);
  const hit = hits[0];
  if (!hit) return null;
  const point = group ? group.worldToLocal(localHit.copy(hit.point)) : hit.point;
  return { x: point.x, y: point.y, distance: hit.distance };
}

function useSky() {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    if (!context) return texture;
    const gradient = context.createLinearGradient(0, 0, 0, 64);
    gradient.addColorStop(0, "#b7cfe0");
    gradient.addColorStop(0.55, "#d7e6ef");
    gradient.addColorStop(0.56, "#efe4d0");
    gradient.addColorStop(1, "#e4d0b4");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 64);
    texture.needsUpdate = true;
    return texture;
  }, []);
}

class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
