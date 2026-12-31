import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RowCard } from "@/components/query/RowCard";
import { RowSelect } from "@/components/query/RowSelect";
import { Avatar, Person } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { RowMenu, type RowAction } from "@/components/query/RowMenu";
import { useBlockOn, useFunctionOn, useOptionalPermissions } from "@/features/permissions/usePermissions";
import { formatCurrency, formatDate } from "@/lib/format";
import { AlertModalityDialog, type AlertAction } from "./AlertModalityDialog";
import { ChargeActionDialogs, type ChargeDialog } from "./ChargeRowMenu";
import { useOpenRenegotiate } from "./RenegotiatePage";
import { SendReminderDialog } from "./SendReminderDialog";
import type { ChargeRow, OverdueCharge } from "./types";

// Referência: mensalidade e parcela mostram o tipo e o mês (MM/AAAA); as demais, a descrição ou o tipo.
export function useOverdueReference() {
  const { t } = useTranslation();
  return (r: OverdueCharge) =>
    r.referenceMonth
      ? t("charges.overdue.reference", { type: t(`charges.types.${r.type}`), month: `${r.referenceMonth.slice(5, 7)}/${r.referenceMonth.slice(0, 4)}` })
      : (r.description ?? t(`charges.types.${r.type}`));
}

function useStudentLine(row: OverdueCharge) {
  const reference = useOverdueReference();
  return row.modality?.name ?? reference(row);
}

// Aluno com a modalidade embaixo (a cobrança avulsa mostra o tipo no lugar dela).
export function Student({ row }: { row: OverdueCharge }) {
  return <Person name={row.student.name} size="sm" secondary={useStudentLine(row)} />;
}

// Sem a coluna Bloqueio (função desligada), quem já está bloqueado leva o selo junto do atraso.
export function LateCell({ row }: { row: OverdueCharge }) {
  const { t } = useTranslation();
  const blockOn = useBlockOn();
  const late = <span className="whitespace-nowrap">{t("charges.overdue.daysLate", { count: row.daysLate })}</span>;
  // Sem o selo, a célula fica como era: nada muda para quem bloqueia.
  if (blockOn || !row.blocked) return late;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {late}
      <Badge tone="danger">{t("charges.overdue.blocked")}</Badge>
    </span>
  );
}

// "dd/mm · e-mail", "hoje · e-mail" ou "dd/mm · e-mail com problema" (envio pulado); traço se nunca houve lembrete.
export function LastReminder({ row }: { row: OverdueCharge }) {
  const { t } = useTranslation();
  const last = row.lastReminder;
  if (!last) return <>{t("format.empty")}</>;
  const today = new Date(last.at).toDateString() === new Date().toDateString();
  const what = last.status === "SKIPPED" && last.reason ? t(`charges.overdue.reason.${last.reason}`) : t(`charges.overdue.channel.${last.channel}`);
  return <span className="whitespace-nowrap">{t("charges.overdue.lastReminder", { when: today ? t("charges.overdue.today") : formatDate(last.at).slice(0, 5), what })}</span>;
}

// Bloqueio: "Bloqueada" (0 dia), "Bloqueia em N dias" até 5 dias (cor e texto juntos, nunca só cor), "em N dias" depois, traço sem prazo.
export function BlockCell({ row }: { row: OverdueCharge }) {
  const { t } = useTranslation();
  const days = row.daysToBlock;
  if (row.blocked) return <Badge tone="danger">{t("charges.overdue.blocked")}</Badge>;
  if (days === null) return <>{t("format.empty")}</>;
  if (days === 0) return <Badge tone="danger">{t("charges.overdue.blocked")}</Badge>;
  if (days <= 5) return <Badge tone="danger">{t("charges.overdue.blocksIn", { count: days })}</Badge>;
  return <span className="whitespace-nowrap">{t("charges.overdue.in", { count: days })}</span>;
}

// A cobrança em atraso como linha da lista, para a janela de Registrar.
const asRow = (r: OverdueCharge): ChargeRow => ({
  id: r.id, student: r.student, unit: r.unit, type: r.type, modality: r.modality, referenceMonth: r.referenceMonth, description: r.description, amountCents: r.amountCents,
  dueOn: r.dueOn, status: "OVERDUE", payment: null, daysLate: r.daysLate,
});

