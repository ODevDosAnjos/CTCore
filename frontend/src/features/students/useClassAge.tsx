import { useState } from "react";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { AgeRangeConfirm } from "./AgeRangeConfirm";
import { ageWarnings, isConfirmed, type AgeConfirmation } from "./ageRange";
import type { ClassWarnings } from "./enrollment-wizard/types";
import type { ClassChoice } from "./modalityDialogSummary";
import { useResource } from "./useStudentRecord";

/**
 * RN-MAT-23 nas janelas da ficha (trocar turma e transferir): com a turma principal escolhida, a idade vem do servidor (no fuso da unidade da turma) e a
 * faixa, da lista de turmas. `already` são as turmas em que o aluno já está: entrar de novo nelas não pede confirmação.
 */
export function useClassAge({ studentId, primary, others, classes, already = [] }: { studentId: string; primary: string; others: string[]; classes: ClassChoice[]; already?: string[] }) {
  const age = useResource<ClassWarnings>(primary ? `/students/${studentId}/enrollment/class-warnings?classId=${primary}` : null);
  const [checked, setChecked] = useState<AgeConfirmation[]>([]);
  const ids = [primary, ...others.filter((id) => id !== primary)].filter((id) => id !== "" && !already.includes(id));
  const warnings = age.status === "ready" ? ageWarnings(age.data?.studentAge, classes, ids) : [];
  const confirmations = warnings.filter((w) => isConfirmed(w, checked));
  return {
    /** A gravação espera a idade e as marcas. */
    pending: primary !== "" && (age.status !== "ready" || confirmations.length < warnings.length),
    body: confirmations.length ? { ageConfirmations: confirmations } : {},
    reload: age.reload,
    notice: (
      <>
        {age.status === "loading" && <LoadingState />}
        {age.status === "forbidden" && <ForbiddenState />}
        {(age.status === "error" || age.status === "notFound") && <ErrorState onRetry={age.reload} />}
        <AgeRangeConfirm
          warnings={warnings}
          name={(id) => (warnings.length > 1 || id !== primary ? classes.find((c) => c.id === id)?.name : undefined)}
          value={checked}
          onChange={setChecked}
        />
      </>
    ),
  };
}
