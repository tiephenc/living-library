"use client";

/* eslint-disable react-hooks/immutability -- Three.js : la scène et la caméra se pilotent impérativement dans useFrame. */

/** Architecture, mobilier, jungle et atmosphère d'une pièce. */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { BAY_WIDTH, SHELF_DEPTH, TIER_HEIGHT, type RoomKind, type RoomLayout } from "@/lib/domain/rooms";
import type { AmbianceId } from "@/lib/types";
import { AMBIANCES } from "./ambiance";
import { concreteCanvas, gradientCanvas, leafCanvas, seeded, toTexture, woodCanvas, type LeafKind } from "./textures";

type Vec = [number, number, number];

export function Atmosphere({ ambiance, instant }: { ambiance: AmbianceId; instant: boolean }) {
  const scene = useThree((s) => s.scene);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const lamps = useRef<THREE.Group>(null);
  const tmp = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    const a = AMBIANCES[ambiance];
    scene.background ??= new THREE.Color(a.sky);
    scene.fog ??= new THREE.Fog(a.sky, a.fogNear, a.fogFar);
  }, [scene, ambiance]);
  useFrame((_, dt) => {
    const a = AMBIANCES[ambiance];
    const k = instant ? 1 : 1 - Math.exp(-dt * 2.2);
    const fog = scene.fog as THREE.Fog;
    (scene.background as THREE.Color).lerp(tmp.set(a.sky), k);
    fog.color.lerp(tmp.set(a.sky), k);
    fog.near += (a.fogNear - fog.near) * k;
    fog.far += (a.fogFar - fog.far) * k;
    const h = hemi.current!, s = sun.current!;
    h.color.lerp(tmp.set(a.hemiSky), k);
    h.groundColor.lerp(tmp.set(a.hemiGround), k);
    h.intensity += (a.hemi - h.intensity) * k;
    s.color.lerp(tmp.set(a.sun), k);
    s.intensity += (a.sunPower - s.intensity) * k;
    for (const l of lamps.current!.children as THREE.PointLight[]) l.intensity += (a.lamp - l.intensity) * k;
  });
  return (
    <>
      <hemisphereLight ref={hemi} />
      <ambientLight intensity={0.8} color="#fff1dc" />
      <directionalLight ref={sun} name="sun" position={[-4, 6, 5]} />
      <group ref={lamps}>
        <pointLight position={[-1.3, 2.3, -0.6]} color="#ffb967" distance={7} decay={1.6} intensity={0} />
        <pointLight position={[1.4, 1.6, 0.8]} color="#ffa650" distance={6} decay={1.6} intensity={0} />
      </group>
    </>
  );
}

function Box({ p, s, color, map, rot }: { p: Vec; s: Vec; color?: string; map?: THREE.Texture; rot?: Vec }) {
  return (
    <mesh position={p} rotation={rot}>
      <boxGeometry args={s} />
      <meshLambertMaterial color={color ?? "#ffffff"} map={map} />
    </mesh>
  );
}

function useTextures(width: number, depth: number) {
  const textures = useMemo(() => {
    const floor = toTexture(woodCanvas("#6e4a2e", 8, 11), [width / 1.6, (depth + 3) / 2.4]);
    const teak = toTexture(woodCanvas("#5a3720", 5, 3));
    const concrete = toTexture(concreteCanvas(), [1.4, 1]);
    return { floor, teak, concrete };
  }, [width, depth]);
  useEffect(() => () => Object.values(textures).forEach((t) => t.dispose()), [textures]);
  return textures;
}

