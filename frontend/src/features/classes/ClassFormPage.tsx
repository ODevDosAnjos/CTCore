import { useFormErrors } from "@/components/fields/useFormErrors";
import { useState } from "react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { NumberField } from "@/components/fields/fields";
import { LastChange } from "@/components/LastChange";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { listSearch, useListTo } from "@/components/query/useListTo";
import { BackAction, EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input, Select } from "@/components/ui/field";
import { FormFooter } from "@/components/ui/form-footer";
import { FormCard } from "@/components/forms/FormPage";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { ApiError } from "@/lib/api";
import { LIMITS } from "@/lib/limits";
import { classNameText, holidaysOn, VARIATIONS } from "./classText";
import { hrefOf } from "@/routes";
import { createClass, updateClass, useClass, useClassOptions, type ClassDetail, type ClassInput, type ClassOptions } from "./useClasses";
import { ActionError } from "@/components/errors/ActionError";

type FieldName = "unit" | "variation" | "modality" | "ageRange" | "schedule" | "capacity" | "head" | "assistants" | "form";
type Errors = Partial<Record<FieldName, string>>;
// Campo do servidor -> campo da tela.
const FIELD: Record<string, FieldName> = { unitId: "unit", variation: "variation", modalityId: "modality", ageRangeId: "ageRange", schedule: "schedule", capacity: "capacity", headTeacherId: "head", assistantIds: "assistants" };
const DAYS = [1, 2, 3, 4, 5, 6, 7];
const FORM_ID = "class-form";

// RF-TUR-03 e RNF-59: criação (sem `klass`) e edição da turma como tela (modelo Formulário), com trilha e Salvar e Cancelar fixos.
// O servidor reconfere tudo (alcance, unicidade do nome, titular ativo).
function FormScreen({ klass, onClose, onSaved }: { klass?: ClassDetail; onClose: () => void; onSaved: (saved: ClassDetail) => void }) {
  const loaded = useClassOptions(true);
  return (
    <>
      {loaded.status === "loading" && <LoadingState />}
      {loaded.status === "forbidden" && <ForbiddenState />}
      {loaded.status === "error" && <ErrorState onRetry={loaded.retry} />}
      {loaded.options && <Form key={klass?.id ?? "new"} options={loaded.options} klass={klass} onClose={onClose} onSaved={onSaved} />}
    </>
  );
}

// "Nova turma": cancelar volta à lista; salvar abre a ficha da turma nova, trocando o passo da lista (o formulário chama onClose e depois onSaved).
export function ClassNewPage() {
  const { t } = useTranslation();
  const { search } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const list = useListTo("/turmas");
  useScreenTrail({ list, parts: [{ label: t("classes.new.title") }] });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("classes.new.title")} />
      <FormScreen
        onClose={() => void navigate(list)}
        onSaved={(saved) => {
          toast.success(t("classes.form.created"));
          void navigate(hrefOf("classPanel", { id: saved.id }) + listSearch(search), { replace: true });
        }}
      />
    </div>
  );
}

// "Editar turma": cancelar e salvar voltam à ficha da turma, com a consulta da lista.
export function ClassEditPage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const loaded = useClass(id);
  const list = useListTo("/turmas");
  const panel = hrefOf("classPanel", { id }) + listSearch(search);
  useScreenTrail({ list, parts: [{ label: loaded.klass?.name ?? t("classes.panel.eyebrow"), to: panel }, { label: t("classes.edit.title") }] });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("classes.edit.title")} />
      {loaded.status === "loading" && <LoadingState />}
      {loaded.status === "forbidden" && <ForbiddenState />}
      {loaded.status === "notFound" && <EmptyState title={t("classes.panel.notFoundTitle")} text={t("classes.panel.notFoundText")} action={<BackAction to={list} label={t("states.backToList")} />} />}
      {loaded.status === "error" && <ErrorState onRetry={loaded.retry} />}
      {loaded.klass && <FormScreen klass={loaded.klass} onClose={() => void navigate(panel)} onSaved={() => toast.success(t("classes.form.saved"))} />}
    </div>
  );
}

