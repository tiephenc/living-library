import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Disc, Title } from "../../../src/domain/screen";
import { normalize, plural } from "../../../src/domain/text";
import { Plant, plantAt } from "../../../src/ui/flora";
import { Icon } from "../../../src/ui/icons";
import { Button, Chip, Segmented, Sheet, useProgressive } from "../../../src/ui/kit";
import { updateTitle } from "../data/actions";
import { DISC, KIND, packDiscs, peopleLabel, type Boxed } from "../domain/logic";
import { useCinema } from "../store";
import { Poster, useHold } from "../ui/poster";
import { Removing } from "./Removing";

const FORMATS = Object.entries(DISC) as [Disc, string][];
/** Le boîtier qu'on possède : retoucher le format l'enlève. */
export const DiscChips = ({ title: t }: { title: Title }) => <div className="chips" role="group" aria-label="Disque possédé">{FORMATS.map(([k, l]) => <Chip key={k} on={t.disc === k} onClick={() => void updateTitle(t.id, { disc: t.disc === k ? null : k })}>{l}</Chip>)}</div>;

const GROUPS = { none: "Sans regroupement", kind: "Films, puis séries", genre: "Par genre", people: "Par cinéaste", decade: "Par décennie", disc: "Par format" };
type Group = keyof typeof GROUPS;
const label: Record<Group, (t: Title) => string> = {
  none: () => "", kind: (t) => `${KIND[t.kind]}s`, genre: (t) => t.genres[0] ?? "Sans genre", people: (t) => t.people[0] ?? "Sans nom",
  decade: (t) => (t.year ? `Années ${Math.floor(t.year / 10) * 10}` : "Sans date"), disc: (t) => (t.disc ? DISC[t.disc] : "Sans disque"),
};

