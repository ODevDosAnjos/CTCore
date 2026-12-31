import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { addressBody } from "@/components/forms/address";
import type { ConclusionRequest, Drafts, ModalityDraft, NewStudentInput, StudentDraft, Training } from "./types";

export const isMinorOn = (birthDate: string, now: Date = new Date()) => {
  const limit = new Date(`${birthDate}T00:00:00`);
  limit.setFullYear(limit.getFullYear() + 18);
  return limit.getTime() > now.getTime();
};

// Os dados digitados no formato do servidor; responsáveis só para menor.
export const toStudentInput = (d: StudentDraft, confirmDuplicate: boolean, now: Date = new Date()): NewStudentInput => ({
  name: d.name.trim(),
  birthDate: d.birthDate,
  ...addressBody(d),
  cpf: d.cpf || null,
  email: d.email.trim() || null,
  phone: d.phone || null,
  emergencyName: d.emergencyName.trim() || null,
  emergencyRelationship: d.emergencyRelationship.trim() || null,
  emergencyPhone: d.emergencyPhone || null,
  confirmDuplicate,
  ...(isMinorOn(d.birthDate, now) ? { guardians: d.guardians.map((g) => ({ name: g.name.trim(), cpf: g.cpf, email: g.email.trim(), phone: g.phone, financial: g.financial })) } : {}),
});

export const MAX_ACTIVE = 10;
export const emptyBenefit = (): ModalityDraft["benefit"] => ({ on: false, type: "PERCENT", percent: "", amount: null, reason: EMPTY_REASON, validUntil: "" });
export const emptyOrigin = (): ModalityDraft["origin"] => ({ on: false, levelId: "", degree: "0", achievedOn: "", proofKey: "", proofName: "", proofRequired: false });
export const newModality = (): ModalityDraft => ({ key: crypto.randomUUID(), unitId: "", modalityId: "", primaryClassId: "", otherClassIds: [], planId: "", benefit: emptyBenefit(), origin: emptyOrigin() });

export const benefitValue = (b: ModalityDraft["benefit"]): number | null => {
  if (b.type === "AMOUNT") return b.amount && b.amount > 0 ? b.amount : null;
  const n = Number(b.percent);
  return /^\d{1,3}$/.test(b.percent) && n >= 1 && n <= 100 ? n : null;
};

// Rascunho da modalidade preenchido (etapa 2), sem contar o comprovante; o servidor reconfere tudo.
export const modalityFilled = (m: ModalityDraft): boolean =>
  Boolean(m.unitId && m.modalityId && m.primaryClassId && m.planId) &&
  (!m.benefit.on || (benefitValue(m.benefit) !== null && reasonValid(m.benefit.reason))) &&
  (!m.origin.on || Boolean(m.origin.levelId));

// Comprovante da graduação de origem exigido e ainda não enviado: só acusa ao tentar avançar (RNF-50).
export const proofMissing = (m: ModalityDraft): boolean => m.origin.on && m.origin.proofRequired && !m.origin.proofKey;

export const NOT_TRAINING: Training = { on: false, date: "" };
export const fullDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso);
// Primeira data com o dia do aluno a partir de `today`: o próximo vencimento de quem já tem dia (RN-MAT-26).
export function firstOnOrAfter(today: string, day: number) {
  const [year, month] = today.split("-").map(Number);
  const on = (m: number) => new Date(Date.UTC(year, m, day)).toISOString().slice(0, 10);
  return on(month - 1) < today ? on(month) : on(month - 1);
}

// Monta o pedido da prévia e da conclusão: a isenção da taxa só quando marcada. O vencimento e a segunda cobrança são da unidade (RN-COB-01, RN-MAT-22).
// Com "Já treina aqui" não há taxa a isentar e o próximo vencimento vai junto (RN-MAT-26).
export function buildRequest(modalities: ModalityDraft[], drafts: Drafts, training: Training = NOT_TRAINING): ConclusionRequest {
  const units = [...new Set(modalities.map((m) => m.unitId))];
  return {
    ...(training.on ? { alreadyTraining: true, ...(training.date ? { nextDueOn: training.date } : {}) } : {}),
    modalities: modalities.map((m) => {
      const value = benefitValue(m.benefit);
      return {
        unitId: m.unitId,
        modalityId: m.modalityId,
        primaryClassId: m.primaryClassId,
        otherClassIds: m.otherClassIds,
        planId: m.planId,
        ...(m.ageConfirmations?.length ? { ageConfirmations: m.ageConfirmations } : {}),
        ...(m.benefit.on && value !== null
          ? { benefit: { type: m.benefit.type, value, reason: m.benefit.reason.code, ...reasonBody(m.benefit.reason), validUntil: m.benefit.validUntil || null } }
          : {}),
        ...(m.origin.on && m.origin.levelId
          ? { origin: { levelId: m.origin.levelId, degree: Number(m.origin.degree) || 0, achievedOn: m.origin.achievedOn || null, proofKey: m.origin.proofKey || null } }
          : {}),
      };
    }),
    units: units.map((unitId) => {
      const d = training.on ? undefined : drafts[unitId];
      return {
        unitId,
        ...(d?.feeExempt ? { feeExempt: true, feeExemptReason: d.feeExemptReason.code, ...(d.feeExemptReason.text.trim() ? { feeExemptReasonText: d.feeExemptReason.text.trim() } : {}) } : {}),
      };
    }),
  };
}
