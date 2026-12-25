import { describe, expect, it } from "vitest";
import { describes, isEnglish, shorten } from "../../src/data/about";
import { likedAlbums } from "../../src/data/discover";
import { buildTaste, examples, reasons, type Candidate } from "../../src/domain/taste";
import { fromListens, isRelease, ownedAlbums } from "../../music/src/data/discover";
import type { Album } from "../../src/domain/music";

const row = (name: string, type = "Album") => ({ release_group_mbid: "g1", artist: { artists: [{ name: "Air" }] }, release_group: { name, type, date: "1998-01-16" }, tag: { release_group: [{ tag: "owned", count: 9 }, { tag: "downtempo", count: 4, genre_mbid: "x" }] } });

describe("albums proposés", () => {
  it("garde les albums studio et les vrais genres", () => {
    expect(fromListens(row("Moon Safari"))).toMatchObject({ mbid: "g1", artists: ["Air"], year: 1998, genres: ["Downtempo"], cover: "https://coverartarchive.org/release-group/g1/front-500" });
    for (const t of ["Live in Paris", "Greatest Hits", "Moon Safari (25th Anniversary)"]) expect(fromListens(row(t))).toBeNull();
    expect(fromListens(row("Sexy Boy", "Single"))).toBeNull();
    expect(fromListens(row("Alive"))).not.toBeNull();
  });
  it("ne prend pour nouveauté que ce qui est paru, et depuis peu", () => {
    const at = (d: string, extra = {}) => isRelease({ "first-release-date": d, ...extra }, "2026-12-25");
    expect([at("2026-12-25"), at("2026-10-02"), at("2026-12-26"), at("2026-03-01"), at("2026"), at("2026-12-01", { "secondary-types": ["Live"] })]).toEqual([true, true, false, false, false, false]);
  });
  it("reconnaît un album déjà là sous une autre édition, et compte un disque rangé comme un goût", () => {
    const a = { id: "a", title: "Moon Safari", artists: ["Air"], mbid: null, genres: [], status: "none", createdAt: 1 } as unknown as Album;
    const idea = { key: "g1", title: "Moon Safari (Deluxe Edition)", people: ["Air"] } as Candidate<never>;
    expect(ownedAlbums([a])(idea)).toBe(true);
    expect(ownedAlbums([])(idea)).toBe(false);
    expect(buildTaste(likedAlbums([a]), ["album"]).loved).toHaveLength(1);
  });
});

describe("présentation d’une idée", () => {
  const w = { subject: "book" as const, titles: ["Dune"], clues: ["Herbert"] };
  it("prend l’article de l’œuvre, pas celui de son adaptation ni d’un homonyme", () => {
    expect(describes({ title: "Dune (roman)", extract: "Dune est un roman de science-fiction de l'écrivain Frank Herbert, publié en 1965." }, w)).toBe(true);
    expect(describes({ title: "Dune (film, 2021)", extract: "Dune est un film américain adapté du roman de Frank Herbert." }, w)).toBe(false);
    expect(describes({ title: "Dune (film, 2021)", extract: "Dune est un film américain sorti en 2021." }, { subject: "film", titles: ["Dune"], clues: ["2021"] })).toBe(true);
    expect(describes({ title: "Dune", extract: "Une dune est un relief de sable." }, w)).toBe(false);
    expect(describes({ title: "OK Computer", extract: "OK Computer is the third studio album by the English rock band Radiohead." }, { subject: "album", titles: ["OK Computer"], clues: ["Radiohead"] })).toBe(true);
  });
  it("coupe à la fin d’une phrase et reconnaît l’anglais", () => {
    expect(shorten("Une phrase assez longue pour compter. Une autre qui dépasse la limite fixée.", 60)).toBe("Une phrase assez longue pour compter.");
    expect(isEnglish("The story of a man and his dog")).toBe(true);
    expect(isEnglish("L'histoire d'un homme et de la mer, dans le nord")).toBe(false);
  });
  it("explique une idée par vos propres œuvres", () => {
    const t = buildTaste([{ medium: "book", id: "1", title: "Fondation", people: ["Isaac Asimov"], genres: ["Science-fiction"], rating: 5, favorite: true, state: "done", at: Date.now() }], ["book"]);
    expect(examples(t, "sf")).toBe("« Fondation »");
    expect(examples(t, "crime")).toBe("");
    const c = { key: "k", item: null, title: "Ubik", people: ["Philip K. Dick"], genres: ["Science-fiction"], image: null, year: 1969, score: null, votes: 0, fresh: false, whys: [{ text: "Conseillé", weight: 0.3, from: "x" }] };
    expect(reasons(c, t)).toEqual(["Conseillé", "Vous aimez la science‑fiction : « Fondation »"]);
  });
});
