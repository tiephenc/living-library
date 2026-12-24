import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { formatRating } from "../domain/text";
import { Icon, type IconName } from "./icons";
import { Specimen, type PlantName } from "./flora";
import { reducedMotion } from "./router";

export function useMedia(q: string) {
  const [m, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const l = matchMedia(q); const f = () => set(l.matches); f(); l.addEventListener("change", f); return () => l.removeEventListener("change", f); }, [q]);
  return m;
}
export const useDesktop = () => useMedia("(min-width: 960px)");

/** Panneau de verre : feuille basse sur téléphone, fenêtre ou volet latéral sur ordinateur. */
export function Sheet({ title, onClose, children, footer, wide, side }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; side?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const closing = useRef(false);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    ref.current?.setAttribute("data-closing", "");
    setTimeout(onClose, reducedMotion() ? 0 : 170);
  }, [onClose]);
  useEffect(() => {
    const d = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    document.documentElement.classList.add("locked");
    return () => {
      d.close();
      if (!document.querySelector("dialog[open]")) document.documentElement.classList.remove("locked");
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  // Glisser la poignée vers le bas pour fermer.
  const drag = useRef<number | null>(null);
  return (
    <dialog ref={ref} className={`sheet ${wide ? "sheet-wide" : ""} ${side ? "sheet-side" : ""}`} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); close(); }} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet-body">
        <header className="sheet-head"
          onPointerDown={(e) => { if (e.pointerType === "touch") { drag.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); } }}
          onPointerMove={(e) => { if (drag.current !== null) e.currentTarget.parentElement!.style.translate = `0 ${Math.max(0, e.clientY - drag.current)}px`; }}
          onPointerUp={(e) => { if (drag.current === null) return; const d = e.clientY - drag.current; drag.current = null; e.currentTarget.parentElement!.style.translate = ""; if (d > 110) close(); }}
          onPointerCancel={(e) => { drag.current = null; e.currentTarget.parentElement!.style.translate = ""; }}>
          <span className="sheet-grip" aria-hidden="true" />
          <h2 id={id}>{title}</h2>
          <IconButton icon="close" label="Fermer" onClick={close} onPointerDown={(e) => e.stopPropagation()} />
        </header>
        <div className="sheet-content">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

type ButtonProps = React.ComponentProps<"button">;
export const Button = ({ kind = "plain", icon, children, className = "", ...p }: ButtonProps & { kind?: "plain" | "primary" | "quiet" | "danger"; icon?: IconName }) => (
  <button type="button" {...p} className={`btn btn-${kind} ${className}`}>{icon && <Icon name={icon} size={19} />}{children}</button>
);
export const IconButton = ({ icon, label, size, filled, className = "", ...p }: ButtonProps & { icon: IconName; label: string; size?: number; filled?: boolean }) => (
  <button type="button" {...p} aria-label={label} title={label} className={`icon-btn ${className}`}><Icon name={icon} size={size} filled={filled} /></button>
);

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return <label className={`field ${className}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Segmented<T extends string>({ value, options, onChange, label, iconsOnly }: {
  value: T; options: { value: T; label: string; icon?: IconName }[]; onChange: (v: T) => void; label: string; iconsOnly?: boolean;
}) {
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="segmented" role="radiogroup" aria-label={label} style={{ "--n": options.length, "--i": i } as CSSProperties}>
      <span className="segmented-thumb" aria-hidden="true" />
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} aria-label={o.label} title={iconsOnly ? o.label : undefined} onClick={() => onChange(o.value)}>
          {o.icon && <Icon name={o.icon} size={19} />}{!iconsOnly && o.label}
        </button>
      ))}
    </div>
  );
}

export const Chip = ({ on, children, ...p }: ButtonProps & { on?: boolean }) => <button type="button" {...p} aria-pressed={!!on} className="chip">{children}</button>;

const STAR = "M12 3.200l2.700 5.600 6.100.8-4.500 4.200 1.100 6.100L12 16.900l-5.400 3 1.100-6.100-4.500-4.200 6.100-.8z";
/** Affichage seul. */
export function Stars({ value, size = 15 }: { value: number | null; size?: number }) {
  if (value === null) return null;
  return (
    <span className="stars" role="img" aria-label={`${formatRating(value)} sur 5`} style={{ height: size }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const part = Math.min(1, Math.max(0, value - n + 1));
        return part > 0 ? (
          <svg key={n} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">{part < 1 && <path d={STAR} fill="currentColor" opacity=".28" />}<path d={STAR} fill="currentColor" style={part < 1 ? { clipPath: "inset(0 50% 0 0)" } : undefined} /></svg>
        ) : null;
      })}
    </span>
  );
}
/** Saisie par demi-étoile : toucher, glisser, ou flèches du clavier. Retoucher la note actuelle la retire. */
export function RatingInput({ value, onChange, label = "Ma note", size = 34 }: { value: number | null; onChange: (v: number | null) => void; label?: string; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const [pop, setPop] = useState(0);
  const start = useRef<number | null>(null);
  const read = (x: number) => { const r = ref.current!.getBoundingClientRect(); return Math.min(5, Math.max(0.5, Math.ceil(((x - r.left) / r.width) * 10) / 2)); };
  const shown = draft ?? value ?? 0;
  const commit = (v: number | null) => { onChange(v); setPop((n) => n + 1); navigator.vibrate?.(8); };
  const key = (e: KeyboardEvent) => {
    const now = value ?? 0;
    const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? Math.min(5, now + 0.5) : e.key === "ArrowLeft" || e.key === "ArrowDown" ? now - 0.5 : e.key === "Home" ? 0.5 : e.key === "End" ? 5 : e.key === "Delete" || e.key === "Backspace" ? 0 : null;
    if (next === null) return;
    e.preventDefault();
    commit(next < 0.5 ? null : next);
  };
  return (
    <div className="rating">
      <div ref={ref} className="rating-stars" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={5} aria-valuenow={value ?? 0} aria-valuetext={value ? `${formatRating(value)} sur 5` : "Sans note"}
        onKeyDown={key}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = value; setDraft(read(e.clientX)); }}
        onPointerMove={(e) => { if (start.current !== null || draft !== null) setDraft(read(e.clientX)); }}
        onPointerUp={(e) => { const v = read(e.clientX); setDraft(null); commit(v === start.current ? null : v); start.current = null; }}
        onPointerCancel={() => { setDraft(null); start.current = null; }}>
        {[1, 2, 3, 4, 5].map((n) => {
          const part = Math.min(1, Math.max(0, shown - n + 1));
          return (
            <svg key={`${n}-${part > 0 ? pop : 0}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className={part > 0 && pop ? "star-pop" : ""} style={{ animationDelay: `${n * 28}ms` }}>
              <path d={STAR} className="star-off" />
              {part > 0 && <path d={STAR} className="star-on" style={part < 1 ? { clipPath: "inset(0 50% 0 0)" } : undefined} />}
            </svg>
          );
        })}
      </div>
      <output>{draft !== null || value !== null ? formatRating(draft ?? value) : "à noter"}</output>
      {value !== null && <IconButton icon="close" size={15} label="Retirer la note" onClick={() => commit(null)} />}
    </div>
  );
}

