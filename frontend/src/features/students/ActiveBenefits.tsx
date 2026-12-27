import { useTranslation } from "react-i18next";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { untilMonth, valueText } from "@/features/benefits/benefitFormat";
import { reasonLabel } from "@/features/reasons/reasonLabel";
import type { useStudentBenefits } from "./useStudentRecord";

// RF-ALU-03 (issue 901): os benefícios ativos do aluno, no cartão Financeiro do Resumo e na aba Financeiro.
export function ActiveBenefits({ benefits }: { benefits: ReturnType<typeof useStudentBenefits> }) {
  const { t } = useTranslation();
  const { status, data, reload } = benefits;
  if (status === "loading" || status === "idle") return <LoadingState />;
  if (status === "forbidden") return <ForbiddenState />;
  if (status !== "ready" || !data) return <ErrorState onRetry={reload} />;
  if (data.items.length === 0) return <p className="text-muted-foreground">{t("students.record.benefits.empty")}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {data.items.map((b) => (
        <li key={b.id} className="break-words">
          <p>
            <span className="font-medium">
              {t(`benefits.types.${b.type}`)} {valueText(b)}
            </span>{" "}
            · {b.modality.name}
          </p>
          <p className="text-sm text-muted-foreground">
            {[
              reasonLabel(t, b.reason, b.reasonText),
              b.validUntil ? t("benefits.until", { month: untilMonth(b.validUntil) }) : t("benefits.noDeadline"),
              b.grantedBy && t("students.record.benefits.grantedBy", { name: b.grantedBy }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </li>
      ))}
    </ul>
  );
}
