import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { BatchErrors } from "@/components/query/BatchErrors";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { ModalityDialog } from "./ModalityPickers";
import type { EnrollmentModality } from "./types";
import { inactivateModalities, inactivateStudents } from "./useStudentRecord";

const k = "students.situation.";

/** As modalidades marcadas num grupo de caixas; o erro do servidor aparece embaixo. */
export function ModalityChecks({ rows, value, onChange, error, disabledHint, detail }: { rows: EnrollmentModality[]; value: string[]; onChange: (v: string[]) => void; error?: string; disabledHint?: (row: EnrollmentModality) => string | undefined; detail?: (row: EnrollmentModality) => string | undefined }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium">{t(`${k}modalities`)}</legend>
      {rows.map((row) => {
        const hint = disabledHint?.(row);
        const name = row.modality.name;
        const more = hint ? undefined : detail?.(row);
        return (
          <div key={row.id}>
            <Checkbox
              label={hint ? `${name} (${hint})` : name}
              disabled={!!hint}
              aria-describedby={more ? `${id}-${row.id}` : undefined}
              checked={value.includes(row.id)}
              onChange={(e) => onChange(e.target.checked ? [...value, row.id] : value.filter((x) => x !== row.id))}
            />
            {more && (
              <p id={`${id}-${row.id}`} className="pl-6 text-xs text-muted-foreground">
                {more}
              </p>
            )}
          </div>
        );
      })}
      {error && <p className="text-sm text-danger-foreground">{error}</p>}
    </fieldset>
  );
}

type Props = { onClose: () => void; onDone: () => void } & (
  | { student: { id: string; name: string; rows: EnrollmentModality[]; keepsActive: boolean }; students?: never }
  | { students: { id: string }[]; student?: never }
);

// RF-INA-02, RN-INA-06: inativa modalidades de um aluno (escolhidas) ou todas as ativas dos marcados na lista (tudo ou nada).
export function InactivateDialog({ student, students, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const [picked, setPicked] = useState(student?.rows.length === 1 ? [student.rows[0].id] : []);
  const [reason, setReason] = useState(EMPTY_REASON);
  const staysActive = student && (student.keepsActive || picked.length < student.rows.length);
  const summary = student
    ? [t(`${k}inactivate.blocked`), t(`${k}inactivate.replaced`), t(`${k}inactivate.${staysActive ? "staysActive" : "becomesInactive"}`, { student: student.name.split(" ")[0] }), t(`${k}inactivate.email`)]
    : [t(`${k}inactivate.batch`, { count: students.length }), t(`${k}inactivate.blocked`), t(`${k}inactivate.replaced`), t(`${k}inactivate.email`)];
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      submitVariant="dangerSolid"
      cancelLabel={t("common.cancel")}
      title={student ? t(`${k}inactivate.title`, { student: student.name.split(" ")[0] }) : t(`${k}inactivate.batchTitle`)}
      state="ready"
      submitLabel={t(`${k}inactivate.submit`)}
      canSubmit={(!student || picked.length > 0) && reasonValid(reason)}
      summary={summary}
      reason={{ label: t(`${k}reason`), value: reason, onChange: setReason, context: "INACTIVATE" }}
      work={async () => {
        if (student) {
          await inactivateModalities(student.id, { modalityRowIds: picked, reason: reason.code, ...reasonBody(reason) });
          toast.success(t(`${k}inactivate.done`));
        } else {
          const { changed, unchanged } = await inactivateStudents({ studentIds: students.map((s) => s.id), reason: reason.code, ...reasonBody(reason) });
          const already = unchanged ? ` ${t(`${k}inactivate.unchanged`, { count: unchanged })}` : "";
          toast.success(t(`${k}inactivate.doneBatch`, { count: changed }) + already);
        }
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          {student && <ModalityChecks rows={student.rows} value={picked} onChange={setPicked} error={errors.modalityRowIds} />}
          <BatchErrors errors={errors} />
        </>
      )}
    </ModalityDialog>
  );
}
