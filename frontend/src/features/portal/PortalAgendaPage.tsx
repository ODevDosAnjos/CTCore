import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { FilterMenu, csv } from "@/components/query/FilterMenu";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Select } from "@/components/ui/field";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { sundayOf, todayIso } from "@/features/agenda/agendaDates";
import { modalityColor } from "@/features/agenda/lessonText";
import { WeekBoard, type BoardItem } from "@/features/agenda/WeekBoard";
import { formatDate } from "@/lib/format";
import { PortalHeading } from "./PortalHeading";
import { usePortalSchedule, type PortalScheduleData, type ScheduleLesson, type ScheduleScope } from "./usePortalSchedule";

// RN-AGE-04, RN-AGE-05: a aula com seus avisos, sempre em texto. O motivo e o resumo são texto, nunca HTML.
function lessonItem(l: ScheduleLesson, showUnit: boolean, t: TFunction): BoardItem {
  const cancelled = l.status === "CANCELLED";
  const reason =
    l.cancelReasonCode === "OTHER" || !l.cancelReasonCode
      ? (l.cancelReason ?? (l.cancelReasonCode ? t("agenda.cancelReasons.OTHER") : null))
      : t(`agenda.cancelReasons.${l.cancelReasonCode}`);
  const parts = [
    l.originalDate || l.originalStartsAt ? t("portalAgenda.wasOn", { date: formatDate(l.originalDate ?? l.date), time: l.originalStartsAt ?? l.startsAt }) : null,
    l.substitute && l.teacherName ? t("portalAgenda.substituteName", { name: l.teacherName }) : null,
  ].filter(Boolean);
  const kind = l.kind === "MAIN" ? { label: t("portalAgenda.mainPill"), tone: "info" as const } : { label: t(`portalAgenda.kind.${l.kind}`), tone: "neutral" as const };
  return {
    id: l.id,
    date: l.date,
    startsAt: l.startsAt,
    endsAt: l.endsAt,
    name: l.title,
    teacher: l.teacherName ?? t("agenda.teacherPending"),
    unit: showUnit ? l.unit.name : undefined,
    color: modalityColor(l.modality.id),
    cancelled,
    badges: [kind, ...(l.changed && !cancelled ? [{ label: t("portalAgenda.changed"), tone: "warn" as const }] : [])],
    lines: [
      cancelled && reason && t("portalAgenda.reason", { reason }),
      l.changed && !cancelled && (parts.length ? parts.join(" · ") : t("portalAgenda.changedGeneric")),
      l.past && t("portalAgenda.past"),
    ],
    footer: l.noticeId && (
      <Link to={`/portal/avisos?aviso=${l.noticeId}`} className="inline-flex min-h-6 items-center text-sm underline" aria-label={t("portalAgenda.viewNoticeOf", { title: l.title })}>
        {t("portalAgenda.viewNotice")}
      </Link>
    ),
  };
}

function toBoard(data: PortalScheduleData, modality: string, t: TFunction) {
  const chosen = csv(modality);
  const showUnit = new Set([...data.lessons, ...(data.events ?? [])].map((i) => i.unit.id)).size > 1;
  const lessons = data.lessons.filter((l) => !chosen.length || chosen.includes(l.modality.id)).map((l) => lessonItem(l, showUnit, t));
  // Issue 909: Seminário ou Outro da unidade.
  const events = (data.events ?? []).map((e): BoardItem => ({
    id: e.id,
    date: e.date,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    name: e.title,
    unit: showUnit ? e.unit.name : undefined,
    color: "var(--muted-foreground)",
    badges: [{ label: t(`portalAgenda.event.${e.kind}`), tone: "neutral" }],
    lines: [e.notes],
  }));
  return { items: [...lessons, ...events], noClass: data.noClassDays.map((n) => ({ id: n.unit.id + n.date + n.reason, date: n.date, reason: n.reason })) };
}

// RF-POR-04: agenda da semana do aluno em `?aluno=`, `?semana=` e `?escopo=` (padrão: primeiro cartão, hoje, todos os horários). Só consulta.
export function PortalAgendaPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const student = params.get("aluno");
  const picked = /^\d{4}-\d{2}-\d{2}$/.test(params.get("semana") ?? "") ? params.get("semana")! : null;
  const scope: ScheduleScope = params.get("escopo") === "MAIN" ? "MAIN" : "ALL";
  const [modality, setModality] = useState("");
  // Os controles ficam na tela enquanto a semana nova carrega.
  const [last, setLast] = useState<PortalScheduleData>();
  // A consulta leva o domingo da semana: trocar de dia não recarrega.
  const week = picked && sundayOf(picked) !== sundayOf(last?.today ?? todayIso()) ? sundayOf(picked) : null;
  const { status, data, reload } = usePortalSchedule(student, week, scope);
  if (data && data !== last) setLast(data);
  const shown = data ?? last;
  const today = shown?.today ?? todayIso();

  const change = (patch: Record<string, string | null>) => {
    if ("aluno" in patch) setModality("");
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const modalities = [...new Map((shown?.lessons ?? []).map((l) => [l.modality.id, l.modality])).values()];
  const board = status === "ready" && data ? toBoard(data, modality, t) : { items: [], noClass: [] };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <PortalHeading title={t("portalAgenda.title")} />
        {shown && (
          <SegmentedChoice
            label={t("portalAgenda.scopeLabel")}
            className="gap-0.5 rounded-lg border-0 bg-surface-soft p-[3px] max-sm:w-full max-sm:[&_label]:flex-1 [&_label]:min-h-8 [&_label]:rounded-md [&_label]:px-3 [&_label]:text-[13px]"
            options={[
              { value: "MAIN", label: t("portalAgenda.scopeMain") },
              { value: "ALL", label: t("portalAgenda.scopeAll") },
            ]}
            value={scope}
            onChange={(v) => change({ escopo: v === "MAIN" ? "MAIN" : null })}
          />
        )}
      </div>
      <WeekBoard
        today={today}
        selected={picked ?? today}
        onSelect={(d) => change({ semana: d === today ? null : d })}
        items={board.items}
        noClass={board.noClass}
        status={status === "ready" && data ? undefined : status === "loading" || status === "idle" ? <LoadingState /> : status === "forbidden" ? <ForbiddenState /> : <ErrorState onRetry={reload} />}
        toolbar={
          shown && (
            <>
              {shown.students.length > 1 && (
                <label className="flex items-center gap-2 text-sm font-medium">
                  {t("portalAgenda.student")}
                  <Select value={student ?? shown.studentId} onChange={(e) => change({ aluno: e.target.value })}>
                    {shown.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.self ? t("portalAgenda.you") : s.name}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <FilterMenu
                compact
                sections={[{ key: "modality", label: t("portalAgenda.modality"), options: modalities }]}
                get={() => modality}
                set={(_k, v) => setModality(v)}
                clear={() => setModality("")}
              />
            </>
          )
        }
      />
    </>
  );
}
