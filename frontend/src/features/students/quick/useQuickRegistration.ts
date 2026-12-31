import { useMemo } from "react";
import { api } from "@/lib/api";
import type { ConfirmedCharges } from "../enrollment-wizard/types";
import type { QuickRegistrationCheck, QuickRegistrationCreated, QuickRegistrationRow } from "../types";

// RF-MAT-06: conferência (sem gravar) e gravação do lote da grade, na unidade da academia.
export function useQuickRegistration(unitId: string) {
  return useMemo(() => {
    const post = <T>(rows: QuickRegistrationRow[], dryRun: boolean, confirmedCharges?: ConfirmedCharges) =>
      api<T>("/students/quick-registration", { method: "POST", body: { unitId, dryRun, rows, confirmedCharges } });
    return {
      check: (rows: QuickRegistrationRow[]) => post<QuickRegistrationCheck>(rows, true),
      // RN-MAT-26: a gravação leva a quantidade e o total que a tela mostrou.
      save: (rows: QuickRegistrationRow[], confirmed: ConfirmedCharges) => post<QuickRegistrationCreated>(rows, false, confirmed),
    };
  }, [unitId]);
}
