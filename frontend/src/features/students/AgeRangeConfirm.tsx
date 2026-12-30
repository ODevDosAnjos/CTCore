import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Checkbox } from "@/components/ui/checkbox";
import { ageText, isConfirmed, toggleAge, type AgeConfirmation } from "./ageRange";

// RN-MAT-23: turma fora da faixa etária só avisa; a gestão marca a confirmação, uma por turma.
export function AgeRangeConfirm({
  warnings,
  name,
  value,
  onChange,
}: {
  warnings: AgeConfirmation[];
  /** Nome da turma antes do texto (outro horário, ou mais de uma turma fora da faixa). */
  name?: (classId: string) => string | undefined;
  value?: AgeConfirmation[];
  onChange: (next: AgeConfirmation[]) => void;
}) {
  const { t } = useTranslation();
  if (warnings.length === 0) return null;
  return (
    <Banner tone="warn">
      {warnings.map((w) => (
        <div key={w.classId}>
          <p>{ageText(t, w, name?.(w.classId))}</p>
          <Checkbox label={t("students.ageRange.accept")} checked={isConfirmed(w, value)} onChange={(e) => onChange(toggleAge(value, w, e.target.checked))} />
        </div>
      ))}
    </Banner>
  );
}
