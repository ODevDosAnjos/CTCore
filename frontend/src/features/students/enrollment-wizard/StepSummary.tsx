import { ReasonSelect } from "@/components/ReasonSelect";
import { reasonLabel } from "@/features/reasons/reasonLabel";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { formatMoney } from "@/components/fields/masks";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Switch } from "@/components/ui/switch";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { ApiError } from "@/lib/api";
import { formatDate, formatPhoneDisplay } from "@/lib/format";
import { useClassChoices } from "../ModalityPickers";
import { AgeRangeConfirm } from "../AgeRangeConfirm";
import { isConfirmed, pendingAge, type AgeConfirmation } from "../ageRange";

import { useResource } from "../useStudentRecord";
import { previewEnrollment } from "./api";
import { ageOf, maskCpf, monthYear } from "./enrollmentFormat";
import { FirstChargeTable, type ChargeRow } from "./FirstChargeTable";
import { fullDate } from "./request";
import type { ChargeForecast, ConclusionRequest, EnrollmentPreview, ModalityDraft, PersonInfo, Training, UnitDraft } from "./types";

export interface UnitInfo {
  name: string;
  settings: {
    enrollmentFeeEnabled: boolean;
    enrollmentFeeCents: number;
  };
}

const WAIT_MS = 300;
const BILLING_KEYS = ["feeExemptReason", "feeExemptReasonText", "nextDueOn"];

export const useUnitInfo = (unitId: string) => useResource<UnitInfo>(`/units/${unitId}`);

type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; preview: EnrollmentPreview; key: string }
  | { status: "invalid"; fields: Record<string, string>; message: string }
  | { status: "forbidden" }
  | { status: "error" };

// Prévia do servidor (RN-COB-01, RN-MAT-05, 22) pedida ao entrar no Resumo e a cada mudança da isenção da taxa, com espera curta para não pedir a
// cada tecla; com a isenção incompleta (motivo vazio ou "Outro" sem texto) fica a última prévia. Sem prévia ainda (Resumo retomado ou reaberto
// com a isenção incompleta), a primeira é pedida sem a isenção, para a tela não ficar carregando sem a chave que a desfaz. O mesmo com "Já treina
// aqui" sem o próximo vencimento. `forecast` só vem quando a prévia é a do pedido atual: é o número que a conclusão confirma (RN-MAT-26).
function usePreview(studentId: string | undefined, request: ConclusionRequest, ready: boolean) {
  const [state, setState] = useState<PreviewState>({ status: "idle" });
  const [tick, setTick] = useState(0);
  // A última prévia boa continua na tela enquanto a próxima é pedida.
  const [last, setLast] = useState<{ preview: EnrollmentPreview; marked: boolean }>();
  const enabled = ready || !last;
  const key = JSON.stringify(ready ? request : { ...request, units: request.units.map((u) => ({ unitId: u.unitId })), alreadyTraining: undefined, nextDueOn: undefined });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const timer = setTimeout(() => {
      const asked = JSON.parse(key) as ConclusionRequest;
      previewEnrollment(studentId, asked).then(
        (preview) => {
          if (!alive) return;
          setState({ status: "ready", preview, key });
          setLast({ preview, marked: Boolean(asked.alreadyTraining) });
        },
        (e) => {
          if (!alive) return;
          if (e instanceof ApiError && [400, 409, 422].includes(e.status)) {
            setState({ status: "invalid", fields: Object.fromEntries(e.fields.map((f) => [f.field.split(".").pop()!, f.message])), message: e.message });
          } else setState({ status: e instanceof ApiError && e.status === 403 ? "forbidden" : "error" });
        },
      );
    }, WAIT_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [studentId, key, enabled, tick]);
  return {
    state,
    last,
    forecast: ready && state.status === "ready" && state.key === key ? state.preview.forecast : undefined,
    retry: () => {
      setState({ status: "loading" });
      setTick((n) => n + 1);
    },
  };
}

