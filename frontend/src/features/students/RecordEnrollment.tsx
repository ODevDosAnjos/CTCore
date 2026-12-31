import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DataTable, type Column } from "@/components/query/DataTable";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu } from "@/components/query/RowMenu";
import { useBelowSm } from "@/components/query/useBelowSm";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { GrantBenefitDialog } from "@/features/benefits/GrantBenefitDialog";
import { formatCurrency } from "@/lib/format";
import { ChangeClassDialog } from "./ChangeClassDialog";
import { ChangeDueDayDialog } from "./ChangeDueDayDialog";
import { ChangePlanDialog } from "./ChangePlanDialog";
import { EndModalityDialog } from "./EndModalityDialog";
import { isOpen, ModalitySituation } from "./modalitySituation";
import { NewEnrollmentLink } from "./NewEnrollmentLink";
import { SituationCard } from "./SituationCard";
import type { ChargeRow } from "@/features/charges/types";
import type { useEnrollment } from "./useStudentRecord";
import type { Enrollment, EnrollmentModality } from "./types";

export const MAX_ACTIVE = 10;
type Action = { kind: "class" | "plan" | "end" | "benefit"; row: EnrollmentModality };

// Turma principal e, embaixo, os outros horários; plano e, embaixo, o próximo.
function Classes({ row }: { row: EnrollmentModality }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="block break-words">{row.primaryClass.name}</span>
      {row.otherClasses.length > 0 && (
        <span className="block break-words text-muted-foreground">
          {t("students.record.enrollment.otherClasses")}: {row.otherClasses.map((c) => c.name).join(", ")}
        </span>
      )}
    </>
  );
}

function Plan({ row }: { row: EnrollmentModality }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="block break-words">{row.plan.name}</span>
      {row.nextPlan && <span className="block text-muted-foreground">{t("students.record.enrollment.nextPlan", { plan: row.nextPlan.name })}</span>}
    </>
  );
}

function Situation({ row }: { row: EnrollmentModality }) {
  const { t } = useTranslation();
  const k = "students.record.enrollment.";
  const open = isOpen(row);
  return (
    <span className="flex flex-col items-start gap-1">
      <ModalitySituation row={row} />
      {row.status === "PAUSED" && row.pause && (
        <span className="text-sm text-muted-foreground">{row.pause.mode === "REDUCED" ? t(`${k}pauseReduced`, { value: formatCurrency(row.pause.amountCents ?? 0) }) : t(`${k}pauseNoCharge`)}</span>
      )}
      {open && row.closureRequestedAt && <StatusBadge status="PENDING" label={t(`${k}closureRequested`)} />}
      {open && !row.canEdit && <span className="text-sm text-muted-foreground">{t(`${k}readOnly`)}</span>}
    </span>
  );
}

// Ações da modalidade no "⋯" (issue 901); encerrada ou só de leitura não tem menu, e a bloqueada só encerra (RN-INA-04).
function Actions({ row, onAction, canGrant }: { row: EnrollmentModality; onAction: (a: Action) => void; canGrant: boolean }) {
  const { t } = useTranslation();
  if (!isOpen(row) || !row.canEdit) return null;
  const all: Action["kind"][] = canGrant ? ["class", "plan", "benefit", "end"] : ["class", "plan", "end"];
  const kinds: Action["kind"][] = row.status === "ACTIVE" ? all : ["end"];
  return (
    <RowMenu
      always
      label={t("record.actionsOf", { name: row.modality.name })}
      actions={kinds.map((kind) => ({ key: kind, label: t(`students.record.enrollment.actions.${kind}`), danger: kind === "end", onSelect: () => onAction({ kind, row }) }))}
    />
  );
}

