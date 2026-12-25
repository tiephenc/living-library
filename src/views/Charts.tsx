/** Graphiques communs aux deux applications. */
import type { Count } from "../domain/stats";
import { plural } from "../domain/text";

/** Colonnes d'une seule teinte ; chaque valeur est écrite, l'info-bulle précise. */
export function Columns({ data, unit, onPick, label }: { data: (Count & { full?: string })[]; unit: [string, string]; onPick?: (label: string) => void; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure className="bars" aria-label={label}>
      {data.map((d) => {
        const tip = `${d.full ?? d.label} : ${plural(d.value, ...unit)}`;
        const inner = <><span className="bar-value">{d.value || ""}</span><span className="bar" style={{ "--v": d.value / max } as React.CSSProperties} data-zero={!d.value || undefined} /><span className="bar-label">{d.label}</span></>;
        return onPick ? <button key={d.label} type="button" className="bar-slot" data-tip={tip} aria-label={tip} onClick={() => onPick(d.label)}>{inner}</button>
          : <span key={d.label} className="bar-slot" data-tip={tip} tabIndex={0} role="img" aria-label={tip}>{inner}</span>;
      })}
    </figure>
  );
}
export function Ladder({ title, data, unit }: { title: string; data: Count[]; unit: [string, string] }) {
  if (!data.length) return null;
  const max = data[0]!.value;
  return <section className="ladder"><h2>{title}</h2><ol>{data.slice(0, 6).map((d) => <li key={d.label}><span>{d.label}</span><span className="ladder-track"><i style={{ width: `${(d.value / max) * 100}%` }} /></span><small>{plural(d.value, ...unit)}</small></li>)}</ol></section>;
}
