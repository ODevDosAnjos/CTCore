import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { RowMenu } from "@/components/query/RowMenu";
import { GrantBenefitDialog } from "@/features/benefits/GrantBenefitDialog";
import { formatDate } from "@/lib/format";
import { hrefOf } from "@/routes";
import { useOptionalPermissions } from "@/features/permissions/usePermissions";
import { CancelNextDialog } from "./CancelNextDialog";
import type { PreviewDay, PreviewLine } from "./types";

const LINK = "font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const dayOf = (iso: string) => String(Number(iso.slice(8, 10)));

/** "12/04". */
export const shortDate = (iso: string) => formatDate(iso).slice(0, 5);

/** Link do nome para a ficha do aluno. */
export const StudentLink = ({ id, name }: { id: string; name: string }) => (
  <Link to={hrefOf("studentRecord", { id })} className={LINK}>
    {name}
  </Link>
);

/** Link da linha do dia: filtra a própria lista pelo dia do vencimento (`?dia=N`). A data ao lado distingue o mesmo dia em dois meses. */
export function DayLink({ day }: { day: PreviewDay }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-baseline gap-2">
      <Link to={`?dia=${dayOf(day.dueOn)}`} className={LINK}>
        {t("charges.preview.dayChip", { day: dayOf(day.dueOn) })}
      </Link>
      <span className="text-muted-foreground tabular-nums">{shortDate(day.dueOn)}</span>
    </span>
  );
}

// "Aplicar benefício" e "Cancelar mensalidade" no "⋯": só quem pode ajustar, e só na linha ajustável; depois de cada ação `onChanged` recarrega.
export function LineActions({ line, canAdjust, onChanged }: { line: PreviewLine; canAdjust: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const [action, setAction] = useState<"cancel" | "benefit" | null>(null);
  // RN-ACE-32: "Cancelar mensalidade" só com a liberação; aplicar benefício continua.
  const canCancel = useOptionalPermissions()?.permissions?.CHARGE_CANCEL !== "NONE";
  const close = () => setAction(null);
  if (!canAdjust || !line.adjustable) return null;
  return (
    <>
      <RowMenu
        always
        label={t("charges.preview.actionsFor", { student: line.student })}
        actions={[
          { key: "benefit", label: t("charges.preview.benefit.title"), onSelect: () => setAction("benefit") },
          ...(canCancel ? [{ key: "cancel", label: t("charges.preview.cancel.title"), onSelect: () => setAction("cancel"), danger: true }] : []),
        ]}
      />
      {action === "cancel" && <CancelNextDialog line={line} onClose={close} onDone={onChanged} />}
      {action === "benefit" && (
        <GrantBenefitDialog
          fixed={{ studentId: line.studentId, studentName: line.student, modalityRowId: line.modalityRowId, modalityName: line.modality }}
          onClose={close}
          onDone={onChanged}
        />
      )}
    </>
  );
}
