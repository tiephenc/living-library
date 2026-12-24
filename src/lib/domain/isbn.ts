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
