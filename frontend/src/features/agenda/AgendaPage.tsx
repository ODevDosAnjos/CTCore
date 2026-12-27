import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/features/auth/SessionProvider";
import { usePermissions } from "@/features/permissions/usePermissions";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { Plus } from "lucide-react";
import { Outlet, useLocation, useSearchParams } from "react-router";
import { todayIso, weekDays } from "./agendaDates";
import { AgendaFilters, type FilterValues } from "./AgendaFilters";
import { AnnounceLessonDialog, type LessonNotice } from "@/features/announcements/AnnounceLessonDialog";
import { NewEventDialog, type NewEventKind } from "./NewEventDialog";
import { useAgenda, type AgendaData, type NoClassDay } from "./useAgenda";
import { lessonName, modalityColor } from "./lessonText";
import { WeekBoard, type BoardItem, type BoardNoClass } from "./WeekBoard";
import { PageHeader } from "@/components/ui/page-header";

// O Recesso vem antes do feriado no mesmo dia: é ele que abre o painel (issue 909).
const noClassOn = (list: NoClassDay[], day: string) => {
  const on = list.filter((n) => n.startsOn <= day && day <= n.endsOn);
  return on.find((n) => n.origin !== "HOLIDAY") ?? on[0];
};

function toBoard(data: AgendaData, days: string[], search: string, showUnit: boolean, t: TFunction): { items: BoardItem[]; noClass: BoardNoClass[] } {
  const lessons = data.lessons.map((l): BoardItem => ({
    id: l.id,
    date: l.date,
    startsAt: l.startsAt,
    endsAt: l.endsAt,
    name: lessonName(l),
    teacher: l.teacher?.name ?? t("agenda.teacherPending"),
    unit: showUnit ? l.unit.name : undefined,
    color: modalityColor(l.modality.id),
    cancelled: l.status === "CANCELLED",
    lines: [t("agenda.studentsCount", { count: l.activeStudents })],
    badges: [
      ...(l.substitute ? [{ label: t("agenda.substitute"), tone: "info" as const }] : []),
      ...(l.class ? [] : [{ label: t("agenda.adhoc"), tone: "neutral" as const }]),
      ...(l.trialClasses > 0 ? [{ label: t("agenda.experimental", { count: l.trialClasses }), tone: "acc" as const }] : []),
    ],
    to: { pathname: `/agenda/aulas/${l.id}`, search },
  }));
  const events = data.events.map((e): BoardItem => ({
    id: e.id,
    date: e.date,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    name: e.title,
    color: "var(--muted-foreground)",
    badges: [{ label: t(`agenda.event.kinds.${e.kind}`), tone: "neutral" }],
    to: { pathname: `/agenda/eventos/${e.id}`, search },
  }));
  const noClass = days.flatMap((date) => {
    const off = noClassOn(data.noClassDays, date);
    // O Recesso abre o painel; o feriado automático não tem painel (RF-AGE-05, RN-AGE-09).
    return off ? [{ id: `${off.id}-${date}`, date, reason: off.reason, to: off.origin === "HOLIDAY" ? undefined : { pathname: `/agenda/recessos/${off.id}`, search } }] : [];
  });
  return { items: [...lessons, ...events], noClass };
}

