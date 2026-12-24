import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { formatPhone } from "@/components/fields/masks";
import { RecordField, RecordFields, RecordSection } from "@/components/record/RecordSection";
import { ModalityDot } from "@/components/ui/modality-dot";
import type { ChargeList } from "@/features/charges/types";
import { formatCurrency, formatDate } from "@/lib/format";
import { ActiveBenefits } from "./ActiveBenefits";
import { CopyInviteLink } from "./CopyInviteLink";
import { isOverdue } from "./StudentFinancialTab";
import { isOpen, ModalitySituation } from "./modalitySituation";
import type { EnrollmentModality, StudentRecord } from "./types";
import type { useStudentBenefits } from "./useStudentRecord";

function Line({ label, value }: { label: string; value: ReactNode }) {
  const { t } = useTranslation();
  return <RecordField label={label}>{value || t("students.record.summary.none")}</RecordField>;
}

const OPEN = ["PENDING", "DUE_TODAY", "OVERDUE"];

// Menor vencimento em aberto: soma e quantidade das cobranças daquele dia (uma por modalidade).
export function nextDue(charges?: ChargeList): { dueOn: string; cents: number; count: number } | null {
  const open = (charges?.items ?? []).filter((c) => OPEN.includes(c.status));
  if (open.length === 0) return null;
  const dueOn = open.map((c) => c.dueOn).sort()[0];
  const same = open.filter((c) => c.dueOn === dueOn);
  return { dueOn, cents: same.reduce((n, c) => n + c.amountCents, 0), count: same.length };
}

// Cobranças em atraso: o vencimento mais antigo e a soma de todas (issue 954); nulo sem atraso.
export function overdueSince(charges?: ChargeList): { dueOn: string; cents: number } | null {
  const late = (charges?.items ?? []).filter((c) => c.status === "OVERDUE");
  if (late.length === 0) return null;
  return { dueOn: late.map((c) => c.dueOn).sort()[0], cents: late.reduce((n, c) => n + c.amountCents, 0) };
}

// Resumo todo em cartões iguais (R5 das regras de tela, issue 893): Modalidades, Contato, Dados pessoais, Financeiro (só com Cobranças) e, se menor, Responsáveis.
// `charges` e `canCollect` só vêm para quem lê cobranças. Editar fica no cabeçalho da ficha.
export function RecordSummary({
  record,
  modalities,
  charges,
  canCollect,
  benefits,
  canManage,
  onChanged,
}: {
  record: StudentRecord;
  modalities?: EnrollmentModality[];
  charges?: ChargeList;
  canCollect?: boolean;
  /** RF-ALU-03 (issue 901): só com a permissão de Benefícios; entram no cartão Financeiro. */
  benefits?: ReturnType<typeof useStudentBenefits>;
  /** RN-ACE-26: gestão que pode copiar o link do convite do aluno adulto; `onChanged` recarrega a ficha. */
  canManage?: boolean;
  onChanged?: () => void;
}) {
  const open = (modalities ?? []).filter(isOpen);
  const { t } = useTranslation();
  const k = "students.record.summary.";
  const a = record.address;
  const e = record.emergency;
  const due = nextDue(charges);
  const late = overdueSince(charges);
  const phone = (v: string | null | undefined) => (v ? formatPhone(v) : null);
  const emergency = e && [[e.name, e.relationship && `(${e.relationship})`].filter(Boolean).join(" "), phone(e.phone)].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-4">
      {modalities && (
        <RecordSection title={t(`${k}modalities`)}>
          {open.length === 0 ? (
            <p className="text-muted-foreground">{t(`${k}noModalities`)}</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 pr-2 font-medium">{t(`${k}modalityCol`)}</th>
                  <th className="py-1 pr-2 font-medium">{t(`${k}classCol`)}</th>
                  <th className="py-1 font-medium">{t(`${k}statusCol`)}</th>
                </tr>
              </thead>
              <tbody>
                {open.map((m) => (
                  <tr key={m.id} className="border-t border-divider">
                    <td className="py-2 pr-2">
                      <ModalityDot name={m.modality.name} />
                    </td>
                    <td className="break-words py-2 pr-2">
                      {m.primaryClass.name} · {m.unit.name}
                    </td>
                    <td className="py-2">
                      <span className="flex flex-col items-start gap-1">
                        <ModalitySituation row={m} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </RecordSection>
      )}
      {record.contact && (
        <RecordSection title={t(`${k}contact`)}>
          <RecordFields>
            <Line label={t(`${k}phone`)} value={phone(record.contact.phone)} />
            <Line label={t(`${k}email`)} value={record.contact.email} />
          </RecordFields>
          {record.contact.emailProblem && <p className="mt-1 text-sm text-danger-foreground">{t(`${k}emailProblem`)}</p>}
          {canManage && record.portalAccess === "PENDING" && (
            <div className="mt-2">
              <CopyInviteLink path={`/students/${record.id}/portal-invite/link`} label={t(`${k}copyLink`)} onChanged={onChanged ?? (() => {})} />
            </div>
          )}
        </RecordSection>
      )}
      <RecordSection title={t(`${k}personalData`)}>
        <RecordFields>
          {a && <Line label={t(`${k}address`)} value={a.street ? [[a.street, a.number, a.complement].filter(Boolean).join(", "), a.district, `${a.city}/${a.state}`].join(" · ") : t("format.empty")} />}
          {e && <Line label={t(`${k}emergencyContact`)} value={emergency} />}
          {record.birthDate && <Line label={t(`${k}birthDate`)} value={formatDate(record.birthDate)} />}
        </RecordFields>
      </RecordSection>
      {canCollect && (
        <RecordSection title={t(`${k}financial`)}>
          <RecordFields>
            <Line label={t(`${k}situation`)} value={charges && t(isOverdue(charges) ? "students.record.financial.overdue" : "students.record.financial.current")} />
            {late ? (
              <Line label={t(`${k}overdueSinceLabel`)} value={t(`${k}overdueSince`, { date: formatDate(late.dueOn), amount: formatCurrency(late.cents) })} />
            ) : (
              <Line label={t(`${k}nextDue`)} value={due && t(`${k}nextDueValue`, { count: due.count, date: formatDate(due.dueOn), amount: formatCurrency(due.cents) })} />
            )}
          </RecordFields>
          {benefits && (
            <div className="mt-3 flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{t("students.record.benefits.title")}</h3>
              <ActiveBenefits benefits={benefits} />
            </div>
          )}
        </RecordSection>
      )}
      {record.minor && (
        <RecordSection title={t(`${k}guardians`)}>
          {record.guardians.length === 0 ? (
            <p className="text-muted-foreground">{t(`${k}noGuardians`)}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {record.guardians.map((g) => (
                <li key={g.guardianId} className="break-words">
                  <span className="font-medium">{g.name}</span>
                  {g.phone && <span className="text-muted-foreground"> · {formatPhone(g.phone)}</span>}
                </li>
              ))}
            </ul>
          )}
        </RecordSection>
      )}
    </div>
  );
}
