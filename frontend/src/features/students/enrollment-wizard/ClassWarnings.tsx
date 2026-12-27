import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { ErrorState, ForbiddenState } from "@/components/states";
import type { ClassChoice } from "../modalityDialogSummary";
import { useResource } from "../useStudentRecord";
import type { ClassWarnings as Warnings } from "./types";

// RF-MAT-02: aviso de capacidade da turma escolhida (RN-TUR-02). Só informa: nunca desabilita avançar nem concluir. A faixa etária deixou de ser
// aviso: a turma fora da faixa fica desabilitada na lista e bloqueia (RN-MAT-23, item 659, D8). Sem aluno ainda, a lotação é a da própria turma.
export function ClassWarnings({ studentId, classId, klass }: { studentId?: string; classId: string; klass?: ClassChoice }) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.modalities.";
  const warnings = useResource<Warnings>(studentId && classId ? `/students/${studentId}/enrollment/class-warnings?classId=${classId}` : null);
  const show = (active: number, capacity: number) => <Banner tone="warn">{t(`${k}warnCapacity`, { count: active + 1, capacity })}</Banner>;
  if (!studentId) return klass?.capacity != null && (klass.activeStudents ?? 0) >= klass.capacity ? show(klass.activeStudents ?? 0, klass.capacity) : null;
  if (warnings.status === "idle") return null;
  if (warnings.status === "loading") return <p className="text-sm text-muted-foreground">{t(`${k}warnLoading`)}</p>;
  if (warnings.status === "forbidden") return <ForbiddenState />;
  if (warnings.status !== "ready" || !warnings.data) return <ErrorState onRetry={warnings.reload} />;
  const w = warnings.data;
  return w.overCapacity && w.capacity !== null ? show(w.activeStudents, w.capacity) : null;
}
