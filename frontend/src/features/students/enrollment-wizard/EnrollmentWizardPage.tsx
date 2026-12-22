import { EMPTY_REASON, reasonValid } from "@/features/reasons/reasons";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { WindowSteps } from "@/components/ui/window-steps";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { ApiError } from "@/lib/api";
import type { StudentDetail } from "../types";
import { useEnrollment, useResource } from "../useStudentRecord";
import { AssistantSummary } from "./AssistantSummary";
import { ageOf } from "./enrollmentFormat";
import { FooterBar } from "./FooterBar";
import { concludeEnrollment, discardDraft, getDraft } from "./api";
import { buildRequest, modalityFilled, newModality, proofMissing } from "./request";
import { StepDone } from "./StepDone";
import { StepModalities } from "./StepModalities";
import { StepStudent } from "./StepStudent";
import { StepSummary } from "./StepSummary";
import { emptyStudentDraft, type EnrollmentConcluded, type ModalityDraft, type UnitDraft, type WizardStudent } from "./types";
import { DRAFT_STEPS, useEnrollmentDraft } from "./useEnrollmentDraft";
import { PageHeader } from "@/components/ui/page-header";

// RN-MAT-22 (item 659): sem a etapa Vencimento; a taxa, a isenção e a segunda cobrança ficam no Resumo.
const STEPS = ["student", "modalities", "summary", "done"] as const;
const BILLING_FIELDS = new Set(["feeExemptReason", "feeExemptReasonText", "units"]);
const emptyUnit = (): UnitDraft => ({ feeExempt: false, feeExemptReason: EMPTY_REASON });

// RNF-52: o assistente embutido numa janela (Pedidos > Aprovar nova modalidade): aluno, unidade e modalidade vêm das props, não do endereço, e sair devolve o controle a quem abriu.
export type EmbeddedWizard = { studentId: string; unitId: string; modalityId: string; onExit: (result?: EnrollmentConcluded) => void; requestId?: string; onStale?: () => void };