/** L'étagère à DVD : les disques possédés, ou toute la collection en boîtiers tant qu'aucun n'est rangé. */
export function DiscShelf({ titles }: { titles: Title[] }) {
  const { titles: all } = useCinema(), owned = all.some((t) => t.disc);
  const [scope, setScope] = useState<"mine" | "all" | null>(null), what = scope ?? (owned ? "mine" : "all");
  const [group, setGroup] = useState<Group>("none");
  const [sorting, setSorting] = useState(false), [removing, setRemoving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => { const o = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width))); o.observe(ref.current!); return () => o.disconnect(); }, []);
  const height = width > 800 ? 236 : 196, shown = useMemo(() => (what === "mine" ? titles.filter((t) => t.disc) : titles), [titles, what]);
  const rows = useMemo(() => {
    if (!width) return [];
    const groups = new Map<string, Title[]>();
    for (const t of shown) groups.set(label[group](t), [...(groups.get(label[group](t)) ?? []), t]);
    return [...groups].flatMap(([name, list]) => packDiscs(list, width - 32, height).map((items, i) => ({ name: i ? "" : name, items })));
  }, [shown, width, height, group]);
  const { shown: n, sentinel } = useProgressive(rows.length, 10, `${group}${what}`);
  return (
    <>
      <div className="shelf-tools disc-tools">
        <Segmented<"mine" | "all"> label="Sur l’étagère" value={what} onChange={setScope} options={[{ value: "mine", label: "Mes disques" }, { value: "all", label: "Tout" }]} />
        <select className="input" aria-label="Regrouper l’étagère" value={group} onChange={(e) => setGroup(e.target.value as Group)}>{Object.entries(GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <Button icon="plus" onClick={() => setSorting(true)} aria-label="Ranger des disques">Ranger</Button>
        <Button icon="trash" disabled={!shown.length} onClick={() => setRemoving(true)} aria-label="Supprimer des titres">Supprimer</Button>
      </div>
      <p className="hint">{what === "mine" ? (shown.length ? plural(shown.length, "disque") : "Aucun disque ici pour l’instant. Touchez « Ranger des disques » pour indiquer ceux que vous possédez.") : owned ? "Toute la collection, comme si vous l’aviez en boîtiers." : "Toute la collection, en boîtiers. Indiquez vos disques pour n’afficher qu’eux."}</p>
      <div className="shelves discs" ref={ref} style={{ "--h": `${height}px` } as CSSProperties}>
        {rows.slice(0, n).map((r, i) => {
          const room = width - 32 - r.items.reduce((sum, x) => sum + x.width + 2, 0);
          return (
            <section key={i} className="shelf" aria-label={r.name || undefined}>{r.name && <h3>{r.name}</h3>}
              <div className="shelf-books">{r.items.map((x) => <Case key={x.t.id} {...x} />)}
                {room > 120 && <svg className="shelf-plant" viewBox="-110 -230 220 270" height={Math.min(height - 30, room)} aria-hidden="true"><Plant name={plantAt(i * 5 + 1)} y={-34} fill="var(--leaf)" line="var(--vein-paper)" /><path d="M-34 -38H34L26 38H-26Z" fill="var(--terracotta)" /><path d="M-38 -42H38V-28H-38Z" fill="var(--terracotta-deep)" /></svg>}</div>
              <div className="shelf-board" /></section>
          );
        })}
      </div>
      {sentinel}
      {sorting && <Sorting onClose={() => { setSorting(false); setScope(null); }} />}
      {removing && <Removing titles={shown} onClose={() => setRemoving(false)} />}
    </>
  );
}

function Case({ t, width, face }: Boxed) {
  const { quick } = useCinema(), hold = useHold(() => quick(t.id));
  const name = `${t.title}${t.disc ? `, ${DISC[t.disc]}` : ""}`;
  if (face) return <a href={`#/titre/${t.id}`} className="case-face" data-disc={t.disc ?? undefined} style={{ width: width - 12 }} aria-label={name} {...hold}><Poster of={t} /></a>;
  return (
    <a href={`#/titre/${t.id}`} className="case" data-disc={t.disc ?? undefined} style={{ width, "--cloth": t.color } as CSSProperties} aria-label={name} title={t.title} {...hold}>
      {t.poster && <img src={t.poster.replace("/t/p/w500/", "/t/p/w92/").replace("original_untouched", "medium_portrait")} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />}
      <span className="case-logo">{t.disc ? DISC[t.disc] : ""}</span><span className="case-title">{t.title}</span><span className="case-year">{t.year ? `’${String(t.year).slice(2)}` : ""}</span>
    </a>
  );
}

function Sorting({ onClose }: { onClose: () => void }) {
  const { titles, openAdd } = useCinema();
  const [disc, setDisc] = useState<Disc>("dvd");
  const [q, setQ] = useState("");
  const shown = useMemo(() => titles.filter((t) => normalize(`${t.title} ${t.originalTitle ?? ""} ${t.people.join(" ")}`).includes(normalize(q))).sort((a, b) => a.title.localeCompare(b.title, "fr")), [titles, q]);
  const { shown: n, sentinel } = useProgressive(shown.length, 60, q), count = titles.filter((t) => t.disc).length;
  return (
    <Sheet title="Ranger des disques" onClose={onClose} footer={<Button kind="primary" onClick={onClose}>{count ? `Voir ${plural(count, "disque")}` : "Terminer"}</Button>}>
      <p className="hint">Choisissez un format, puis touchez les titres que vous possédez.</p>
      <Segmented<Disc> label="Format" value={disc} onChange={setDisc} options={FORMATS.map(([value, l]) => ({ value, label: l }))} />
      <label className="search-field"><Icon name="search" size={19} /><input type="search" placeholder="Titre ou cinéaste" aria-label="Chercher un titre" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <ul className="picker disc-picker">{shown.slice(0, n).map((t) => <li key={t.id}><button type="button" aria-pressed={!!t.disc} onClick={() => void updateTitle(t.id, { disc: t.disc === disc ? null : disc })}><Poster of={t} /><span><strong>{t.title}</strong><small>{peopleLabel(t)}</small></span>{t.disc && <em>{DISC[t.disc]}</em>}</button></li>)}</ul>{sentinel}
      <Button icon="plus" onClick={() => { onClose(); openAdd({ text: q }); }}>Un titre qui n’est pas encore là</Button>
    </Sheet>
  );
}
