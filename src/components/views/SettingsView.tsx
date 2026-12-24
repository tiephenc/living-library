"use client";

import { useEffect, useState } from "react";
import { applyImport, createBackup, downloadFile, findDuplicates, parseBackup, type BackupData, type ImportOptions } from "@/lib/backup";
import { loadDemo, removeDemo } from "@/lib/demo";
import { formatDate, today } from "@/lib/domain/text";
import { purgeBook, restoreBook, saveSettings } from "@/lib/store/actions";
import { AMBIANCES } from "@/three/ambiance";
import { useApp } from "../context";
import { PageHeader, Sheet } from "../ui";

const mb = (n: number) => `${(n / 1024 / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;

export default function SettingsView() {
  const { books, trash, readings, notes, lists, settings, toast, confirm } = useApp();
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const [incoming, setIncoming] = useState<BackupData | null>(null);
  const [options, setOptions] = useState<ImportOptions>({ mode: "merge", duplicates: "keep" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const refresh = async () => {
    const e = await navigator.storage?.estimate?.();
    setStorage(e ? { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted: (await navigator.storage.persisted?.()) ?? false } : null);
  };
  useEffect(() => {
    let alive = true;
    void (async () => {
      const e = await navigator.storage?.estimate?.();
      const persisted = (await navigator.storage?.persisted?.()) ?? false;
      if (alive && e) setStorage({ usage: e.usage ?? 0, quota: e.quota ?? 0, persisted });
    })();
    return () => { alive = false; };
  }, []);

  const exportAll = async (prefix = "living-library") => {
    setBusy("export");
    setError("");
    try {
      const bytes = await createBackup();
      downloadFile(bytes.slice().buffer, `${prefix}-${today()}.zip`, "application/zip");
      await saveSettings({ lastBackupAt: Date.now() });
      toast("Sauvegarde créée. Conservez ce fichier en lieu sûr.");
    } catch (e) {
      setError(`Export impossible : ${e instanceof Error ? e.message : e}`);
    }
    setBusy("");
  };

  const doImport = async () => {
    if (!incoming) return;
    if (options.mode === "replace" && !(await confirm("Remplacer toute la bibliothèque actuelle ? Une sauvegarde de l’état présent sera d’abord téléchargée.", "Remplacer"))) return;
    setBusy("import");
    try {
      if (options.mode === "replace" && books.length + trash.length) await exportAll("avant-remplacement");
      const r = await applyImport(incoming, options);
      toast(`Import terminé : ${r.added} ajoutés, ${r.updated} mis à jour, ${r.merged} fusionnés, ${r.kept} inchangés.`);
      setIncoming(null);
    } catch (e) {
      setError(`Import annulé, rien n’a été modifié : ${e instanceof Error ? e.message : e}`);
    }
    setBusy("");
    void refresh();
  };

  const toggle = (label: string, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="flex min-h-11 items-center justify-between gap-4 text-sm">
      {label}<input type="checkbox" className="h-5 w-5 accent-[#e0ad66]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
  const demoCount = books.filter((b) => b.demo).length;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader eyebrow="Votre maison" title="Réglages" />

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="text-xl">Sauvegardes</h2>
        <p className="text-sm text-cream/65">
          Vos données vivent uniquement dans ce navigateur. Elles ne sont <strong>pas synchronisées</strong> entre appareils : exportez régulièrement, et importez le fichier sur l’autre appareil.
        </p>
        <p className="text-xs text-cream/45">{books.length} livres · {readings.length} lectures · {notes.length} notes · {lists.length} listes. Dernière sauvegarde : {settings.lastBackupAt ? formatDate(settings.lastBackupAt) : "jamais"}.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={!!busy} onClick={() => exportAll()}>{busy === "export" ? "Préparation…" : "Exporter la bibliothèque"}</button>
          <label className="btn">
            Importer une sauvegarde
            <input type="file" accept=".zip,application/zip" className="sr-only" onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setError("");
              try { setIncoming(parseBackup(new Uint8Array(await file.arrayBuffer()))); }
              catch (err) { setError(err instanceof Error ? err.message : "Fichier illisible."); }
            }} />
          </label>
        </div>
        {error && <p role="alert" className="text-sm text-[#ffb3a1]">{error}</p>}
        {storage && (
          <p className="text-xs text-cream/45">
            Espace utilisé : {mb(storage.usage)} sur {mb(storage.quota)} disponibles. Stockage persistant : {storage.persisted ? "accordé" : "non garanti"}.
            {!storage.persisted && (
              <button className="ml-2 underline" onClick={async () => {
                const ok = await navigator.storage.persist?.();
                toast(ok ? "Stockage persistant accordé" : "Le navigateur refuse pour l’instant. Installez l’application sur l’écran d’accueil et exportez régulièrement.");
                void refresh();
              }}>Demander</button>
            )}
          </p>
        )}
      </section>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="text-xl">Ambiance et confort</h2>
        <div className="flex flex-wrap gap-2">
          {Object.entries(AMBIANCES).map(([id, a]) => (
            <button key={id} className="chip" aria-pressed={settings.ambiance === id} onClick={() => saveSettings({ ambiance: id as typeof settings.ambiance })}>{a.label}</button>
          ))}
        </div>
        {toggle("Maison en 3D (sinon : étagères simplifiées)", settings.use3d, (use3d) => void saveSettings({ use3d }))}
        {toggle("Réduire les animations", settings.reduceMotion, (reduceMotion) => void saveSettings({ reduceMotion }))}
      </section>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="text-xl">Catalogues</h2>
        <p className="text-sm text-cream/65">Open Library et Google Books sont interrogés ensemble. Google limite les requêtes anonymes : une clé API personnelle (gratuite) est facultative. Elle reste sur cet appareil et n’est jamais exportée.</p>
        <label className="field">Clé API Google Books<input className="input" type="password" autoComplete="off" value={settings.googleApiKey} onChange={(e) => void saveSettings({ googleApiKey: e.target.value.trim() })} /></label>
      </section>

      <section className="card flex flex-col gap-3 p-4">
        <h2 className="text-xl">Livres d’exemple</h2>
        <p className="text-sm text-cream/65">Pour voir la maison grandir. Ils portent le tag « démo » et se retirent sans toucher à vos livres.</p>
        <div className="flex flex-wrap gap-2">
          {[10, 100, 500, 1200].map((n) => (
            <button key={n} className="btn" disabled={!!busy} onClick={async () => { setBusy("demo"); await loadDemo(n); setBusy(""); toast(`${n} livres d’exemple ajoutés`); }}>+ {n}</button>
          ))}
          {demoCount > 0 && <button className="btn btn-danger" onClick={async () => {
            if (await confirm(`Supprimer les ${demoCount} livres d’exemple (et leurs notes) ?`, "Supprimer")) await removeDemo();
          }}>Retirer les exemples ({demoCount})</button>}
        </div>
      </section>

      <section className="card flex flex-col gap-2 p-4">
        <h2 className="text-xl">Corbeille</h2>
        {!trash.length && <p className="text-sm text-cream/50">Vide.</p>}
        {trash.map((b) => (
          <div key={b.id} className="flex items-center gap-2">
            <span className="serif min-w-0 flex-1 truncate">{b.title}</span>
            <button className="btn" onClick={() => restoreBook(b.id)}>Restaurer</button>
            <button className="btn btn-danger" onClick={async () => {
              if (await confirm(`Supprimer définitivement « ${b.title} », sa couverture, ses lectures et ses notes ?`, "Supprimer définitivement")) await purgeBook(b.id);
            }}>Effacer</button>
          </div>
        ))}
      </section>

      {incoming && (
        <Sheet title="Importer une sauvegarde" onClose={() => setIncoming(null)}>
          <p className="text-sm text-cream/75">
            Sauvegarde du {formatDate(Date.parse(incoming.exportedAt))} : <strong>{incoming.books.length} livres</strong>, {incoming.readings.length} lectures, {incoming.notes.length} notes, {incoming.lists.length} listes, {incoming.covers.length} couvertures.
          </p>
          <p className="mt-2 text-sm text-brass">Doublons probables avec votre bibliothèque : {findDuplicates([...books, ...trash], incoming.books).size}.</p>
          <fieldset className="mt-3 flex flex-col gap-1 text-sm">
            <legend className="eyebrow mb-1">Méthode</legend>
            {([["merge", "Fusionner (rien n’est supprimé ; la version la plus récente l’emporte)"], ["replace", "Remplacer entièrement la bibliothèque"]] as const).map(([v, l]) => (
              <label key={v} className="flex min-h-11 items-center gap-3"><input type="radio" name="mode" checked={options.mode === v} onChange={() => setOptions({ ...options, mode: v })} />{l}</label>
            ))}
          </fieldset>
          {options.mode === "merge" && (
            <fieldset className="mt-3 flex flex-col gap-1 text-sm">
              <legend className="eyebrow mb-1">Doublons</legend>
              {([["keep", "Conserver les deux exemplaires"], ["merge", "Réunir : compléter ma fiche et y rattacher lectures et notes"]] as const).map(([v, l]) => (
                <label key={v} className="flex min-h-11 items-center gap-3"><input type="radio" name="dupes" checked={options.duplicates === v} onChange={() => setOptions({ ...options, duplicates: v })} />{l}</label>
              ))}
            </fieldset>
          )}
          <button className="btn btn-primary mt-4 w-full" disabled={!!busy} onClick={doImport}>{busy === "import" ? "Import en cours…" : "Importer"}</button>
        </Sheet>
      )}
    </div>
  );
}
