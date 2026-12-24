"use client";

/* eslint-disable react-hooks/immutability -- Three.js : la scène et la caméra se pilotent impérativement dans useFrame. */

/**
 * Caméra « à hauteur d'œil » : glisser pour regarder, pincer / molette pour avancer,
 * deux doigts pour se décaler, toucher le sol pour marcher, clavier sur ordinateur.
 */
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { BAY_HEIGHT, bayToWorld, SHELF_DEPTH, TIER_HEIGHT, type RoomLayout } from "@/lib/domain/rooms";

interface Pose { x: number; y: number; z: number; yaw: number; pitch: number }

export interface CameraApi {
  overview(): void;
  focusBay(index: number): void;
  focusBook(id: string): void;
  walkTo(x: number, z: number): void;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export default function Controls({ layout, instant, api }: { layout: RoomLayout; instant: boolean; api: Ref<CameraApi> }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const dom = useThree((s) => s.gl.domElement);
  const invalidate = useThree((s) => s.invalidate);
  const target = useRef<Pose>({ x: 0, y: 1.4, z: 2, yaw: 0, pitch: 0 });
  const current = useRef<Pose | null>(null);
  const keys = useRef(new Set<string>());
  const portrait = size.width < size.height;
  const fov = portrait ? 66 : 50;

  const limits = (p: Pose) => {
    const { width: w, depth: d, tiers } = layout;
    p.x = clamp(p.x, -w / 2 + 0.55, w / 2 - 0.55);
    p.z = clamp(p.z, -d / 2 + SHELF_DEPTH + 0.4, d / 2 + 2.3);
    p.y = clamp(p.y, 0.45, tiers > 1 ? 3.7 : 2.1);
    p.pitch = clamp(p.pitch, -0.65, 0.6);
    return p;
  };

  /** Distance nécessaire pour voir une zone de largeur × hauteur. */
  const distance = (w: number, h: number) => {
    const v = THREE.MathUtils.degToRad(fov) / 2;
    const half = Math.atan(Math.tan(v) * (size.width / size.height));
    return Math.max(w / 2 / Math.tan(half), h / 2 / Math.tan(v));
  };

  const overview = () => {
    const { tiers, depth, bays, placements } = layout;
    const back = bays.filter((b) => b.wall === "back" && b.tier === 0);
    const span = Math.min(back.length * 0.9 + 0.2, portrait ? 2.05 : 5.5);
    // En portrait, on cadre les premières travées occupées.
    const used = new Set(placements.map((p) => p.bay));
    const shown = portrait ? back.filter((b) => !used.size || used.has(b.index % back.length)).slice(0, 2) : back;
    const x = shown.length ? shown.reduce((n, b) => n + b.x, 0) / shown.length : 0;
    const dist = distance(span, tiers > 1 ? 4 : 2.3);
    target.current = limits({ x, y: tiers > 1 ? 1.9 : 1.38, z: -depth / 2 + SHELF_DEPTH + dist, yaw: 0, pitch: tiers > 1 ? 0.04 : -0.04 });
  };

  useImperativeHandle(api, () => ({
    overview() { overview(); invalidate(); },
    focusBay(index) {
      const bay = layout.bays[index];
      if (!bay) return;
      const [x, , z] = bayToWorld(bay, 0, 0, SHELF_DEPTH + distance(1, BAY_HEIGHT + (portrait ? 0.65 : 0.3)));
      target.current = limits({ x, y: 0.92 + bay.tier * TIER_HEIGHT, z, yaw: bay.rot, pitch: 0 });
      invalidate();
    },
    focusBook(id) {
      const p = layout.placements.find((q) => q.book.id === id);
      if (!p) return;
      const bay = layout.bays[p.bay];
      const dist = distance(portrait ? 0.58 : 0.8, 0.75);
      // Sur mobile, le livre est cadré au-dessus du panneau d'information.
      const [x, y, z] = bayToWorld(bay, p.x, p.y - (portrait ? 0.13 : 0.02), SHELF_DEPTH + 0.2 + dist);
      target.current = limits({ x, y, z, yaw: bay.rot, pitch: 0 });
      invalidate();
    },
    walkTo(x, z) {
      const t = target.current;
      target.current = limits({ ...t, x: x + Math.sin(t.yaw) * 0.9, z: z + Math.cos(t.yaw) * 0.9 });
      invalidate();
    },
  }));

  useEffect(() => {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }, [camera, fov]);

  // Nouvelle pièce ou rotation de l'écran : on repart de la vue d'ensemble.
  const frameKey = `${layout.width}:${layout.depth}:${layout.tiers}:${portrait}`;
  const framed = useRef("");
  useEffect(() => {
    if (framed.current === frameKey) return;
    framed.current = frameKey;
    overview();
  });

  const move = (forward: number, strafe: number) => {
    const t = target.current;
    t.x += -Math.sin(t.yaw) * forward + Math.cos(t.yaw) * strafe;
    t.z += -Math.cos(t.yaw) * forward - Math.sin(t.yaw) * strafe;
    limits(t);
  };
  const moveRef = useRef(move);
  useEffect(() => { moveRef.current = move; });

  useEffect(() => {
    const pointers = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0 };
    let dragging = false;
    const down = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      start = { x: e.clientX, y: e.clientY };
      dragging = pointers.size > 1;
    };
    const motion = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const next = { x: e.clientX, y: e.clientY };
      if (!dragging && Math.hypot(next.x - start.x, next.y - start.y) < 7) return;
      dragging = true;
      invalidate();
      const others = [...pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
      pointers.set(e.pointerId, next);
      if (others.length) {
        const o = others[0];
        const pinch = Math.hypot(next.x - o.x, next.y - o.y) - Math.hypot(prev.x - o.x, prev.y - o.y);
        moveRef.current(pinch * 0.008, -(next.x - prev.x) * 0.0028);
        target.current.y += (next.y - prev.y) * 0.0018;
      } else {
        target.current.yaw += (next.x - prev.x) * 0.0032;
        target.current.pitch += (next.y - prev.y) * 0.0026;
      }
      target.current.yaw = clamp(target.current.yaw, -2.2, 2.2);
      limits(target.current);
    };
    const up = (e: PointerEvent) => pointers.delete(e.pointerId);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      invalidate();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) moveRef.current(0, e.deltaX * 0.002);
      else moveRef.current(-e.deltaY * 0.0022, 0);
    };
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && !!e.target.closest("input, textarea, select, [role=dialog], [role=slider]");
    const keydown = (e: KeyboardEvent) => { if (!typing(e) && !e.metaKey && !e.ctrlKey) { keys.current.add(e.key.toLowerCase()); invalidate(); } };
    const keyup = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    dom.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", motion);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    dom.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", blur);
    return () => {
      dom.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", motion);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      dom.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
    };
    // `limits` ne dépend que de la géométrie de la pièce.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dom, layout, invalidate]);

  useFrame(({ invalidate }, delta) => {
    const dt = Math.min(delta, 0.05);
    const k = keys.current;
    const axis = (a: string[], b: string[]) => (a.some((x) => k.has(x)) ? 1 : 0) - (b.some((x) => k.has(x)) ? 1 : 0);
    const forward = axis(["w", "z", "arrowup"], ["s", "arrowdown"]);
    const strafe = axis(["d", "arrowright"], ["a", "arrowleft"]);
    const turn = axis(["q"], ["e"]);
    const tilt = axis(["r"], ["f"]);
    if (forward || strafe) move(forward * dt * 1.8, strafe * dt * 1.8);
    if (turn) target.current.yaw = clamp(target.current.yaw + turn * dt * 1.6, -2.2, 2.2);
    if (tilt) target.current.pitch = clamp(target.current.pitch + tilt * dt, -0.65, 0.6);

    const t = target.current;
    const c = (current.current ??= { ...t, z: t.z + (instant ? 0 : 1.2) });
    const s = instant ? 1 : 1 - Math.exp(-dt * 6);
    for (const key of ["x", "y", "z", "yaw", "pitch"] as const) c[key] += (t[key] - c[key]) * s;
    const moving = (["x", "y", "z", "yaw", "pitch"] as const).some((key) => Math.abs(t[key] - c[key]) > 0.002);
    if (moving || forward || strafe || turn || tilt) invalidate();
    camera.position.set(c.x, c.y, c.z);
    camera.rotation.set(c.pitch, c.yaw, 0, "YXZ");
  });

  return null;
}
