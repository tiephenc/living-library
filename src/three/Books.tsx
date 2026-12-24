"use client";

/** Étagères et livres : corps instanciés, tranches en atlas, couvertures réelles de face. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { BAY_HEIGHT, BAY_WIDTH, bayToWorld, SHELF_DEPTH, SHELF_Y, type BayInfo, type Placement, type RoomKind, type RoomLayout } from "@/lib/domain/rooms";
import type { Book } from "@/lib/types";
import { db } from "@/lib/store/db";
import { loadImage } from "@/lib/images";
import { drawSpine, fallbackCover, labelCanvas, PER_ATLAS, seeded, spineSheet, toTexture, woodCanvas } from "./textures";

export const bookZ = (p: Placement) => (p.orientation === "face" ? SHELF_DEPTH - 0.07 : SHELF_DEPTH - 0.022 - p.d / 2);

export function bookMatrix(layout: RoomLayout, p: Placement) {
  const bay = layout.bays[p.bay];
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...bayToWorld(bay, p.x, p.y, bookZ(p))),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bay.rot),
    new THREE.Vector3(1, 1, 1),
  );
}

interface Part { p: [number, number, number]; s: [number, number, number]; rot: number; color: string }

function Instances({ parts, map }: { parts: Part[]; map?: THREE.Texture }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D(), c = new THREE.Color();
    parts.forEach((part, i) => {
      o.position.set(...part.p);
      o.rotation.set(0, part.rot, 0);
      o.scale.set(...part.s);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
      ref.current!.setColorAt(i, c.set(part.color));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.instanceColor!.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [parts]);
  return (
    <instancedMesh key={parts.length} ref={ref} args={[undefined, undefined, Math.max(1, parts.length)]} raycast={() => null}>
      <boxGeometry />
      <meshLambertMaterial map={map} />
    </instancedMesh>
  );
}

function BayLabel({ bay, text }: { bay: BayInfo; text: string }) {
  const map = useMemo(() => toTexture(labelCanvas(text)), [text]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh position={bayToWorld(bay, 0, BAY_HEIGHT + 0.085, SHELF_DEPTH + 0.015)} rotation={[0, bay.rot, 0]}>
      <planeGeometry args={[0.66, 0.093]} />
      <meshBasicMaterial map={map} />
    </mesh>
  );
}

/** Chaque pièce a sa matière : teinte des montants et du fond des étagères. */
const ACCENTS: Record<RoomKind, { side: string; shelf: string; back: string }> = {
  hall: { side: "#d9c9ae", shelf: "#efe2c8", back: "#d8d2c0" },
  library: { side: "#e8cdb0", shelf: "#ffffff", back: "#b59a82" },
  salon: { side: "#a86a52", shelf: "#d9a184", back: "#c9a094" },
  cabinet: { side: "#8f8466", shelf: "#b5a883", back: "#8fae98" },
  gallery: { side: "#fff3da", shelf: "#fff8e8", back: "#f2ead8" },
  new: { side: "#cbb493", shelf: "#e9d3ae", back: "#6f9ea0" },
};

