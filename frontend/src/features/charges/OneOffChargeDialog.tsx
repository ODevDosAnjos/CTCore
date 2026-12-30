import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BatchErrors } from "@/components/query/BatchErrors";
import { Banner } from "@/components/ui/banner";
import { PersonRow } from "@/components/ui/person-row";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { useToast } from "@/components/ui/toast";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useStudentModalities } from "@/features/benefits/GrantBenefitDialog";
import { ModalityDialog, PickSelect } from "@/features/students/ModalityPickers";
import { useResource } from "@/features/students/useStudentRecord";
import { formatCurrency, todayIso } from "@/lib/format";
import { LIMITS } from "@/lib/limits";
import { ClassTarget, PeopleList, type Person } from "./OneOffBatchForm";
import { OneOffFields } from "./OneOffFields";
import { StudentSearch } from "./StudentSearch";
import { createOneOff, createOneOffBatch } from "./useChargeCreation";

/** Teto de alunos por pedido em grupo, como no servidor (RNF-63): marcados e turma. */
const MAX_MARKED = 100;
const MAX_CLASS = 200;

/** Alunos marcados na lista de Alunos e as unidades em que todos têm matrícula. */
export type MarkedStudents = { people: Person[]; units: { id: string; name: string }[] };

// RN-COB-11: cobrança avulsa de uma unidade onde o aluno tem matrícula, para um aluno, os marcados ou uma turma. O requestId nasce com a janela: duplo clique ou
// nova tentativa não duplicam (RNF-12). `student`: aluno já escolhido (ficha); esconde a busca. `marked`: grupo vindo de Alunos.
export function OneOffChargeDialog({ onClose, onDone, student, marked }: { onClose: () => void; onDone: () => void; student?: { id: string; name: string }; marked?: MarkedStudents }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "charges.creation.";
  const g = `${k}group.`;
  const requestId = useRef(crypto.randomUUID());
  const created = useRef(0);
  const [mode, setMode] = useState<"one" | "class">("one");
  const [query, setQuery] = useState("");
  const [studentId, setStudentId] = useState(student?.id ?? "");
  const [chosenUnit, setChosenUnit] = useState("");
  const [classId, setClassId] = useState("");
  const [excluded, setExcluded] = useState(new Set<string>());
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [dueOn, setDueOn] = useState("");
  const { students, enrollment } = useStudentModalities(query, studentId);

  const byClass = !student && !marked && mode === "class";
  const group = byClass || !!marked;
  const roster = useResource<{ unit: { id: string }; students: Person[] }>(byClass && classId ? `/classes/${classId}` : null);
  const people = marked?.people ?? (byClass ? (roster.data?.students ?? []) : []);
  const selected = people.filter((p) => !excluded.has(p.id));
  const max = marked ? MAX_MARKED : MAX_CLASS;

  const units = marked?.units ?? [...new Map((enrollment.data?.modalities ?? []).map((m) => [m.unit.id, m.unit])).values()];
  const pickedUnit = units.length === 1 ? units[0].id : chosenUnit;
  const unitId = byClass ? (roster.data?.unit.id ?? "") : pickedUnit;
  const target = group ? selected.length >= 1 && selected.length <= max : !!studentId;
  const canSubmit = target && !!unitId && description.trim().length >= 1 && amount !== null && amount >= 1 && amount <= LIMITS.chargeCents && dueOn >= todayIso();

  async function work() {
    const fields = { requestId: requestId.current, unitId, description: description.trim(), amountCents: amount!, dueOn };
    if (!group) return createOneOff(studentId, fields);
    created.current = (await createOneOffBatch({ ...fields, ...(byClass ? { classId } : {}), studentIds: selected.map((p) => p.id) })).created;
  }

  return (
    <ModalityDialog
      title={t(`${k}title`)}
      cancelLabel={t("common.cancel")}
      state="ready"
      size="sm"
      fullOnMobile={!student}
      submitLabel={t(`${k}submit`)}
      submitAriaLabel={t(group ? `${g}submitLabel` : `${k}submitLabel`)}
      canSubmit={canSubmit}
      errorPrefix={group ? `${g}errors.` : `${k}errors.`}
      summary={group ? [t(`${g}total`, { count: selected.length, total: formatCurrency(selected.length * (amount ?? 0)) })] : undefined}
      work={work}
      // A turma pode ter mudado desde que a lista foi mostrada: relê para a pessoa conferir de novo.
      onError={byClass ? (failure) => failure.fields.length > 0 && roster.reload() : undefined}
      onClose={onClose}
      onDone={() => {
        toast.success(group ? t(`${g}done`, { count: created.current }) : t(`${k}done`));
        onDone();
      }}
    >
      {(errors) => (
        <>
          {!student && !marked && (
            <SegmentedChoice
              className="self-start"
              label={t(`${g}target`)}
              options={[{ value: "one", label: t(`${g}one`) }, { value: "class", label: t(`${g}ofClass`) }]}
              value={mode}
              onChange={(v) => {
                // Outro tipo de pedido, outra chave de repetição; o que era de um alvo não passa para o outro.
                requestId.current = crypto.randomUUID();
                setMode(v as "one" | "class");
                setStudentId("");
                setQuery("");
                setChosenUnit("");
                setClassId("");
                setExcluded(new Set());
              }}
            />
          )}
          {student ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t(`${k}student`)}</span>
              <div className="rounded-md border border-input bg-card p-2">
                <PersonRow name={student.name} size="sm" />
              </div>
            </div>
          ) : (
            !group && (
              <StudentSearch
                query={query}
                onQuery={(q) => {
                  setQuery(q);
                  setStudentId("");
                  setChosenUnit("");
                }}
                students={students}
                studentId={studentId}
                onPick={(v) => {
                  setStudentId(v);
                  setChosenUnit("");
                }}
                error={errors.studentId}
              />
            )
          )}
          {!group && studentId && enrollment.status === "loading" && <LoadingState />}
          {!group && studentId && enrollment.status === "forbidden" && <ForbiddenState />}
          {!group && studentId && (enrollment.status === "error" || enrollment.status === "notFound") && <ErrorState onRetry={enrollment.reload} />}
          {!group && studentId && enrollment.status === "ready" && units.length === 0 && <p className="text-sm text-muted-foreground">{t(`${k}noUnit`)}</p>}
          {byClass && (
            <ClassTarget
              classId={classId}
              onClass={(id) => {
                setClassId(id);
                setExcluded(new Set());
              }}
              roster={roster}
              empty={roster.status === "ready" && people.length === 0}
            />
          )}
          {(marked || (studentId && enrollment.status === "ready")) && units.length > 1 && (
            <PickSelect label={t(`${k}unit`)} value={chosenUnit} onChange={setChosenUnit} options={units} error={errors.unitId} />
          )}
          {(marked || (studentId && enrollment.status === "ready")) && units.length === 1 && <p className="text-sm">{t(`${k}unitFixed`, { unit: units[0].name })}</p>}
          {group && people.length > 0 && <PeopleList people={people} excluded={excluded} onChange={setExcluded} />}
          {group && selected.length > max && <Banner tone="warn">{t(`${g}tooMany`, { count: selected.length, max })}</Banner>}
          <OneOffFields description={description} onDescription={setDescription} onAmount={setAmount} dueOn={dueOn} onDueOn={setDueOn} errors={errors} />
          <p className="text-xs text-muted-foreground">{t(`${k}note`)}</p>
          {byClass && <p className="text-xs text-muted-foreground">{t(`${g}blockedNote`)}</p>}
          <BatchErrors errors={errors} />
        </>
      )}
    </ModalityDialog>
  );
}
