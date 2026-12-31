import { describe, expect, it } from "vitest";
import { chargeUnits, commonClasses, commonModalities, commonUnits, hasActive } from "./studentBatch";
import type { StudentRow } from "./types";

const row = (blocked: boolean) =>
  ({
    modalities: [{ id: "m1", unit: { id: "u1", name: "Centro" }, modality: { id: "d1", name: "Judô" }, primaryClass: { id: "t1", name: "Noite" }, blocked, level: null }],
  }) as unknown as StudentRow;

describe("studentBatch", () => {
  it("há o que bloquear quando algum marcado tem modalidade não bloqueada (issue 110)", () => {
    expect(hasActive([row(true), row(false)])).toBe(true);
    expect(hasActive([row(true)])).toBe(false);
  });

  it("modalidade bloqueada não entra em turma, modalidade nem unidade comum (RN-INA-04)", () => {
    for (const common of [commonClasses, commonModalities, commonUnits]) {
      expect(common([row(false), row(false)])).toHaveLength(1);
      expect(common([row(false), row(true)])).toEqual([]);
    }
  });

  it("a pausada não conta para bloquear nem para turma comum, mas conta para cobrar (RN-INA-13)", () => {
    const paused = { modalities: [{ ...row(false).modalities[0], paused: true }] } as unknown as StudentRow;
    expect(hasActive([paused])).toBe(false);
    expect(commonClasses([row(false), paused])).toEqual([]);
    expect(chargeUnits([row(false), paused])).toEqual([{ id: "u1", name: "Centro" }]);
  });

  it("para cobrar, a unidade comum conta também a modalidade bloqueada (issue 1279)", () => {
    expect(chargeUnits([row(false), row(true)])).toEqual([{ id: "u1", name: "Centro" }]);
    expect(chargeUnits([row(false), { modalities: [] } as unknown as StudentRow])).toEqual([]);
    expect(chargeUnits([])).toEqual([]);
  });
});
