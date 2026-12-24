import { describe, expect, it } from "vitest";
import { commonClasses, commonModalities, commonUnits } from "./studentBatch";
import type { StudentRow } from "./types";

const row = (blocked: boolean) =>
  ({
    modalities: [{ id: "m1", unit: { id: "u1", name: "Centro" }, modality: { id: "d1", name: "Judô" }, primaryClass: { id: "t1", name: "Noite" }, blocked, level: null }],
  }) as unknown as StudentRow;

describe("studentBatch", () => {
  it("modalidade bloqueada não entra em turma, modalidade nem unidade comum (RN-INA-04)", () => {
    for (const common of [commonClasses, commonModalities, commonUnits]) {
      expect(common([row(false), row(false)])).toHaveLength(1);
      expect(common([row(false), row(true)])).toEqual([]);
    }
  });
});