/** Pan de baie vitrée : allège en pierre, montants, verre très léger. */
function Glazing({ from, to, at, height, side, sill = 0.35 }: { from: number; to: number; at: number; height: number; side: "x" | "z"; sill?: number }) {
  const len = to - from;
  if (len < 0.15) return null;
  const n = Math.max(1, Math.round(len / 0.95));
  const pos = (u: number, y: number): Vec => (side === "z" ? [u, y, at] : [at, y, u]);
  const size = (l: number, h: number, t: number): Vec => (side === "z" ? [l, h, t] : [t, h, l]);
  return (
    <group>
      {sill > 0 && <Box p={pos((from + to) / 2, sill / 2)} s={size(len, sill, 0.14)} color="#77705f" />}
      {Array.from({ length: n + 1 }, (_, i) => <Box key={i} p={pos(from + (len * i) / n, height / 2)} s={size(0.045, height, 0.07)} color="#2b2118" />)}
      {[sill, height * 0.76, height - 0.03].map((y) => <Box key={y} p={pos((from + to) / 2, y)} s={size(len, 0.05, 0.07)} color="#2b2118" />)}
      <mesh position={pos((from + to) / 2, height / 2)} rotation={[0, side === "x" ? Math.PI / 2 : 0, 0]}>
        <planeGeometry args={[len, height]} />
        <meshBasicMaterial color="#dff2e8" transparent opacity={0.05} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function Plant({ p, scale = 1, kind = "monstera", leaves }: { p: Vec; scale?: number; kind?: LeafKind; leaves: Record<LeafKind, THREE.Texture> }) {
  return (
    <group position={p} scale={scale}>
      <mesh position={[0, 0.17, 0]}>
        <cylinderGeometry args={[0.19, 0.13, 0.34, 14]} />
        <meshLambertMaterial color="#9c6a4a" />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <group key={i} position={[0, 0.3, 0]} rotation={[0, i * 1.13, 0]}>
          <mesh position={[0.1, 0.28 + (i % 3) * 0.1, 0]} rotation={[0, 0, -0.38 - (i % 2) * 0.2]}>
            <planeGeometry args={[0.5, 0.65]} />
            <meshLambertMaterial map={leaves[kind]} alphaTest={0.4} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Armchair({ p, turn, color }: { p: Vec; turn: number; color: string }) {
  return (
    <group position={p} rotation={[0, turn, 0]}>
      <Box p={[0, 0.3, 0]} s={[0.66, 0.2, 0.62]} color={color} />
      <Box p={[0, 0.62, 0.27]} s={[0.66, 0.6, 0.14]} color={color} rot={[0.14, 0, 0]} />
      {[-0.37, 0.37].map((x) => <Box key={x} p={[x, 0.45, 0]} s={[0.12, 0.26, 0.66]} color="#3a2517" />)}
      {[-0.3, 0.3].flatMap((x) => [-0.25, 0.25].map((z) => <Box key={`${x}${z}`} p={[x, 0.1, z]} s={[0.045, 0.2, 0.045]} color="#2a1a10" />))}
    </group>
  );
}

function Lamp({ p }: { p: Vec }) {
  return (
    <group position={p}>
      <Box p={[0, 0.7, 0]} s={[0.025, 1.4, 0.025]} color="#2a2118" />
      <mesh position={[0, 1.45, 0]}>
        <cylinderGeometry args={[0.11, 0.2, 0.22, 16, 1, true]} />
        <meshBasicMaterial color="#ffd99a" side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

const PENDANT: Record<RoomKind, string> = { hall: "#d8c7a4", library: "#c39a5c", salon: "#b4553c", cabinet: "#2f5a46", gallery: "#eee6d2", new: "#2d6a70" };

function Furniture({ kind, layout, leaves, teak }: { kind: RoomKind; layout: RoomLayout; leaves: Record<LeafKind, THREE.Texture>; teak: THREE.Texture }) {
  const { width: w, depth: d } = layout;
  const x = w / 2 - 0.55;
  const back = -d / 2 + SHELF_DEPTH + 0.4;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0.2]} scale={[1.35, 1, 1]}>
        <circleGeometry args={[Math.min(1.15, w / 3.4), 40]} />
        <meshLambertMaterial color={kind === "salon" ? "#8b4a36" : kind === "cabinet" ? "#3e5446" : "#b7a37f"} />
      </mesh>
      <Plant p={[-x, 0, back]} scale={1.15} leaves={leaves} />
      <Plant p={[x, 0, d / 2 - 0.5]} scale={1.3} kind="palm" leaves={leaves} />
      {kind === "salon" && (
        <>
          <Armchair p={[-x + 0.15, 0, 0.35]} turn={-2.2} color="#7d5134" />
          <Armchair p={[x - 0.1, 0, -0.1]} turn={2.2} color="#4f6247" />
          <Lamp p={[x, 0, back]} />
        </>
      )}
      {(kind === "library" || kind === "gallery") && (
        <>
          <Armchair p={[x - 0.05, 0, 0.5]} turn={2.4} color="#8a5a3b" />
          <Lamp p={[x, 0, back + 0.2]} />
        </>
      )}
      {kind !== "library" && kind !== "gallery" && [-0.34, 0.34].map((px) => (
        <group key={`pendant${px}`} position={[px, 2.08, -d / 2 + 0.46]}>
          <Box p={[0, (layout.height - 2.08) / 2, 0]} s={[0.008, layout.height - 2.08, 0.008]} color="#1c1712" />
          <mesh>
            <sphereGeometry args={[0.072, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshLambertMaterial color={PENDANT[kind]} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.01, 0]}>
            <sphereGeometry args={[0.026, 10, 8]} />
            <meshBasicMaterial color="#ffe2a8" />
          </mesh>
        </group>
      ))}
      {(kind === "cabinet" || kind === "hall" || kind === "new") && (
        <group position={[kind === "cabinet" ? 0 : -x + 0.3, 0, kind === "cabinet" ? 0.45 : 0.55]}>
          <Box p={[0, 0.74, 0]} s={[kind === "cabinet" ? 1.3 : 0.7, 0.05, 0.62]} map={teak} />
          {[-1, 1].flatMap((a) => [-1, 1].map((b) => <Box key={`${a}${b}`} p={[a * (kind === "cabinet" ? 0.58 : 0.28), 0.36, b * 0.25]} s={[0.05, 0.72, 0.05]} color="#2a1a10" />))}
          {kind === "cabinet" && <><Box p={[-0.2, 0.775, 0]} s={[0.34, 0.012, 0.26]} color="#efe6d2" rot={[0, 0.2, 0]} /><Box p={[0.35, 0.82, -0.05]} s={[0.2, 0.1, 0.26]} color="#6b2f35" /></>}
          {kind !== "cabinet" && <mesh position={[0, 0.9, 0]}><sphereGeometry args={[0.13, 18, 14]} /><meshLambertMaterial color="#2d5a5e" /></mesh>}
          {kind === "cabinet" && <Lamp p={[0.85, 0, -0.1]} />}
        </group>
      )}
    </group>
  );
}

export function Architecture({ kind, layout, onFloor }: { kind: RoomKind; layout: RoomLayout; onFloor: (x: number, z: number) => void }) {
  const { width: w, depth: d, height: h, tiers } = layout;
  const tex = useTextures(w, d);
  const leaves = useMemo(() => ({ monstera: toTexture(leafCanvas("monstera")), palm: toTexture(leafCanvas("palm")), fern: toTexture(leafCanvas("fern")) }), []);
  useEffect(() => () => Object.values(leaves).forEach((t) => t.dispose()), [leaves]);
  const shaft = useMemo(() => toTexture(gradientCanvas([[0, "rgba(255,226,170,1)"], [1, "rgba(255,226,170,0)"]])), []);

  const backBays = layout.bays.filter((b) => b.wall === "back" && b.tier === 0);
  const half = (backBays.length * BAY_WIDTH) / 2 + 0.06;
  const side = (wall: "left" | "right") => {
    const zs = layout.bays.filter((b) => b.wall === wall && b.tier === 0).map((b) => b.z);
    return zs.length ? { from: Math.min(...zs) - BAY_WIDTH / 2, to: Math.max(...zs) + BAY_WIDTH / 2 } : null;
  };
  const front = d / 2 + 2.6;

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, (front - d / 2) / 2]} onClick={(e: ThreeEvent<MouseEvent>) => { if (e.delta < 8) { e.stopPropagation(); onFloor(e.point.x, e.point.z); } }}>
        <planeGeometry args={[w, front + d / 2]} />
        <meshLambertMaterial map={tex.floor} />
      </mesh>

      {/* Mur du fond : béton derrière les étagères, verre autour et au-dessus */}
      <Box p={[0, (tiers * TIER_HEIGHT) / 2, -d / 2 - 0.06]} s={[half * 2, tiers * TIER_HEIGHT, 0.1]} map={tex.concrete} />
      <Glazing side="z" at={-d / 2 - 0.05} from={-w / 2} to={-half} height={h} />
      <Glazing side="z" at={-d / 2 - 0.05} from={half} to={w / 2} height={h} />
      <Glazing side="z" at={-d / 2 - 0.05} from={-half} to={half} height={h} sill={0} />
      {(["left", "right"] as const).map((wall) => {
        const at = wall === "left" ? -w / 2 - 0.05 : w / 2 + 0.05;
        const solid = side(wall);
        if (!solid) return <Glazing key={wall} side="x" at={at} from={-d / 2} to={front} height={h} />;
        return (
          <group key={wall}>
            <Box p={[at, (tiers * TIER_HEIGHT) / 2, (solid.from + solid.to) / 2]} s={[0.1, tiers * TIER_HEIGHT, solid.to - solid.from]} map={tex.concrete} />
            <Glazing side="x" at={at} from={solid.to} to={front} height={h} />
          </group>
        );
      })}
      <Glazing side="z" at={front} from={-w / 2} to={w / 2} height={h} />

      {/* Charpente en teck, ciel visible entre les poutres */}
      {Array.from({ length: Math.ceil((d + 2.6) / 0.9) + 1 }, (_, i) => <Box key={i} p={[0, h, -d / 2 + i * 0.9]} s={[w + 0.3, 0.13, 0.14]} map={tex.teak} />)}
      {[-w / 2, w / 2].map((x) => <Box key={x} p={[x, h + 0.05, (front - d / 2) / 2]} s={[0.18, 0.2, front + d / 2]} map={tex.teak} />)}

      {tiers > 1 && (
        <group>
          <Box p={[0, TIER_HEIGHT - 0.14, -d / 2 + 0.27]} s={[half * 2, 0.06, 0.54]} map={tex.teak} />
          <Box p={[0, TIER_HEIGHT + 0.42, -d / 2 + 0.52]} s={[half * 2, 0.04, 0.04]} color="#c39a5c" />
          {Array.from({ length: Math.round(half * 2 / 0.45) + 1 }, (_, i) => <Box key={i} p={[-half + i * 0.45, TIER_HEIGHT + 0.16, -d / 2 + 0.52]} s={[0.018, 0.54, 0.018]} color="#2b2118" />)}
          <group position={[half + 0.18, 0, -d / 2 + 0.75]} rotation={[-0.2, 0, 0]}>
            {[-0.18, 0.18].map((x) => <Box key={x} p={[x, 1.15, 0]} s={[0.04, 2.35, 0.05]} map={tex.teak} />)}
            {Array.from({ length: 8 }, (_, i) => <Box key={i} p={[0, 0.2 + i * 0.27, 0]} s={[0.36, 0.035, 0.07]} map={tex.teak} />)}
          </group>
        </group>
      )}

      <Shafts map={shaft} width={w} depth={d} height={h} />
      <Furniture kind={kind} layout={layout} leaves={leaves} teak={tex.teak} />
    </group>
  );
}

