import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, Check, Loader2, UserPlus } from "lucide-react";
import { CpfField, PhoneField } from "@/components/fields/fields";
import { isValidCpf, isValidPhone } from "@/components/fields/masks";
import { useFormErrors } from "@/components/fields/useFormErrors";
import { addressErrors, EMPTY_ADDRESS, hasAddress } from "@/components/forms/address";
import { AddressFields, type AddressLabels, type AddressValue } from "@/components/forms/AddressFields";
import { FormBlock, OptionalBlock } from "@/components/forms/FormPage";
import { ErrorState, ForbiddenState } from "@/components/states";
import { Avatar } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Text } from "@/features/units/Text";
import { ApiError } from "@/lib/api";
import { useResource } from "../useStudentRecord";
import type { StudentRef } from "../types";
import { getDraft, lookupByCpf, type GuardianFound } from "./api";
import { ageOf } from "./enrollmentFormat";
import { FooterBar } from "./FooterBar";
import { GuardianCard } from "./GuardianCard";
import { isMinorOn } from "./request";
import { newGuardian, type EnrollmentDraft, type StudentDraft, type WizardStudent } from "./types";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type CpfState = "idle" | "checking" | "found" | "new";
type AgeRange = { id: string; name: string; minAge: number; maxAge: number | null };
/** Quem o CPF achou: um aluno ou uma matrícula em andamento de quem ainda não é aluno. */
type Card = { kind: "student"; student: WizardStudent } | { kind: "pending"; draft: EnrollmentDraft };

/** Recusa do servidor na conclusão que volta a esta etapa. */
export interface StudentProblem {
  fields?: Record<string, string>;
  possible?: StudentRef;
  existing?: WizardStudent;
}

