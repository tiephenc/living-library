"use client";

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { buildRooms, layoutRoom, type Room, type RoomKind } from "@/lib/domain/rooms";
import { authorsLabel } from "@/lib/domain/text";
import { saveSettings } from "@/lib/store/actions";
import { loadDemo } from "@/lib/demo";
import type { AmbianceId } from "@/lib/types";
import { haptic, navigate, useApp } from "@/components/context";
import { BookCover, Icon, Sheet, Stars } from "@/components/ui";
import BookPicker from "@/components/views/BookPicker";
import { AMBIANCES } from "./ambiance";
import { Architecture, Atmosphere, Jungle, Rain } from "./Environment";
import { Books, PulledBook, Shelving } from "./Books";
import Controls, { type CameraApi } from "./Controls";
import Fallback from "./Fallback";

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Rendu à la demande. Animations réduites : la scène n'est redessinée que si quelque chose
 * change. Sinon l'ambiance vise 30 images/s et attend que l'image précédente soit réellement
 * terminée par le GPU (fence), pour ne jamais saturer un appareil lent.
 */
function Ticker({ still, ambiance }: { still: boolean; ambiance: string }) {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  useEffect(() => { invalidate(3); }, [invalidate, ambiance]);
  useEffect(() => {
    if (still) return;
    const ctx = gl.getContext() as WebGL2RenderingContext;
    let timer = 0, sync: WebGLSync | null = null, started = performance.now();
    const tick = () => {
      if (sync && ctx.getSyncParameter(sync, ctx.SYNC_STATUS) !== ctx.SIGNALED) {
        timer = window.setTimeout(tick, 16);
        return;
      }
      if (sync) ctx.deleteSync(sync);
      sync = null;
      const cost = performance.now() - started;
      // Un appareil lent garde au moins la moitié du temps pour l'interface.
      timer = window.setTimeout(() => {
        started = performance.now();
        if (!document.hidden) invalidate();
        requestAnimationFrame(() => {
          sync = ctx.fenceSync?.(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0) ?? null;
          ctx.flush();
          timer = window.setTimeout(tick, 16);
        });
      }, Math.max(17, Math.min(cost, 1500)));
    };
    tick();
    return () => { clearTimeout(timer); if (sync) ctx.deleteSync(sync); };
  }, [invalidate, gl, still]);
  return null;
}

const LOCKED: [RoomKind, string, string][] = [
  ["salon", "Salon de lecture", "s’ouvre avec votre premier favori"],
  ["cabinet", "Cabinet", "s’ouvre avec votre première note"],
  ["gallery", "Galerie", "s’ouvre en exposant une liste"],
  ["new", "Acquisitions", "s’ouvre avec votre premier livre"],
];

let lastRoom = "library-1";

