import { useTranslation } from "react-i18next";

// D4 (item 467): graduações do aluno ainda não estão no contrato; a aba mostra só o texto do canvas.
export function RecordGraduations() {
  const { t } = useTranslation();
  return (
    <p className="text-sm text-muted-foreground">{t("students.record.graduations.text")}</p>
  );
}