function Shafts({ map, width, depth, height }: { map: THREE.Texture; width: number; depth: number; height: number }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ scene, clock }) => {
    // L'intensité suit la couleur de lumière : visible de jour, éteinte la nuit et sous la pluie.
    const sun = scene.getObjectByName("sun") as THREE.DirectionalLight | undefined;
    const power = Math.max(0, (sun?.intensity ?? 0) - 0.6) * 0.028;
    group.current?.children.forEach((m, i) => {
      ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = power * (0.8 + 0.2 * Math.sin(clock.elapsedTime * 0.3 + i * 2));
    });
  });
  return (
    <group ref={group}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[-width / 2 + 0.9, height / 2, -depth / 2 + 0.9 + i * 0.9]} rotation={[0, 0.5, 0.62]} raycast={() => null}>
          <planeGeometry args={[0.35 + i * 0.1, height * 1.15]} />
          <meshBasicMaterial map={map} color="#ffcf8a" fog={false} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

function Foliage({ kind, count, seed, width, depth, sway }: { kind: LeafKind; count: number; seed: number; width: number; depth: number; sway: { value: number } }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const map = useMemo(() => toTexture(leafCanvas(kind)), [kind]);
  const material = useMemo(() => {
    const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sway;
      shader.vertexShader = "uniform float uTime;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nfloat ph = instanceMatrix[3].x * 2.3 + instanceMatrix[3].z;\ntransformed.x += sin(uTime * 0.9 + ph) * 0.045 * (position.y + 0.5);",
      );
    };
    return m;
  }, [map, sway]);
  useEffect(() => () => { map.dispose(); material.dispose(); }, [map, material]);

  useLayoutEffect(() => {
    const r = seeded(seed);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const where = r();
      let x: number, z: number, y = r() * r() * 4.2;
      if (where < 0.42) { x = (r() - 0.5) * (width + 7); z = -depth / 2 - 0.6 - r() * 3.8; }
      else if (where < 0.84) { x = (r() > 0.5 ? 1 : -1) * (width / 2 + 0.6 + r() * 3); z = -depth / 2 - 1 + r() * (depth + 5); }
      else { x = (r() - 0.5) * (width + 6); z = depth / 2 + 3.3 + r() * 2.5; }
      if (kind === "fern") y = r() * 0.7;
      const s = (kind === "fern" ? 0.6 : 0.9) + r() * 1.3;
      dummy.position.set(x, y + s * 0.3, z);
      dummy.rotation.set((r() - 0.5) * 0.7, Math.atan2(-x, -z) + (r() - 0.5) * 1.2, (r() - 0.5) * 1.3);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
      ref.current!.setColorAt(i, color.setHSL(0.24 + r() * 0.12, 0.2 + r() * 0.25, 0.62 + r() * 0.32));
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
  }, [count, seed, width, depth, kind]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} material={material} frustumCulled={false} raycast={() => null}>
      <planeGeometry args={[1, 1]} />
    </instancedMesh>
  );
}

