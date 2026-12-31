import { EMPTY_REASON, reasonValid } from "@/features/reasons/reasons";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { WindowSteps } from "@/components/ui/window-steps";
import { ApiError } from "@/lib/api";
import type { StudentDetail } from "../types";
import { isOpen } from "../modalitySituation";
import { useEnrollment, useResource } from "../useStudentRecord";
import { ageOf } from "./enrollmentFormat";
import { FooterBar } from "./FooterBar";
import { concludeEnrollment, concludeNew, discardDraft, getDraft } from "./api";
import { buildRequest, firstOnOrAfter, fullDate, isMinorOn, modalityFilled, newModality, NOT_TRAINING, toStudentInput } from "./request";
import { StepDone } from "./StepDone";
import { StepModalities } from "./StepModalities";
import { StepStudent, type StudentProblem } from "./StepStudent";
import { StepSummary } from "./StepSummary";
import { emptyStudentDraft, type ChargeForecast, type EnrollmentConcluded, type EnrollmentDraft, type ModalityDraft, type PersonInfo, type Training, type UnitDraft, type WizardStudent } from "./types";
import { DRAFT_STEPS, useEnrollmentDraft } from "./useEnrollmentDraft";
import { PageHeader } from "@/components/ui/page-header";
import { ActionError } from "@/components/errors/ActionError";
import { DEFAULT_TZ } from "@/lib/format";

// RN-MAT-22 (item 659): sem a etapa Vencimento; a taxa, a isenção e a segunda cobrança ficam no Resumo.
const STEPS = ["student", "modalities", "summary", "done"] as const;
const BILLING_FIELDS = new Set(["feeExemptReason", "feeExemptReasonText", "units", "nextDueOn"]);
// Campos do aluno: a recusa deles na conclusão volta à etapa 1.
const STUDENT_FIELDS = new Set(["name", "birthDate", "cpf", "email", "phone", "postalCode", "street", "number", "complement", "district", "city", "state", "emergencyName", "emergencyRelationship", "emergencyPhone", "guardians"]);
const emptyUnit = (): UnitDraft => ({ feeExempt: false, feeExemptReason: EMPTY_REASON });

// RNF-52: o assistente embutido numa janela (Pedidos > Aprovar nova modalidade): aluno, unidade e modalidade vêm das props, não do endereço, e sair devolve o controle a quem abriu.
// RN-ALU-06: o nome vem do pedido, porque a ficha de quem treina em outra unidade não abre antes da matrícula.
export type EmbeddedWizard = { studentId: string; studentName: string; unitId: string; modalityId: string; onExit: (result?: EnrollmentConcluded) => void; requestId?: string; onStale?: () => void };

