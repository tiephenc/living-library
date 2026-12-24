"use client";

import { useState } from "react";
import { authorsLabel, normalize } from "@/lib/domain/text";
import { useApp } from "../context";
import { BookCover, Sheet } from "../ui";

export default function BookPicker({ title, selected = [], onPick, onClose }: { title: string; selected?: string[]; onPick: (id: string) => void; onClose: () => void }) {
  const { books } = useApp();
  const [q, setQ] = useState("");
  const found = books.filter((b) => normalize(`${b.title} ${b.authors.join(" ")}`).includes(normalize(q))).slice(0, 60);
  return (
    <Sheet title={title} onClose={onClose}>
      <input className="input" type="search" aria-label="Chercher un livre" placeholder="Titre ou auteur" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="mt-3 flex min-h-64 flex-col gap-1">
        {found.map((b) => (
          <li key={b.id}>
            <button type="button" className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-cream/10" aria-pressed={selected.includes(b.id)} onClick={() => onPick(b.id)}>
              <BookCover book={b} className="w-10 flex-none" />
              <span className="min-w-0 flex-1">
                <span className="serif block truncate">{b.title}</span>
                <span className="block truncate text-xs text-cream/55">{authorsLabel(b.authors)}</span>
              </span>
              {selected.includes(b.id) && <span className="text-brass">✓</span>}
            </button>
          </li>
        ))}
        {!found.length && <li className="py-6 text-center text-sm text-cream/55">Aucun livre trouvé.</li>}
      </ul>
    </Sheet>
  );
}