// RF-ALU-03 (R23): matrícula e modalidades do aluno, com as trocas por modalidade (só nas que a pessoa pode alterar). O servidor decide `canEdit`; a barreira é dele.
export function RecordEnrollment({ studentId, studentName, enrollment, canGrant = false, overdue = [], canCancel = false, onChanged }: { studentId: string; studentName: string; enrollment: ReturnType<typeof useEnrollment>; canGrant?: boolean; overdue?: ChargeRow[]; canCancel?: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const narrow = useBelowSm();
  const [action, setAction] = useState<Action>();
  const [changingDay, setChangingDay] = useState(false);
  const { status, data, reload } = enrollment;
  if (status === "loading" || status === "idle") return <LoadingState />;
  if (status === "forbidden") return <ForbiddenState />;
  if (status === "error" || status === "notFound" || !data) return <ErrorState onRetry={reload} />;
  if (data.modalities.length === 0) return <EmptyState title={t("students.record.enrollment.emptyTitle")} text={t("students.record.enrollment.emptyText")} action={<NewEnrollmentLink studentId={studentId} />} />;
  const openCount = data.modalities.filter(isOpen).length;
  // D6: "Adicionar modalidade" some para quem só lê; ex-aluno sempre pode recomeçar pelo assistente.
  const canAdd = data.status === "FORMER" || data.modalities.some((m) => isOpen(m) && m.canEdit);
  const done = () => {
    if (action && action.kind !== "benefit") toast.success(t(`students.record.enrollment.toast.${action.kind}`));
    reload();
    onChanged();
  };
  const props = {
    studentId,
    onClose: () => setAction(undefined),
    onDone: done,
  };
  const k = "students.record.";
  const actions = (row: EnrollmentModality) => <Actions row={row} onAction={setAction} canGrant={canGrant} />;
  // RN-MAT-03: um dia só por aluno; o mesmo em todas as modalidades, por isso fica no alto, uma vez.
  const open = data.modalities.find(isOpen);
  const canChangeDay = data.modalities.some((m) => isOpen(m) && m.canEdit);
  const columns: Column<EnrollmentModality>[] = [
    { key: "modality", label: t(`${k}summary.modalityCol`), render: (m) => <span className="font-medium">{m.modality.name}</span> },
    { key: "class", label: t(`${k}summary.classCol`), render: (m) => <Classes row={m} /> },
    { key: "plan", label: t(`${k}enrollment.planLabel`), render: (m) => <Plan row={m} /> },
    { key: "status", label: t(`${k}summary.statusCol`), render: (m) => <Situation row={m} /> },
    { key: "actions", label: t("query.rowActions"), hideLabel: true, align: "end", render: actions },
  ];
  return (
    <>
      <div className="flex flex-col gap-4">
        {(open || canAdd) && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {open && (
              <div className="mr-auto flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{t(`${k}enrollment.dueEveryDay`, { day: open.dueDay })}</span>
                {canChangeDay && (
                  <Button type="button" variant="outline" className="min-h-11" aria-label={t(`${k}enrollment.changeDay.openLabel`)} onClick={() => setChangingDay(true)}>
                    {t(`${k}enrollment.changeDay.open`)}
                  </Button>
                )}
              </div>
            )}
            {canAdd && <NewEnrollmentLink studentId={studentId} label={t("students.record.enrollment.add")} disabled={openCount >= MAX_ACTIVE} />}
          </div>
        )}
        {narrow ? (
          <ul className="flex flex-col gap-2">
            {data.modalities.map((m) => (
              <li key={m.id} className="rounded-card border bg-card p-3">
                <RowCard
                  title={m.modality.name}
                  meta={
                    <>
                      <span>
                        <Classes row={m} />
                      </span>
                      <span>
                        <Plan row={m} />
                      </span>
                    </>
                  }
                  badge={<Situation row={m} />}
                  action={actions(m)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <DataTable columns={columns} rows={data.modalities} rowKey={(m) => m.id} order="" onOrder={() => {}} />
        )}
        <SituationCard studentId={studentId} studentName={studentName} data={data} overdue={overdue} canCancel={canCancel} onDone={() => { reload(); onChanged(); }} />
      </div>
      {changingDay && open && (
        <ChangeDueDayDialog
          studentId={studentId}
          current={open.dueDay}
          onClose={() => setChangingDay(false)}
          onDone={() => {
            toast.success(t(`${k}enrollment.toast.dueDay`));
            reload();
            onChanged();
          }}
        />
      )}
      {action?.kind === "class" && <ChangeClassDialog {...props} row={action.row} />}
      {action?.kind === "plan" && <ChangePlanDialog {...props} row={action.row} />}
      {action?.kind === "benefit" && (
        <GrantBenefitDialog
          fixed={{ studentId, studentName, modalityRowId: action.row.id, modalityName: action.row.modality.name }}
          onClose={props.onClose}
          onDone={done}
        />
      )}
      {action?.kind === "end" && <EndModalityDialog {...props} studentName={studentName} row={action.row} others={data.modalities.filter((m) => isOpen(m) && m.id !== action.row.id).map((m) => m.modality.name)} />}
    </>
  );
}

// "Adicionar modalidade" (D6): há vaga (até 10 em aberto) e a pessoa pode, ou ainda não há modalidade, ou o aluno é ex-aluno e recomeça pelo assistente.
export function canAddModality(data: Enrollment): boolean {
  const open = data.modalities.filter(isOpen);
  return open.length < MAX_ACTIVE && (data.modalities.length === 0 || data.status === "FORMER" || open.some((m) => m.canEdit));
}