export function Jungle({ width, depth, still }: { width: number; depth: number; still: boolean }) {
  const sway = useMemo(() => ({ value: 0 }), []);
  const clock = useRef(sway);
  useFrame((_, dt) => { if (!still) clock.current.value += Math.min(dt, 0.1); });
  const trunks = useMemo(() => {
    const r = seeded(91);
    return Array.from({ length: 16 }, (_, i) => {
      const back = i < 8;
      return {
        x: back ? (r() - 0.5) * (width + 7) : (i % 2 ? 1 : -1) * (width / 2 + 1 + r() * 2.5),
        z: back ? -depth / 2 - 1.2 - r() * 3.5 : (r() - 0.5) * (depth + 2),
        r: 0.05 + r() * 0.12,
        lean: (r() - 0.5) * 0.16,
      };
    });
  }, [width, depth]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}>
        <circleGeometry args={[24, 24]} />
        <meshLambertMaterial color="#24391f" />
      </mesh>
      {trunks.map((t, i) => (
        <mesh key={i} position={[t.x, 2.6, t.z]} rotation={[0, 0, t.lean]}>
          <cylinderGeometry args={[t.r * 0.7, t.r, 5.4, 7]} />
          <meshLambertMaterial color="#4a3b2a" />
        </mesh>
      ))}
      <Foliage kind="monstera" count={110} seed={5} width={width} depth={depth} sway={sway} />
      <Foliage kind="palm" count={90} seed={23} width={width} depth={depth} sway={sway} />
      <Foliage kind="fern" count={100} seed={47} width={width} depth={depth} sway={sway} />
    </group>
  );
}

export function Rain({ width, depth }: { width: number; depth: number }) {
  const ref = useRef<THREE.LineSegments>(null);
  const geometry = useMemo(() => {
    const r = seeded(3);
    const pts: number[] = [];
    while (pts.length < 900 * 6) {
      const x = (r() - 0.5) * (width + 9), z = (r() - 0.5) * (depth + 10), y = r() * 6;
      if (Math.abs(x) < width / 2 + 0.2 && z > -depth / 2 - 0.2 && z < depth / 2 + 2.8) continue;
      pts.push(x, y, z, x + 0.015, y + 0.22, z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [width, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ clock }) => { if (ref.current) ref.current.position.y = -((clock.elapsedTime * 5) % 3); });
  return (
    <lineSegments ref={ref} geometry={geometry} frustumCulled={false}>
      <lineBasicMaterial color="#d5e8ea" transparent opacity={0.4} />
    </lineSegments>
  );
}