export default function HouseView({ focusBook, initialRoom }: { focusBook: string | null; initialRoom: string | null }) {
  const app = useApp();
  const { books, readings, notes, lists, settings, openAdd, toast } = app;
  const rooms = useMemo(() => buildRooms({ books, readings, notes, lists }, settings.librarySort), [books, readings, notes, lists, settings.librarySort]);
  const containing = (id: string) => rooms.find((r) => r.kind === "library" && r.sections[0].books.some((b) => b.id === id)) ?? rooms.find((r) => r.sections.some((s) => s.books.some((b) => b.id === id)));
  const [roomId, setRoomId] = useState(() => (focusBook && containing(focusBook)?.id) || initialRoom || lastRoom);
  const [selected, setSelected] = useState<string | null>(focusBook);
  const [bay, setBay] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [plan, setPlan] = useState(false);
  const [webgl] = useState(hasWebGL);
  const [lost, setLost] = useState(false);
  const camera = useRef<CameraApi>(null);
  const [ready, setReady] = useState(false);

  const room: Room = rooms.find((r) => r.id === roomId) ?? rooms.find((r) => r.kind === "library")!;
  const layout = useMemo(() => layoutRoom(room), [room]);
  const placement = layout.placements.find((p) => p.book.id === selected);
  const book = selected ? books.find((b) => b.id === selected) : undefined;
  const instant = settings.reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const use3d = settings.use3d && webgl && !lost;

  useEffect(() => { lastRoom = room.id; }, [room.id]);
  // Cadre le livre demandé une fois la scène montée.
  useEffect(() => {
    if (!ready || !selected) return;
    const t = setTimeout(() => camera.current?.focusBook(selected), 60);
    return () => clearTimeout(t);
  }, [ready, selected, room.id]);

  const enter = (id: string) => { haptic(); setRoomId(id); setSelected(null); setBay(null); setPlan(false); };
  const select = (id: string) => { haptic(); setSelected(id); setBay(null); };
  const goBay = (i: number) => {
    const n = (i + layout.bays.length) % layout.bays.length;
    setSelected(null);
    setBay(n);
    camera.current?.focusBay(n);
  };
  const cycle = () => {
    const ids = Object.keys(AMBIANCES) as AmbianceId[];
    const next = ids[(ids.indexOf(settings.ambiance) + 1) % ids.length];
    void saveSettings({ ambiance: next });
    toast(AMBIANCES[next].label);
  };

  const fallback = <Fallback room={room} onSelect={select} />;

  return (
    <div className="relative h-full w-full select-none overflow-hidden" data-testid="house" data-room={room.id} data-books={layout.placements.length} data-bays={layout.bays.length} data-tiers={layout.tiers} data-ready={ready} data-selected={selected ?? ""}>
      {use3d ? (
        <SceneBoundary fallback={fallback}>
          <Canvas
            className="!touch-none" frameloop="demand" dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: "high-performance" }}
            camera={{ fov: 60, near: 0.05, far: 60, position: [0, 1.4, 3] }}
            aria-label={`Vue 3D : ${room.name}, ${room.count} livres. La liste complète est disponible dans Collection.`}
            onPointerMissed={() => setSelected(null)}
            onCreated={({ gl }) => {
              gl.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); setLost(true); });
              setReady(true);
            }}
          >
            <Ticker still={instant} ambiance={settings.ambiance} />
            <Atmosphere ambiance={settings.ambiance} instant={instant} />
            <Jungle width={layout.width} depth={layout.depth} still={instant} />
            {AMBIANCES[settings.ambiance].rain > 0 && !instant && <Rain width={layout.width} depth={layout.depth} />}
            <group key={room.id}>
              <Architecture kind={room.kind} layout={layout} onFloor={(x, z) => camera.current?.walkTo(x, z)} />
              <Shelving kind={room.kind} layout={layout} onBay={goBay} />
              <Books layout={layout} selected={placement ? selected : null} onSelect={select} />
              {placement && <PulledBook key={placement.book.id} layout={layout} p={placement} instant={instant} onOpen={() => navigate(`/livre/${placement.book.id}`)} />}
            </group>
            <Controls key={`camera-${room.id}`} layout={layout} instant={instant} api={camera} />
          </Canvas>
        </SceneBoundary>
      ) : fallback}

      {/* Bandeau supérieur */}
      <div className="pointer-events-none absolute inset-x-3 top-[calc(0.7rem+env(safe-area-inset-top))] flex items-start justify-between gap-2 md:left-28">
        <button className="glass anim-rise pointer-events-auto flex min-h-14 min-w-0 items-center gap-3 rounded-full py-1.5 pl-5 pr-4 text-left" onClick={() => setPlan(true)} aria-label={`${room.name}. Ouvrir le plan de la maison`}>
          <span className="min-w-0">
            <span className="serif block truncate text-base leading-tight">{room.name}</span>
            <span className="block truncate text-[0.7rem] text-cream/65">{room.subtitle}</span>
          </span>
          <Icon name="down" size={16} />
        </button>
        <div className="pointer-events-auto flex gap-1.5">
          <button className="glass btn icon-btn" aria-label="Trouver un livre dans la maison" onClick={() => setSearching(true)}><Icon name="search" /></button>
          <button className="glass btn icon-btn" aria-label={`Ambiance : ${AMBIANCES[settings.ambiance].label}. Changer`} onClick={cycle}><Icon name="weather" /></button>
          <a className="glass btn icon-btn max-sm:!hidden" href="#/reglages" aria-label="Réglages et sauvegardes"><Icon name="gear" /></a>
        </div>
      </div>

      {!books.length && (
        <div className="glass anim-pop absolute inset-x-5 top-[30%] mx-auto max-w-sm rounded-[2rem] p-6 text-center">
          <p className="eyebrow">Bienvenue chez vous</p>
          <p className="serif mt-2 text-2xl">La maison attend son premier livre.</p>
          <div className="mt-4 flex flex-col gap-2">
            <button className="btn btn-primary" onClick={openAdd}><Icon name="plus" />Ajouter un livre</button>
            <button className="btn" onClick={() => void loadDemo()}>Visiter avec des livres d’exemple</button>
          </div>
        </div>
      )}

      {/* Commandes basses : travées et pièces, ou fiche du livre choisi */}
      <div className="pointer-events-none absolute inset-x-3 bottom-[calc(max(0.6rem,env(safe-area-inset-bottom))+4.6rem)] flex flex-col items-start gap-2 md:bottom-4 md:left-28">
        {book ? (
          <div className="glass anim-sheet pointer-events-auto mb-16 flex w-full max-w-md items-center gap-3 self-center rounded-3xl p-3 md:mb-0">
            <BookCover book={book} className="w-14 flex-none" />
            <div className="min-w-0 flex-1">
              <p className="serif truncate text-lg">{book.title}</p>
              <p className="truncate text-xs text-cream/65">{authorsLabel(book.authors)}{book.pageCount ? ` · ${book.pageCount} p.` : ""}</p>
              <Stars value={book.rating} size={12} />
              <button className="btn btn-primary mt-1 !min-h-10" onClick={() => navigate(`/livre/${book.id}`)}>Ouvrir la fiche</button>
            </div>
            <button className="btn icon-btn self-start" aria-label="Reposer le livre" onClick={() => setSelected(null)}><Icon name="close" /></button>
          </div>
        ) : (
          <>
            {use3d && (
              <div className="glass pointer-events-auto flex items-center rounded-full p-1 text-xs">
                <button className="btn icon-btn !border-0" aria-label="Travée précédente" onClick={() => goBay((bay ?? 1) - 1)}><Icon name="back" /></button>
                <button className="min-h-11 px-2" onClick={() => { setBay(null); camera.current?.overview(); }}>{bay === null ? "Vue d’ensemble" : `Travée ${bay + 1} / ${layout.bays.length}`}</button>
                <button className="btn icon-btn !border-0" aria-label="Travée suivante" onClick={() => goBay((bay ?? -1) + 1)}><Icon name="next" /></button>
              </div>
            )}
            <div className="scroll-x pointer-events-auto max-w-[calc(100%-4.5rem)] md:max-w-full">
              {rooms.map((r) => (
                <button key={r.id} className="chip glass" aria-pressed={r.id === room.id} onClick={() => enter(r.id)}>{r.name}</button>
              ))}
            </div>
          </>
        )}
      </div>

      {searching && (
        <BookPicker title="Retrouver un livre" onClose={() => setSearching(false)} onPick={(id) => {
          setSearching(false);
          const target = containing(id);
          if (!target) { navigate(`/livre/${id}`); return; }
          setRoomId(target.id);
          select(id);
        }} />
      )}
      {plan && (
        <Sheet title="Plan de la maison" onClose={() => setPlan(false)}>
          <ul className="grid grid-cols-2 gap-2">
            {rooms.map((r) => (
              <li key={r.id}>
                <button className="card flex h-full min-h-24 w-full flex-col justify-between p-3 text-left" aria-current={r.id === room.id} onClick={() => enter(r.id)}>
                  <span className="serif text-lg leading-tight">{r.name}</span>
                  <span className="text-xs text-cream/55">{r.count} livre{r.count > 1 ? "s" : ""}{r.id === room.id && " · vous êtes ici"}</span>
                </button>
              </li>
            ))}
            {LOCKED.filter(([kind]) => !rooms.some((r) => r.kind === kind)).map(([kind, name, why]) => (
              <li key={kind} className="rounded-[1.25rem] border border-dashed border-cream/20 p-3 text-cream/45">
                <span className="serif text-lg">{name}</span>
                <span className="block text-xs">{why}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-cream/50">Glissez pour regarder · pincez pour avancer · deux doigts pour vous décaler · touchez le sol pour marcher. Clavier : ZQSD/WASD ou flèches, Q/E pour tourner, R/F pour lever les yeux.</p>
        </Sheet>
      )}
    </div>
  );
}
