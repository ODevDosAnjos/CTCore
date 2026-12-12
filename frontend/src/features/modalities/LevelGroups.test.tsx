import { groupLevels } from "./LevelGroups";

const RANGES = [
  { id: "adulto", name: "Adulto", minAge: 18, maxAge: null },
  { id: "infantil", name: "Infantil", minAge: 4, maxAge: 12 },
  { id: "juvenil", name: "Juvenil", minAge: 13, maxAge: 17 },
];
const lv = (minAge: number | null, maxAge: number | null) => ({ minAge, maxAge });
const shape = (levels: ReturnType<typeof lv>[], ranges = RANGES) =>
  groupLevels(levels, ranges).map((g) => [g.range?.name ?? null, g.indices]);

describe("groupLevels (issue 633 D4, CA10)", () => {
  it("põe cada nível na faixa com que mais se sobrepõe; empate vai para a de menor idade; sem idades no fim; grupo vazio some", () => {
    // Cinza 4–15, Laranja 10–15 (empate Infantil x Juvenil), Verde 13–15, Azul 16+, sem idades.
    expect(shape([lv(4, 15), lv(10, 15), lv(13, 15), lv(16, null), lv(null, null)])).toEqual([
      ["Infantil", [0, 1]],
      ["Juvenil", [2]],
      ["Adulto", [3]],
      [null, [4]],
    ]);
  });

  it("sem sobreposição ou sem faixas da organização, vai para 'Sem Faixa Etária'; só idade máxima conta de 0", () => {
    expect(shape([lv(0, 2), lv(null, 10)])).toEqual([
      ["Infantil", [1]],
      [null, [0]],
    ]);
    expect(shape([lv(4, 15), lv(16, null)], [])).toEqual([[null, [0, 1]]]);
  });
});