function UnitBlock({
  unitId,
  draft,
  errors,
  preview,
  loading,
  training,
  marked,
  onChange,
}: {
  unitId: string;
  draft: UnitDraft;
  errors: Record<string, string>;
  preview: EnrollmentPreview | undefined;
  loading: boolean;
  /** "Já treina aqui" ligada na tela, e se a prévia mostrada já é a de um pedido marcado. */
  training: boolean;
  marked: boolean;
  onChange: (d: UnitDraft) => void;
}) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.billing.";
  const info = useUnitInfo(unitId);
  const offered = useResource<{ items: { id: string; name: string }[] }>(`/units/${unitId}/modalities`);
  // Sem a configuração da unidade (alcance de leitura menor), o servidor decide a taxa; a prévia mostra o resultado.
  const settings = info.status === "ready" ? info.data?.settings : undefined;
  const set = (patch: Partial<UnitDraft>) => onChange({ ...draft, ...patch });
  if (info.status === "loading") return <LoadingState />;
  const u = preview?.units.find((x) => x.unitId === unitId);
  const modalityName = (id: string) => offered.data?.items.find((m) => m.id === id)?.name ?? "";
  const rows: ChargeRow[] = [];
  if (u && preview) {
    for (const m of preview.modalities.filter((x) => x.unitId === unitId && x.firstCents > 0)) {
      const name = modalityName(m.modalityId);
      // RN-MAT-05: na modalidade a mais, a primeira cobrança é só dos dias até o vencimento do aluno.
      const label = m.proratedDays > 0
        ? t(`${k}daysRow`, { name, count: m.proratedDays, date: formatDate(m.nextDueOn).slice(0, 5) })
        : t(`${k}firstMonth`, { name, month: monthYear(u.firstDueOn) });
      rows.push({ key: `${m.modalityId}-${m.planId}`, label, due: formatDate(u.firstDueOn), cents: m.firstCents });
    }
    if (u.feeExempt) rows.push({ key: "fee", label: t(`${k}feeRow`), badge: t(`${k}exemptBadge`), due: formatDate(u.firstDueOn), struck: settings?.enrollmentFeeCents, cents: 0 });
    else if (u.feeCents > 0) rows.push({ key: "fee", label: t(`${k}feeRow`), due: formatDate(u.firstDueOn), cents: u.feeCents });
  }
  if (training) {
    const later = marked ? (preview?.forecast.charges.filter((c) => c.unitId === unitId) ?? []) : [];
    return (
      <div className="flex flex-col gap-3 rounded-lg border p-4">
        <h2 className="font-medium">{t(`${k}firstMonthly`)}</h2>
        {u && marked ? (
          <>
            <p className="text-sm font-medium">{t(`${k}dueEveryDay`, { day: u.dueDay })}</p>
            {later.length === 0 && <p className="text-sm text-muted-foreground">{t(`${k}noMonthly`)}</p>}
            {later.map((c) => (
              <p key={c.modalityId} className="text-sm text-muted-foreground">
                {t(`${k}laterLine`, { name: modalityName(c.modalityId ?? ""), value: formatMoney(c.amountCents), date: formatDate(c.dueOn), born: formatDate(c.bornOn!) })}
                {c.proratedDays > 0 && ` ${t(`${k}laterDays`, { count: c.proratedDays })}`}
              </p>
            ))}
          </>
        ) : loading ? (
          <LoadingState />
        ) : (
          <p className="text-sm text-muted-foreground">{t(`${k}firstPending`)}</p>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {info.status === "error" && <ErrorState onRetry={info.reload} />}
      <div className="flex flex-col gap-3 rounded-lg border p-4">
        <h2 className="font-medium">{t(`${k}firstCharge`)}</h2>
        {u ? (
          <>
            <p className="text-sm font-medium">{t(`${k}dueEveryDay`, { day: u.dueDay })}</p>
            {rows.length > 0 ? (
              <>
                <p className="text-sm text-muted-foreground">{t(`${k}firstRule`, { days: u.toleranceDays })}</p>
                <FirstChargeTable rows={rows} total={u.firstChargeCents} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t(`${k}nothingNow`, { date: formatDate(u.secondDueOn) })}</p>
            )}
          </>
        ) : loading ? (
          <LoadingState />
        ) : (
          <p className="text-sm text-muted-foreground">{t(`${k}firstPending`)}</p>
        )}
      </div>
      {settings?.enrollmentFeeEnabled && (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <Switch
            checked={draft.feeExempt}
            onCheckedChange={(v) => set({ feeExempt: v })}
            label={t(`${k}exempt`)}
            description={t(`${k}feeHelp`, { unit: info.data!.name, value: formatMoney(settings.enrollmentFeeCents) })}
          />
          {draft.feeExempt && <ReasonSelect context="FEE_EXEMPT" label={t(`${k}exemptReason`)} value={draft.feeExemptReason} onChange={(v) => set({ feeExemptReason: v })} note={t(`${k}exemptReasonHelp`)} error={errors.feeExemptReason} textError={errors.feeExemptReasonText} />}
        </div>
      )}
      {/* RN-MAT-22: calculada pelo servidor, sem escolha; sem mensalidade naquele mês (bolsa de 100%), não é anunciada. */}
      {u?.secondChargeCents !== 0 && (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="font-medium">{t(`${k}secondCharge`)}</h2>
          <p className="text-sm text-muted-foreground">{u ? t(`${k}secondOn`, { date: formatDate(u.secondDueOn), value: formatMoney(u.secondChargeCents) }) : t(`${k}firstPending`)}</p>
        </div>
      )}
    </div>
  );
}

const first = (name: string) => name.split(" ")[0] ?? name;

// RN-MAT-26: a marca e o próximo vencimento, acima das cobranças. `keptDay` é o dia de quem já tem matrícula em aberto, que não muda.
function TrainingBlock({
  training,
  today,
  keptDay,
  error,
  onChange,
}: {
  training: Training;
  today: string;
  keptDay?: number;
  error?: string;
  onChange: (t: Training) => void;
}) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.training.";
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 className="font-medium">{t(`${k}title`)}</h2>
      <Switch checked={training.on} onCheckedChange={(on) => onChange({ ...training, on })} label={t(`${k}title`)} description={t(`${k}help`)} />
      {training.on && (
        <>
          <Field required label={t(`${k}date`)} hint={t(keptDay ? `${k}keptDay` : `${k}dateHint`, { day: keptDay })} error={error}>
            {(c) => <DateField {...c} value={training.date} min={today} onChange={(e) => onChange({ ...training, date: e.target.value })} />}
          </Field>
          {training.date === today && <Banner tone="warn">{t(`${k}today`)}</Banner>}
        </>
      )}
    </div>
  );
}

