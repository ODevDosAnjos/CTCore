import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, type To } from "react-router";
import { Badge } from "@/components/ui/badge";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useApiQuery } from "@/lib/useApiQuery";
import type { StudentSimple } from "./types";

const LIMIT = 5;


const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

export type SimpleStudent = Pick<StudentSimple, "id" | "name" | "photoUrl" | "belt" | "beltColor" | "beltSecondaryColor" | "degree"> & { blocked?: boolean; paused?: boolean };

// Linha do aluno (foto ou iniciais, nome, faixa); a mesma no painel da aula e no Início do Professor. Sem `blocked`, o selo de situação não aparece.
// RN-INA-04: com `neutral` (Professor), o bloqueado é só "Peça para falar com a recepção", sem dizer o motivo, e a ficha dele não abre.
export function StudentSimpleRow({ s, recordHref, showNoBelt, neutral }: { s: SimpleStudent; recordHref?: (id: string) => To; showNoBelt?: boolean; neutral?: boolean }) {
  const { t } = useTranslation();
  const reception = neutral && s.blocked;
  return (
    <li className="flex min-h-11 flex-wrap items-center gap-2">
      {s.photoUrl ? (
        <img src={s.photoUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" />
      ) : (
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">
          {initials(s.name)}
        </span>
      )}
      {recordHref && !reception ? (
        <Link to={recordHref(s.id)} className="inline-flex min-h-11 min-w-0 items-center break-words font-medium underline">
          {s.name}
        </Link>
      ) : (
        <span className="min-w-0 break-words font-medium">{s.name}</span>
      )}
      {s.belt && s.beltColor ? (
        <GraduationBelt name={s.belt} color={s.beltColor} secondaryColor={s.beltSecondaryColor} degree={s.degree} label={s.belt} className="text-sm" />
      ) : (
        showNoBelt && <span className="text-sm text-muted-foreground">{t("students.simple.noBelt")}</span>
      )}
      {s.blocked !== undefined && (
        <span className="ml-auto flex">
          {reception ? (
            <Badge tone="neutral">{t("students.simple.reception")}</Badge>
          ) : s.paused ? (
            <Badge tone="info">{t("students.simple.paused")}</Badge>
          ) : (
            <Badge tone={s.blocked ? "danger" : "ok"}>{t(s.blocked ? "students.simple.blocked" : "students.simple.active")}</Badge>
          )}
        </span>
      )}
    </li>
  );
}

// R22 (02): lista simples da turma ou da aula, a mesma para o Professor e para a gestão. Só nome, foto, faixa e bloqueio;
// quem recusa e quem recorta é o servidor, sem depender das chaves do Professor.
export function StudentSimpleList({
  lessonId,
  classId,
  recordHref,
  noRecordNotice,
  neutral,
}: {
  lessonId?: string;
  classId?: string;
  recordHref?: (id: string) => To;
  noRecordNotice?: boolean;
  neutral?: boolean;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const q = useApiQuery<StudentSimple[]>(`/students/simple?${lessonId ? `lessonId=${lessonId}` : `classId=${classId}`}`);
  if (q.status === "loading" || q.status === "idle") return <LoadingState />;
  if (q.status === "forbidden") return <ForbiddenState />;
  if (!q.data) return <ErrorState onRetry={q.reload} />;
  const state = { items: q.data };
  if (state.items.length === 0) return <EmptyState title={t("students.simple.emptyTitle")} text={t("students.simple.emptyText")} />;
  return (
    <>
    <ul className="flex flex-col gap-2">
      {(all ? state.items : state.items.slice(0, LIMIT)).map((s) => (
        <StudentSimpleRow key={s.id} s={s} recordHref={recordHref} neutral={neutral} />
      ))}
    </ul>
    {!all && state.items.length > LIMIT && (
      <div className="mt-1 flex">
        <Button variant="ghost" className="min-h-11" onClick={() => setAll(true)}>
          {t("students.simple.showAll", { count: state.items.length })}
        </Button>
      </div>
    )}
    {noRecordNotice && <p className="mt-2 text-sm text-muted-foreground">{t("students.simple.noRecord")}</p>}
    </>
  );
}