function Wizard({ now, embedded }: { now: () => Date; embedded?: EmbeddedWizard }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const presetId = embedded?.studentId ?? params.get("aluno");
  const preset = useResource<{ id: string; name: string; photoUrl: string | null }>(presetId ? `/students/${presetId}/record` : null);
  const [chosen, setChosen] = useState<WizardStudent>();
  const [draft, setDraft] = useState(emptyStudentDraft);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [step, setStep] = useState(presetId ? 1 : 0);
  const fresh = (): ModalityDraft[] => [{ ...newModality(), unitId: embedded?.unitId ?? params.get("unidade") ?? "", modalityId: embedded?.modalityId ?? params.get("modalidade") ?? "" }]; // R18: o pedido de nova modalidade chega com unidade e modalidade
  const [modalities, setModalities] = useState<ModalityDraft[]>(fresh);
  const [loaded, setLoaded] = useState(false); // rascunho do aluno já lido (ou não existe): só então as gravações começam
  const [resuming, setResuming] = useState(false);
  const [blocked, setBlocked] = useState<Record<string, boolean>>({}); // turma escolhida fora da faixa etária, por modalidade (RN-MAT-23)
  const [drafts, setDrafts] = useState<Record<string, UnitDraft>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false); // tentou avançar com o comprovante pendente
  const [busy, setBusy] = useState(false);
  const [network, setNetwork] = useState(false);
  const [result, setResult] = useState<EnrollmentConcluded>();
  const [payNow, setPayNow] = useState(false); // D9: só a intenção; o pagamento acontece na etapa 5
  const student: WizardStudent | undefined = chosen ?? (preset.data ? { id: preset.data.id, name: preset.data.name, photoUrl: preset.data.photoUrl, enrollmentStatus: "NONE" } : undefined);
  const enrollment = useEnrollment(student?.id ?? "", Boolean(student));
  const reachable = useResource<{ units: { id: string; name: string }[] }>("/units/reachable");
  const scope = useUnitScope();
  // Ficha do aluno para a coluna "Até aqui": quem não a lê (403) ou erro só perde idade e responsável.
  const detail = useResource<StudentDetail>(student && step > 0 ? `/students/${student.id}` : null);
  // RN-MAT-24: só há o que retomar sem modalidade ativa; o aluno já ativo que ganha modalidade nova não guarda rascunho (o servidor recusa com 409).
  const resumable = enrollment.status === "ready" && !(enrollment.data?.modalities ?? []).some((m) => m.status === "ACTIVE");
  const saving = useEnrollmentDraft(student?.id, step, { modalities, units: drafts }, loaded && Boolean(student) && resumable);

  // RN-MAT-24: abre na etapa e com os dados do rascunho do aluno; sem rascunho (404) ou sem leitura, começa em Modalidades.
  async function resume(s: WizardStudent) {
    setResuming(true);
    try {
      const saved = await getDraft(s.id);
      setModalities(saved.data.modalities?.length ? saved.data.modalities : fresh());
      setDrafts(saved.data.units ?? {});
      setStep(Math.max(0, DRAFT_STEPS.indexOf(saved.step)));
    } catch {
      setStep(1);
    } finally {
      setLoaded(true);
      setResuming(false);
    }
  }

  const presetReady = Boolean(presetId && preset.data && !chosen);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga do rascunho do aluno vindo da ficha (?aluno=)
    if (presetReady && !loaded && !resuming) void resume({ id: preset.data!.id, name: preset.data!.name, photoUrl: preset.data!.photoUrl, enrollmentStatus: "NONE" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetReady]);

  function confirm(s: WizardStudent, failed?: boolean, restart?: boolean) {
    setChosen(s);
    setPhotoFailed(Boolean(failed));
    if (restart) {
      void discardDraft(s.id).catch(() => undefined);
      setModalities(fresh());
      setDrafts({});
    } else if (s.draftStep && !loaded) return void resume(s);
    setLoaded(true);
    go(1);
  }

  if (resuming) return <LoadingState />;
  if (presetId && !chosen) {
    if (preset.status === "forbidden") return <ForbiddenState />;
    if (preset.status === "error" || preset.status === "notFound") return <ErrorState onRetry={preset.reload} />;
    if (preset.status === "loading" || preset.status === "idle" || !loaded) return <LoadingState />;
  }
  if (step > 0 && student) {
    if (enrollment.status === "loading" || enrollment.status === "idle" || reachable.status === "loading") return <LoadingState />;
    if (enrollment.status === "forbidden" || reachable.status === "forbidden") return <ForbiddenState />;
    if (enrollment.status === "error" || enrollment.status === "notFound" || reachable.status === "error") {
      return <ErrorState onRetry={() => { enrollment.reload(); reachable.reload(); }} />;
    }
  }

  const active = (enrollment.data?.modalities ?? []).filter((m) => m.status === "ACTIVE");
  const unitIds = [...new Set(modalities.map((m) => m.unitId).filter(Boolean))];
  const unitName = (id: string) => reachable.data?.units.find((u) => u.id === id)?.name ?? "";
  const full: Record<string, UnitDraft> = Object.fromEntries(unitIds.map((id) => [id, { ...emptyUnit(), ...drafts[id] }]));
  const request = buildRequest(modalities, full);

  const age = detail.data ? ageOf(detail.data.birthDate, now()) : undefined;
  const valid = [
    true,
    modalities.length > 0 && modalities.every(modalityFilled) && !modalities.some((m) => blocked[m.key]),
    unitIds.every((id) => !full[id].feeExempt || reasonValid(full[id].feeExemptReason)),
    true,
  ];

  // Erro de regra do servidor: volta à etapa do campo, com a mensagem, sem perder o que foi digitado.
  function fail(e: ApiError) {
    const fields = Object.fromEntries(e.fields.map((f) => [f.field.split(".").pop()!, f.message]));
    setErrors(fields);
    setStep(e.fields.some((f) => BILLING_FIELDS.has(f.field)) ? 2 : 1);
  }

  async function conclude() {
    if (busy || !student) return;
    setBusy(true);
    setNetwork(false);
    setErrors({});
    saving.stop();
    try {
      setResult(await concludeEnrollment(student.id, embedded?.requestId ? { ...request, portalRequestId: embedded.requestId } : request));
      setStep(3);
    } catch (e) {
      if (e instanceof ApiError && e.code === "REQUEST_NOT_OPEN" && embedded?.onStale) embedded.onStale(); // RN-MAT-16: o pedido foi decidido por outra pessoa
      else if (e instanceof ApiError && [400, 409, 422].includes(e.status)) fail(e);
      else setNetwork(true);
    } finally {
      setBusy(false);
    }
  }

  const go = (n: number) => {
    setErrors({});
    setTried(false);
    setStep(n);
  };

  const stepLabels = STEPS.map((id) => t(`enrollmentWizard.steps.${id}`));
  const unitLabel = (modalities[0]?.unitId ? unitName(modalities[0].unitId) : "") || (scope.units.find((u) => u.id === scope.selected)?.name ?? "");
  const sideColumn = step === 1 && student;
  const footer = step > 0 && step < 3 && !network;

  return (
    <div className="flex flex-col gap-4">
      {!embedded && <PageHeader title={t("enrollmentWizard.title")} />}
      <section className={embedded ? "flex flex-col gap-6 text-card-foreground" : "flex flex-col gap-6 rounded-lg border bg-card p-4 text-card-foreground max-sm:pb-24 sm:p-6"}>
        <WindowSteps steps={stepLabels} current={step + 1} className="max-sm:hidden" />
        <p role="status" className="text-sm font-medium sm:hidden">
          {t("enrollmentWizard.stepOf", { current: step + 1, total: STEPS.length, name: stepLabels[step] })}
        </p>
        <div className="flex items-start gap-6">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
      {step === 0 && (
        <StepStudent draft={draft} onDraft={setDraft} found={student} onCancel={() => navigate("/alunos")} onConfirm={confirm} />
      )}
      {saving.failed && step < 3 && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("enrollmentWizard.draftFailed")}
        </p>
      )}
      {step === 1 && photoFailed && <Banner tone="warn">{t("enrollmentWizard.student.photoFailed")}</Banner>}
      {step === 1 && student && (
        <StepModalities
          studentId={student.id}
          activeCount={active.length}
          takenModalityIds={new Set(active.map((m) => m.modality.id))}
          modalities={modalities}
          errors={errors}
          showProof={tried}
          age={age}
          onChange={setModalities}
          onAgeBlock={(key, b) => setBlocked((p) => (Boolean(p[key]) === b ? p : { ...p, [key]: b }))}
        />
      )}
      {step === 2 && student && !network && (
        <>
          {Object.keys(errors).length > 0 && (
            <Banner tone="danger">
              {Object.values(errors).join(" ")}
            </Banner>
          )}
          <StepSummary
            studentId={student.id}
            name={student.name}
            detail={detail.data}
            request={request}
            modalities={modalities}
            units={unitIds.map((id) => ({ id, name: unitName(id) }))}
            drafts={full}
            ready={valid[2]}
            errors={errors}
            payNow={payNow}
            onPayNow={setPayNow}
            onUnitChange={(id, d) => setDrafts((p) => ({ ...p, [id]: d }))}
            onInvalid={fail}
          />
        </>
      )}
      {step === 2 && network && <ErrorState onRetry={() => void conclude()} />}
      {step === 3 && student && result && <StepDone name={student.name} detail={detail.data} result={result} payNow={payNow} onBack={() => (embedded ? embedded.onExit(result) : navigate("/alunos"))} onRecord={() => (embedded ? embedded.onExit(result) : navigate(`/alunos/${student.id}`))} />}
          </div>
          {sideColumn && (
            <AssistantSummary
              name={student.name}
              age={detail.data ? ageOf(detail.data.birthDate) : undefined}
              financial={detail.data?.guardians.find((g) => g.financial)?.name}
              unit={unitLabel || undefined}
            />
          )}
        </div>
        {footer && (
          <FooterBar inline={Boolean(embedded)}>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => go(step - 1)} disabled={busy || (step === 1 && Boolean(presetId))}>
              <ArrowLeft aria-hidden="true" />
              {t("common.back")}
            </Button>
            {step < 2 ? (
              <Button type="button" className="min-h-11" disabled={!valid[step]} onClick={() => (step === 1 && modalities.some(proofMissing) ? setTried(true) : go(step + 1))}>
                {t("enrollmentWizard.continue")}
                <ArrowRight aria-hidden="true" />
              </Button>
            ) : (
              <Button writes type="button" variant="accent" className="min-h-11" disabled={busy || !valid[2]} onClick={() => void conclude()}>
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
