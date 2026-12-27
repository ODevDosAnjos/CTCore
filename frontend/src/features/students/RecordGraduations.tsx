import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { CorrectGraduationDialog } from "@/features/graduations/CorrectGraduationDialog";
import { RegisterGraduationDialog } from "@/features/graduations/RegisterGraduationDialog";
import { reasonLabel } from "@/features/reasons/reasonLabel";
import { formatDate } from "@/lib/format";
import type { GraduationTimelineItem } from "./types";
import { useStudentGraduations } from "./useStudentRecord";

// RF-GRA-04: linha do tempo de graduações por modalidade, da mais recente para a mais antiga; registrar (RF-GRA-02) e corrigir (RN-GRA-12).
export function RecordGraduations({ studentId, studentName, canRegister, onChanged }: { studentId: string; studentName: string; canRegister: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const k = "students.record.graduations.";
  const { status, data, reload } = useStudentGraduations(studentId);
  const [registering, setRegistering] = useState(false);
  const [correcting, setCorrecting] = useState<{ modalityId: string; item: GraduationTimelineItem }>();
  const changed = () => {
    reload();
    onChanged();
  };

  let body;
  if (status === "loading") body = <LoadingState />;
  else if (status === "forbidden") body = <ForbiddenState />;
  else if (status === "error" || status === "notFound" || !data) body = <ErrorState onRetry={reload} />;
  else if (data.modalities.every((m) => m.items.length === 0)) body = <EmptyState title={t(`${k}empty.title`)} text={t(`${k}empty.text`)} />;
  else {
    body = (
      <div className="flex w-full flex-col gap-5">
        {data.modalities.filter((m) => m.items.length > 0).map(({ modality, items }) => (
          <section key={modality.id} aria-label={modality.name} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{modality.name}</h3>
            <ul className="flex flex-col gap-2">
              {items.map((item) => {
                const belt = item.degree ? t("graduationList.belt", { level: item.level.name, count: item.degree }) : item.level.name;
                const date = item.achievedOn ? formatDate(item.achievedOn) : t(`${k}noDate`);
                return (
                  <li key={item.id} className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className={item.corrected ? "flex min-w-0 flex-col gap-1 line-through" : "flex min-w-0 flex-col gap-1"}>
                      <div className="flex flex-wrap items-center gap-2">
                        <GraduationBelt name={item.level.name} color={item.level.color} secondaryColor={item.level.secondaryColor} degree={item.degree} label={belt} />
                        <span className="text-sm tabular-nums">{date}</span>
                      </div>
                      <p className="break-words text-xs text-muted-foreground">
                        {[item.teacher && t(`${k}teacher`, { name: item.teacher.name }), t(`${k}registeredBy`, { name: item.registeredBy.name })].filter(Boolean).join(" · ")}
                      </p>
                      {item.note && <p className="break-words text-xs text-muted-foreground">{item.note}</p>}
                      {item.correction && item.reason && <p className="break-words text-xs text-muted-foreground">{t(`${k}reason`, { reason: reasonLabel(t, item.reason.code, item.reason.text) })}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.origin && <Badge tone="info">{t(`${k}origin`)}</Badge>}
                      {item.origin && <Badge tone={item.hasProof ? "ok" : "neutral"}>{t(`${k}${item.hasProof ? "withProof" : "noProof"}`)}</Badge>}
                      {item.correction && <Badge tone="acc">{t(`${k}correction`)}</Badge>}
                      {item.corrected && <Badge tone="neutral">{t(`${k}corrected`)}</Badge>}
                      {data.canCorrect && !item.corrected && (
                        <Button writes variant="secondary" size="sm" className="min-h-11" aria-label={t(`${k}correctFor`, { level: belt, date })} onClick={() => setCorrecting({ modalityId: modality.id, item })}>
                          {t(`${k}correct`)}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">{t(`${k}text`)}</p>
      {canRegister && (
        <Button writes className="min-h-11" onClick={() => setRegistering(true)}>
          <Plus aria-hidden="true" />
          {t("graduationList.register.open")}
        </Button>
      )}
      {body}
      {registering && <RegisterGraduationDialog fixed={{ id: studentId, name: studentName }} onClose={() => setRegistering(false)} onDone={changed} />}
      {correcting && <CorrectGraduationDialog studentId={studentId} modalityId={correcting.modalityId} item={correcting.item} onClose={() => setCorrecting(undefined)} onDone={changed} />}
    </div>
  );
}