export function Shelving({ kind, layout, onBay }: { kind: RoomKind; layout: RoomLayout; onBay: (bay: number) => void }) {
  const wood = useMemo(() => toTexture(woodCanvas("#a8764a", 3, 5)), []);
  useEffect(() => () => wood.dispose(), [wood]);
  const { frame, decor } = useMemo(() => {
    const accent = ACCENTS[kind];
    const frame: Part[] = [], decor: { p: [number, number, number]; type: number; hue: string }[] = [];
    for (const bay of layout.bays) {
      const add = (x: number, y: number, z: number, s: Part["s"], color: string) => frame.push({ p: bayToWorld(bay, x, y, z), s, rot: bay.rot, color });
      for (const x of [-BAY_WIDTH / 2 + 0.014, BAY_WIDTH / 2 - 0.014]) add(x, BAY_HEIGHT / 2, SHELF_DEPTH / 2, [0.028, BAY_HEIGHT, SHELF_DEPTH], accent.side);
      for (const y of [...SHELF_Y, BAY_HEIGHT]) add(0, y - 0.015, SHELF_DEPTH / 2, [BAY_WIDTH, 0.03, SHELF_DEPTH], accent.shelf);
      add(0, BAY_HEIGHT / 2, 0.008, [BAY_WIDTH, BAY_HEIGHT, 0.012], accent.back);
      add(0, 0.09, SHELF_DEPTH / 2, [BAY_WIDTH, 0.18, SHELF_DEPTH - 0.02], "#b89a80");
    }
    const palette = ["#b5704c", "#2d5a5e", "#d9cbb0", "#6b7a4f", "#7f96a3"];
    for (const f of layout.free) {
      const r = seeded(f.bay * 31 + f.shelf * 7 + 13);
      if (f.to - f.from < 0.3 || r() > 0.5) continue;
      decor.push({
        p: bayToWorld(layout.bays[f.bay], f.to - 0.12 - r() * 0.08, SHELF_Y[f.shelf], SHELF_DEPTH / 2 + 0.02),
        type: Math.floor(r() * 3),
        hue: palette[Math.floor(r() * palette.length)],
      });
    }
    return { frame, decor };
  }, [layout, kind]);

  return (
    <group>
      <Instances parts={frame} map={wood} />
      {layout.bays.map((bay) => (
        <group key={bay.index}>
          {bay.label && <BayLabel bay={bay} text={bay.label} />}
          {/* Zone invisible : toucher le fond d'une travée zoome dessus. */}
          <mesh position={bayToWorld(bay, 0, BAY_HEIGHT / 2, 0.02)} rotation={[0, bay.rot, 0]}
            onClick={(e: ThreeEvent<MouseEvent>) => { if (e.delta < 8) { e.stopPropagation(); onBay(bay.index); } }}>
            <planeGeometry args={[BAY_WIDTH, BAY_HEIGHT]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </group>
      ))}
      {decor.map((d, i) => (
        <group key={i} position={d.p}>
          {d.type === 0 && <mesh position={[0, 0.07, 0]} scale={[1, 1.35, 1]}><sphereGeometry args={[0.052, 14, 10]} /><meshLambertMaterial color={d.hue} /></mesh>}
          {d.type === 1 && (
            <>
              <mesh position={[0, 0.035, 0]}><cylinderGeometry args={[0.042, 0.032, 0.07, 12]} /><meshLambertMaterial color="#a9704e" /></mesh>
              <mesh position={[0, 0.12, 0]} scale={[1, 0.8, 1]}><icosahedronGeometry args={[0.068, 0]} /><meshLambertMaterial color="#4f7a3c" /></mesh>
            </>
          )}
          {d.type === 2 && (
            <>
              <mesh position={[0, 0.012, 0]}><cylinderGeometry args={[0.045, 0.05, 0.024, 16]} /><meshLambertMaterial color="#c39a5c" /></mesh>
              <mesh position={[0, 0.085, 0]}><torusGeometry args={[0.055, 0.008, 8, 24]} /><meshLambertMaterial color="#c39a5c" /></mesh>
            </>
          )}
        </group>
      ))}
    </group>
  );
}

/** Texture de la couverture réelle (ou composition typographique à défaut). */
function useCoverTexture(book: Book) {
  const [loaded, setLoaded] = useState<{ key: string; map: THREE.Texture } | null>(null);
  const key = `${book.id}:${book.coverId}:${book.title}:${book.spineColor}`;
  const latest = useRef(book);
  useEffect(() => { latest.current = book; });
  useEffect(() => {
    let alive = true;
    let map: THREE.Texture | null = null;
    void (async () => {
      const b = latest.current;
      const cover = b.coverId ? await db.covers.get(b.coverId) : undefined;
      if (cover) {
        const img = await loadImage(new Blob([cover.full], { type: cover.mime }));
        map = new THREE.Texture(img);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
        map.needsUpdate = true;
      } else map = toTexture(fallbackCover(b));
      if (alive) setLoaded({ key, map });
      else map.dispose();
    })().catch(() => {});
    return () => { alive = false; map?.dispose(); };
  }, [key]);
  return loaded?.key === key ? loaded.map : null;
}

function FaceBook({ layout, p, onSelect }: { layout: RoomLayout; p: Placement; onSelect: (id: string) => void }) {
  const cover = useCoverTexture(p.book);
  const bay = layout.bays[p.bay];
  return (
    <group position={bayToWorld(bay, p.x, p.y, bookZ(p))} rotation={[0, bay.rot, 0]}>
      <mesh onClick={(e) => { if (e.delta < 8) { e.stopPropagation(); onSelect(p.book.id); } }}>
        <boxGeometry args={[p.w, p.h, p.d]} />
        <meshLambertMaterial color={p.book.spineColor} />
      </mesh>
      <mesh position={[0, 0, p.d / 2 + 0.001]} raycast={() => null}>
        <planeGeometry args={[p.w, p.h]} />
        <meshLambertMaterial key={cover ? "map" : "plain"} map={cover} color={cover ? "#ffffff" : p.book.spineColor} />
      </mesh>
    </group>
  );
}

const MAX_FACE = 60;

export function Books({ layout, selected, onSelect }: { layout: RoomLayout; selected: string | null; onSelect: (id: string) => void }) {
  const { shelved, faces } = useMemo(() => {
    const faces: Placement[] = [], shelved: Placement[] = [];
    for (const p of layout.placements) (p.orientation === "face" && faces.length < MAX_FACE ? faces : shelved).push(p);
    return { faces, shelved };
  }, [layout]);

  const bodies = useRef<THREE.InstancedMesh>(null);
  const pages = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const body = bodies.current!, page = pages.current!;
    const color = new THREE.Color(), m = new THREE.Matrix4();
    shelved.forEach((p, i) => {
      const hidden = p.book.id === selected;
      const base = bookMatrix(layout, p);
      m.copy(base).multiply(new THREE.Matrix4().makeScale(hidden ? 0 : p.w, hidden ? 0 : p.h, hidden ? 0 : p.d));
      body.setMatrixAt(i, m);
      body.setColorAt(i, color.set(p.book.spineColor));
      // Tranche de papier légèrement visible sur le dessus.
      const flat = p.orientation === "flat";
      m.copy(base)
        .multiply(new THREE.Matrix4().makeTranslation(0, p.h / 2, -0.004))
        .multiply(new THREE.Matrix4().makeScale(hidden ? 0 : flat ? p.w - 0.008 : p.w * 0.76, 0.0016, hidden ? 0 : p.d - 0.012));
      page.setMatrixAt(i, m);
    });
    body.instanceMatrix.needsUpdate = page.instanceMatrix.needsUpdate = true;
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    body.computeBoundingSphere();
    page.computeBoundingSphere();
  }, [shelved, layout, selected]);

  const [sheets, setSheets] = useState<ReturnType<typeof spineSheet>[]>([]);
  useEffect(() => {
    let alive = true;
    let made: ReturnType<typeof spineSheet>[] = [];
    void document.fonts.ready.then(() => {
      if (!alive) return;
      const items = shelved.filter((p) => p.orientation !== "face").map((p) => ({ p, matrix: bookMatrix(layout, p) }));
      for (let i = 0; i < items.length; i += PER_ATLAS) made.push(spineSheet(items.slice(i, i + PER_ATLAS)));
      setSheets(made);
    });
    return () => {
      alive = false;
      made.forEach((s) => { s.geometry.dispose(); s.texture.dispose(); });
      made = [];
    };
  }, [shelved, layout]);

  const count = Math.max(1, shelved.length);
  return (
    <group>
      <group key={shelved.length}>
        <instancedMesh ref={bodies} args={[undefined, undefined, count]} visible={shelved.length > 0}
          onClick={(e) => {
            if (e.delta >= 8 || e.instanceId === undefined) return;
            e.stopPropagation();
            onSelect(shelved[e.instanceId].book.id);
          }}>
          <boxGeometry />
          <meshLambertMaterial />
        </instancedMesh>
        <instancedMesh ref={pages} args={[undefined, undefined, count]} visible={shelved.length > 0} raycast={() => null}>
          <boxGeometry />
          <meshLambertMaterial color="#e9dfc6" />
        </instancedMesh>
      </group>
      {sheets.map((s, i) => (
        <mesh key={s.texture.uuid + i} geometry={s.geometry} raycast={() => null}>
          <meshLambertMaterial map={s.texture} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
      ))}
      {faces.map((p) => p.book.id !== selected && <FaceBook key={p.book.id} layout={layout} p={p} onSelect={onSelect} />)}
      <Contacts layout={layout} />
    </group>
  );
}

