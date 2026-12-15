import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CHAR_COUNTER_FIELD, CharCounter } from "@/components/CharCounter";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { DegreeCounter } from "@/components/ui/degree-counter";
import { Field } from "@/components/ui/field";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { useToast } from "@/components/ui/toast";
import { StudentSearch } from "@/features/charges/StudentSearch";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { combine, ModalityDialog, PickSelect, ReadOnlyField } from "@/features/students/ModalityPickers";
import type { StudentList } from "@/features/students/types";
import { useResource } from "@/features/students/useStudentRecord";
import { api } from "@/lib/api";
import { stepKind } from "./graduationStep";
import type { GraduationContext } from "./useGraduations";

/** Idade completa em `on`; as duas datas em AAAA-MM-DD. */
const ageOn = (birth: string, on: string) => Number(on.slice(0, 4)) - Number(birth.slice(0, 4)) - (on.slice(5) < birth.slice(5) ? 1 : 0);

// RF-GRA-02: "Registrar graduação", da lista (busca o aluno) ou da ficha (aluno fixo). As regras e a barreira são do servidor.
export function RegisterGraduationDialog({ fixed, onClose, onDone }: { fixed?: { id: string; name: string }; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const k = "graduationList.register.";
  const toast = useToast();
  const noteId = useId();
  const [query, setQuery] = useState("");
  const [studentId, setStudentId] = useState(fixed?.id ?? "");
  const [chosenModality, setModality] = useState("");
  const [levelId, setLevel] = useState("");
  const [degree, setDegree] = useState(0);
  const [date, setDate] = useState<string>();
  const [teacherId, setTeacher] = useState("");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState<boolean>();
  const [reason, setReason] = useState(EMPTY_REASON);

  const students = useResource<StudentList>(!fixed && query.trim().length >= 2 ? `/students?q=${encodeURIComponent(query.trim())}&size=25&sort=name` : null);
  const context = useResource<GraduationContext>(studentId ? `/graduations/context?studentId=${studentId}` : null);
  const ready = studentId && context.status === "ready" ? context.data : undefined;
  const modalities = ready?.modalities ?? [];
  const modality = modalities.length === 1 ? modalities[0] : modalities.find((m) => m.id === chosenModality);
  const current = modality?.current ?? null;
  const level = modality?.levels.find((l) => l.id === levelId);
  const day = date ?? modality?.today ?? "";
  const step = modality && level ? stepKind(modality.levels, current, level.id, degree) : undefined;
  const needsReason = step === "skip" || step === "back";
  const tooOldOrYoung = ready && level && day && ((level.minAge !== null && ageOn(ready.birthDate, day) < level.minAge) || (level.maxAge !== null && ageOn(ready.birthDate, day) > level.maxAge));
  const teacher = modality?.teachers.some((x) => x.id === teacherId) ? teacherId : "";
  // R11: a data errada aparece na hora; o `min`/`max` nativo não impede digitar.
  const dateError = day && modality && day > modality.today ? "futureDate" : day && current?.achievedOn && day < current.achievedOn ? "earlierDate" : undefined;
  const canSubmit = !!level && !!day && !dateError && !!teacher && step !== "repeat" && (!needsReason || reasonValid(reason));

  const beltText = (id: string, n: number) => {
    const name = modality?.levels.find((l) => l.id === id)?.name ?? "";
    return n ? t("graduationList.belt", { level: name, count: n }) : name;
  };
  const belt = (id: string, n: number) => {
    const l = modality?.levels.find((x) => x.id === id);
    return l ? <GraduationBelt name={l.name} color={l.color} secondaryColor={l.secondaryColor} degree={n} label={beltText(id, n)} /> : "—";
  };
  // Trocar de aluno ou de modalidade descarta o que dependia deles.
  const reset = () => {
    setLevel("");
    setDegree(0);
    setDate(undefined);
    setTeacher("");
    setReason(EMPTY_REASON);
  };
  const pickStudent = (id: string) => {
    setStudentId(id);
    setModality("");
    setNotify(undefined);
    reset();
  };

  return (
    <ModalityDialog
      title={t(`${k}title`)}
      state={fixed ? combine(context).state : "ready"}
      retry={context.reload}
      size="md"
      scrim="canvas"
      cancelLabel={t("common.cancel")}
      submitLabel={t(`${k}submit`)}
      canSubmit={canSubmit}
      errorPrefix={`${k}errors.`}
      reason={needsReason ? { label: t(`${k}reason`), value: reason, onChange: setReason, context: "SKIP_GRADUATION_STEP" } : undefined}
      work={() =>
        api("/graduations", {
          method: "POST",
          body: {
            studentId,
            modalityId: modality!.id,
            levelId,
            degree,
            achievedOn: day,
            teacherId: teacher,
            note: note.trim() || null,
            notify: notify ?? ready!.notifyDefault,
            ...(needsReason ? reasonBody(reason) : {}),
          },
        })
      }
      onClose={onClose}
      onDone={() => {
        toast.success(t(`${k}done`));
        onDone();
      }}
    >
      {(errors) => (
        <>
          {fixed ? (
            <ReadOnlyField label={t(`${k}student`)} value={fixed.name} />
          ) : (
            <StudentSearch
              query={query}
              onQuery={(q) => {
                setQuery(q);
                pickStudent("");
              }}
              students={students}
              studentId={studentId}
              onPick={pickStudent}
              error={errors.studentId}
            />
          )}
          {studentId && context.status === "loading" && <LoadingState />}
          {studentId && context.status === "forbidden" && <ForbiddenState />}
          {studentId && (context.status === "error" || context.status === "notFound") && <ErrorState onRetry={context.reload} />}
          {ready && modalities.length === 0 && <p className="text-sm text-muted-foreground">{t(`${k}noModality`)}</p>}
          {ready && modalities.length > 0 && (
            <PickSelect
              label={t(`${k}modality`)}
              required
              value={modality?.id ?? ""}
              onChange={(id) => {
                setModality(id);
                reset();
              }}
              options={modalities}
              error={errors.modalityId}
            />
          )}
          {modality && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <span className="block text-sm font-medium">{t(`${k}current`)}</span>
                  <div className="mt-1 flex min-h-11 items-center rounded-md border border-input bg-surface-soft px-3 text-sm">
                    {current ? belt(current.levelId, current.degree) : t(`${k}noCurrent`)}
                  </div>
                </div>
                <div>
                  <span className="block text-sm font-medium">{t(`${k}next`)}</span>
                  <div className="mt-1 flex min-h-11 items-center rounded-md border border-input px-3 text-sm">{belt(levelId, degree)}</div>
                </div>
                <PickSelect label={t(`${k}level`)} required value={levelId} onChange={setLevel} options={modality.levels} error={errors.levelId} />
                <div>
                  <DegreeCounter label={t(`${k}degree`)} value={degree} max={level?.maxDegree ?? 0} onChange={setDegree} disabled={!level} />
                  {(errors.degree || step === "repeat") && <p className="text-xs text-danger-foreground">{errors.degree ?? t(`${k}repeat`)}</p>}
                </div>
                <Field label={t(`${k}achievedOn`)} required error={dateError ? t(`${k}${dateError}`) : errors.achievedOn}>
                  {(c) => <DateField {...c} value={day} min={current?.achievedOn ?? undefined} max={modality.today} onChange={(e) => setDate(e.target.value)} />}
                </Field>
                <PickSelect label={t(`${k}teacher`)} required value={teacher} onChange={setTeacher} options={modality.teachers} error={errors.teacherId} disabled={modality.teachers.length === 0} />
              </div>
              {modality.teachers.length === 0 && <Banner tone="warn">{t(`${k}noTeacher`)}</Banner>}
              {needsReason && <Banner tone="warn">{t(`${k}${step === "back" ? "goesBack" : step}`, { from: beltText(current!.levelId, current!.degree), to: beltText(levelId, degree) })}</Banner>}
              {tooOldOrYoung && <Banner tone="warn">{t(`${k}age`, { level: level.name })}</Banner>}
              <div>
                <label htmlFor={noteId} className="text-sm font-medium">
                  {t(`${k}note`)}
                </label>
                <CharCounter id={noteId} value={note} max={500} onChange={setNote} rows={3} aria-invalid={errors.note ? true : undefined} className={CHAR_COUNTER_FIELD} />
                {errors.note && <p className="text-xs text-danger-foreground">{errors.note}</p>}
              </div>
              <Checkbox label={t(`${k}notify`)} checked={notify ?? ready!.notifyDefault} onChange={(e) => setNotify(e.target.checked)} />
            </>
          )}
        </>
      )}
    </ModalityDialog>
  );
}
