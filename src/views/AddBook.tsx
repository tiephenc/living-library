import { useMemo, useState } from "react";
import type { Book, ReadingStatus } from "../domain/types";
import { extractIsbn, toIsbn13 } from "../domain/isbn";
import { normalize, splitList } from "../domain/text";
import { addBook, saveSession, setStatus, updateBook } from "../data/actions";
import { fetchDescription, guessFormat, toFields, type Candidate } from "../data/catalog";
import { keepCover } from "../data/covers";
import { Button, Chip, Field, Segmented, Sheet } from "../ui/kit";
import { go } from "../ui/router";
import { useApp } from "../ui/store";
import { CatalogSearch } from "./CatalogSearch";
import Scanner from "./Scanner";

type Mode = "search" | "scan" | "manual";
const START: { value: ReadingStatus | "unread"; label: string }[] = [{ value: "to-read", label: "À lire" }, { value: "reading", label: "Je le lis" }, { value: "read", label: "Déjà lu" }, { value: "unread", label: "Je l’ai, pas encore lu" }];

export default function AddBook({ initial, onClose }: { initial: string; onClose: () => void }) {
  const { lib, toast } = useApp();
  const [mode, setMode] = useState<Mode>("search");
  const [text, setText] = useState(initial);
  const [start, setStart] = useState<ReadingStatus | "unread">("to-read");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");

  /** « À lire » est une envie : elle ne rejoint pas la bibliothèque. */
  const wish = start === "to-read", place = wish ? "Ajouter à mes envies" : "Ajouter à la bibliothèque";

  const owned = useMemo(() => {
    const isbns = new Map<string, Book>(), titles = new Map<string, Book>();
    for (const b of lib.books) { if (b.isbn) isbns.set(toIsbn13(b.isbn), b); titles.set(`${normalize(b.title)}|${normalize(b.authors[0] ?? "")}`, b); }
    return (c: { title: string; authors: string[]; isbn?: string }) => (c.isbn && isbns.get(toIsbn13(c.isbn))) || titles.get(`${normalize(c.title)}|${normalize(c.authors[0] ?? "")}`);
  }, [lib.books]);

  const finish = async (id: string, name: string) => {
    if (start === "reading") await setStatus(id, "reading");
    // « Déjà lu » sans date connue : une lecture au journal, dont la date reste à préciser.
    if (start === "read") await saveSession({ bookId: id, state: "finished" });
    toast(`« ${name} » rejoint ${wish ? "vos envies" : "la bibliothèque"}`, { label: "Ouvrir", run: () => go(`livre/${id}`) });
    onClose();
  };
  const choose = async (c: Candidate) => {
    const id = await addBook({ ...toFields(c), ...guessFormat(c), remoteCover: c.cover?.url.slice(0, 1000) ?? null, remoteCoverSource: c.cover?.source ?? null, owned: !wish });
    // La couverture et la description arrivent en arrière-plan : l'ajout n'attend pas.
    if (c.cover) void keepCover(id, c.cover);
    void fetchDescription(c).then((d) => { if (d && !c.description) void updateBook(id, { description: d }); });
    await finish(id, c.title);
  };
  const manual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await finish(await addBook({ title: title.trim(), authors: splitList(author), owned: !wish }), title.trim());
  };
  const toManual = () => { if (!extractIsbn(text)) setTitle(text); setMode("manual"); };

  return (
    <Sheet title="Ajouter un livre" onClose={onClose} footer={mode === "manual" ? <Button kind="primary" type="submit" form="add-manual">{place}</Button> : undefined}>
      <Segmented<Mode> label="Méthode d’ajout" value={mode} onChange={setMode} options={[{ value: "search", label: "Chercher", icon: "search" }, { value: "scan", label: "Scanner", icon: "barcode" }, { value: "manual", label: "Écrire", icon: "edit" }]} />
      <div className="chips add-start" role="group" aria-label="Statut de départ">{START.map((s) => <Chip key={s.value} on={start === s.value} onClick={() => setStart(s.value)}>{s.label}</Chip>)}</div>
      {wish && <p className="hint">Il ira dans vos envies, à part de votre bibliothèque.</p>}

      {mode === "search" && (
        <CatalogSearch text={text} onText={setText} label={place} onPick={(c) => void choose(c)}
          action={(c) => {
            const have = owned(c);
            return have ? <button type="button" className="inline-btn" onClick={() => { onClose(); go(`livre/${have.id}`); }}>Déjà là</button>
              : <Button icon="plus" aria-label={`Ajouter ${c.title}`} onClick={() => void choose(c)}><span className="btn-text">Ajouter</span></Button>;
          }}
          footer={<Button onClick={toManual}>Écrire la fiche à la main</Button>} />
      )}
      {mode === "scan" && <Scanner onIsbn={(isbn) => { navigator.vibrate?.(30); setText(isbn); setMode("search"); }} />}
      {mode === "manual" && (
        <form id="add-manual" className="stack-form" onSubmit={manual}>
          <Field label="Titre"><input className="input" required autoFocus maxLength={500} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Auteur" hint="Plusieurs auteurs : séparez-les par une virgule. Le reste se complète plus tard."><input className="input" value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
          {start === "read" && <p className="hint">Une lecture sera consignée sans date. Vous pourrez la préciser dans la fiche.</p>}
        </form>
      )}
    </Sheet>
  );
}
