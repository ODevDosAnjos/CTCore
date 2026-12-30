import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { BatchErrors } from "@/components/query/BatchErrors";
import { SelectionBar } from "@/components/query/SelectionBar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { OneOffChargeDialog } from "@/features/charges/OneOffChargeDialog";
import { usePermissions } from "@/features/permissions/usePermissions";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { hrefOf } from "@/routes";
import { InactivateDialog } from "./InactivateDialog";
import { classLabel, fitsAge } from "./modalityDialogSummary";
import { ModalityDialog, PickSelect, useClassChoices } from "./ModalityPickers";
import { ageRangeLabel } from "./ageRange";
import { chargeUnits, commonClasses, commonModalities, commonUnits, hasActive, type CommonModality } from "./studentBatch";
import type { StudentRow } from "./types";
import { changeClassBatch } from "./useStudentRecord";

const k = "students.bulk.";

/** Barra de seleção de Alunos (issue 799): cada ação só aparece com a permissão dela; o servidor é a barreira. */
export function StudentBatchActions({ rows, tooMany, onClear, onDone }: { rows: StudentRow[]; tooMany: boolean; onClear: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { permissions } = usePermissions();
  const [changing, setChanging] = useState(false);
  const [inactivating, setInactivating] = useState(false);
  const [charging, setCharging] = useState(false);
  const active = hasActive(rows);
  const modalities = commonModalities(rows);
  const classes = commonClasses(rows);
  const units = commonUnits(rows);
  const billable = chargeUnits(rows);
  const marked = rows.map((r) => ({ id: r.id, name: r.name }));
  const graduate = (classId: string) => void navigate(`${hrefOf("graduationBatch")}?turma=${classId}`, { state: { classId, marked } });
  const graduateButton = (props: object) => (
    <Button writes type="button" variant="secondary" className="min-h-11" disabled={tooMany || classes.length === 0} {...props}>
      {t(`${k}graduate`)}
    </Button>
  );
  const announces = permissions?.ANNOUNCEMENTS === "FULL";
  const announce = () => void navigate(hrefOf("newAnnouncement"), { state: { students: marked, units } });
  const manage = permissions?.STUDENT_MANAGE === "FULL";
  const graduates = permissions?.GRADUATION === "FULL";
  const collects = permissions?.COLLECTIONS === "FULL";
  const hints = [announces && units.length === 0 && t(`${k}noCommonUnit`), graduates && classes.length === 0 && t(`${k}noCommonClass`), manage && modalities.length === 0 && t(`${k}noCommonModality`), manage && !active && t(`${k}noActive`), collects && billable.length === 0 && t(`${k}noChargeUnit`)].filter(Boolean) as string[];
  return (
    <>
      <SelectionBar count={rows.length} tooMany={tooMany ? t("query.tooMany") : undefined} onClear={onClear}>
        {announces && (
          <Button writes type="button" className="min-h-11" disabled={tooMany || units.length === 0} onClick={announce}>
            {t(`${k}announce`)}
          </Button>
        )}
        {graduates &&
          (classes.length > 1 ? (
            <Popover label={t(`${k}pickClass`)} trigger={(p) => graduateButton(p)}>
              {(close) => (
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-medium">{t(`${k}pickClass`)}</span>
                  {classes.map((c) => (
                    <Button key={c.id} type="button" variant="ghost" className="min-h-11 justify-start" onClick={() => { close(); graduate(c.id); }}>
                      {c.name}
                    </Button>
                  ))}
                </div>
              )}
            </Popover>
          ) : (
            graduateButton({ onClick: () => graduate(classes[0].id) })
          ))}
        {manage && (
          <Button writes type="button" variant="secondary" className="min-h-11" disabled={tooMany || modalities.length === 0} onClick={() => setChanging(true)}>
            {t(`${k}changeClass`)}
          </Button>
        )}
        {collects && (
          <Button writes type="button" variant="secondary" className="min-h-11" disabled={tooMany || billable.length === 0} onClick={() => setCharging(true)}>
            {t(`${k}charge`)}
          </Button>
        )}
        {manage && (
          <Button writes type="button" variant="danger" className="min-h-11" disabled={tooMany || !active} onClick={() => setInactivating(true)}>
            {t(`${k}inactivate`)}
          </Button>
        )}
        {hints.map((h) => (
          <span key={h} className="text-sm text-muted-foreground">{h}</span>
        ))}
      </SelectionBar>
      {charging && <OneOffChargeDialog marked={{ people: marked, units: billable }} onClose={() => setCharging(false)} onDone={onDone} />}
      {inactivating && <InactivateDialog students={rows} onClose={() => setInactivating(false)} onDone={onDone} />}
      {changing && <BatchClassDialog students={rows} modalities={modalities} onClose={() => setChanging(false)} onDone={onDone} />}
    </>
  );
}

// RN-MAT-15, RN-MAT-23: uma turma para todos, da mesma unidade e modalidade; tudo ou nada.
function BatchClassDialog({ students, modalities, onClose, onDone }: { students: StudentRow[]; modalities: CommonModality[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [combo, setCombo] = useState(modalities.length === 1 ? modalities[0].id : "");
  const picked = modalities.find((m) => m.id === combo);
  const classes = useClassChoices(picked?.unitId ?? null, picked?.modalityId ?? "");
  const [classId, setClass] = useState("");
  const [reason, setReason] = useState(EMPTY_REASON);
  const state = classes.status === "forbidden" ? "forbidden" : classes.status === "error" || classes.status === "notFound" ? "error" : "ready";
  // RN-MAT-23: quem entra na turma fora da faixa etária dela pede uma confirmação só para todos; quem já a tem como principal não muda.
  const range = classes.data?.items.find((c) => c.id === classId)?.ageRange;
  const outOfRange = range
    ? students.filter((s) => !fitsAge(s.age, range) && !s.modalities.some((m) => m.primaryClass.id === classId))
    : [];
  const ageConfirmations = range ? outOfRange.map((s) => ({ studentId: s.id, studentAge: s.age, minAge: range.minAge, maxAge: range.maxAge })) : [];
  // A marca vale para o que está na tela: mudou a turma, a faixa ou a lista, ela cai.
  const seen = JSON.stringify([classId, ageConfirmations]);
  const [accepted, setAccepted] = useState("");
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      title={t(`${k}classTitle`)}
      state={state}
      retry={classes.reload}
      cancelLabel={t("common.cancel")}
      submitLabel={t(`${k}changeClass`)}
      canSubmit={!!classId && (outOfRange.length === 0 || accepted === seen) && reasonValid(reason, true)}
      summary={[t(`${k}classSummary`, { count: students.length }), t("students.record.enrollment.class.summary.now")]}
      reason={{ label: t("students.record.enrollment.reasonOptional"), value: reason, onChange: setReason, optional: true }}
      work={async () => {
        const { changed, unchanged } = await changeClassBatch({ studentIds: students.map((s) => s.id), classId, ...reasonBody(reason), ...(ageConfirmations.length ? { ageConfirmations } : {}) });
        const already = unchanged ? ` ${t(`${k}already`, { count: unchanged })}` : "";
        toast.success(t(`${k}done`, { count: changed }) + already);
      }}
      onError={(e) => {
        if (e.code === "AGE_RANGE_NOT_CONFIRMED") classes.reload();
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          {modalities.length > 1 && (
            <PickSelect label={t(`${k}modality`)} required value={combo} onChange={(v) => { setCombo(v); setClass(""); }} options={modalities} />
          )}
          <PickSelect label={t("students.record.enrollment.class.primary")} required value={classId} onChange={setClass} disabled={!picked} options={(classes.data?.items ?? []).map((c) => ({ id: c.id, name: classLabel(t, c) }))} error={errors.classId} />
          {range && outOfRange.length > 0 && (
            <Banner tone="warn">
              <p>{t("students.ageRange.batch", { range: ageRangeLabel(t, range.minAge, range.maxAge) })}</p>
              <ul className="max-h-40 overflow-y-auto" tabIndex={0} aria-label={t("students.ageRange.batchList")}>
                {outOfRange.map((s) => (
                  <li key={s.id}>{t("students.ageRange.person", { name: s.name, count: s.age })}</li>
                ))}
              </ul>
              <Checkbox label={t("students.ageRange.acceptBatch")} checked={accepted === seen} onChange={(e) => setAccepted(e.target.checked ? seen : "")} />
            </Banner>
          )}
          <BatchErrors errors={errors} />
        </>
      )}
    </ModalityDialog>
  );
}
