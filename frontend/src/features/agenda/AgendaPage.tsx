import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/features/auth/SessionProvider";
import { usePermissions } from "@/features/permissions/usePermissions";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Outlet, useSearchParams } from "react-router";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { addDays, sundayOf, rangeLabel, todayIso, weekDays } from "./agendaDates";
import { AgendaDayList } from "./AgendaDayList";
import { AgendaFilters, type FilterValues } from "./AgendaFilters";
import { AgendaWeekGrid } from "./AgendaWeekGrid";
import { AnnounceLessonDialog, type LessonNotice } from "@/features/announcements/AnnounceLessonDialog";
import { NewEventDialog, type NewEventKind } from "./NewEventDialog";
import { useAgenda, type AgendaData } from "./useAgenda";
import { PageHeader } from "@/components/ui/page-header";

const narrow = () => window.innerWidth < 768;
const empty = (d: AgendaData) => d.lessons.length === 0 && d.noClassDays.length === 0 && d.events.length === 0;

// Até 767 px a mesma página mostra a lista do dia (R14).
function useNarrow() {
  const [value, setValue] = useState(narrow);
  useEffect(() => {
    const on = () => setValue(narrow());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return value;
}

function Content() {
  const { t } = useTranslation();
  const toast = useToast();
  const isNarrow = useNarrow();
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
  const thisSunday = sundayOf(today);
  const shown = sundayOf(anchor) === thisSunday ? "this" : sundayOf(anchor) === addDays(thisSunday, 7) ? "next" : "";

  if (status === "forbidden") {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t("agenda.title")} />
        <ForbiddenState />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("agenda.title")}
        actions={
          <>
            {canCreate && !isNarrow && (
              <Button writes className="min-h-11" onClick={() => setCreating(true)} aria-label={t("agenda.new.openLabel")}>
                <Plus aria-hidden="true" />
                {t("agenda.new.open")}
              </Button>
            )}
          </>
        }
      />
      {!(isNarrow && teacherView) && (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
          <Button variant="outline" className="h-8 min-h-0 px-3 text-[13px]" onClick={() => setAnchor(today)}>
            {t("agenda.today")}
          </Button>
          {isNarrow ? (
            <Button variant="outline" className="h-8 min-h-0 px-3 text-[13px]" onClick={() => setAnchor(sundayOf(anchor) === thisSunday ? anchor : today)}>
              {t("agenda.thisWeek")}
            </Button>
          ) : (
            <>
              <SegmentedChoice
                label={t("agenda.weekSwitch")}
                className="gap-0.5 rounded-lg border-0 bg-surface-soft p-[3px] [&_label]:min-h-8 [&_label]:rounded-md [&_label]:px-3 [&_label]:text-[13px]"
                options={[
                  { value: "this", label: t("agenda.thisWeek") },
                  { value: "next", label: t("agenda.nextWeek") },
                ]}
                value={shown}
                onChange={(v) => setAnchor(v === "this" ? today : addDays(thisSunday, 7))}
              />
              <Button variant="outline" className="size-8 min-h-0 p-0" aria-label={t("agenda.prevWeek")} title={t("agenda.prevWeek")} onClick={() => setAnchor(addDays(anchor, -7))}>
                <ChevronLeft aria-hidden="true" className="size-4" />
              </Button>
              <Button variant="outline" className="size-8 min-h-0 p-0" aria-label={t("agenda.nextWeek")} title={t("agenda.nextWeek")} onClick={() => setAnchor(addDays(anchor, 7))}>
                <ChevronRight aria-hidden="true" className="size-4" />
              </Button>
              <span aria-live="polite" className="font-semibold">
                {rangeLabel(days[0], days[6])}
              </span>
            </>
          )}
          <span className="grow" />
          <AgendaFilters hideUnit={!!topUnit} noLegend={isNarrow} options={view} values={filters} onChange={(v) => setFilters((f) => ({ ...f, ...v }))} />
        </div>
      )}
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
      {status === "loading" && <LoadingState />}
      {status === "error" && <ErrorState onRetry={retry} />}
      {status === "ready" && data && isNarrow && <AgendaDayList data={data} day={anchor} onStep={(n) => setAnchor(addDays(anchor, n))} teacherView={teacherView} onNew={canCreate ? () => setCreating(true) : undefined} />}
      {status === "ready" && data && !isNarrow && empty(data) && (
        <EmptyState title={t("agenda.emptyTitle")} text={t("agenda.emptyText")} />
      )}
      {status === "ready" && data && !isNarrow && !empty(data) && <AgendaWeekGrid data={data} anchor={anchor} today={today} />}
      <Outlet />
    </div>
  );
}

// RF-AGE-01: a barreira de dados é o servidor (403 vira "sem permissão" na própria tela).
export function AgendaPage() {
  return <Content />;
}
