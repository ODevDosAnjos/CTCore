import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Clock, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useBelowMd } from "@/components/query/useBelowSm";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { DateField } from "@/components/ui/date-field";
import { RadioCard } from "@/components/ui/radio-card";
import { Input, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { SummaryBox } from "@/components/ui/summary-box";
import { br, todayIso } from "@/features/agenda/agendaDates";
import { hrefOf } from "@/routes";
import { ALL, useUnitScope } from "@/features/units/UnitScopeProvider";
import { ApiError } from "@/lib/api";
import { AnnouncementPreviewPanel, type PreviewState } from "./AnnouncementPreviewPanel";
import { AnnouncementTargetPicker, choiceTarget, draftTarget, initialChoice, ORGANIZATION, savedChoice, targetName, type TargetChoice } from "./AnnouncementTargetPicker";
import { BodyEditor } from "./BodyEditor";
import { nowInput, ScheduleDialog, sendAtProblem } from "./ScheduleDialog";
import { TypeChips } from "./TypeChips";
import { templateFor } from "./announcementTemplates";
import { ANNOUNCEMENT_TYPES, type AnnouncementChannel, type AnnouncementDraft, type AnnouncementEditable, type AnnouncementTargets, type AnnouncementTemplates, type AnnouncementType } from "./types";
import { invalidateAll } from "@/lib/queryClient";
import { createAnnouncement, fetchAnnouncement, fetchTargets, fetchTemplates, previewAnnouncement, updateAnnouncement, useDailyLimit } from "./useAnnouncements";
import { ActionError } from "@/components/errors/ActionError";

const FIELD_ORDER = ["type", "title", "body", "channels", "pinnedUntil", "sendAt"];
const DEFAULT_LIMIT = 20;

function Field({ id, label, error, help, children }: { id: string; label: string; error?: string; help?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {help && !error && (
        <p id={`${id}-ajuda`} className="text-sm text-muted-foreground">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-erro`} className="text-sm text-danger-foreground">
          {error}
        </p>
      )}
    </div>
  );
}

function ChannelRow({ checked, disabled, onChange, label, hint }: { checked: boolean; disabled?: boolean; onChange?: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="inline-flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-brand [color-scheme:light] dark:[color-scheme:dark]" checked={checked} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} />
      {label}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}


// Issue 904: só a gestão envia comunicado; volta e confirma na lista.
function useListHref() {
  return hrefOf("announcements");
}

// `current` (com o `id`): edição do agendado (issue 1112); sem ele, comunicado novo.
function Form({ targets, templates, current }: { targets: AnnouncementTargets; templates: AnnouncementTemplates; current?: AnnouncementEditable & { id: string } }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const listHref = useListHref();
  const toast = useToast();
  const narrow = useBelowMd();
  const [params] = useSearchParams();
  // Issue 799: os alunos marcados na lista chegam pelo estado da navegação, com as unidades em que todos têm modalidade; sem ele (recarregar), a escolha de sempre.
  const marked = useLocation().state as { students: { id: string }[]; units: { id: string; name: string }[] } | null;
  const students = marked?.students?.length ? marked.students : null;
  const units = students ? marked!.units.filter((u) => targets.units.some((x) => x.id === u.id)) : [];
  // Na edição, os alunos selecionados e a unidade deles não mudam (D1).
  const studentIds = students?.map((s) => s.id) ?? current?.studentIds ?? undefined;
  const title_ = t(current ? "announcements.edit.title" : "announcements.new.title");
  // RF-COM-02: Unidade › Modalidade › Turma; o destino enviado sai da escolha (RN-COM-01).
  const [choice, setChoice] = useState<TargetChoice>(() => {
    if (students) return { unit: units.length === 1 ? units[0].id : "", modality: "", klass: "" };
    if (!current) return initialChoice(targets, params);
    if (current.targetKind === "STUDENTS") return { unit: current.unitId!, modality: "", klass: "" };
    return savedChoice(targets, current) ?? { unit: "", modality: "", klass: "" };
  });
  const [unavailable] = useState(() => !!current && current.targetKind !== "STUDENTS" && !savedChoice(targets, current));
  const target = studentIds ? (choice.unit ? `STUDENTS:${choice.unit}` : "") : choiceTarget(targets, choice);
  const vars = (value: string) => {
    const date = params.get("date");
    const from = params.get("startsOn");
    const to = params.get("endsOn");
    return {
      turma: targetName(targets, value),
      data: date ? br(date) : undefined,
      horario: params.get("time") ?? undefined,
      periodo: from ? (to && to !== from ? `${br(from)} a ${br(to)}` : br(from)) : undefined,
      motivo: params.get("reason") ?? undefined,
    };
  };
  // O preenchimento vem da URL só na abertura; depois a pessoa muda tudo.
  const [start] = useState(() => {
    if (current) return { type: current.type, title: current.title, body: current.body };
    const asked = params.get("type") as AnnouncementType | null;
    const known = !!asked && ANNOUNCEMENT_TYPES.includes(asked);
    return { type: known ? asked : ("GENERAL" as AnnouncementType), ...(known ? templateFor(t, templates, asked, vars(target)) : { title: "", body: "" }) };
  });
  const [type, setType] = useState<AnnouncementType>(start.type);
  const [title, setTitle] = useState(start.title);
  const [body, setBody] = useState(start.body);
  // Na edição o texto gravado é da pessoa: trocar o tipo sempre pede confirmação.
  const applied = useRef(current ? { title: "", body: "" } : { title: start.title, body: start.body });
  const [pendingType, setPendingType] = useState<AnnouncementType>();
  const [email, setEmail] = useState(() => !!current?.channels.includes("EMAIL"));
  const [pinnedUntil, setPinnedUntil] = useState(current?.pinnedUntil ?? "");
  const [mode, setMode] = useState<"NOW" | "SCHEDULED">("NOW");
  const [savedSendAt] = useState(() => (current ? nowInput(new Date(current.sendAt)) : ""));
  const [sendAt, setSendAt] = useState(savedSendAt);
  const [scheduling, setScheduling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [topError, setTopError] = useState<ReactNode>("");
  const [focusTick, setFocusTick] = useState(0);
  const topRef = useRef<HTMLParagraphElement>(null);
  const [previewed, setPreviewed] = useState<{ key: string; value: PreviewState }>();

  // A contagem do dia é da unidade escolhida na barra (RN-COM-07); sem unidade (todas), a tela segue sem ela.
  const scope = useUnitScope();
  const unitId = scope.selected && scope.selected !== ALL ? scope.selected : undefined;
  const unitName = scope.units.find((u) => u.id === unitId)?.name;
  const daily = useDailyLimit(current ? undefined : unitId);

  // RNF-53 (issue 658, D2): o fato de que o comunicado trata (a aula ou o primeiro dia sem aula) limita o agendamento; o servidor confere de novo.
  const aboutDate = params.get("date") ?? undefined;
  const aboutTime = aboutDate ? (params.get("time") ?? undefined) : undefined;
  const factDay = aboutDate ?? (params.get("noClassDayId") ? (params.get("startsOn") ?? undefined) : undefined);
  const maxSendAt = factDay ? `${factDay}T${aboutTime ?? "00:00"}` : undefined;

  const channels: AnnouncementChannel[] = ["PORTAL", ...(email ? (["EMAIL"] as const) : [])];
  const targetPart = draftTarget(target);
  const channelsKey = channels.join(",");

  // A prévia é da combinação destino + canais; enquanto a resposta dela não chega, "contando".
  const previewKey = `${target}|${channelsKey}`;
  const preview: PreviewState | null = !targetPart ? null : previewed?.key === previewKey ? previewed.value : { status: "loading" };
  useEffect(() => {
    const part = draftTarget(target);
    if (!part) return;
    let alive = true;
    const key = `${target}|${channelsKey}`;
    previewAnnouncement({ ...part, ...(studentIds ? { studentIds } : {}), channels: channelsKey.split(",") as AnnouncementChannel[] }).then(
      (data) => alive && setPreviewed({ key, value: { status: "ready", data } }),
      () => alive && setPreviewed({ key, value: { status: "error" } }),
    );
    return () => {
      alive = false;
    };
  }, [target, channelsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (focusTick === 0) return;
    const first = FIELD_ORDER.find((f) => errors[f]);
    if (first) document.getElementById(`ann-${first}`)?.focus();
    else topRef.current?.focus();
  }, [focusTick]); // eslint-disable-line react-hooks/exhaustive-deps

  function applyType(next: AnnouncementType) {
    const text = templateFor(t, templates, next, vars(target));
    setType(next);
    setTitle(text.title);
    setBody(text.body);
    applied.current = text;
    setPendingType(undefined);
  }
  function chooseType(next: AnnouncementType) {
    if (next === type) return;
    if (title !== applied.current.title || body !== applied.current.body) setPendingType(next);
    else applyType(next);
  }

  // `at`: instante já escolhido na janela de agendar (celular); no desktop vale a opção "Agendar" de "Quando".
  async function submit(at?: string) {
    if (busy || !targetPart) return;
    if (current || (!at && !narrow && mode === "SCHEDULED")) {
      const problem = sendAtProblem(sendAt, maxSendAt);
      if (problem) {
        setErrors({ sendAt: t(problem) });
        setTopError("");
        setFocusTick((n) => n + 1);
        return;
      }
    }
    setBusy(true);
    setErrors({});
    setTopError("");
    // Na edição, o horário não tocado vai como está gravado.
    const when = current
      ? sendAt === savedSendAt ? current.sendAt : new Date(sendAt).toISOString()
      : (at ?? (!narrow && mode === "SCHEDULED" && sendAt ? new Date(sendAt).toISOString() : undefined));
    const draft: AnnouncementDraft = {
      ...targetPart,
      ...(studentIds ? { studentIds } : {}),
      type,
      title,
      body,
      channels,
      ...(pinnedUntil ? { pinnedUntil } : {}),
      ...(when ? { sendAt: when } : {}),
      ...(params.get("noClassDayId") ? { noClassDayId: params.get("noClassDayId")! } : {}),
      ...(aboutDate ? { aboutDate } : {}),
      ...(aboutTime ? { aboutTime } : {}),
    };
    try {
      if (current) {
        await updateAnnouncement(current.id, draft);
        toast.success(t("announcements.edit.saved"));
      } else {
        const created = await createAnnouncement(draft);
        toast.success(t(created.status === "SENT" ? "announcements.sentNotice" : "announcements.scheduledNotice"));
      }
      navigate(listHref);
    } catch (err) {
      const fields: Record<string, string> = {};
      let top: ReactNode = "";
      if (err instanceof ApiError && err.status === 400) {
        for (const f of err.fields) {
          // O servidor cita o nome e o motivo do aluno que não pode receber.
          if (f.field.startsWith("studentIds[")) top = f.message;
          else if (FIELD_ORDER.includes(f.field)) fields[f.field] = t(`announcements.new.fields.${f.field === "sendAt" && maxSendAt ? "sendAtWindow" : f.field}`);
          else top = t("announcements.new.fields.other");
        }
        if (!err.fields.length) top = t("announcements.new.fields.other");
      } else if (err instanceof ApiError && err.code === "ANNOUNCEMENT_DAILY_LIMIT") {
        // Na edição o dia cheio é o do campo, não hoje: "cancele um de hoje" seria falso.
        top = !current && unitName ? t("announcements.limitBanner", { unit: unitName, limit: daily?.unit.limit ?? DEFAULT_LIMIT }) : t("announcements.new.errorLimit");
        invalidateAll(); // a recusa não gravou nada, então refaz a contagem do dia
      } else if (err instanceof ApiError && err.code === "ANNOUNCEMENT_ALREADY_SENT") top = t("announcements.edit.errorSent");
      else if (err instanceof ApiError && err.status === 403) top = t("announcements.new.errorForbidden");
      else top = <ActionError plain error={err} />;
      if (!fields.sendAt) setScheduling(false);
      setErrors(fields);
      setTopError(top);
      setFocusTick((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  const describe = (id: string, field: string, help = false) => (errors[field] ? `${id}-erro` : help ? `${id}-ajuda` : undefined);
  // R1 (issue 658): a contagem é a do limite do destino (a da organização inteira, RN-COM-07) e só aparece quando faltam 5 ou menos.
  const counter = choice.unit === ORGANIZATION ? daily?.organization : daily?.unit;
  const left = counter ? counter.limit - counter.used : 0;
  const subtitle = counter && left > 0 && left <= 5 ? t("announcements.new.subtitle", { used: counter.used, limit: counter.limit }) : undefined;

  const targetBlock = studentIds ? (
    <div className="flex flex-col gap-2">
      <p className="font-medium">{t("announcements.new.selectedStudents", { count: studentIds.length })}</p>
      {units.length > 1 ? (
        <Field id="ann-unit" label={t("announcements.new.unit")}>
          <Select id="ann-unit" value={choice.unit} onChange={(e) => setChoice({ unit: e.target.value, modality: "", klass: "" })}>
            <option value="">{t("announcements.new.unitPlaceholder")}</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <p className="text-sm text-muted-foreground">{current ? targets.units.find((u) => u.id === current.unitId)?.name : units[0]?.name}</p>
      )}
      {preview && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {preview.status === "loading" && t("announcements.new.whoGoesLoading")}
          {preview.status === "error" && t("announcements.new.previewError")}
          {preview.status === "ready" && t("announcements.new.whoReceives", { count: preview.data.recipients })}
        </p>
      )}
    </div>
  ) : (
    <>
      {unavailable && !targetPart && <Banner tone="warn">{t("announcements.edit.targetUnavailable")}</Banner>}
      <AnnouncementTargetPicker targets={targets} choice={choice} preview={preview} onChange={setChoice} />
    </>
  );
  const typeBlock = (
    <>
      <TypeChips value={type} onChange={chooseType} select={narrow} hint={!narrow} error={errors.type} describedBy={describe("ann-type", "type")} />
      {pendingType && (
        <div role="alert" className="flex flex-col gap-2 rounded-card border bg-card p-4">
          <p>{t("announcements.new.typeChange", { type: t(`announcements.types.${pendingType}`) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" onClick={() => applyType(pendingType)}>
              {t("announcements.new.typeChangeYes")}
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setPendingType(undefined)}>
              {t("announcements.new.typeChangeNo")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
  const titleBlock = (
    <Field id="ann-title" label={t("announcements.new.titleField")} error={errors.title}>
      <Input id="ann-title" value={title} maxLength={120} aria-invalid={errors.title ? true : undefined} aria-describedby={describe("ann-title", "title")} onChange={(e) => setTitle(e.target.value)} />
    </Field>
  );
  const bodyBlock = (
    <Field id="ann-body" label={t("announcements.new.bodyField")} error={errors.body}>
      <BodyEditor id="ann-body" short={narrow} value={body} onChange={setBody} aria-invalid={errors.body ? true : undefined} aria-describedby={describe("ann-body", "body")} />
    </Field>
  );
  const channelsBlock = (
    <fieldset id="ann-channels" tabIndex={-1} className={narrow ? "flex flex-col gap-1" : "flex flex-wrap items-start gap-x-6 gap-y-1"} aria-describedby={describe("ann-channels", "channels")}>
      <legend className="mb-1 text-sm font-medium">{t("announcements.new.channels")}</legend>
      <ChannelRow checked disabled label={t("announcements.new.channelPortalShort")} hint={narrow ? undefined : t("announcements.new.channelPortalHint")} />
      <ChannelRow checked={email} onChange={setEmail} label={t("announcements.new.channelEmail")} />
      {errors.channels && (
        <p id="ann-channels-erro" className="text-sm text-danger-foreground">
          {errors.channels}
        </p>
      )}
    </fieldset>
  );
  const pinnedBlock = (
    <Field id="ann-pinnedUntil" label={t("announcements.new.pinnedUntil")} error={errors.pinnedUntil}>
      <DateField id="ann-pinnedUntil" min={todayIso()} value={pinnedUntil} aria-invalid={errors.pinnedUntil ? true : undefined} aria-describedby={describe("ann-pinnedUntil", "pinnedUntil")} onChange={(e) => setPinnedUntil(e.target.value)} />
    </Field>
  );
  const sendAtBlock = (
    <Field id="ann-sendAt" label={t("announcements.new.sendAt")} error={errors.sendAt}>
      <DateField id="ann-sendAt" type="datetime-local" min={nowInput()} max={maxSendAt} value={sendAt} aria-invalid={errors.sendAt ? true : undefined} aria-describedby={describe("ann-sendAt", "sendAt")} onChange={(e) => setSendAt(e.target.value)} />
    </Field>
  );
  const topErrorBlock = topError && (
    <div ref={topRef} tabIndex={-1} role="alert" className="rounded-md bg-danger px-4 py-3 text-sm text-danger-foreground">
      {topError}
    </div>
  );
  const scheduleDialog = scheduling && <ScheduleDialog busy={busy} max={maxSendAt} error={errors.sendAt} onClose={() => setScheduling(false)} onConfirm={(at) => void submit(at)} />;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };

  if (narrow) {
    const p = preview?.status === "ready" ? preview.data : null;
    return (
      <form id="ann-form" className="fixed inset-0 z-40 flex flex-col bg-[var(--background)]" onSubmit={onSubmit} noValidate>
        <header className="flex items-center gap-2 border-b border-divider bg-card px-2 py-2">
          <Button asChild variant="ghost" size="icon">
            <Link to={listHref} aria-label={t("announcements.new.back")}>
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
          <PageHeader compact title={title_} className="min-w-0" />
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
          {targetBlock}
          {typeBlock}
          {titleBlock}
          {bodyBlock}
          {channelsBlock}
          {current && pinnedBlock}
          {current && sendAtBlock}
          <SummaryBox label={t("announcements.new.summaryLabel")} items={p ? [t("announcements.new.summaryLine", { count: p.recipients, email: p.email })] : []} />
          {topErrorBlock}
        </div>
        <div className="flex gap-2 border-t border-divider bg-card p-3">
          {current ? (
            <Button type="submit" className="min-h-11 flex-1" disabled={!targetPart} loading={busy}>
              {t("announcements.edit.save")}
            </Button>
          ) : (
          <>
          <Button type="button" variant="secondary" className="min-h-11 flex-1" disabled={!targetPart || busy} onClick={() => setScheduling(true)}>
            <Clock aria-hidden />
            {t("announcements.new.scheduleShort")}
          </Button>
          <Button type="submit" className="min-h-11 flex-1" disabled={!targetPart} loading={busy} aria-label={t("announcements.new.sendLabel")}>
            <Send aria-hidden />
            {busy ? t("announcements.new.sending") : t("announcements.new.sendShort")}
          </Button>
          </>
          )}
        </div>
        {scheduleDialog}
      </form>
    );
  }

  const scheduled = mode === "SCHEDULED";
  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
      <PageHeader title={title_} subtitle={subtitle} />
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4 rounded-card border bg-card p-6">
          {targetBlock}
          {typeBlock}
          {titleBlock}
          {bodyBlock}
          <div className="grid gap-4 md:grid-cols-2">
          {pinnedBlock}
          {current && sendAtBlock}
          </div>
          {channelsBlock}
          {!current && (
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium">{t("announcements.new.when")}</legend>
            <div className="grid grid-cols-2 gap-2">
              <RadioCard name="ann-mode" checked={!scheduled} onChange={() => setMode("NOW")} label={t("announcements.new.now")} />
              <RadioCard name="ann-mode" checked={scheduled} onChange={() => setMode("SCHEDULED")} label={t("announcements.new.schedule")} description={t("announcements.new.scheduleHintRadio")} />
            </div>
            {scheduled && sendAtBlock}
          </fieldset>
          )}
          {topErrorBlock}
        </div>
        <AnnouncementPreviewPanel
          state={preview}
          title={title}
          body={body}
          actions={
            current ? (
              <Button type="submit" className="min-h-11" disabled={!targetPart} loading={busy}>
                {t("announcements.edit.save")}
              </Button>
            ) : (
            <>
              <Button type="submit" className="min-h-11" disabled={!targetPart || (scheduled && !sendAt)} loading={busy} aria-label={scheduled ? t("announcements.new.scheduleSendLabel") : t("announcements.new.sendLabel")}>
                <Send aria-hidden />
                {busy ? t("announcements.new.sending") : t(scheduled ? "announcements.new.scheduleSend" : "announcements.new.send")}
              </Button>
            </>
            )
          }
        />
      </div>
    </form>
  );
}

function Content({ id }: { id?: string }) {
  const listHref = useListHref();
  const { t } = useTranslation();
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<
    | { status: "loading" | "error" | "forbidden" | "missing" | "sent" | "noClassDay" }
    | { status: "ready"; data: AnnouncementTargets; templates: AnnouncementTemplates; current?: AnnouncementEditable & { id: string } }
  >({ status: "loading" });

  useEffect(() => {
    let alive = true;
    Promise.all([fetchTargets(), fetchTemplates(), id ? fetchAnnouncement(id) : undefined]).then(
      ([data, templates, current]) => alive && setState({ status: "ready", data, templates, current: current && { ...current, id: id! } }),
      (e) => {
        if (!alive) return;
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 403) setState({ status: "forbidden" });
        else if (id && status === 404) setState({ status: "missing" });
        else if (id && status === 409) setState({ status: (e as ApiError).code === "ANNOUNCEMENT_ALREADY_SENT" ? "sent" : "noClassDay" });
        else setState({ status: "error" });
      },
    );
    return () => {
      alive = false;
    };
  }, [tick, id]);

  const data = state.status === "ready" ? state.data : null;
  const templates = state.status === "ready" ? state.templates : null;
  const none = !!data && !data.organization && data.units.length === 0 && data.classes.length === 0 && data.modalities.length === 0;
  return (
    <div className="flex flex-col gap-4">
      {!(data && templates && !none) && (
        <Link to={listHref} className="inline-flex min-h-11 items-center self-start text-sm underline">
          {t("announcements.new.back")}
        </Link>
      )}
      {!(data && templates && !none) && <PageHeader title={t(id ? "announcements.edit.title" : "announcements.new.title")} />}
      {state.status === "loading" && <LoadingState />}
      {state.status === "error" && <ErrorState onRetry={() => {
            setState({ status: "loading" });
            setTick((n) => n + 1);
          }} />}
      {state.status === "forbidden" && <ForbiddenState />}
      {state.status === "missing" && <EmptyState title={t("announcements.edit.missingTitle")} text={t("announcements.edit.missingText")} />}
      {state.status === "sent" && <EmptyState title={t("announcements.edit.sentTitle")} text={t("announcements.edit.errorSent")} />}
      {state.status === "noClassDay" && <EmptyState title={t("announcements.edit.noClassDayTitle")} text={t("announcements.edit.noClassDayText")} />}
      {none && <EmptyState title={t("announcements.new.emptyTitle")} text={t("announcements.new.emptyText")} />}
      {state.status === "ready" && !none && <Form targets={state.data} templates={state.templates} current={state.current} />}
    </div>
  );
}

// RF-COM-02: a barreira de dados é o servidor (403 vira "sem permissão" na própria tela).
export function NewAnnouncementPage() {
  return <Content />;
}

// Issue 1112 (RN-COM-06): o mesmo formulário, preenchido com o agendado.
export function EditAnnouncementPage() {
  const { id } = useParams();
  return <Content key={id} id={id} />;
}
