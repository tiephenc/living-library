import { describe, expect, it } from "vitest";
import { appendLog, equal, mergeOrder, mergePatch } from "../../src/data/merge";

describe("fusion à trois voies", () => {
  it("applique sans conflit deux champs différents du même livre", () => {
    const r = mergePatch({ title: "B", rating: 4 }, { rating: 5 }, { rating: 4 });
    expect(r).toEqual({ write: { rating: 5 }, conflicts: [] });
  });
  it("signale un même champ modifié des deux côtés, sans rien écrire", () => {
    const r = mergePatch({ text: "ailleurs" }, { text: "ici" }, { text: "départ" });
    expect(r.write).toEqual({});
    expect(r.conflicts).toEqual([{ field: "text", mine: "ici", theirs: "ailleurs" }]);
  });
  it("ne voit pas de conflit quand les deux ont écrit la même chose", () => {
    expect(mergePatch({ text: "x" }, { text: "x" }, { text: "départ" })).toEqual({ write: {}, conflicts: [] });
  });
  it("cumule ajouts et retraits de tags", () => {
    const r = mergePatch({ tags: ["a", "b", "c"] }, { tags: ["b", "d"] }, { tags: ["a", "b"] });
    expect(r.write.tags).toEqual(["b", "c", "d"]);
    expect(r.conflicts).toEqual([]);
  });
  it("combine un ajout et un réordonnancement de liste", () => {
    expect(mergeOrder(["a", "b", "c"], ["c", "a", "b"], ["a", "b", "c", "d"])).toEqual(["c", "a", "b", "d"]);
    expect(mergeOrder(["a", "b", "c"], ["a", "c"], ["c", "b", "a"])).toEqual(["c", "a"]);
  });
  it("refuse de choisir entre deux ordres différents", () => {
    expect(mergeOrder(["a", "b", "c"], ["c", "a", "b"], ["b", "a", "c"])).toBeNull();
    expect(mergePatch({ bookIds: ["b", "a", "c"] }, { bookIds: ["c", "a", "b"] }, { bookIds: ["a", "b", "c"] }).conflicts).toHaveLength(1);
  });
  it("traite la taille d’une couverture avec la couverture", () => {
    const r = mergePatch({ coverId: "x", coverBytes: 9 }, { coverId: "y", coverBytes: 8 }, { coverId: null, coverBytes: 0 });
    expect(r.conflicts.map((c) => c.field)).toEqual(["coverId"]);
    expect(r.write).toEqual({});
  });
  it("compare en profondeur, null et absent étant équivalents", () => {
    expect(equal({ a: [1, { b: 2 }], c: null }, { a: [1, { b: 2 }] })).toBe(true);
    expect(equal([1, 2], [2, 1])).toBe(false);
  });
});

describe("historique", () => {
  it("garde l’ancienne valeur et regroupe une même séance d’écriture", () => {
    const first = appendLog("notes", { text: "un" }, { text: "un deux" }, "A", 1000)!;
    expect(first).toEqual([{ at: 1000, by: "A", prev: { text: "un" } }]);
    expect(appendLog("notes", { text: "un deux", log: first }, { text: "un deux trois" }, "A", 2000)).toBeUndefined();
    expect(appendLog("notes", { text: "un deux", log: first }, { text: "x" }, "B", 2000)).toHaveLength(2);
  });
  it("se limite aux douze dernières étapes", () => {
    let log = appendLog("notes", { text: "0" }, { text: "1" }, "A0", 0)!;
    for (let i = 1; i < 30; i++) log = appendLog("notes", { text: String(i), log }, { text: "n" }, `A${i}`, i)!;
    expect(log).toHaveLength(12);
  });
});