/** Ombres de contact peintes au pied de chaque travée (sans coût d'ombres dynamiques). */
function Contacts({ layout }: { layout: RoomLayout }) {
  return (
    <>
      {layout.bays.filter((b) => b.tier === 0).map((bay) => (
        <mesh key={bay.index} position={bayToWorld(bay, 0, 0.008, SHELF_DEPTH + 0.06)} rotation={[-Math.PI / 2, 0, bay.rot]} raycast={() => null}>
          <planeGeometry args={[BAY_WIDTH, 0.16]} />
          <meshBasicMaterial color="#000" transparent opacity={0.22} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

/** Le livre choisi glisse hors de l'étagère et présente sa couverture. */
export function PulledBook({ layout, p, instant, onOpen }: { layout: RoomLayout; p: Placement; instant: boolean; onOpen: () => void }) {
  const cover = useCoverTexture(p.book);
  const spine = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 512;
    drawSpine(c.getContext("2d")!, p.book, 0, 0, 64, 512, p.thickness * 1000, (p.orientation === "flat" ? p.w : p.h) * 1000);
    return toTexture(c);
  }, [p]);
  useEffect(() => () => spine.dispose(), [spine]);
  const group = useRef<THREE.Group>(null);
  const t = useRef(0);
  const bay = layout.bays[p.bay];
  const height = p.orientation === "flat" ? p.w : p.h;
  const from = useMemo(() => new THREE.Vector3(...bayToWorld(bay, p.x, p.y, bookZ(p))), [bay, p]);
  const to = useMemo(() => new THREE.Vector3(...bayToWorld(bay, p.x, SHELF_Y[p.shelf] + height / 2 + 0.02 + bay.tier * 0, SHELF_DEPTH + 0.2)), [bay, p, height]);
  const startTurn = p.orientation === "face" ? 0 : Math.PI / 2;

  useFrame((_, dt) => {
    t.current = instant ? 1 : Math.min(1, t.current + dt * 2.4);
    const k = 1 - Math.pow(1 - t.current, 3);
    const g = group.current!;
    g.position.lerpVectors(from, to, k);
    g.rotation.y = bay.rot + startTurn + (-0.22 - startTurn) * k;
    g.rotation.z = p.orientation === "flat" ? (Math.PI / 2) * (1 - k) : 0;
  });

  const paper = "#e9dfc6";
  return (
    <group ref={group} position={from} key={p.book.id}>
      <mesh onClick={(e) => { if (e.delta < 8) { e.stopPropagation(); onOpen(); } }}>
        <boxGeometry args={[p.coverWidth, height, p.thickness]} />
        <meshLambertMaterial attach="material-0" color={paper} />
        <meshLambertMaterial attach="material-1" map={spine} />
        <meshLambertMaterial attach="material-2" color={paper} />
        <meshLambertMaterial attach="material-3" color={paper} />
        <meshLambertMaterial key={cover ? "c" : "p"} attach="material-4" map={cover} color={cover ? "#ffffff" : p.book.spineColor} />
        <meshLambertMaterial attach="material-5" color={p.book.spineColor} />
      </mesh>
    </group>
  );
}
