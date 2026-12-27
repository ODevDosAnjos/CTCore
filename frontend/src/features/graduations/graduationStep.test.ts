import { nextOf, stepKind } from "./graduationStep";

const levels = [
  { id: "w", position: 0, maxDegree: 4 },
  { id: "b", position: 1, maxDegree: 4 },
  { id: "p", position: 2, maxDegree: 2 },
];

describe("nextOf (RN-GRA-06 no lote)", () => {
  it("mais um grau sobe no mesmo nível e é recusado no grau máximo", () => {
    expect(nextOf(levels, { levelId: "b", degree: 2 }, "NEXT_DEGREE")).toEqual({ levelId: "b", degree: 3 });
    expect(nextOf(levels, { levelId: "p", degree: 2 }, "NEXT_DEGREE")).toBeNull();
  });

  it("próximo nível vale para qualquer grau, leva ao seguinte com grau 0 e é recusado no último", () => {
    expect(nextOf(levels, { levelId: "w", degree: 1 }, "NEXT_LEVEL")).toEqual({ levelId: "b", degree: 0 });
    expect(nextOf(levels, { levelId: "b", degree: 4 }, "NEXT_LEVEL")).toEqual({ levelId: "p", degree: 0 });
    expect(nextOf(levels, { levelId: "p", degree: 0 }, "NEXT_LEVEL")).toBeNull();
    expect(nextOf(levels, { levelId: "x", degree: 0 }, "NEXT_LEVEL")).toBeNull();
  });

  it("o que o lote faz fora do grau máximo é pular etapa no registro individual", () => {
    expect(stepKind(levels, { levelId: "w", degree: 1 }, "b", 0)).toBe("skip");
  });
});
