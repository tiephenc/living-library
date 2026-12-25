import { useEffect, useRef, useState } from "react";
import { plural } from "../../../src/domain/text";
import { Button } from "../../../src/ui/kit";
import { incomplete, refreshAll } from "../data/refresh";
import { useCinema } from "../store";

/** Des fiches n'ont parfois qu'un titre : affiche, durée et saisons viennent alors du catalogue, à la demande. */
export function Completion() {
  const { titles, prefs } = useCinema();
  const todo = titles.filter((t) => incomplete(t, prefs.tmdbKey));
  const [state, setState] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState("");
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  if (!todo.length && !state && !message) return null;
  const run = async () => {
    const c = (stop.current = new AbortController()), total = todo.length;
    setMessage(""); setState({ done: 0, total });
    try { const r = await refreshAll(todo, prefs.tmdbKey, c.signal, (done) => setState({ done, total })); setMessage(`${plural(r.done, "fiche traitée", "fiches traitées")}${r.unknown ? `, dont ${plural(r.unknown, "inconnue")} des catalogues` : ""}.`); } catch (e) { setMessage((e as Error).message); }
    setState(null);
  };
  return (
    <div className="legacy">
      {state ? <><p role="status">Fiches complétées : {state.done} sur {state.total}. Gardez cette page ouverte.</p><Button onClick={() => stop.current?.abort()}>Arrêter</Button><progress max={state.total} value={state.done} aria-label="Fiches complétées" /></>
        : <><p role="status">{message || `${plural(todo.length, "fiche attend", "fiches attendent")} affiche, durée et générique.`}</p>{todo.length > 0 && <Button kind="primary" onClick={() => void run()}>Compléter</Button>}</>}
    </div>
  );
}
