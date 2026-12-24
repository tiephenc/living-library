export const cleanIsbn = (s: string) => s.replace(/[^0-9Xx]/g, "").toUpperCase();

export function isValidIsbn(raw: string): boolean {
  const s = cleanIsbn(raw);
  if (s.length === 13) {
    if (!/^97[89]\d{10}$/.test(s)) return false;
    const sum = [...s].reduce((acc, c, i) => acc + Number(c) * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0;
  }
  if (s.length === 10) {
    if (!/^\d{9}[\dX]$/.test(s)) return false;
    const sum = [...s].reduce((acc, c, i) => acc + (c === "X" ? 10 : Number(c)) * (10 - i), 0);
    return sum % 11 === 0;
  }
  return false;
}

export function toIsbn13(raw: string): string {
  const s = cleanIsbn(raw);
  if (s.length !== 10) return s;
  const base = "978" + s.slice(0, 9);
  const sum = [...base].reduce((acc, c, i) => acc + Number(c) * (i % 2 ? 3 : 1), 0);
  return base + ((10 - (sum % 10)) % 10);
}

/** Trouve un ISBN dans une saisie ou un texte collé : « ISBN 978-2-07-036002-4 », adresse de librairie… */
export function extractIsbn(text: string): string | null {
  if (isValidIsbn(text) && !/[a-wyz]/i.test(text)) return toIsbn13(text);
  for (const [m] of text.matchAll(/(?<!\d)(?:97[89][- ]?(?:\d[- ]?){9}\d|(?:\d[- ]?){9}[\dX])(?!\d)/gi)) if (isValidIsbn(m)) return toIsbn13(m);
  return null;
}
/** Une suite de 10 ou 13 chiffres qui n'est pas un ISBN contient sans doute une faute de frappe. */
export const looksMistyped = (text: string) => /^[\d\s-]+X?$/i.test(text.trim()) && [10, 13].includes(cleanIsbn(text).length) && !isValidIsbn(text);
