import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { RowMenu } from "@/components/query/RowMenu";
import { Button } from "@/components/ui/button";
import { BatchCancelDialog } from "@/features/charges/BatchCancelDialog";
import type { ChargeRow } from "@/features/charges/types";
import { InactivateDialog } from "./InactivateDialog";
import { ReactivateDialog } from "./ReactivateDialog";
import type { Enrollment } from "./types";

const k = "students.situation.";

/**
 * RF-INA-02: cartão "Situação do aluno" na aba Matrícula, só com as ações possíveis (RNF-57). {@code overdue} são as cobranças vencidas em aberto, e
 * {@code canCancel} diz se a pessoa pode cancelá-las; o servidor é a barreira das três.
 */
export function SituationCard({ studentId, studentName, data, overdue, canCancel, onDone }: { studentId: string; studentName: string; data: Enrollment; overdue: ChargeRow[]; canCancel: boolean; onDone: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<"inactivate" | "reactivate" | "cancel">();
  const active = data.modalities.filter((m) => m.status === "ACTIVE");
  const changeable = active.filter((m) => m.canEdit);
  const blocked = data.modalities.filter((m) => m.status.startsWith("BLOCKED") && m.canEdit);
  const cancels = canCancel && overdue.length > 0;
  if (changeable.length === 0 && blocked.length === 0 && !cancels) return null;
  const close = () => setOpen(undefined);
  const student = { id: studentId, name: studentName };
  // R7: uma ação visível (Reativar, se houver bloqueada) e as demais no "⋯"; as destrutivas em vermelho.
  const [main, ...rest] = [blocked.length > 0 && ("reactivate" as const), changeable.length > 0 && ("inactivate" as const), cancels && ("cancel" as const)].filter((x) => x !== false);
  return (
    <Card heading="h2" title={t(`${k}title`)}>
      <div className="flex flex-wrap gap-2">
        <Button writes type="button" variant={main === "reactivate" ? "secondary" : "danger"} className="min-h-11" onClick={() => setOpen(main)}>
          {t(`${k}actions.${main}`)}
        </Button>
        <RowMenu always label={t(`${k}more`)} actions={rest.map((key) => ({ key, label: t(`${k}actions.${key}`), danger: true, onSelect: () => setOpen(key) }))} />
      </div>
      {open === "inactivate" && <InactivateDialog student={{ ...student, rows: changeable, keepsActive: active.length > changeable.length }} onClose={close} onDone={onDone} />}
      {open === "reactivate" && <ReactivateDialog student={{ ...student, rows: blocked }} overdue={overdue} onClose={close} onDone={onDone} />}
      {open === "cancel" && <BatchCancelDialog charges={overdue} onClose={close} onDone={() => { close(); onDone(); }} />}
    </Card>
  );
}