// Ações da linha (R7): "Renegociar" na cobrança já bloqueada, "Registrar" nas demais. Na lista do alerta (RN-INA-12, `alert`) entram também o lembrete,
// Bloquear e Encerrar. Ao concluir a lista recarrega.
export function RowActions({ row, alert, onDone }: { row: OverdueCharge; alert?: boolean; onDone: () => void }) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<ChargeDialog>();
  const [modalityAction, setModalityAction] = useState<AlertAction>();
  const [reminding, setReminding] = useState(false);
  const reference = useOverdueReference();
  const openRenegotiate = useOpenRenegotiate();
  const manages = useOptionalPermissions()?.permissions?.STUDENT_MANAGE !== "NONE";
  const pauseOn = useFunctionOn("pause");
  const blocked = row.blocked || row.daysToBlock === 0;
  const key = blocked ? "renegotiate" : "register";
  const actions: RowAction[] = [
    { key, label: t(`charges.overdue.actions.${key}`), onSelect: () => (blocked ? openRenegotiate(row.id) : setDialog("pay")) },
  ];
  if (alert) {
    actions.push({ key: "remind", label: t("charges.overdue.actions.remind"), onSelect: () => setReminding(true) });
    if (manages && row.modalityRowId && !row.blocked) {
      // RN-INA-13: pausar só com a função ligada.
      if (pauseOn) actions.push({ key: "pause", label: t("charges.overdue.actions.pause"), onSelect: () => setModalityAction("pause") });
      actions.push({ key: "block", label: t("charges.overdue.actions.block"), danger: true, onSelect: () => setModalityAction("block") });
      actions.push({ key: "end", label: t("charges.overdue.actions.end"), danger: true, onSelect: () => setModalityAction("end") });
    }
  }
  return (
    <>
      <RowMenu label={t("charges.overdue.actions.menuFor", { student: row.student.name })} actions={actions} />
      {/* Os eventos da janela sobem pela árvore do React até a linha: este invólucro os segura. */}
      <div hidden onClick={(e) => e.stopPropagation()}>
        <ChargeActionDialogs row={asRow(row)} dialog={dialog} onClose={() => setDialog(undefined)} onDone={onDone} />
        {reminding && <SendReminderDialog targets={[{ id: row.id, label: `${row.student.name} · ${reference(row)}` }]} onClose={() => setReminding(false)} onDone={onDone} />}
        {modalityAction && <AlertModalityDialog row={row} action={modalityAction} onClose={() => setModalityAction(undefined)} onDone={onDone} />}
      </div>
    </>
  );
}

// Cartão do celular: mesma informação e mesmas ações da tabela, em pilha.
export function OverdueCard({ row, checked, alert, onToggle, onDone }: { row: OverdueCharge; checked: boolean; alert?: boolean; onToggle: (row: OverdueCharge) => void; onDone: () => void }) {
  const { t } = useTranslation();
  const blockOn = useBlockOn();
  const line = useStudentLine(row);
  return (
    <RowCard
      lead={
        <>
          <RowSelect label={t("charges.overdue.selectOne", { student: row.student.name })} checked={checked} onToggle={() => onToggle(row)} />
          <Avatar name={row.student.name} decorative />
        </>
      }
      title={row.student.name}
      meta={
        <>
          <span>{line}</span>
          <span className="flex flex-wrap items-center gap-x-2">
            <LateCell row={row} />
            <span className="tabular-nums">{formatCurrency(row.amountCents)}</span>
          </span>
          <span>
            {t("charges.overdue.columns.lastReminder")}: <LastReminder row={row} />
          </span>
          {blockOn && (
            <span>
              {t("charges.overdue.columns.block")}: <BlockCell row={row} />
            </span>
          )}
          <span className="mt-2 flex flex-wrap gap-2">
            <RowActions row={row} alert={alert} onDone={onDone} />
          </span>
        </>
      }
    />
  );
}
