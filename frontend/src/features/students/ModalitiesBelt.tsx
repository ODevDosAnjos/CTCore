import { useTranslation } from "react-i18next";
import { StatusBadge } from "@/components/ui/badge";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { ModalityDot } from "@/components/ui/modality-dot";
import type { StudentRowModality } from "./types";

const VISIBLE = 2;

// RF-ALU-01 (issue 899): uma linha por modalidade ativa, com ponto de cor, nome e faixa; a partir da terceira, "+N modalidade(s)".
export function ModalitiesBelt({ modalities }: { modalities: StudentRowModality[] }) {
  const { t } = useTranslation();
  if (modalities.length === 0) return <>{t("format.empty")}</>;
  const more = modalities.length - VISIBLE;
  return (
    <ul className="flex flex-col gap-1">
      {modalities.slice(0, VISIBLE).map((m) => (
        <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <ModalityDot name={m.modality.name} className="font-medium" />
          {m.blocked && <StatusBadge status="BLOCKED" label={t("students.record.enrollment.blocked")} />}
          {m.paused && <StatusBadge status="PAUSED" label={t("students.record.enrollment.paused")} />}
          {m.level ? (
            <GraduationBelt
              name={m.level.name}
              color={m.level.color}
              secondaryColor={m.level.secondaryColor}
              degree={m.level.degree}
              label={m.level.degree > 0 ? t("students.beltText", { name: m.level.name, count: m.level.degree }) : m.level.name}
            />
          ) : (
            <span className="text-xs text-muted-foreground">{t("students.noGraduation")}</span>
          )}
        </li>
      ))}
      {more > 0 && <li className="text-xs text-muted-foreground">{t("students.modalitiesMore", { count: more })}</li>}
    </ul>
  );
}
