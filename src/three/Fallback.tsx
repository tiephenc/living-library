"use client";

/** Étagères en HTML : repli sans WebGL ou lorsque la 3D est désactivée. */
import type { Room } from "@/lib/domain/rooms";
import { bookDimensions, isLight } from "@/lib/domain/dimensions";

export default function Fallback({ room, onSelect }: { room: Room; onSelect: (id: string) => void }) {
  return (
    <div className="h-full overflow-y-auto px-3 pb-52 pt-24 md:pl-28">
      {room.sections.map((section, i) => (
        <section key={i} className="mx-auto mb-6 max-w-4xl">
          {section.label && <h2 className="eyebrow mb-2">{section.label}</h2>}
          {/* Le fond rayé dessine une planche sous chaque rangée. */}
          <div className="flex min-h-40 flex-wrap items-end gap-px rounded-2xl px-3 pb-0"
            style={{ lineHeight: 0, background: "repeating-linear-gradient(180deg, rgba(0,0,0,0.3) 0 150px, #6b4428 150px 160px)" }}>
            {section.books.map((b) => {
              const d = bookDimensions(b);
              return (
                <button key={b.id} onClick={() => onSelect(b.id)} aria-label={`${b.title}, ${b.authors.join(", ")}`} className="mt-[10px] flex h-[150px] items-end pb-0">
                  <span className="flex items-center justify-center overflow-hidden rounded-t-sm text-[11px]"
                    style={{ background: b.spineColor, color: isLight(b.spineColor) ? "#241d14" : "#f4efe3", width: Math.max(14, d.thickness * 0.9), height: Math.min(146, d.height * 0.55) }}>
                    <span className="serif max-h-full truncate px-1 leading-none [writing-mode:vertical-rl]">{b.title}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
