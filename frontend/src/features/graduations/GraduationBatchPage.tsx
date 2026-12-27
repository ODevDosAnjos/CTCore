import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { FormCard, FormPage } from "@/components/forms/FormPage";
import { useQueryParams } from "@/components/query/useQueryParams";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field, Select } from "@/components/ui/field";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { PickSelect } from "@/features/students/ModalityPickers";
import { useResource } from "@/features/students/useStudentRecord";
import { ApiError } from "@/lib/api";
import { hrefOf } from "@/routes";
import { nextOf, type BatchAction } from "./graduationStep";
import {
  registerBatch,
  type BatchContext,
  type BatchLevel,
  type BatchStudent,
} from "./useGraduationBatch";
import type { GraduationOptions } from "./useGraduations";
import { ActionError } from "@/components/errors/ActionError";

type Pick = Record<string, BatchAction>;
const NONE = "NONE";

// RF-GRA-03: graduar vários alunos de uma turma, tudo ou nada. As regras e a barreira são do servidor; a tela só espelha o que ele recusa.
export function GraduationBatchPage() {
  const { t } = useTranslation();
  const k = "graduationBatch.";
  const navigate = useNavigate();
  const toast = useToast();
  const list = hrefOf("graduation");
  const query = useQueryParams();
  const classId = query.get("turma");
  // Issue 799: os marcados na lista de Alunos chegam pelo estado da navegação; sem ele (recarregar ou trocar a turma), a turma toda.
  const state = useLocation().state as { classId: string; marked: { id: string; name: string }[] } | null;
  const only = state && state.classId === classId ? state.marked : null;
  const [wholeClass, setWholeClass] = useState(false);
  const options = useResource<GraduationOptions>("/graduations/options");
  const context = useResource<BatchContext>(
    classId ? `/graduations/batch-context?classId=${classId}` : null,
  );
  const ready =
    classId && context.status === "ready" ? context.data : undefined;

  const [picks, setPicks] = useState<Pick>({});
  const [levelFilter, setLevelFilter] = useState("");
  const [date, setDate] = useState<string>();
  const [teacherId, setTeacher] = useState("");
  const [notify, setNotify] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Trocar de turma descarta o que dependia dela (ajuste durante a renderização, sem remontar o seletor).
  const [seen, setSeen] = useState(classId);
  if (seen !== classId) {
    setSeen(classId);
    setPicks({});
    setLevelFilter("");
    setDate(undefined);
    setTeacher("");
    setNotify(undefined);
    setErrors({});
  }

  const marked = ready ? ready.students.filter((s) => picks[s.id]) : [];
  // RN-GRA-05: a data mínima é a maior graduação atual entre os marcados.
  const min = marked.reduce<string | undefined>(
    (m, s) =>
      s.current.achievedOn && (!m || s.current.achievedOn > m)
        ? s.current.achievedOn
        : m,
    undefined,
  );
  const day = date ?? ready?.today ?? "";
  const dateError =
    ready && day && day > ready.today
      ? t(`${k}futureDate`)
      : min && day && day < min
        ? t(`${k}earlierDate`)
        : errors.achievedOn;
  const teacher = ready?.teachers.some((x) => x.id === teacherId)
    ? teacherId
    : "";
  const canSubmit =
    !!ready && marked.length > 0 && !!day && !dateError && !!teacher && !busy;

  const submit = async () => {
    if (!ready || !canSubmit) return;
    setBusy(true);
    setErrors({});
    setFailure(null);
    try {
      await registerBatch({
        classId: classId!,
        achievedOn: day,
        teacherId: teacher,
        notify: notify ?? ready.notifyDefault,
        items: marked.map((s) => ({
          studentId: s.id,
          fromLevelId: s.current.levelId,
          fromDegree: s.current.degree,
          action: picks[s.id],
        })),
      });
      toast.success(t(`${k}done`, { count: marked.length }));
      void navigate(list);
    } catch (e) {
      if (e instanceof ApiError) {
        const next: Record<string, string> = {};
        for (const f of e.fields)
          next[f.field.startsWith("items[") ? "form" : f.field] = f.message;
        if (e.status === 403) next.form = t("states.forbiddenTitle");
        setErrors(
          next,
        );
        if (!Object.keys(next).length) setFailure(e);
        if (e.status === 409) context.reload();
      } else setFailure(e);
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (!classId)
    body = (
      <EmptyState
        variant="card"
        title={t(`${k}pickClass`)}
        text={t(`${k}pickClassText`)}
      />
    );
  else if (context.status === "loading" || context.status === "idle")
    body = <LoadingState variant="card" />;
  else if (context.status === "forbidden")
    body = <ForbiddenState variant="card" />;
  else if (!ready)
    body = <ErrorState variant="card" onRetry={context.reload} />;
  else if (ready.students.length === 0)
    body = (
      <EmptyState
        variant="card"
        title={t(`${k}empty`)}
        text={t(`${k}emptyText`)}
      />
    );
  else {
    const levelOf = (id: string) => ready.levels.find((l) => l.id === id);
    const inScope = only && !wholeClass ? ready.students.filter((s) => only.some((m) => m.id === s.id)) : ready.students;
    const missing = only?.filter((m) => !ready.students.some((s) => s.id === m.id)).map((m) => m.name) ?? [];
    const shown = levelFilter
      ? inScope.filter((s) => s.current.levelId === levelFilter)
      : inScope;
    body = (
      <>
        <FormCard title={t(`${k}studentsTitle`)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <PickSelect
              label={t(`${k}levelFilter`)}
              value={levelFilter}
              onChange={setLevelFilter}
              options={ready.levels}
              blank={t(`${k}allLevels`)}
            />
            <p role="status" className="self-end text-sm text-muted-foreground">
              {t(`${k}counter`, {
                marked: marked.length,
                total: inScope.length,
              })}
            </p>
          </div>
          {missing.length > 0 && <Banner tone="warn">{t(`${k}notEligible`, { count: missing.length, names: missing.join(", ") })}</Banner>}
          {only && !wholeClass && (
            <Button type="button" variant="ghost" className="min-h-11 self-start" onClick={() => setWholeClass(true)}>
              {t(`${k}wholeClass`)}
            </Button>
          )}
          {levelFilter && shown.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t(`${k}noneInLevel`)}
            </p>
          )}
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((s) => (
              <StudentRow
                key={s.id}
                student={s}
                levels={ready.levels}
                pick={picks[s.id]}
                onPick={(a) =>
                  setPicks((p) =>
                    a
                      ? { ...p, [s.id]: a }
                      : Object.fromEntries(
                          Object.entries(p).filter(([id]) => id !== s.id),
                        ),
                  )
                }
                levelOf={levelOf}
              />
            ))}
          </ul>
        </FormCard>
        <FormCard title={t(`${k}recordTitle`)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t(`${k}achievedOn`)} required error={dateError}>
              {(c) => (
                <DateField
                  {...c}
                  value={day}
                  min={min}
                  max={ready.today}
                  onChange={(e) => setDate(e.target.value)}
                />
              )}
            </Field>
            <PickSelect
              label={t(`${k}teacher`)}
              required
              value={teacher}
              onChange={setTeacher}
              options={ready.teachers}
              error={errors.teacherId}
              disabled={ready.teachers.length === 0}
            />
          </div>
          {ready.teachers.length === 0 && (
            <Banner tone="warn">{t(`${k}noTeacher`)}</Banner>
          )}
          <Checkbox
            label={t(`${k}notify`)}
            checked={notify ?? ready.notifyDefault}
            onChange={(e) => setNotify(e.target.checked)}
          />
          {failure != null && <ActionError error={failure} />}
          {errors.form && <Banner tone="danger">{errors.form}</Banner>}
        </FormCard>
      </>
    );
  }

  return (
    <FormPage
      busy={busy}
      footer={
        <>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            onClick={() => void navigate(list)}
            disabled={busy}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            loading={busy}
            disabled={!canSubmit}
            onClick={() => void submit()}
          >
            {marked.length
              ? t(`${k}submit`, { count: marked.length })
              : t(`${k}submitNone`)}
          </Button>
        </>
      }
    >
      <PageHeader title={t(`${k}title`)} />
      <FormCard title={t(`${k}classTitle`)}>
        {options.status === "forbidden" && <ForbiddenState variant="card" />}
        {options.status === "error" && (
          <ErrorState variant="card" onRetry={options.reload} />
        )}
        {options.data && (
          <PickSelect
            label={t(`${k}class`)}
            required
            value={classId}
            onChange={(id) => query.set({ turma: id }, true)}
            options={options.data.classes}
            blank={t(`${k}pickClass`)}
          />
        )}
      </FormCard>
      {body}
    </FormPage>
  );
}

