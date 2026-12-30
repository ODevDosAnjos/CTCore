import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatMoney } from "@/components/fields/masks";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { StudentSearch } from "@/features/charges/StudentSearch";
import { ModalityDialog, ReadOnlyField } from "@/features/students/ModalityPickers";
import { useResource } from "@/features/students/useStudentRecord";
import type { Enrollment, StudentList } from "@/features/students/types";
import { BenefitSummary, BenefitTermsFields, EMPTY_DRAFT, draftBody, draftReady, draftType, draftValue } from "./BenefitTerms";
import { EditBenefitDialog } from "./EditBenefitDialog";
import type { BenefitRow } from "./useBenefits";
import { grantBenefit, useBenefitPreview } from "./useGrantBenefit";

export interface GrantTarget {
  studentId: string;
  studentName: string;
  modalityRowId: string;
  modalityName: string;
}

// Aluno por busca de nome (sem rota nova) e as modalidades ativas que a pessoa pode alterar, quando a janela não vem da ficha.
export function useStudentModalities(query: string, studentId: string) {
  const students = useResource<StudentList>(query.trim().length >= 2 ? `/students?q=${encodeURIComponent(query.trim())}&size=25&sort=name` : null);
  const enrollment = useResource<Enrollment>(studentId ? `/students/${studentId}/enrollment` : null);
  return { students, enrollment };
}

// RF-BEN-02: conceder benefício a uma modalidade da matrícula, com aluno, modalidade e plano em cascata (RNF-49). O resumo vem do servidor; a barreira é dele.
// RN-BEN-01: com benefício na modalidade, "Conceder" fica indisponível e "Editar o benefício atual" troca esta janela pela de editar (RNF-59).
export function GrantBenefitDialog({ fixed, onClose, onDone }: { fixed?: GrantTarget; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "benefits.grant.";
  const [query, setQuery] = useState("");
  const [studentId, setStudentId] = useState(fixed?.studentId ?? "");
  const [rowId, setRowId] = useState(fixed?.modalityRowId ?? "");
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [editing, setEditing] = useState<BenefitRow>();
  const { students, enrollment } = useStudentModalities(query, fixed ? "" : studentId);

  const modalities = (enrollment.data?.modalities ?? []).filter((m) => m.status === "ACTIVE" && m.canEdit);
  // D5: com uma opção só, a modalidade já vem escolhida (o campo continua à vista).
  const row = fixed ? fixed.modalityRowId : rowId || (modalities.length === 1 ? modalities[0].id : "");
  const modalityRow = modalities.find((m) => m.id === row);

  // O plano e o benefício atual vêm ao escolher a modalidade, antes do valor (a prévia com 1% só pergunta pela modalidade).
  const check = useBenefitPreview(studentId, row, "PERCENT", row ? 1 : null);
  const planCents = check.status === "ready" ? check.data.plan.valueCents : undefined;
  const current = check.status === "ready" ? check.data.current : null;
  const value = draftValue(draft, planCents);
  const preview = useBenefitPreview(studentId, current ? "" : row, draftType(draft), value);
  const canSubmit = !current && preview.status === "ready" && draftReady(draft, planCents);
  const planText = check.status === "ready" ? t(`${k}planValue`, { plan: check.data.plan.name, value: formatMoney(check.data.plan.valueCents) }) : "";
  const modalityName = fixed?.modalityName ?? modalityRow?.modality.name ?? "";

  if (editing) return <EditBenefitDialog benefit={editing} onClose={onClose} onDone={onDone} />;

  return (
    <ModalityDialog
      title={fixed ? t(`${k}titleFor`, { modality: fixed.modalityName }) : t(`${k}title`)}
      state="ready"
      size="md"
      scrim="canvas"
      cancelLabel={t(`${k}cancel`)}
      cancelVariant="secondary"
      submitLabel={t(`${k}submit`)}
      submitAriaLabel={t(`${k}submitLabel`)}
      canSubmit={canSubmit}
      errorPrefix={`${k}errors.`}
      work={() => grantBenefit({ studentId, modalityRowId: row, ...draftBody(draft, planCents) })}
      onClose={onClose}
      onDone={() => {
        toast.success(t("benefits.granted"));
        onDone();
      }}
    >
      {(errors) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {fixed ? (
              <>
                <ReadOnlyField label={t(`${k}student`)} value={fixed.studentName} />
                <ReadOnlyField label={t(`${k}modality`)} value={fixed.modalityName} />
              </>
            ) : (
              <>
                <StudentSearch
                  query={query}
                  onQuery={(q) => {
                    setQuery(q);
                    setStudentId("");
                    setRowId("");
                  }}
                  students={students}
                  studentId={studentId}
                  onPick={(v) => {
                    setStudentId(v);
                    setRowId("");
                  }}
                  error={errors.studentId}
                />
                <Field label={t(`${k}modality`)} error={errors.modalityRowId}>
                  {(c) => (
                    <Select {...c} disabled={!studentId || modalities.length === 0} value={row} onChange={(e) => setRowId(e.target.value)}>
                      <option value="">{studentId ? t("students.record.enrollment.choose") : t(`${k}modalityChoose`)}</option>
                      {modalities.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.modality.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              </>
            )}
            {row && <ReadOnlyField label={t(`${k}plan`)} value={planText || (modalityRow?.plan.name ?? "")} />}
          </div>
          {studentId && enrollment.status === "loading" && <LoadingState />}
          {studentId && enrollment.status === "forbidden" && <ForbiddenState />}
          {studentId && (enrollment.status === "error" || enrollment.status === "notFound") && <ErrorState onRetry={enrollment.reload} />}
          {studentId && enrollment.status === "ready" && modalities.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t(`${k}noModalityTitle`)}. {t(`${k}noModalityText`)}
            </p>
          )}
          {current ? (
            <Banner tone="warn">
              <div className="flex flex-col items-start gap-2">
                <p>{t(`${k}hasBenefit`, { modality: modalityName || current.modality.name })}</p>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setEditing(current)}>
                  {t(`${k}editCurrent`)}
                </Button>
              </div>
            </Banner>
          ) : (
            <>
              <BenefitTermsFields draft={draft} onChange={setDraft} planCents={planCents} errors={errors} />
              <BenefitSummary preview={preview} draft={draft} />
            </>
          )}
        </>
      )}
    </ModalityDialog>
  );
}
