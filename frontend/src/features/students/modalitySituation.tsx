import { useTranslation } from "react-i18next";
import { StatusBadge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type { EnrollmentModality } from "./types";

// RF-INA-01: "matrícula em aberto" inclui a modalidade bloqueada; só a Ativa aceita trocas.
export const isOpen = (m: EnrollmentModality) => m.status !== "ENDED";

// Situação da modalidade; pausada diz quando volta (RF-INA-01) e, com atraso que conta para o bloqueio, "Bloqueia em [data]". `name` prefixa os selos do cabeçalho.
export function ModalitySituation({ row, name }: { row: EnrollmentModality; name?: string }) {
  const { t } = useTranslation();
  const k = "students.record.enrollment.";
  const status = row.status === "ACTIVE" || row.status === "ENDED" || row.status === "PAUSED" ? row.status : "BLOCKED";
  const label = (text: string) => (name ? t(`${k}named`, { name, text }) : text);
  const situation = row.status === "PAUSED" && row.returnsOn ? t(`${k}pausedUntil`, { date: formatDate(row.returnsOn) }) : t(`${k}${status.toLowerCase()}`);
  return (
    <>
      <StatusBadge status={status} label={label(situation)} />
      {row.blocksOn && <StatusBadge status="DUE_SOON" label={label(t(`${k}blocksOn`, { date: formatDate(row.blocksOn) }))} />}
    </>
  );
}