function Wizard({ now, embedded }: { now: () => Date; embedded?: EmbeddedWizard }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const k = "enrollmentWizard.";
  const [params] = useSearchParams();
  const presetId = embedded?.studentId ?? params.get("aluno");
  const preset = useResource<{ id: string; name: string; photoUrl: string | null }>(presetId && !embedded ? `/students/${presetId}/record` : null);
  const [chosen, setChosen] = useState<WizardStudent>();
  const [draft, setDraft] = useState(emptyStudentDraft);
  const [cleared, setCleared] = useState(""); // CPF sem aluno nem matrícula em andamento (ou com a escolha feita): o rascunho pode ser gravado
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [problem, setProblem] = useState<StudentProblem>();
  const [step, setStep] = useState(presetId ? 1 : 0);
  const fresh = (): ModalityDraft[] => [{ ...newModality(), unitId: embedded?.unitId ?? params.get("unidade") ?? "", modalityId: embedded?.modalityId ?? params.get("modalidade") ?? "" }]; // R18: o pedido de nova modalidade chega com unidade e modalidade
  const [modalities, setModalities] = useState<ModalityDraft[]>(fresh);
  const [loaded, setLoaded] = useState(false); // rascunho do aluno já lido (ou não existe): só então as gravações começam
  const [resuming, setResuming] = useState(false);
  const [blocked, setBlocked] = useState<Record<string, boolean>>({}); // turma fora da faixa etária sem confirmação, por modalidade (RN-MAT-23)
  const [agePending, setAgePending] = useState(false); // o mesmo, no Resumo, pelos avisos da prévia
  const [attempt, setAttempt] = useState(0); // remonta o Resumo, para pedir a prévia de novo
  const [drafts, setDrafts] = useState<Record<string, UnitDraft>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [training, setTraining] = useState<Training>(NOT_TRAINING); // RN-MAT-26
  const [forecast, setForecast] = useState<ChargeForecast>(); // o que o Resumo mostra que vai nascer; a conclusão confirma
  const [editing, setEditing] = useState(false); // uma modalidade em edição na etapa 2
  const [busy, setBusy] = useState(false);
  const [network, setNetwork] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [result, setResult] = useState<EnrollmentConcluded>();
  const [payNow, setPayNow] = useState(false); // D9: só a intenção; o pagamento acontece na etapa 5
  const concluding = useRef(false); // duplo clique não conclui duas vezes (R12)
  const known = embedded ? { id: embedded.studentId, name: embedded.studentName, photoUrl: null } : preset.data;
  const student: WizardStudent | undefined = chosen ?? (known ? { id: known.id, name: known.name, photoUrl: known.photoUrl } : undefined);
  const enrollment = useEnrollment(student?.id ?? "", Boolean(student));
  // Ficha do aluno que já existe: CPF do rascunho, idade e os dados do Resumo; quem não a lê (403, ou 404 do aluno de outra unidade) só perde isso.
  const detail = useResource<StudentDetail>(student ? `/students/${student.id}` : null);
  const cpf = student ? detail.data?.cpf || draft.cpf || undefined : draft.cpf || undefined;
  // RN-MAT-24: só há o que retomar sem modalidade em aberto; quem já a tem e ganha modalidade nova não guarda rascunho (o servidor recusa com 409).
  const resumable = enrollment.status === "ready" && !(enrollment.data?.modalities ?? []).some(isOpen);
  const saving = useEnrollmentDraft(
    cpf,
    step,
    student ? { modalities, units: drafts, training } : { student: draft, modalities, units: drafts, training },
    student ? loaded && resumable : cleared === draft.cpf && draft.name.trim().length > 0,
  );

  // Abre na etapa e com os dados do rascunho; `min` é 1 para quem já é aluno.
  function open(saved: EnrollmentDraft, min: number) {
    // RN-MAT-23: a confirmação da faixa etária é de quem conclui; o rascunho reaberto pede de novo.
    setModalities(saved.data.modalities?.length ? saved.data.modalities.map((m) => ({ ...m, ageConfirmations: [] })) : fresh());
    setDrafts(saved.data.units ?? {});
    setTraining(saved.data.training ?? NOT_TRAINING);
    setStep(Math.max(min, DRAFT_STEPS.indexOf(saved.step)));
  }

  // RN-MAT-24: sem rascunho (404) ou sem leitura, começa em Modalidades.
  async function resume(draftCpf: string | undefined) {
    setResuming(true);
    try {
      if (draftCpf) open(await getDraft(draftCpf), 1);
      else setStep(1);
    } catch {
      setStep(1);
    } finally {
      setLoaded(true);
      setResuming(false);
    }
  }

  const presetReady = Boolean(presetId && known && !chosen && detail.status !== "idle" && detail.status !== "loading");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga do rascunho do aluno vindo da ficha (?aluno=)
    if (presetReady && !loaded && !resuming) void resume(detail.data?.cpf ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetReady]);

  function confirm(s: WizardStudent) {
    setChosen(s);
    setProblem(undefined);
    setLoaded(true);
    go(1);
  }

  // O CPF mudou: o aluno confirmado (e o que era dele) e a permissão de gravar caem.
  function forget() {
    setCleared("");
    setProblem(undefined);
    if (!chosen) return;
    setChosen(undefined);
    setLoaded(false);
    setModalities(fresh());
    setDrafts({});
    setTraining(NOT_TRAINING);
  }

  async function continueDraft(s: WizardStudent | undefined, pending: EnrollmentDraft | undefined) {
    if (s) {
      setChosen(s);
      await resume(draft.cpf);
      return;
    }
    if (!pending) return;
    const data = pending.data.student;
    setDraft({ ...emptyStudentDraft(), ...data, cpf: draft.cpf, guardians: data?.guardians?.length ? data.guardians : emptyStudentDraft().guardians });
    setCleared(draft.cpf);
    open(pending, 0);
  }

  async function restart(s: WizardStudent | undefined, draftCpf: string) {
    await discardDraft(draftCpf).catch(() => undefined);
    setModalities(fresh());
    setDrafts({});
    setTraining(NOT_TRAINING);
    if (s) return confirm({ ...s, draftStep: undefined });
    setDraft({ ...emptyStudentDraft(), cpf: draftCpf });
    setCleared(draftCpf);
  }

  if (resuming) return <LoadingState />;
  const person: PersonInfo | undefined = student
    ? detail.data
    : { ...draft, cpf: draft.cpf || null, guardians: draft.birthDate && isMinorOn(draft.birthDate, now()) ? draft.guardians : [] };
  const name = student?.name ?? draft.name.trim();
  if (presetId && !chosen) {
    if (preset.status === "forbidden") return <ForbiddenState />;
    if (preset.status === "error" || preset.status === "notFound") return <ErrorState onRetry={preset.reload} />;
    if (!known || !loaded) return <LoadingState />;
  }
  if (step > 0) {
    if (student && (enrollment.status === "loading" || enrollment.status === "idle")) return <LoadingState />;
    if (enrollment.status === "forbidden") return <ForbiddenState />;
    // RN-ALU-06: 404 é o aluno que treina em outra unidade; a matrícula segue, e o servidor recusa na conclusão a modalidade repetida e o limite de 10.
    if (enrollment.status === "error") return <ErrorState onRetry={enrollment.reload} />;
  }

  const active = (enrollment.data?.modalities ?? []).filter(isOpen);
  const unitIds = [...new Set(modalities.map((m) => m.unitId).filter(Boolean))];
  const full: Record<string, UnitDraft> = Object.fromEntries(unitIds.map((id) => [id, { ...emptyUnit(), ...drafts[id] }]));
  const request = buildRequest(modalities, full, training);
  const today = now().toLocaleDateString("sv-SE", { timeZone: DEFAULT_TZ });
  const keptDay = active[0]?.dueDay;
  // Ao ligar a marca, quem já tem dia de vencimento recebe a próxima data dele; sem pagar agora, não há pagamento a registrar.
  function changeTraining(next: Training) {
    if (next.on && !training.on) setPayNow(false);
    setErrors({});
    setTraining(next.on && !next.date && keptDay ? { on: true, date: firstOnOrAfter(today, keptDay) } : next);
  }

  const age = person?.birthDate ? ageOf(person.birthDate, now()) : undefined;
  const valid = [
    true,
    !editing && modalities.length > 0 && modalities.every(modalityFilled) && !modalities.some((m) => blocked[m.key]),
    training.on ? fullDate(training.date) : unitIds.every((id) => !full[id].feeExempt || reasonValid(full[id].feeExemptReason)),
    true,
  ];

  // Erro de regra do servidor: volta à etapa do campo, com a mensagem, sem perder o que foi digitado.
  function fail(e: ApiError) {
    // RN-MAT-23: o servidor pede a confirmação que o Resumo não tinha; a prévia nova traz o aviso, sem voltar de etapa.
    if (e.code === "AGE_RANGE_NOT_CONFIRMED") {
      setErrors({});
      setAttempt((n) => n + 1);
      return setStep(2);
    }
    // RN-MAT-26: o número confirmado já não é o do servidor; a prévia é pedida de novo e nada foi salvo.
    if (e.code === "CHARGES_NOT_CONFIRMED") {
      setErrors({ confirmedCharges: t("apiErrors.CHARGES_NOT_CONFIRMED.message") });
      setForecast(undefined);
      setAttempt((n) => n + 1);
      return setStep(2);
    }
    const field = (n: string) => e.fields.find((x) => x.field === n)?.message ?? "";
    const other = () => ({ id: field("id"), name: field("name"), photoUrl: field("photoUrl") || null });
    if (!student && (e.code === "STUDENT_CPF_EXISTS" || e.code === "STUDENT_POSSIBLE_DUPLICATE")) {
      setProblem(e.code === "STUDENT_CPF_EXISTS" ? { existing: other() } : { possible: other() });
      return setStep(0);
    }
    const root = (f: { field: string }) => f.field.split(/[.[]/)[0];
    if (!student && e.fields.some((f) => STUDENT_FIELDS.has(root(f)))) {
      setProblem({ fields: Object.fromEntries(e.fields.map((f) => [root(f), f.message])) });
      return setStep(0);
    }
    setErrors(Object.fromEntries(e.fields.map((f) => [f.field.split(".").pop()!, f.message])));
    setStep(e.fields.some((f) => BILLING_FIELDS.has(f.field)) ? 2 : 1);
  }

  async function conclude() {
    if (concluding.current || !forecast) return;
    concluding.current = true;
    setBusy(true);
    setNetwork(false);
    setErrors({});
    saving.stop();
    const body = { ...request, confirmedCharges: { count: forecast.count, totalCents: forecast.totalCents } };
    try {
      setResult(
        student
          ? await concludeEnrollment(student.id, embedded?.requestId ? { ...body, portalRequestId: embedded.requestId } : body)
          : await concludeNew(toStudentInput(draft, confirmDuplicate, now()), body),
      );
      setStep(3);
    } catch (e) {
      saving.start();
      if (e instanceof ApiError && e.code === "REQUEST_NOT_OPEN" && embedded?.onStale) embedded.onStale(); // RN-MAT-16: o pedido foi decidido por outra pessoa
      else if (e instanceof ApiError && [400, 409, 422].includes(e.status)) fail(e);
      else {
        setFailure(e);
        setNetwork(true);
      }
    } finally {
      concluding.current = false;
      setBusy(false);
    }
  }

  const go = (n: number) => {
    setErrors({});
    setStep(n);
  };

  const stepLabels = STEPS.map((id) => t(`enrollmentWizard.steps.${id}`));

  const footer = step > 0 && step < 3 && !network;

  return (
    <div className="flex flex-col gap-4">
      {!embedded && <PageHeader title={t("enrollmentWizard.title")} />}
      <section className={embedded ? "flex flex-col gap-6 text-card-foreground" : "flex flex-col gap-6 rounded-lg border bg-card p-4 text-card-foreground max-sm:pb-24 sm:p-6"}>
        <WindowSteps steps={stepLabels} current={step + 1} className="max-sm:hidden" />
        <p role="status" className="text-sm font-medium sm:hidden">
          {t("enrollmentWizard.stepOf", { current: step + 1, total: STEPS.length, name: stepLabels[step] })}
        </p>
        <div className="flex min-w-0 flex-col gap-4">
      {step === 0 && (
        <StepStudent
          now={now}
          draft={draft}
          onDraft={setDraft}
          found={student ?? problem?.existing}
          problem={problem}
          onCpfChange={forget}
          onClear={setCleared}
          onConfirm={confirm}
          onResume={continueDraft}
          onRestart={restart}
          onContinue={(confirmed) => {
            setConfirmDuplicate(confirmed);
            setProblem(undefined);
            setCleared(draft.cpf);
            go(1);
          }}
          onCancel={() => navigate("/alunos")}
        />
      )}
      {saving.failed && step < 3 && (
        <p role="status" className="text-xs text-muted-foreground">
          {t(`${k}draftFailed`)}
        </p>
      )}
      {step === 1 && (
        <StepModalities
          studentId={student?.id}
          activeCount={active.length}
          takenModalityIds={new Set(active.map((m) => m.modality.id))}
          modalities={modalities}
          errors={errors}
          age={age}
          onChange={setModalities}
          onAgeBlock={(key, b) => setBlocked((p) => (Boolean(p[key]) === b ? p : { ...p, [key]: b }))}
          onEditing={setEditing}
        />
      )}
      {step === 2 && !network && (
        <>
          {Object.keys(errors).length > 0 && (
            <Banner tone="danger">
              {Object.values(errors).join(" ")}
            </Banner>
          )}
          <StepSummary
            key={attempt}
            studentId={student?.id}
            name={name}
            detail={person}
            request={student ? request : { ...request, birthDate: draft.birthDate }}
            modalities={modalities}
            unitIds={unitIds}
            drafts={full}
            ready={valid[2]}
            errors={errors}
            training={training}
            today={today}
            keptDay={keptDay}
            onTraining={changeTraining}
            onForecast={setForecast}
            payNow={payNow}
            onPayNow={setPayNow}
            onUnitChange={(id, d) => setDrafts((p) => ({ ...p, [id]: d }))}
            onInvalid={fail}
            onAgeConfirm={(key, ageConfirmations) => setModalities((p) => p.map((m) => (m.key === key ? { ...m, ageConfirmations } : m)))}
            onAgePending={setAgePending}
            onEditStudent={presetId ? undefined : () => go(0)}
            onEditModalities={() => go(1)}
          />
        </>
      )}
      {step === 2 && network && <ActionError error={failure} action={{ label: t("states.retry"), onClick: () => void conclude() }} />}
      {step === 3 && result && <StepDone name={name} detail={person} result={result} payNow={payNow} onBack={() => (embedded ? embedded.onExit(result) : navigate("/alunos"))} onRecord={() => (embedded ? embedded.onExit(result) : navigate(`/alunos/${result.studentId}`))} />}
        </div>
        {footer && (
          <FooterBar inline={Boolean(embedded)}>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => go(step - 1)} disabled={busy || (step === 1 && Boolean(presetId))}>
              <ArrowLeft aria-hidden="true" />
              {t("common.back")}
            </Button>
            {step < 2 ? (
              <Button type="button" className="min-h-11" disabled={!valid[step]} onClick={() => go(step + 1)}>
                {t("enrollmentWizard.continue")}
                <ArrowRight aria-hidden="true" />
              </Button>
            ) : (
              <Button writes type="button" className="min-h-11" disabled={busy || !valid[2] || agePending || !forecast} onClick={() => void conclude()}>
                <Check aria-hidden="true" />
                {t("enrollmentWizard.summary.conclude")}
              </Button>
            )}
          </FooterBar>
        )}
      </section>
    </div>
  );
}

// RF-MAT-01: "Nova matrícula" em quatro etapas (Aluno, Modalidades, Resumo, Conclusão). A barreira de dados e de perfil é o servidor; a rota já é
// só da gestão. `now` é o relógio da idade do aluno (faixa etária das turmas), trocado nos testes.
export function EnrollmentWizardPage({ now = () => new Date(), embedded }: { now?: () => Date; embedded?: EmbeddedWizard } = {}) {
  return <Wizard now={now} embedded={embedded} />;
}
