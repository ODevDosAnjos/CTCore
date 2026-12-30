import { ReasonSelect } from "@/components/ReasonSelect";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField, PercentField } from "@/components/fields/fields";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { FileDrop } from "@/components/ui/file-drop";
import { DegreeCounter } from "@/components/ui/degree-counter";
import { ModalityDot } from "@/components/ui/modality-dot";
import { Text } from "@/features/units/Text";
import { ApiError } from "@/lib/api";
import { AgeRangeConfirm } from "../AgeRangeConfirm";
import { ageWarnings, pendingAge } from "../ageRange";
import { classLabel, fitsAge } from "../modalityDialogSummary";
import { OtherClasses, PickSelect, useClassChoices, usePlanChoices, type Choice } from "../ModalityPickers";
import { useResource } from "../useStudentRecord";
import { uploadOriginProof } from "./api";
import { monthlyText } from "./modalityMonthly";
import { emptyBenefit, emptyOrigin, MAX_ACTIVE, modalityFilled, newModality, proofMissing } from "./request";
import type { ModalityDraft } from "./types";
import { ActionError } from "@/components/errors/ActionError";

interface Level extends Choice {
  maxDegree: number;
}
interface Graduation {
  enabled: boolean;
  requireOriginProof: boolean;
  levels: Level[];
}

const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_PROOF = 5 * 1024 * 1024;

// Bloco da graduação de origem (RN-GRA-09, RN-MAT-09): só aparece em modalidade com graduação ligada; o comprovante é enviado antes (D8).
function OriginBlock({ studentId, draft, graduation, showProof, onChange }: { studentId?: string; draft: ModalityDraft; graduation: Graduation; showProof: boolean; onChange: (m: ModalityDraft) => void }) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.modalities.origin.";
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<string | null>(null);
  const o = draft.origin;
  const setOrigin = (patch: Partial<ModalityDraft["origin"]>) => onChange({ ...draft, origin: { ...o, ...patch } });
  const level = graduation.levels.find((l) => l.id === o.levelId);

  async function send(file: File | undefined) {
    if (!file) return;
    if (!PROOF_TYPES.includes(file.type) || file.size > MAX_PROOF) {
      setError(t(`${k}fileInvalid`));
      return;
    }
    setBusy(true);
    setError(undefined);
    setFailure(null);
    try {
      const stored = await uploadOriginProof(studentId, file);
      setOrigin({ proofKey: stored.proofKey, proofName: file.name });
      setPreview(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) setError(e.fields[0]?.message ?? t(`${k}fileInvalid`));
      else setFailure(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <PickSelect
        label={t(`${k}title`)}
        blank={t(`${k}none`)}
        value={o.on ? o.levelId : ""}
        onChange={(v) => setOrigin({ on: v !== "", levelId: v, degree: "0", proofRequired: graduation.requireOriginProof })}
        options={graduation.levels}
      />
      {o.on && (
        <>
          <p className="text-xs text-muted-foreground">{t("enrollmentWizard.modalities.originHint")}</p>
          <DegreeCounter label={t(`${k}degree`)} value={Number(o.degree) || 0} max={level?.maxDegree ?? 0} onChange={(n) => setOrigin({ degree: String(n) })} />
          <Text label={t(`${k}achievedOn`)} type="date" value={o.achievedOn} onChange={(v) => setOrigin({ achievedOn: v })} />
          {/* R12: o comprovante só aparece quando a modalidade o exige; a falta só acusa ao tentar avançar (RNF-50). */}
          {graduation.requireOriginProof && (
            <>
            {failure != null && <ActionError error={failure} />}
            <FileDrop
              label={t(`${k}proofRequired`)}
              accept={PROOF_TYPES.join(",")}
              fileName={o.proofName || undefined}
              previewUrl={preview}
              busy={busy}
              error={error ?? (showProof && !o.proofKey ? t(`${k}proofNeeded`) : undefined)}
              onFile={(file) => void send(file)}
              onRemove={() => {
                setPreview(null);
                setOrigin({ proofKey: "", proofName: "" });
              }}
            />
            </>
          )}
        </>
      )}
    </div>
  );
}

function BenefitBlock({ draft, planCents, onChange }: { draft: ModalityDraft; planCents?: number; onChange: (m: ModalityDraft) => void }) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.modalities.benefit.";
  const b = draft.benefit;
  const set = (patch: Partial<ModalityDraft["benefit"]>) => onChange({ ...draft, benefit: { ...b, ...patch } });
  return (
    <div className="flex flex-col gap-3">
      <PickSelect
        label={t(`${k}title`)}
        blank={t(`${k}none`)}
        value={b.on ? b.type : ""}
        onChange={(v) => set({ on: v !== "", type: v === "AMOUNT" ? "AMOUNT" : "PERCENT" })}
        options={[
          { id: "PERCENT", name: t(`${k}percent`) },
          { id: "AMOUNT", name: t(`${k}amount`) },
        ]}
      />
      {b.on && (
        <>
          {b.type === "PERCENT" ? (
            <PercentField label={t(`${k}percentValue`)} initial={b.percent ? Number(b.percent) : null} onChange={(v) => set({ percent: v === null ? "" : String(v) })} />
          ) : (
            <MoneyField label={t(`${k}amountValue`)} initial={b.amount} max={planCents} onChange={(v) => set({ amount: v })} />
          )}
          <ReasonSelect context="GRANT_BENEFIT" label={t(`${k}reason`)} value={b.reason} onChange={(v) => set({ reason: v })} />
          <Text label={t(`${k}validUntil`)} type="date" value={b.validUntil} onChange={(v) => set({ validUntil: v })} />
        </>
      )}
    </div>
  );
}

