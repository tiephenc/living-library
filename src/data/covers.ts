import { bookDimensions } from "../domain/dimensions";
import { setCover } from "./actions";
import { downloadCover, isCopyable, type CoverChoice } from "./catalog";
import { local } from "./db";
import { processCover } from "./images";

/** Copie dans la bibliothèque la couverture d'un livre qui vient d'être ajouté. En cas d'échec, l'image distante reste affichée. */
export async function keepCover(bookId: string, choice: CoverChoice) {
  if (!isCopyable(choice.source)) return;
  try {
    const blob = await downloadCover(choice.url);
    const before = await local().entity("books").get(bookId);
    if (!before || before.deleted) return;
    const d = bookDimensions(before);
    const { cover, color } = await processCover(blob, d.width / d.height);
    // Entre-temps, l'utilisateur a pu choisir une autre image.
    const now = await local().entity("books").get(bookId);
    if (!now || now.deleted || now.coverId || now.remoteCover !== choice.url) return;
    await setCover(bookId, cover, now.spineColor === before.spineColor ? { spineColor: color } : {});
  } catch { /* La copie se refera depuis la fiche. */ }
}