function Content() {
  const { t } = useTranslation();
  const toast = useToast();
  const { search } = useLocation();
  const isPhone = window.innerWidth < 768;
  const [params, setParams] = useSearchParams();
  const today = todayIso();
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get("semana") ?? "") ? params.get("semana")! : today;
  const setAnchor = (iso: string) => setParams(iso === today ? {} : { semana: iso }, { replace: true });
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<LessonNotice | null>(null);
  const { permissions } = usePermissions();
  const { state } = useSession();
  const teacherView = state.status === "ready" && state.session.links.find((l) => l.id === state.session.activeLinkId)?.role === "TEACHER";
  const [filters, setFilters] = useState<FilterValues>({ unitId: "", teacherId: "", modalityId: "" });
  const days = weekDays(anchor);
  // Com unidade escolhida no topo (RNF-58) ela manda e o seletor da tela some; em "Todas" a tela segue uma unidade por vez (D3).
  const { unitId: topUnit } = useSelectedUnit();
  // Trocar a unidade do topo limpa professor e modalidade, que são da unidade anterior (issue 655, D4); o seletor da tela já limpa.
  const [seenTopUnit, setSeenTopUnit] = useState(topUnit);
  if (seenTopUnit !== topUnit) {
    setSeenTopUnit(topUnit);
    setFilters((f) => ({ ...f, teacherId: "", modalityId: "" }));
  }
  const { status, data, last, retry } = useAgenda({ from: days[0], to: days[6], ...filters, unitId: topUnit ?? filters.unitId });
  const view = data ?? last;
  const canCreate = !!permissions && permissions.AGENDA_EDIT !== "NONE" && !!view?.unit;
  // Issue 909: o Professor só cria Aula; Seminário, Reunião e Outro são da gestão e o Recesso exige a permissão dele.
  const role = state.status === "ready" ? state.session.links.find((l) => l.id === state.session.activeLinkId)?.role : undefined;
  const kinds: NewEventKind[] = ["LESSON", ...(teacherView ? [] : (["SEMINAR", "MEETING", ...(permissions?.NO_CLASS_DAYS !== "NONE" ? ["RECESS"] : []), "OTHER"] as NewEventKind[]))];

  if (status === "forbidden") {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t("agenda.title")} />
        <ForbiddenState />
      </div>
    );
  }
  // D3: a unidade só vai no cartão em "Todas as unidades" com mais de uma ao alcance.
  const board = status === "ready" && data ? toBoard(data, days, search, !topUnit && data.units.length > 1, t) : { items: [], noClass: [] };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("agenda.title")} />
      <WeekBoard
        today={today}
        selected={anchor}
        onSelect={setAnchor}
        items={board.items}
        noClass={board.noClass}
        status={status === "loading" ? <LoadingState /> : status === "error" ? <ErrorState onRetry={retry} /> : undefined}
        toolbar={
          <>
            {/* D6: no celular o Professor segue sem filtros. */}
            {!(isPhone && teacherView) && <AgendaFilters hideUnit={!!topUnit} options={view} values={filters} onChange={(v) => setFilters((f) => ({ ...f, ...v }))} />}
            {canCreate && (
              <Button writes className="min-h-11" onClick={() => setCreating(true)} aria-label={t("agenda.new.openLabel")}>
                <Plus aria-hidden="true" />
                {t("agenda.new.open")}
              </Button>
            )}
          </>
        }
      />
      {creating && canCreate && (
        <NewEventDialog
          unit={view!.unit!}
          units={view!.units}
          kinds={kinds}
          multi={role === "COORDINATOR"}
          modalities={view!.modalities}
          teachers={view!.teachers}
          onClose={() => setCreating(false)}
          onLesson={(created, notify) => {
            toast.success(t("agenda.new.saved"));
            retry();
            // "Avisar os alunos" abre o comunicado "Evento" para a turma de visibilidade ou, sem ela, para a unidade (RN-COM-04, issue 655).
            if (notify)
              setNotice({
                target: created.visibilityClass ? { kind: "CLASS", classId: created.visibilityClass.id, name: created.visibilityClass.name } : { kind: "UNIT", unitId: created.unit.id, name: created.unit.name },
                date: created.date,
                time: created.startsAt,
                cancelled: false,
                type: "EXTRA_CLASS",
              });
          }}
          onEvent={(created, notify) => {
            toast.success(t("agenda.event.saved"));
            retry();
            if (notify) setNotice({ target: { kind: "UNIT", unitId: created.unit.id, name: created.unit.name }, date: created.date, time: created.startsAt, cancelled: false, type: "EXTRA_CLASS" });
          }}
          onRecess={() => {
            toast.success(t("noClassDays.saved"));
            retry();
          }}
        />
      )}
      <AnnounceLessonDialog notice={notice} onClose={() => setNotice(null)} />
      <Outlet />
    </div>
  );
}

// RF-AGE-01: a barreira de dados é o servidor (403 vira "sem permissão" na própria tela).
export function AgendaPage() {
  return <Content />;
}