/** Texte enregistré tout seul : après une pause, en quittant le champ, ou quand l'application passe en arrière-plan. */
export function AutoText({ value, onSave, multiline = true, ...p }: {
  value: string; onSave: (text: string, base: string) => void | Promise<unknown>; multiline?: boolean;
} & Omit<React.ComponentProps<"textarea">, "value" | "onChange" | "ref">) {
  const [draft, setDraft] = useState(value);
  const state = useRef({ base: value, draft: value, dirty: false, timer: 0, save: onSave });
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { state.current.save = onSave; });
  useEffect(() => {
    // Une version arrivée d'un autre appareil remplace le champ, sauf pendant une saisie (le conflit sera alors signalé).
    const s = state.current;
    if (!s.dirty) { s.base = s.draft = value; setDraft(value); }
  }, [value]);
  const flush = useCallback(() => {
    const s = state.current;
    clearTimeout(s.timer);
    if (!s.dirty) return;
    s.dirty = false;
    const base = s.base;
    s.base = s.draft;
    void s.save(s.draft, base);
  }, []);
  useEffect(() => {
    addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => { removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", flush); flush(); };
  }, [flush]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !multiline) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [draft, multiline]);
  const change = (v: string) => {
    const s = state.current;
    s.draft = v; s.dirty = true;
    setDraft(v);
    clearTimeout(s.timer);
    s.timer = window.setTimeout(flush, 700);
  };
  return multiline
    ? <textarea rows={3} {...p} ref={ref} className={`input autotext ${p.className ?? ""}`} value={draft} onChange={(e) => change(e.target.value)} onBlur={flush} />
    : <input {...(p as React.ComponentProps<"input">)} className={`input ${p.className ?? ""}`} value={draft} onChange={(e) => change(e.target.value)} onBlur={flush} />;
}

export function Empty({ plant = "fern", title, children }: { plant?: PlantName; title: string; children?: ReactNode }) {
  return <div className="empty"><Specimen name={plant} size={104} /><div><h3>{title}</h3><div className="empty-text">{children}</div></div></div>;
}

export function PageHead({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1>{note && <p className="aside">{note}</p>}</div>{children && <div className="page-actions">{children}</div>}</header>;
}

/** Affiche une longue liste par tranches, au fil du défilement. */
export function useProgressive(total: number, step = 72, key = "") {
  const [n, setN] = useState(step);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { setN(step); }, [key, step]);
  useEffect(() => {
    const el = ref.current;
    if (!el || n >= total) return;
    const o = new IntersectionObserver((e) => { if (e[0]!.isIntersecting) setN((x) => x + step); }, { rootMargin: "900px" });
    o.observe(el);
    return () => o.disconnect();
  }, [n, total, step]);
  return { shown: Math.min(n, total), sentinel: n < total ? <div ref={ref} className="sentinel" aria-hidden="true" /> : null };
}

/** Réorganisation animée (FLIP) des enfants marqués `data-key`. */
export function useFlip(dep: unknown) {
  const ref = useRef<HTMLOListElement>(null);
  const before = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const now = new Map<string, number>();
    for (const el of ref.current?.children ?? []) {
      const k = (el as HTMLElement).dataset.key;
      if (!k) continue;
      const top = (el as HTMLElement).offsetTop, old = before.current.get(k);
      now.set(k, top);
      if (old !== undefined && old !== top && !reducedMotion() && !(el as HTMLElement).dataset.dragging)
        el.animate([{ transform: `translateY(${old - top}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    before.current = now;
  }, [dep]);
  return ref;
}

export const Datalist = ({ id, values }: { id: string; values: string[] }) => <datalist id={id}>{values.map((v) => <option key={v} value={v} />)}</datalist>;
