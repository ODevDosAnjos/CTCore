import { useMemo } from "react";
import { api } from "@/lib/api";
import type { QuickRegistrationCheck, QuickRegistrationCreated, QuickRegistrationRow } from "../types";

// RF-MAT-06: conferência (sem gravar) e gravação do lote da grade, na unidade escolhida no topo.
export function useQuickRegistration(unitId: string) {
  return useMemo(() => {
    const post = <T>(rows: QuickRegistrationRow[], dryRun: boolean) =>
      api<T>("/students/quick-registration", { method: "POST", body: { unitId, dryRun, rows } });
    return {
      check: (rows: QuickRegistrationRow[]) => post<QuickRegistrationCheck>(rows, true),
      save: (rows: QuickRegistrationRow[]) => post<QuickRegistrationCreated>(rows, false),
    };
  }, [unitId]);
}