// Uma linha por aluno: a graduação atual, a escolha e a graduação que ele fica. Opção que o servidor recusaria sai desabilitada, com a razão.
function StudentRow({
  student,
  levels,
  pick,
  onPick,
  levelOf,
}: {
  student: BatchStudent;
  levels: BatchLevel[];
  pick: BatchAction | undefined;
  onPick: (a: BatchAction | undefined) => void;
  levelOf: (id: string) => BatchLevel | undefined;
}) {
  const { t } = useTranslation();
  const k = "graduationBatch.";
  const belt = (id: string, n: number) => {
    const l = levelOf(id);
    if (!l) return "—";
    const text = n
      ? t("graduationList.belt", { level: l.name, count: n })
      : l.name;
    return (
      <GraduationBelt
        name={l.name}
        color={l.color}
        secondaryColor={l.secondaryColor}
        degree={n}
        label={text}
      />
    );
  };
  const target = pick ? nextOf(levels, student.current, pick) : null;
  const degreeBlocked = nextOf(levels, student.current, "NEXT_DEGREE") === null;
  const levelBlocked = nextOf(levels, student.current, "NEXT_LEVEL") === null;
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{student.name}</p>
        <p className="text-sm text-muted-foreground">
          {belt(student.current.levelId, student.current.degree)}
        </p>
      </div>
      <div className="sm:w-52 sm:shrink-0">
        <Select
          aria-label={t(`${k}choiceFor`, { name: student.name })}
          value={pick ?? NONE}
          onChange={(e) =>
            onPick(
              e.target.value === NONE
                ? undefined
                : (e.target.value as BatchAction),
            )
          }
        >
          <option value={NONE}>{t(`${k}actions.none`)}</option>
          <option value="NEXT_DEGREE" disabled={degreeBlocked}>
            {t(`${k}actions.NEXT_DEGREE`)}
            {degreeBlocked ? ` (${t(`${k}maxDegree`)})` : ""}
          </option>
          <option value="NEXT_LEVEL" disabled={levelBlocked}>
            {t(`${k}actions.NEXT_LEVEL`)}
            {levelBlocked ? ` (${t(`${k}lastLevel`)})` : ""}
          </option>
        </Select>
      </div>
      <div className="min-h-6 text-sm sm:w-56 sm:shrink-0">
        {target ? (
          belt(target.levelId, target.degree)
        ) : (
          <span className="text-muted-foreground">{t(`${k}stays`)}</span>
        )}
      </div>
    </li>
  );
}