function ModalityCard({
  studentId,
  index,
  draft,
  units,
  taken,
  errors,
  showProof,
  age,
  onChange,
  onRemove,
  onAgeBlock,
  changing,
  onDone,
}: {
  studentId?: string;
  index: number;
  draft: ModalityDraft;
  units: Choice[];
  taken: Set<string>;
  errors: Record<string, string>;
  showProof: boolean;
  age?: number;
  onChange: (m: ModalityDraft) => void;
  onRemove: () => void;
  onAgeBlock: (blocked: boolean) => void;
  /** Aberta por "Alterar" (o botão diz "Salvar"). */
  changing: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.modalities.";
  const offered = useResource<{ items: (Choice & { offered: boolean })[] }>(draft.unitId ? `/units/${draft.unitId}/modalities` : null);
  const classes = useClassChoices(draft.unitId || null, draft.modalityId);
  const plans = usePlanChoices(draft.unitId || null, draft.modalityId);
  const graduation = useResource<Graduation>(draft.modalityId ? `/modalities/${draft.modalityId}/graduation` : null);
  const options = (offered.data?.items ?? []).filter((m) => m.offered && (!taken.has(m.id) || m.id === draft.modalityId));
  const choiceState = draft.modalityId ? [classes, plans] : [];
  const failed = [offered, ...choiceState].find((r) => r.status === "error" || r.status === "notFound");
  const denied = [offered, ...choiceState].some((r) => r.status === "forbidden");
  const loading = [offered, ...choiceState].some((r) => r.status === "loading");
  const set = (patch: Partial<ModalityDraft>) => onChange({ ...draft, ...patch });
  const modalityName = options.find((m) => m.id === draft.modalityId)?.name;
  const plan = plans.data?.items.find((p) => p.id === draft.planId);
  const classList = classes.data?.items ?? [];
  const ready = Boolean(draft.modalityId) && classes.status === "ready" && classList.length > 0;
  const hasPlans = Boolean(draft.modalityId) && plans.status === "ready" && (plans.data?.items.length ?? 0) > 0;
  // R6/R7: cada turma com nome, horários e ocupação; fora da faixa etária do aluno leva o motivo e pede a confirmação (RN-MAT-23).
  const classOptions = classList.map((c) => ({
    ...c,
    ...(fitsAge(age, c.ageRange) ? {} : { hint: t(`${k}outOfRange`, { range: c.ageRange?.name ?? "" }) }),
  }));
  const warnings = ready ? ageWarnings(age, classList, [draft.primaryClassId, ...draft.otherClassIds]) : [];
  const blocked = pendingAge(warnings, draft.ageConfirmations);
  useEffect(() => onAgeBlock(blocked), [blocked]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = ready && Boolean(draft.primaryClassId);
  // RF-MAT-01: com uma unidade só o campo não aparece e ela já vale.
  const only = units.length === 1 ? units[0].id : "";
  useEffect(() => {
    if (only && !draft.unitId) set({ unitId: only });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only, draft.unitId]);
  return (
    <li className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">{modalityName ? <ModalityDot name={modalityName} /> : t(`${k}item`, { n: index + 1 })}</h2>
        <Button type="button" variant="ghost" size="icon" aria-label={t(`${k}remove`)} onClick={onRemove}>
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {!only && <PickSelect label={t(`${k}unit`)} value={draft.unitId} onChange={(v) => set({ unitId: v, modalityId: "", primaryClassId: "", otherClassIds: [], ageConfirmations: [], planId: "", benefit: emptyBenefit(), origin: emptyOrigin() })} options={units} />}
        {draft.unitId && options.length > 0 && (
          <PickSelect
            label={t(`${k}modality`)}
            value={draft.modalityId}
            onChange={(v) => set({ modalityId: v, primaryClassId: "", otherClassIds: [], ageConfirmations: [], planId: "", benefit: emptyBenefit(), origin: emptyOrigin() })}
            options={options}
            error={errors.modalityId}
          />
        )}
        {ready && (
          <PickSelect
            label={t(`${k}class`)}
            value={draft.primaryClassId}
            onChange={(v) => {
              const others = draft.otherClassIds.filter((x) => x !== v);
              const ageConfirmations = draft.ageConfirmations?.filter((c) => c.classId === v || others.includes(c.classId));
              set({ primaryClassId: v, otherClassIds: others, ageConfirmations, planId: "", benefit: emptyBenefit(), origin: emptyOrigin() });
            }}
            options={classOptions.map((c) => ({ id: c.id, name: classLabel(t, c), hint: c.hint }))}
            error={errors.primaryClassId}
          />
        )}
      </div>
      {chosen && <OtherClasses popover options={classOptions} primary={draft.primaryClassId} value={draft.otherClassIds} onChange={(v) => set({ otherClassIds: v })} error={errors.otherClassIds} />}
      <AgeRangeConfirm
        warnings={warnings}
        name={(id) => (warnings.length > 1 || id !== draft.primaryClassId ? classList.find((c) => c.id === id)?.name : undefined)}
        value={draft.ageConfirmations}
        onChange={(ageConfirmations) => set({ ageConfirmations })}
      />
      {denied && <ForbiddenState />}
      {failed && <ErrorState onRetry={() => [offered, classes, plans].forEach((r) => r.reload())} />}
      {loading && <LoadingState />}
      {draft.unitId && offered.status === "ready" && options.length === 0 && <p className="text-sm text-muted-foreground">{t(`${k}noModality`)}</p>}
      {draft.modalityId && classes.status === "ready" && classList.length === 0 && <p className="text-sm text-muted-foreground">{t(`${k}noClass`)}</p>}
      {chosen && plans.status === "ready" && !hasPlans && <p className="text-sm text-muted-foreground">{t(`${k}noPlan`)}</p>}
      {chosen && hasPlans && (
        <div className="grid gap-3 sm:grid-cols-2">
          <PickSelect label={t(`${k}plan`)} value={draft.planId} onChange={(v) => set({ planId: v, benefit: emptyBenefit(), origin: emptyOrigin() })} options={plans.data!.items} error={errors.planId} />
          <BenefitBlock draft={draft} planCents={plan?.valueCents} onChange={onChange} />
        </div>
      )}
      {chosen && graduation.status === "ready" && graduation.data?.enabled && (
        <OriginBlock key={`${draft.primaryClassId}-${draft.planId}`} studentId={studentId} draft={draft} graduation={graduation.data} showProof={showProof} onChange={onChange} />
      )}
      {chosen && plan?.valueCents !== undefined && <p className="text-sm font-medium">{monthlyText(t, plan.valueCents, draft.benefit)}</p>}
      <Button type="button" className="min-h-11 self-start" disabled={!modalityFilled(draft) || blocked} onClick={onDone}>
        {t(changing ? `${k}save` : `${k}confirm`)}
      </Button>
    </li>
  );
}

// Modalidade já adicionada: o que foi escolhido e a mensalidade. Turma fora da faixa etária (rascunho reaberto) pede a confirmação aqui mesmo.
function AddedCard({
  draft,
  unitName,
  age,
  onChange,
  onEdit,
  onRemove,
  onAgeBlock,
}: {
  draft: ModalityDraft;
  unitName?: string;
  age?: number;
  onChange: (m: ModalityDraft) => void;
  onEdit: () => void;
  onRemove: () => void;
  onAgeBlock: (blocked: boolean) => void;
}) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.modalities.";
  const offered = useResource<{ items: Choice[] }>(`/units/${draft.unitId}/modalities`);
  const classes = useClassChoices(draft.unitId, draft.modalityId);
  const plans = usePlanChoices(draft.unitId, draft.modalityId);
  const name = offered.data?.items.find((m) => m.id === draft.modalityId)?.name;
  const chosen = (classes.data?.items ?? []).filter((c) => c.id === draft.primaryClassId || draft.otherClassIds.includes(c.id));
  const plan = plans.data?.items.find((p) => p.id === draft.planId);
  const warnings = ageWarnings(age, chosen, [draft.primaryClassId, ...draft.otherClassIds]);
  const blocked = pendingAge(warnings, draft.ageConfirmations);
  const resources = [offered, classes, plans];
  const failed = resources.some((r) => r.status === "error" || r.status === "notFound");
  const denied = resources.some((r) => r.status === "forbidden");
  // Sem as turmas não há como conferir a faixa etária: o erro e o sem permissão também seguram o "Continuar".
  useEffect(() => onAgeBlock(blocked || failed || denied), [blocked, failed, denied]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <li className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <h2 className="font-medium">{name ? <ModalityDot name={name} /> : t(`${k}modality`)}</h2>
      <p className="break-words text-sm text-muted-foreground">{[unitName, ...chosen.map((c) => c.name), plan?.name].filter(Boolean).join(" · ")}</p>
      {plan?.valueCents !== undefined && <p className="text-sm font-medium">{monthlyText(t, plan.valueCents, draft.benefit)}</p>}
      <AgeRangeConfirm
        warnings={warnings}
        name={(id) => (warnings.length > 1 || id !== draft.primaryClassId ? chosen.find((c) => c.id === id)?.name : undefined)}
        value={draft.ageConfirmations}
        onChange={(ageConfirmations) => onChange({ ...draft, ageConfirmations })}
      />
      {denied && <ForbiddenState />}
      {failed && <ErrorState onRetry={() => resources.forEach((r) => r.reload())} />}
      {resources.some((r) => r.status === "loading") && <LoadingState />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={onEdit}>
          {t(`${k}change`)}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onRemove}>
          <Trash2 aria-hidden="true" />
          {t(`${k}remove`)}
        </Button>
      </div>
    </li>
  );
}

// Etapa 2 (RF-MAT-01, RN-MAT-02, RN-MAT-09): uma ou mais modalidades, até 10 ativas no total.
export function StepModalities({
  studentId,
  activeCount,
  takenModalityIds,
  modalities,
  errors,
  age,
  onChange,
  onAgeBlock = () => {},
  onEditing = () => {},
}: {
  studentId?: string;
  activeCount: number;
  takenModalityIds: Set<string>;
  modalities: ModalityDraft[];
  errors: Record<string, string>;
  /** Idade do aluno hoje, para a faixa etária das turmas (RN-MAT-23); sem ela não há aviso aqui e o Resumo usa o do servidor. */
  age?: number;
  onChange: (m: ModalityDraft[]) => void;
  /** Avisa quando falta confirmar uma turma fora da faixa etária (por modalidade): o assistente desabilita "Continuar". */
  onAgeBlock?: (key: string, blocked: boolean) => void;
  /** Há uma modalidade em edição: o assistente desabilita "Continuar". */
  onEditing?: (editing: boolean) => void;
}) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.modalities.";
  const units = useResource<{ units: Choice[] }>("/units/reachable");
  // Uma edição aberta por vez; o que está incompleto (novo ou rascunho) abre sozinho.
  const [editKey, setEditKey] = useState(() => modalities.find((m) => !modalityFilled(m))?.key);
  const [changing, setChanging] = useState(false);
  const [tried, setTried] = useState(false); // tentou adicionar com o comprovante pendente (RNF-50)
  const open = modalities.find((m) => m.key === editKey) ?? modalities.find((m) => !modalityFilled(m));
  useEffect(() => onEditing(Boolean(open)), [Boolean(open)]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (key: string | undefined, change = false) => {
    setEditKey(key);
    setChanging(change);
    setTried(false);
  };
  const add = () => {
    const next = newModality();
    edit(next.key);
    onChange([...modalities, next]);
  };
  const remove = (key: string) => {
    onAgeBlock(key, false);
    const rest = modalities.filter((m) => m.key !== key);
    if (open?.key === key) edit(undefined);
    if (rest.length) return onChange(rest);
    const next = newModality();
    edit(next.key);
    onChange([next]);
  };
  if (units.status === "loading" || units.status === "idle") return <LoadingState />;
  if (units.status === "forbidden") return <ForbiddenState />;
  if (units.status === "error" || units.status === "notFound") return <ErrorState onRetry={units.reload} />;
  if ((units.data?.units.length ?? 0) === 0) return <EmptyState title={t(`${k}emptyTitle`)} text={t(`${k}emptyText`)} />;
  const full = activeCount + modalities.length >= MAX_ACTIVE;
  const taken = new Set([...takenModalityIds, ...modalities.map((m) => m.modalityId).filter(Boolean)]);
  // A recusa do servidor não diz de qual modalidade é: com os cartões fechados, todas as mensagens vão para o aviso da etapa.
  const refusal = open ? errors.modalities : Object.values(errors).join(" ");
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t(`${k}intro`)}</p>
      {refusal && <Banner tone="danger">{refusal}</Banner>}
      <ul className="flex flex-col gap-3">
        {modalities.map((m, i) =>
          m.key === open?.key ? (
            <ModalityCard
              key={m.key}
              studentId={studentId}
              index={i}
              draft={m}
              units={units.data!.units}
              taken={new Set([...taken].filter((id) => id !== m.modalityId))}
              errors={errors}
              showProof={tried}
              age={age}
              changing={changing}
              onChange={(next) => {
                if (editKey !== m.key) setEditKey(m.key);
                onChange(modalities.map((x) => (x.key === m.key ? next : x)));
              }}
              onRemove={() => remove(m.key)}
              onAgeBlock={(blocked) => onAgeBlock(m.key, blocked)}
              onDone={() => (proofMissing(m) ? setTried(true) : edit(undefined))}
            />
          ) : (
            <AddedCard
              key={m.key}
              draft={m}
              unitName={units.data!.units.length > 1 ? units.data!.units.find((u) => u.id === m.unitId)?.name : undefined}
              age={age}
              onChange={(next) => onChange(modalities.map((x) => (x.key === m.key ? next : x)))}
              onEdit={() => edit(m.key, true)}
              onRemove={() => remove(m.key)}
              onAgeBlock={(blocked) => onAgeBlock(m.key, blocked)}
            />
          ),
        )}
      </ul>
      {!open && (
        <Button type="button" variant="outline" className="min-h-11 self-start" disabled={full} onClick={add}>
          {t(`${k}add`)}
        </Button>
      )}
      {full && <p className="text-sm text-muted-foreground">{t(`${k}limit`, { max: MAX_ACTIVE })}</p>}
    </div>
  );
}