// Bloco do Resumo; "Alterar" (R10) só onde há o que alterar no assistente.
function Card({ title, children, onEdit }: { title: string; children: ReactNode; onEdit?: () => void }) {
  const { t } = useTranslation();
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        {onEdit && (
          <Button type="button" variant="ghost" className="min-h-11" onClick={onEdit}>
            {t("enrollmentWizard.summary.change")}
          </Button>
        )}
      </div>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: [string, string | undefined][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      {rows
        .filter(([, v]) => v)
        .map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words font-medium">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function ModalityCard({
  draft,
  planName,
  planCents,
  warnings,
  onAgeConfirm,
  onEdit,
}: {
  draft: ModalityDraft;
  planName: string;
  planCents: number;
  /** Turmas desta modalidade fora da faixa etária, vindas da prévia. */
  warnings: AgeConfirmation[];
  onAgeConfirm: (confirmations: AgeConfirmation[]) => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.summary.";
  const classes = useClassChoices(draft.modalityId);
  const graduation = useResource<{ levels: { id: string; name: string }[] }>(
    draft.origin.on ? `/modalities/${draft.modalityId}/graduation` : null,
  );
  const klass = classes.data?.items.find((c) => c.id === draft.primaryClassId);
  // Só o que falta confirmar aparece; o que for marcado aqui continua na tela, para poder desmarcar.
  const [marked, setMarked] = useState<AgeConfirmation[]>([]);
  const asked = warnings.filter((w) => !isConfirmed(w, draft.ageConfirmations) || isConfirmed(w, marked));
  const b = draft.benefit;
  const benefit = b.on
    ? t(`${k}benefitValue`, {
        value:
          b.type === "PERCENT" ? `${b.percent}%` : formatMoney(b.amount ?? 0),
        reason: reasonLabel(t, b.reason.code, b.reason.code === "OTHER" ? b.reason.text.trim() : null),
      })
    : undefined;
  const level = graduation.data?.levels.find(
    (l) => l.id === draft.origin.levelId,
  )?.name;
  return (
    <Card title={t(`${k}modality`)} onEdit={onEdit}>
      <Rows
        rows={[
          [t(`${k}modality`), klass?.name],
          [t(`${k}plan`), `${planName} · ${formatMoney(planCents)}`],
          [t(`${k}benefit`), benefit],
          [
            t(`${k}origin`),
            draft.origin.on && level
              ? t(`${k}originValue`, { level, degree: draft.origin.degree })
              : undefined,
          ],
        ]}
      />
      <AgeRangeConfirm
        warnings={asked}
        name={(id) => (warnings.length > 1 || id !== draft.primaryClassId ? classes.data?.items.find((c) => c.id === id)?.name : undefined)}
        value={draft.ageConfirmations}
        onChange={(next) => {
          setMarked((m) => [...m, ...next.filter((c) => !isConfirmed(c, draft.ageConfirmations))]);
          onAgeConfirm(next);
        }}
      />
    </Card>
  );
}

// Resumo (RF-MAT-01, RN-MAT-03, RN-MAT-22, item 659): vem da prévia do servidor, sem gravar nada; por unidade, a primeira cobrança, a isenção da taxa
// e a data da segunda cobrança, sem valores por meio de pagamento. Recusa de regra fora da isenção (422) volta para Modalidades.
export function StepSummary({
  studentId,
  name,
  detail,
  request,
  modalities,
  unitIds,
  drafts,
  ready,
  errors,
  training,
  today,
  keptDay,
  onTraining,
  onForecast,
  payNow,
  onPayNow,
  onUnitChange,
  onInvalid,
  onAgeConfirm,
  onAgePending,
  onEditStudent,
  onEditModalities,
}: {
  studentId?: string;
  name: string;
  detail: PersonInfo | undefined;
  request: ConclusionRequest & { birthDate?: string };
  modalities: ModalityDraft[];
  unitIds: string[];
  drafts: Record<string, UnitDraft>;
  /** A isenção (ou o próximo vencimento) está completa: só então a prévia é pedida de novo. */
  ready: boolean;
  errors: Record<string, string>;
  training: Training;
  today: string;
  keptDay?: number;
  onTraining: (t: Training) => void;
  /** O que a tela mostra que vai nascer, ou nada enquanto a prévia do pedido atual não chega: sem isso não há o que confirmar. */
  onForecast: (f: ChargeForecast | undefined) => void;
  payNow: boolean;
  onPayNow: (v: boolean) => void;
  onUnitChange: (unitId: string, d: UnitDraft) => void;
  onInvalid: (e: ApiError) => void;
  onAgeConfirm: (key: string, confirmations: AgeConfirmation[]) => void;
  /** Avisa quando há turma fora da faixa etária sem confirmação: o assistente desabilita "Concluir Matrícula" (RN-MAT-23). */
  onAgePending: (pending: boolean) => void;
  /** Volta à etapa Aluno; sem ela (aluno que veio da ficha) os blocos do aluno não oferecem "Alterar". */
  onEditStudent?: () => void;
  onEditModalities: () => void;
}) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.summary.";
  const { state, last, forecast, retry } = usePreview(studentId, request, ready);
  useEffect(() => onForecast(forecast), [forecast]); // eslint-disable-line react-hooks/exhaustive-deps
  const billing = state.status === "invalid" && Object.keys(state.fields).some((f) => BILLING_KEYS.includes(f));
  const invalid = state.status === "invalid" && !billing ? state : undefined;
  useEffect(() => {
    if (invalid) onInvalid(new ApiError(422, invalid.message, Object.entries(invalid.fields).map(([field, message]) => ({ field, message }))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalid]);
  const ageWarnings = last?.preview.ageWarnings ?? [];
  const agePending = pendingAge(ageWarnings, modalities.flatMap((m) => m.ageConfirmations ?? []));
  useEffect(() => onAgePending(agePending), [agePending]); // eslint-disable-line react-hooks/exhaustive-deps
  if (state.status === "forbidden") return <ForbiddenState />;
  if (state.status === "error") return <ErrorState onRetry={retry} />;
  const preview = last?.preview;
  if (!preview) return <LoadingState />;
  const shown = { ...errors, ...(state.status === "invalid" ? state.fields : {}) };
  const financial = detail?.guardians.find((g) => g.financial);
  const payer = financial ? first(financial.name) : first(name);
  const address = detail?.street
    ? [
        `${detail.street}, ${detail.number}${detail.complement ? `, ${detail.complement}` : ""}`,
        detail.district,
        [detail.city, detail.state].filter(Boolean).join("/"),
      ].filter(Boolean).join(" · ")
    : undefined;
  const emergency = [detail?.emergencyName, detail?.emergencyRelationship, detail?.emergencyPhone && formatPhoneDisplay(detail.emergencyPhone)].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-4">
      {preview.openDebt.count > 0 && (
        <Banner tone="warn">
          {t(`${k}openDebt`, {
            count: preview.openDebt.count,
            value: formatMoney(preview.openDebt.totalCents),
          })}
        </Banner>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t(`${k}student`)} onEdit={onEditStudent}>
          <Rows
            rows={[
              [t(`${k}name`), name],
              [t(`${k}birth`), detail?.birthDate ? t(`${k}birthValue`, { date: formatDate(detail.birthDate), age: ageOf(detail.birthDate) }) : undefined],
              [t(`${k}cpf`), detail?.cpf ? maskCpf(detail.cpf) : undefined],
              [t(`${k}email`), detail?.email || undefined],
              [t(`${k}phone`), detail?.phone ? formatPhoneDisplay(detail.phone) : undefined],
              [t(`${k}emergency`), emergency || undefined],
            ]}
          />
        </Card>
        {Boolean(detail?.guardians?.length) && (
          <Card title={t(`${k}guardians`)} onEdit={onEditStudent}>
            {detail!.guardians.map((g, i) => (
              <Rows
                key={i}
                rows={[
                  [t(g.financial ? `${k}financial` : `${k}guardian`), [g.name, g.phone && formatPhoneDisplay(g.phone)].filter(Boolean).join(" · ")],
                  [t(`${k}email`), g.email || undefined],
                ]}
              />
            ))}
          </Card>
        )}
        {address && (
          <Card title={t(`${k}address`)} onEdit={onEditStudent}>
            <p className="break-words text-sm font-medium">{address}</p>
          </Card>
        )}
        {modalities.map((m, i) => (
          <ModalityCard
            key={m.key}
            draft={m}
            planName={preview.modalities[i]?.planName ?? ""}
            planCents={preview.modalities[i]?.planCents ?? 0}
            warnings={ageWarnings.filter((w) => w.classId === m.primaryClassId || m.otherClassIds.includes(w.classId))}
            onAgeConfirm={(next) => onAgeConfirm(m.key, next)}
            onEdit={onEditModalities}
          />
        ))}
      </div>
      <section aria-label={t(`${k}charges`)} className="flex flex-col gap-4">
        <TrainingBlock training={training} today={today} keptDay={keptDay} error={shown.nextDueOn} onChange={onTraining} />
        {unitIds.map((id) => (
          <UnitBlock
            key={id}
            unitId={id}
            draft={drafts[id]}
            errors={shown}
            preview={preview}
            loading={state.status === "loading"}
            training={training.on}
            marked={last.marked}
            onChange={(d) => onUnitChange(id, d)}
          />
        ))}
        {/* RN-MAT-26: quantas cobranças nascem e o total, antes de concluir. */}
        {shown.confirmedCharges && <Banner tone="warn">{shown.confirmedCharges}</Banner>}
        <p role="status" className="text-sm font-medium">
          {training.on && !(fullDate(training.date) && last.marked)
            ? t("enrollmentWizard.training.pending")
            : t(`enrollmentWizard.training.${training.on ? "total" : "totalNow"}`, { count: preview.forecast.count, value: formatMoney(preview.forecast.totalCents) })}
        </p>
      </section>
      <Card title={t(`${k}term`)}>
        <p className="text-sm">
          {t(`${k}termText`, { who: payer, student: first(name) })}
        </p>
      </Card>
      {!training.on && <div className="sm:hidden">
        <ChoiceCards
          legend={t(`${k}payment`)}
          value={payNow ? "now" : "portal"}
          onChange={(v) => onPayNow(v === "now")}
          options={[
            { value: "now", label: t(`${k}payNow`) },
            {
              value: "portal",
              label: t(
                `${k}${financial ? "payPortalGuardian" : "payPortalStudent"}`,
              ),
              description: t(`${k}inviteGoes`, { who: payer }),
            },
          ]}
        />
      </div>}
    </div>
  );
}