function Form({ options, klass, onClose, onSaved }: { options: ClassOptions; klass?: ClassDetail; onClose: () => void; onSaved: (saved: ClassDetail) => void }) {
  const { t } = useTranslation();
  const scope = useUnitScope();
  // Na criação a unidade vem do escopo da barra; o campo só aparece com "todas" (ou escopo fora das opções).
  const scoped = options.units.find((u) => u.id === scope.selected);
  const [unitId, setUnitId] = useState(klass?.unit.id ?? scoped?.id ?? (options.units.length === 1 ? options.units[0].id : ""));
  const unit = options.units.find((u) => u.id === unitId);
  const [variation, setVariation] = useState(klass?.variation ?? "");
  const [ageRangeId, setAgeRangeId] = useState(klass?.ageRange?.id ?? "");
  // RN-TUR-01: um horário só para todos os dias marcados.
  const [days, setDays] = useState(() => (klass?.schedule ?? []).map((s) => s.weekday));
  const [from, setFrom] = useState(klass?.schedule[0]?.startsAt ?? "19:00");
  const [to, setTo] = useState(klass?.schedule[0]?.endsAt ?? "20:00");
  const [capacity, setCapacity] = useState(klass?.capacity?.toString() ?? "");
  const [modalityId, setModalityId] = useState(klass?.modality.id ?? "");
  const unitTeachers = unit?.teachers ?? [];
  const teachers = unitTeachers.filter((x) => x.modalityIds.includes(modalityId));
  // Titular inativo (ou que saiu da unidade/modalidade) não é escolha: o campo volta vazio e pede um novo (RN-PRO-05).
  const headGone = !!klass && !teachers.some((x) => x.id === klass.head.id);
  const headCannotTeach = headGone && unitTeachers.some((x) => x.id === klass?.head.id);
  const [headId, setHeadId] = useState(headGone ? "" : (klass?.head.id ?? ""));
  const [assistants, setAssistants] = useState(() => (klass?.assistants ?? []).map((a) => a.id).filter((id) => teachers.some((x) => x.id === id)));
  const [query, setQuery] = useState("");
  const [notify, setNotify] = useState(true);
  const [failure, setFailure] = useState<unknown>(null);
  const [serverErrors, setErrors] = useState<Errors>(
    headGone && klass
      ? { head: t(headCannotTeach ? "classes.form.headCannotTeach" : "classes.form.headGone", { name: klass.head.name, modality: klass.modality.name, unit: klass.unit.name }) }
      : {},
  );
  const [busy, setBusy] = useState(false);

  const schedule = DAYS.filter((d) => days.includes(d)).map((weekday) => ({ weekday, startsAt: from, endsAt: to }));
  const changed = !!klass && JSON.stringify(schedule) !== JSON.stringify(klass.schedule);
  // RN-AGE-02 (issue 1183): horário ou titular novo avisa a turma por e-mail, um só.
  const newHead = !!klass && !!headId && headId !== klass.head.id;
  // R14: com o titular fora, só o nome, a Modalidade, o titular e os auxiliares aparecem até escolher outro.
  const compact = !!klass && headGone && !headId;
  // Prévia do nome (RN-TUR-01), no mesmo formato do servidor; na edição, o nome atual até mudar faixa, variação ou horários.
  const modalityName = klass?.modality.name ?? unit?.modalities.find((m) => m.id === modalityId)?.name;
  const unchanged = !!klass && !changed && ageRangeId === (klass.ageRange?.id ?? "") && variation === (klass.variation ?? "");
  const complete = schedule.length > 0 && !!from;
  const generated = unchanged
    ? klass.name
    : modalityName && complete
      ? classNameText(t, { modality: modalityName, ageRange: options.ageRanges.find((a) => a.id === ageRangeId)?.name ?? null, variation: variation || null, schedule })
      : "";
  // RF-TUR-03 (D5): feriados das próximas 8 semanas nos dias da turma; na edição, só depois de mudar os horários.
  const holidays =
    klass && !changed
      ? []
      : holidaysOn(unit?.holidays ?? [], schedule.map((s) => s.weekday)).map((h) =>
          t("classes.form.holidayItem", {
            name: t(`noClassDays.holidays.${h.code}`),
            day: t(`classes.weekdays.${new Date(`${h.date}T12:00:00Z`).getUTCDay() || 7}`).toLocaleLowerCase("pt-BR"),
            date: `${h.date.slice(8, 10)}/${h.date.slice(5, 7)}`,
          }),
        );

  function pickUnit(id: string) {
    setUnitId(id);
    const next = options.units.find((u) => u.id === id);
    const modalityKept = !!next?.modalities.some((m) => m.id === modalityId);
    if (!modalityKept) setModalityId("");
    const can = (tid: string) => modalityKept && !!next?.teachers.some((x) => x.id === tid && x.modalityIds.includes(modalityId));
    if (!can(headId)) setHeadId("");
    setAssistants((a) => a.filter(can));
  }

  // RN-TUR-05: ao trocar a modalidade, titular e auxiliares que não a ensinam saem da escolha.
  function pickModality(id: string) {
    setModalityId(id);
    const teaches = (tid: string) => unitTeachers.some((x) => x.id === tid && x.modalityIds.includes(id));
    if (!teaches(headId)) setHeadId("");
    setAssistants((a) => a.filter(teaches));
  }

  // Erro de campo só depois de tentar salvar, e some quando o valor fica válido (RNF-50); o do servidor vale até o próximo envio.
  const form = useFormErrors(validate);
  const errors: Errors = { ...serverErrors, ...form.visible };

  function validate(): Errors {
    const found: Errors = {};
    if (!klass && !unitId) found.unit = t("classes.form.unitRequired");
    if (!modalityId) found.modality = t("classes.form.modalityRequired");
    if (!headId) found.head = t("classes.form.headRequired");
    if (compact) return found;
    if (schedule.length === 0) found.schedule = t("classes.form.scheduleRequired");
    else if (!from || !to || to <= from) found.schedule = t("classes.form.scheduleOrder");
    const cap = capacity.trim();
    if (!(/^\d+$/.test(cap) && Number(cap) >= 1 && Number(cap) <= LIMITS.capacity.max)) found.capacity = t("classes.form.capacityInvalid");
    return found;
  }

  async function submit() {
    setErrors({});
    setFailure(null);
    if (form.touchAll()) return;
    const input: ClassInput = {
      variation: variation || null,
      modalityId,
      ageRangeId: ageRangeId || null,
      schedule,
      capacity: Number(capacity),
      headTeacherId: headId,
      assistantIds: assistants.filter((a) => a !== headId),
      ...(klass ? (changed || newHead ? { notifyClass: notify } : {}) : { unitId }),
    };
    setBusy(true);
    try {
      const saved = klass ? await updateClass(klass.id, input) : await createClass(input);
      onClose();
      onSaved(saved);
    } catch (e) {
      const next: Errors = {};
      if (e instanceof ApiError && e.fields.length) for (const f of e.fields) next[FIELD[f.field] ?? "form"] = f.message;
      else if (e instanceof ApiError && e.status === 409) next.form = t("classes.form.conflict");
      else setFailure(e);
      setErrors(next);
    } finally {
      setBusy(false);
    }
  }

  const matches = query.trim()
    ? teachers.filter((x) => x.id !== headId && !assistants.includes(x.id) && x.name.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")))
    : [];
  const nameOf = (id: string) => unitTeachers.find((x) => x.id === id)?.name ?? klass?.assistants.find((a) => a.id === id)?.name ?? "";

  return (
    <>
      <form
        id={FORM_ID}
        noValidate
        className="flex flex-col gap-4"
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void submit();
        }}
      >
        {compact && <p className="text-sm text-muted-foreground">{t("classes.form.headSwap")}</p>}
        <FormCard title={t("classes.form.sections.data")}>
        {!klass && !scoped && (
          <Field label={t("classes.form.unit")} error={errors.unit}>
            {(c) => (
              <Select {...c} className="min-h-11" value={unitId} onChange={(e) => pickUnit(e.target.value)}>
                <option value="">{t("classes.form.choose")}</option>
                {options.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <div className="flex flex-col gap-1">
          <span id="class-generated-name" className="text-sm font-medium">
            {t("classes.form.name")}
          </span>
          <output aria-labelledby="class-generated-name" className={generated ? "text-base font-semibold" : "text-sm text-muted-foreground"}>
            {generated || t("classes.form.namePending")}
          </output>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label={t("classes.form.modality")} error={errors.modality}>
            {(c) =>
              klass ? (
                <Input {...c} value={klass.modality.name} readOnly />
              ) : (
                <Select {...c} className="min-h-11" disabled={!unitId} value={modalityId} onChange={(e) => pickModality(e.target.value)}>
                  <option value="">{t("classes.form.choose")}</option>
                  {(unit?.modalities ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              )
            }
          </Field>
          {!compact && (
            <Field label={t("classes.form.ageRange")} error={errors.ageRange}>
              {(c) => (
                <Select {...c} className="min-h-11" value={ageRangeId} onChange={(e) => setAgeRangeId(e.target.value)}>
                  <option value="">{t("classes.form.noAgeRange")}</option>
                  {options.ageRanges.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {!compact && (
            <Field label={t("classes.form.variation")} error={errors.variation}>
              {(c) => (
                <Select {...c} className="min-h-11" value={variation} onChange={(e) => setVariation(e.target.value)}>
                  <option value="">{t("classes.form.noVariation")}</option>
                  {VARIATIONS.map((v) => (
                    <option key={v} value={v}>
                      {t(`classes.variations.${v}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
        </div>
        </FormCard>
        {!compact && (
          <FormCard title={t("classes.form.sections.schedule")}>
          <div className="flex flex-col gap-2">
            <fieldset aria-describedby={errors.schedule ? "class-schedule-erro" : undefined}>
              <legend className="mb-1 text-sm font-medium">{t("classes.form.days")}</legend>
              <div className="flex flex-wrap gap-x-4">
                {DAYS.map((d) => (
                  <Checkbox
                    key={d}
                    label={t(`classes.weekdaysLong.${d}`)}
                    checked={days.includes(d)}
                    onChange={(e) => setDays((all) => (e.target.checked ? [...all, d] : all.filter((x) => x !== d)))}
                  />
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label={t("classes.form.start")}>{(c) => <Input {...c} type="time" className="min-h-11" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
              <Field label={t("classes.form.end")}>{(c) => <Input {...c} type="time" className="min-h-11" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
            </div>
            {errors.schedule && (
              <p id="class-schedule-erro" className="text-xs text-danger-foreground">
                {errors.schedule}
              </p>
            )}
            {holidays.length > 0 && <Banner tone="warn">{t("classes.form.holidays", { list: holidays.join("; ") })}</Banner>}
            {changed && <Banner tone="info">{t("classes.form.scheduleChanged")}</Banner>}
          </div>
          </FormCard>
        )}
        <FormCard title={t("classes.form.sections.team")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {!compact && (
            <NumberField
              label={t("classes.form.capacity")}
              min={LIMITS.capacity.min}
              max={LIMITS.capacity.max}
              value={capacity === "" ? null : Number(capacity)}
              error={errors.capacity}
              hint={t("classes.form.capacityHelp")}
              onChange={(v) => setCapacity(v === null ? "" : String(v))}
            />
          )}
          <Field label={t("classes.form.head")} error={errors.head} hint={t("classes.form.teachersHelp")}>
            {(c) => (
              <Select {...c} className="min-h-11" value={headId} onChange={(e) => setHeadId(e.target.value)}>
                <option value="">{t("classes.form.choose")}</option>
                {teachers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("classes.form.assistants")} error={errors.assistants}>
            {(c) => (
              <div className="flex flex-col gap-2">
                <Input {...c} className="min-h-11" value={query} placeholder={t("classes.form.assistantsSearch")} autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
                {matches.length > 0 && (
                  <ul className="flex flex-col rounded-md border border-input bg-card">
                    {matches.map((x) => (
                      <li key={x.id}>
                        <button
                          type="button"
                          className="w-full min-h-11 px-3 text-left text-sm hover:bg-surface-soft"
                          onClick={() => {
                            setAssistants((a) => [...a, x.id]);
                            setQuery("");
                          }}
                        >
                          {x.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {assistants.length > 0 && (
                  <ul className="flex flex-wrap gap-2" aria-label={t("classes.form.assistantsChosen")}>
                    {assistants.map((id) => (
                      <li key={id} className="inline-flex items-center gap-1 rounded-full border border-input bg-card py-1 pl-3 pr-1 text-sm">
                        {nameOf(id)}
                        <button type="button" className="inline-flex size-6 items-center justify-center rounded-full hover:bg-surface-soft" aria-label={t("classes.form.removeAssistant", { name: nameOf(id) })} onClick={() => setAssistants((a) => a.filter((y) => y !== id))}>
                          <X aria-hidden className="size-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Field>
        </div>
        </FormCard>
        {(changed || newHead) && <Checkbox label={t("classes.form.notify")} checked={notify} onChange={(e) => setNotify(e.target.checked)} />}
        {failure != null && <ActionError error={failure} />}
          {errors.form && <Banner tone="danger">{errors.form}</Banner>}
      </form>
      <FormFooter>
        {klass && (
          <div className="mr-auto">
            <LastChange value={klass.lastChange} />
          </div>
        )}
        <Button type="button" variant="ghost" className="min-h-11" onClick={onClose} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" form={FORM_ID} className="min-h-11" loading={busy} aria-label={t("classes.form.saveLabel")}>
          {t("classes.form.save")}
        </Button>
      </FormFooter>
    </>
  );
}