// Etapa 1 (RF-MAT-01, RN-ALU-06, RN-MAT-19, 24): o CPF é conferido sozinho ao completar 11 dígitos válidos. Aluno que já existe e matrícula em
// andamento aparecem num cartão, sem o resto da tela; quem é novo preenche blocos que se revelam um a um (R11). Nada é gravado como aluno aqui.
export function StepStudent({
  draft,
  onDraft,
  found,
  problem,
  onCpfChange,
  onClear,
  onConfirm,
  onResume,
  onRestart,
  onContinue,
  onCancel,
  now = () => new Date(),
}: {
  draft: StudentDraft;
  onDraft: Dispatch<SetStateAction<StudentDraft>>;
  /** Aluno já confirmado (voltou de Modalidades ou veio da recusa): abre com o cartão dele. */
  found?: WizardStudent;
  problem?: StudentProblem;
  /** O CPF mudou: o assistente esquece o aluno e a permissão de gravar o rascunho. */
  onCpfChange?: () => void;
  /** CPF sem aluno nem matrícula em andamento (ou "Começar de novo" feito): o rascunho pode ser gravado. */
  onClear?: (cpf: string) => void;
  onConfirm: (s: WizardStudent) => void;
  /** "Continuar matrícula": de um aluno (`s`) ou de quem ainda não é (`pending`). */
  onResume: (s: WizardStudent | undefined, pending: EnrollmentDraft | undefined) => void | Promise<void>;
  onRestart: (s: WizardStudent | undefined, cpf: string) => void | Promise<void>;
  onContinue: (confirmDuplicate: boolean) => void;
  onCancel: () => void;
  now?: () => Date;
}) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.student.";
  const f = `${k}form.`;
  const ranges = useResource<{ items: AgeRange[] }>("/age-ranges");
  const [card, setCard] = useState<Card | undefined>(found ? { kind: "student", student: found } : undefined);
  const [searched, setSearched] = useState(draft.cpf);
  const [cpfState, setCpfState] = useState<CpfState>(draft.cpf && isValidCpf(draft.cpf) ? "new" : "idle");
  const latest = useRef(draft.cpf); // só a resposta do CPF atual vale
  const working = useRef(false); // duplo clique não repete a ação (R12)
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<"error" | "forbidden" | null>(null);
  const [dismissed, setDismissed] = useState<Record<string, string>>({});
  const [emailLeft, setEmailLeft] = useState(false);
  const [known, setKnown] = useState<Record<string, GuardianFound | undefined>>({});
  // Muda quando o endereço copiado preenche um bloco que estava em branco: o OptionalBlock só lê o `defaultOpen` ao montar.
  const [copied, setCopied] = useState(0);

  const set = <K extends keyof StudentDraft>(key: K) => (v: StudentDraft[K]) => {
    onDraft((p) => ({ ...p, [key]: v }));
    setDismissed((d) => (problem?.fields?.[key] ? { ...d, [key]: problem.fields[key] } : d));
  };
  const future = Boolean(draft.birthDate) && new Date(`${draft.birthDate}T00:00:00`).getTime() > now().getTime();
  const minor = Boolean(draft.birthDate) && !future && isMinorOn(draft.birthDate, now());
  const age = draft.birthDate && !future ? ageOf(draft.birthDate, now()) : undefined;
  const range = age === undefined ? undefined : ranges.data?.items.find((r) => age >= r.minAge && (r.maxAge === null || age <= r.maxAge));
  const missingGuardian = minor && !draft.guardians.some((g) => g.name.trim());
  const required = t(`${f}required`);

  const setGuardian = (i: number, patch: Partial<StudentDraft["guardians"][number]>) =>
    onDraft((p) => ({ ...p, guardians: p.guardians.map((g, j) => (j === i ? { ...g, ...patch } : g)) }));
  const makeFinancial = (i: number) => onDraft((p) => ({ ...p, guardians: p.guardians.map((g, j) => ({ ...g, financial: j === i })) }));

  // Regras de cada bloco: o seguinte só aparece quando o anterior passa.
  function dataErrors() {
    const e: Record<string, string> = {};
    if (!minor && !draft.cpf) e.cpf = required;
    if (draft.cpf && !isValidCpf(draft.cpf)) e.cpf = t("fields.cpfInvalid");
    if (draft.name.trim().length < 2) e.name = required;
    if (!draft.birthDate) e.birthDate = required;
    else if (future) e.birthDate = t(`${f}birthFuture`);
    if (!minor) {
      if (!EMAIL.test(draft.email.trim())) e.email = t(`${f}emailInvalid`);
      if (!isValidPhone(draft.phone)) e.phone = t(`${f}phoneInvalid`);
    } else if (draft.email.trim() && !EMAIL.test(draft.email.trim())) e.email = t(`${f}emailInvalid`);
    else if (draft.phone && !isValidPhone(draft.phone)) e.phone = t(`${f}phoneInvalid`);
    return e;
  }
  function guardianErrors() {
    const e: Record<string, string> = {};
    if (!minor) return e;
    draft.guardians.forEach((g, i) => {
      if (g.name.trim().length < 2) e[`guardian${i}Name`] = t(`${f}guardianRequired`);
      if (!isValidCpf(g.cpf)) e[`guardian${i}Cpf`] = t(`${f}guardianRequired`);
      if (!EMAIL.test(g.email.trim())) e[`guardian${i}Email`] = t(`${f}emailInvalid`);
      if (!isValidPhone(g.phone)) e[`guardian${i}Phone`] = t(`${f}phoneInvalid`);
    });
    return e;
  }
  function otherErrors() {
    const e: Record<string, string> = { ...addressErrors(draft, { required, postalCode: t(`${f}postalCodeInvalid`) }) };
    const given = [draft.emergencyName.trim(), draft.emergencyRelationship.trim(), draft.emergencyPhone].filter(Boolean).length;
    if (given > 0 && given < 3) {
      const all = t("students.edit.emergencyAll");
      if (!draft.emergencyName.trim()) e.emergencyName = all;
      else if (!draft.emergencyRelationship.trim()) e.emergencyRelationship = all;
      else e.emergencyPhone = all;
    }
    return e;
  }
  const dataOk = Object.keys(dataErrors()).length === 0;
  const guardianOk = dataOk && Object.keys(guardianErrors()).length === 0;

  // Erro de campo só depois de tentar avançar, e some assim que o valor fica válido (RNF-50); data no futuro e e-mail inválido acusam na hora.
  const form = useFormErrors(() => ({ ...dataErrors(), ...guardianErrors(), ...otherErrors() }));
  const server = Object.fromEntries(Object.entries(problem?.fields ?? {}).filter(([key, v]) => dismissed[key] !== v));
  const errors: Record<string, string> = {
    ...server,
    ...(future ? { birthDate: t(`${f}birthFuture`) } : {}),
    ...(emailLeft && draft.email.trim() && !EMAIL.test(draft.email.trim()) ? { email: t(`${f}emailInvalid`) } : {}),
    ...form.visible,
  };

  // Busca por CPF: primeiro o aluno (RN-ALU-06), depois a matrícula em andamento de quem ainda não é aluno (RN-MAT-24).
  async function lookup(cpf: string) {
    setCpfState("checking");
    const notFound = (e: unknown) => e instanceof ApiError && e.status === 404;
    try {
      let next: Card | undefined;
      try {
        const s = await lookupByCpf(cpf);
        next = { kind: "student", student: { id: s.id, name: s.name, photoUrl: s.photoUrl, draftStep: s.draftStep ?? null } };
      } catch (e) {
        if (!notFound(e)) throw e;
        try {
          next = { kind: "pending", draft: await getDraft(cpf) };
        } catch (inner) {
          if (!notFound(inner)) throw inner;
        }
      }
      if (latest.current !== cpf) return;
      setSearched(cpf);
      setCard(next);
      setCpfState(next ? "found" : "new");
      if (!next) onClear?.(cpf);
    } catch (e) {
      if (latest.current !== cpf) return;
      setCpfState("idle");
      setFailure(e instanceof ApiError && e.status === 403 ? "forbidden" : "error");
    }
  }

  // R1: CPF completo e válido consulta sozinho, uma vez por valor; incompleto ou inválido não consulta.
  function changeCpf(v: string) {
    latest.current = v;
    onDraft((p) => ({ ...p, cpf: v }));
    setCard(undefined);
    setSearched("");
    setCpfState("idle");
    setFailure(null);
    onCpfChange?.();
    if (isValidCpf(v)) void lookup(v);
  }

  async function once(action: () => void | Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  // Matrícula em andamento de quem ainda não é aluno: depois da escolha, o cartão sai e o formulário aparece (rascunho salvo na própria etapa 1).
  function showForm() {
    setCard(undefined);
    setCpfState("new");
  }

  function proceed(confirmDuplicate = false) {
    if (isValidCpf(draft.cpf) && searched !== draft.cpf) return void lookup(draft.cpf);
    if (form.touchAll()) return;
    onContinue(confirmDuplicate);
  }

  const addressLabels = Object.fromEntries(["postalCode", "street", "number", "complement", "district", "city", "state", "stateChoose"].map((key) => [key, t(`${f}${key}`)])) as AddressLabels;
  const sameAs = draft.guardians.map((g) => ({ g, found: known[g.key] })).find((x) => x.found?.address?.street);
  const address: AddressValue = { postalCode: draft.postalCode, street: draft.street, number: draft.number, complement: draft.complement, district: draft.district, city: draft.city, state: draft.state };
  const setAddress = (a: AddressValue) => {
    onDraft((p) => ({ ...p, ...a }));
    setDismissed((d) => ({ ...d, ...problem?.fields }));
  };

  if (failure === "forbidden") return <ForbiddenState />;
  if (failure === "error") return <ErrorState onRetry={() => (setFailure(null), void lookup(draft.cpf))} />;

  const name = card?.kind === "student" ? card.student.name : (card?.draft.data.student?.name ?? "");
  const resumable = card?.kind === "pending" || Boolean(card?.student.draftStep);
  return (
    <form
      noValidate
      aria-busy={busy}
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!card) proceed();
      }}
    >
      {!card && <p className="text-sm text-muted-foreground">{t(`${k}intro`)}</p>}
      <CpfField label={minor ? t(`${k}cpfOptional`) : t(`${k}cpf`)} initial={draft.cpf} error={card ? undefined : errors.cpf} onChange={changeCpf} end={<CpfIndicator state={cpfState} />} />
      {card && (
        <section aria-label={t(card.kind === "student" ? `${k}foundTitle` : `${k}pendingTitle`)} className="flex flex-col gap-3 rounded-md border p-3">
          <div className="flex items-center gap-3">
            {card.kind === "student" && card.student.photoUrl ? (
              <img src={card.student.photoUrl} alt="" className="size-12 shrink-0 rounded-full object-cover" />
            ) : (
              <Avatar name={name || "?"} decorative size="lg" />
            )}
            <div className="min-w-0">
              <p className="break-words font-medium">{name}</p>
              <p className="text-sm text-muted-foreground">{t(card.kind === "student" ? `${k}alreadyRegistered` : `${k}pendingTitle`)}</p>
            </div>
          </div>
          {resumable ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="min-h-11" disabled={busy} onClick={() =>
                void once(async () => {
                  await onResume(card.kind === "student" ? card.student : undefined, card.kind === "pending" ? card.draft : undefined);
                  if (card.kind === "pending") showForm();
                })
              }>
                {t(`${k}resume`)}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() =>
                  void once(async () => {
                    await onRestart(card.kind === "student" ? card.student : undefined, draft.cpf);
                    if (card.kind === "pending") showForm();
                  })
                }
              >
                {t(`${k}restart`)}
              </Button>
            </div>
          ) : (
            card.kind === "student" && (
              <Button type="button" className="min-h-11 self-start" onClick={() => onConfirm(card.student)}>
                {t(`${k}confirm`)}
              </Button>
            )
          )}
        </section>
      )}
      {!card && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Text required label={t(`${f}name`)} value={draft.name} onChange={set("name")} error={errors.name} autoComplete="off" />
            <Field required label={t(`${f}birthDate`)} hint={age === undefined ? undefined : range ? t(`${f}ageRange`, { age, range: range.name }) : t(`${f}age`, { age })} error={errors.birthDate}>
              {(c) => <DateField {...c} value={draft.birthDate} onChange={(e) => set("birthDate")(e.target.value)} />}
            </Field>
            <Text required={!minor} label={t(`${f}email`)} type="email" value={draft.email} onChange={set("email")} onBlur={() => setEmailLeft(true)} error={errors.email} />
            <PhoneField required={!minor} label={t(`${f}phone`)} initial={draft.phone} error={errors.phone} onChange={set("phone")} />
          </div>
          {problem?.possible && (
            <div role="alert" className="flex flex-col gap-2 rounded-md border p-3 text-sm">
              <p>{t(`${f}possibleDuplicate`, { name: problem.possible.name })}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setCard({ kind: "student", student: problem.possible! })}>
                  {t(`${f}useExisting`)}
                </Button>
                <Button type="button" className="min-h-11" onClick={() => proceed(true)}>
                  {t(`${f}createAnyway`)}
                </Button>
              </div>
            </div>
          )}
          <FormBlock open={dataOk && minor}>
            {minor && (
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1 text-sm font-semibold">{t(`${f}guardians`)}</legend>
                <p className="text-sm text-muted-foreground">{t(`${f}guardianHelp`)}</p>
                {errors.guardians && <p className="text-xs text-danger-foreground">{errors.guardians}</p>}
                {draft.guardians.map((g, i) => (
                  <GuardianCard
                    key={g.key}
                    index={i}
                    value={g}
                    errors={errors}
                    alone={draft.guardians.length === 1}
                    onChange={(patch) => setGuardian(i, patch)}
                    onFinancial={() => makeFinancial(i)}
                    onFound={(x) => setKnown((p) => ({ ...p, [g.key]: x }))}
                    onRemove={
                      i > 0
                        ? () => onDraft((p) => ({ ...p, guardians: p.guardians.filter((_, j) => j !== i).map((x, j) => (j === 0 ? { ...x, financial: true } : x)) }))
                        : undefined
                    }
                  />
                ))}
                {draft.guardians.length < 2 && (
                  <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => onDraft((p) => ({ ...p, guardians: [...p.guardians, newGuardian(false)] }))}>
                    {t(`${f}guardianAdd`)}
                  </Button>
                )}
              </fieldset>
            )}
          </FormBlock>
          <FormBlock open={minor ? guardianOk : dataOk}>
            {minor && sameAs && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 self-start"
                onClick={() => {
                  if (!hasAddress(address)) setCopied((n) => n + 1);
                  const a = sameAs.found!.address!;
                  onDraft((p) => ({ ...p, ...a, complement: a.complement ?? "" }));
                }}
              >
                {t(`${f}sameAddress`, { name: sameAs.found!.name.split(" ")[0] })}
              </Button>
            )}
            <OptionalBlock key={copied} label={t("address.add")} defaultOpen={hasAddress(address)}>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1 text-sm font-semibold">{t("students.edit.sections.address")}</legend>
                <p className="text-sm text-muted-foreground">{t("address.help")}</p>
                <AddressFields labels={addressLabels} errors={errors} value={address} onChange={setAddress} />
                {hasAddress(address) && (
                  <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setAddress(EMPTY_ADDRESS)}>
                    {t("address.clear")}
                  </Button>
                )}
              </fieldset>
            </OptionalBlock>
            <OptionalBlock label={t(`${f}emergencyAdd`)} defaultOpen={Boolean(draft.emergencyName || draft.emergencyRelationship || draft.emergencyPhone)}>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1 text-sm font-semibold">{t(`${f}emergency`)}</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Text label={t("students.edit.emergencyName")} value={draft.emergencyName} onChange={set("emergencyName")} error={errors.emergencyName} autoComplete="off" />
                  <Text label={t("students.edit.emergencyRelationship")} value={draft.emergencyRelationship} onChange={set("emergencyRelationship")} error={errors.emergencyRelationship} autoComplete="off" />
                  <PhoneField label={t("students.edit.emergencyPhone")} initial={draft.emergencyPhone} error={errors.emergencyPhone} onChange={set("emergencyPhone")} autoComplete="off" />
                </div>
              </fieldset>
            </OptionalBlock>
          </FormBlock>
        </>
      )}
      {!card && (
        <FooterBar notice={missingGuardian ? <Banner tone="warn">{t(`${f}minorNotice`)}</Banner> : undefined}>
          <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" className="min-h-11" disabled={missingGuardian || cpfState === "checking"}>
            {t("enrollmentWizard.continue")}
            <ArrowRight aria-hidden="true" />
          </Button>
        </FooterBar>
      )}
    </form>
  );
}

// Indicador no fim do campo do CPF (R1): conferindo, encontrado ou novo; o texto vai ao leitor de tela.
function CpfIndicator({ state }: { state: CpfState }) {
  const { t } = useTranslation();
  if (state === "idle") return null;
  const Icon = state === "checking" ? Loader2 : state === "found" ? Check : UserPlus;
  return (
    <span role="status" className="flex items-center" title={t(`enrollmentWizard.student.cpfState.${state}`)}>
      <Icon aria-hidden="true" className={state === "checking" ? "size-4 animate-spin" : "size-4"} />
      <span className="sr-only">{t(`enrollmentWizard.student.cpfState.${state}`)}</span>
    </span>
  );
}
