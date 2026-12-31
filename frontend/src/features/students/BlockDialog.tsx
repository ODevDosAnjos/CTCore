import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { BatchErrors } from "@/components/query/BatchErrors";
import { Banner } from "@/components/ui/banner";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { useFunctionOn } from "@/features/permissions/usePermissions";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { ModalityDialog } from "./ModalityPickers";
import type { EnrollmentModality } from "./types";
import { blockModalities, blockStudents } from "./useStudentRecord";

const k = "students.situation.";

/** As modalidades marcadas num grupo de caixas; o erro do servidor aparece embaixo. */
export function ModalityChecks({ rows, value, onChange, error, detail }: { rows: EnrollmentModality[]; value: string[]; onChange: (v: string[]) => void; error?: string; detail?: (row: EnrollmentModality) => string | undefined }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium">{t(`${k}modalities`)}</legend>
      {rows.map((row) => {
        const more = detail?.(row);
        return (
          <div key={row.id}>
            <Checkbox
              label={row.modality.name}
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

// RF-INA-02, RN-INA-06: bloqueia modalidades de um aluno (escolhidas) ou todas as ativas dos marcados na lista (tudo ou nada).
export function BlockDialog({ student, students, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  // RN-INA-06: quem vai ficar fora e voltar é caso de Pausar; o lembrete só aparece com a função.
  const pauseOn = useFunctionOn("pause");
  const [picked, setPicked] = useState(student?.rows.length === 1 ? [student.rows[0].id] : []);
  const [reason, setReason] = useState(EMPTY_REASON);
  const staysActive = student && (student.keepsActive || picked.length < student.rows.length);
  const summary = student
    ? [t(`${k}block.blocked`), t(`${k}block.replaced`), t(`${k}block.${staysActive ? "staysActive" : "becomesInactive"}`, { student: student.name.split(" ")[0] }), t(`${k}block.email`)]
    : [t(`${k}block.batch`, { count: students.length }), t(`${k}block.blocked`), t(`${k}block.replaced`), t(`${k}block.email`)];
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      submitVariant="dangerSolid"
      cancelLabel={t("common.cancel")}
      title={student ? t(`${k}block.title`, { student: student.name.split(" ")[0] }) : t(`${k}block.batchTitle`)}
      state="ready"
      submitLabel={t(`${k}block.submit`)}
      canSubmit={(!student || picked.length > 0) && reasonValid(reason)}
      summary={summary}
      reason={{ label: t(`${k}reason`), value: reason, onChange: setReason, context: "BLOCK" }}
      work={async () => {
        if (student) {
          await blockModalities(student.id, { modalityRowIds: picked, reason: reason.code, ...reasonBody(reason) });
          toast.success(t(`${k}block.done`));
        } else {
          const { changed, unchanged } = await blockStudents({ studentIds: students.map((s) => s.id), reason: reason.code, ...reasonBody(reason) });
          const already = unchanged ? ` ${t(`${k}block.unchanged`, { count: unchanged })}` : "";
          toast.success(t(`${k}block.doneBatch`, { count: changed }) + already);
        }
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          {pauseOn && <Banner tone="info">{t(`${k}block.pauseInstead`)}</Banner>}
          {student && <ModalityChecks rows={student.rows} value={picked} onChange={setPicked} error={errors.modalityRowIds} />}
          <BatchErrors errors={errors} />
        </>
      )}
    </ModalityDialog>
  );
}
