import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Card } from "@/components/Card";
import { relativeDay } from "@/lib/format";
import { PortalTag } from "./PortalTag";
import type { HomeLesson } from "./usePortalHome";

// "19:30" vira "19h30" e "07:00" vira "7h".
const hour = (time: string) => {
  const [h, m] = time.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
};
const weekday = (date: string) => {
  const w = new Date(`${date}T00:00:00Z`).toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
  return w.charAt(0).toUpperCase() + w.slice(1);
};

// Dia e hora curtos: "Hoje 19h30", "Sex 7h" e, depois de 6 dias, "Seg 12/10".
function useShortWhen() {
  const { t } = useTranslation();
  return (l: HomeLesson) => {
    const ahead = -(relativeDay(l.date) ?? 0);
    if (ahead > 6) return `${weekday(l.date)} ${l.date.slice(8)}/${l.date.slice(5, 7)}`;
    if (ahead <= 0) return `${t("portalHome.lessons.today")} ${hour(l.startsAt)}`;
    return `${weekday(l.date)} ${hour(l.startsAt)}`;
  };
}

// D4: a modalidade aparece uma vez só, na linha de baixo quando o título não a traz.
const extra = (l: HomeLesson) => (l.title.includes(l.modality.name) ? null : l.modality.name);

type Level = { heading?: "h2" | "h3"; labelledBy?: string };

function AgendaLink() {
  const { t } = useTranslation();
  return (
    <Link to="/portal/agenda" className="inline-flex min-h-11 items-center text-sm underline">
      {t("portalHome.lessons.viewAgenda")}
      <ChevronRight aria-hidden="true" className="size-4" />
    </Link>
  );
}

function Tags({ lesson }: { lesson: HomeLesson }) {
  const { t } = useTranslation();
  const changed = lesson.changed && lesson.status !== "CANCELLED";
  if (!changed && !lesson.adhoc) return null;
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {changed && <PortalTag tone="strong">{t("portalHome.lessons.changed")}</PortalTag>}
      {lesson.adhoc && <PortalTag>{t("portalHome.lessons.adhoc")}</PortalTag>}
    </div>
  );
}

// RF-POR-02: a primeira aula não cancelada, em destaque (D1). `agenda`: leva o "Ver Agenda" quando não há lista embaixo.
export function PortalNextLesson({ lesson, agenda, heading = "h2", labelledBy }: { lesson: HomeLesson; agenda: boolean } & Level) {
  const { t } = useTranslation();
  const ahead = -(relativeDay(lesson.date) ?? 0);
  const day =
    ahead <= 0 ? t("portalHome.lessons.today") : ahead === 1 ? t("portalHome.lessons.tomorrow") : `${weekday(lesson.date)} ${lesson.date.slice(8)}/${lesson.date.slice(5, 7)}`;
  return (
    <Card heading={heading} labelledBy={labelledBy} titleClassName="text-2xl uppercase" title={t("portalHome.lessons.next")} actions={agenda ? <AgendaLink /> : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-heading text-3xl font-semibold">
          {day} {hour(lesson.startsAt)}
        </p>
        <Tags lesson={lesson} />
      </div>
      <p className="mt-1 break-words font-medium">{lesson.title}</p>
      <p className="break-words text-sm text-muted-foreground">
        {[lesson.teacherName ?? t("agenda.teacherPending"), extra(lesson)].filter(Boolean).join(" · ")}
      </p>
    </Card>
  );
}

// RF-POR-02, RN-AGE-01: as demais aulas, com a cancelada e a alterada em destaque (o resumo da alteração é da Agenda).
export function PortalNextLessons({ items, heading = "h2", labelledBy }: { items: HomeLesson[] } & Level) {
  const { t } = useTranslation();
  const when = useShortWhen();
  return (
    <Card heading={heading} labelledBy={labelledBy} titleClassName="text-2xl uppercase" title={t("portalHome.lessons.title")} actions={<AgendaLink />}>
      <ul className="flex flex-col divide-y">
        {items.map((l) => {
          const cancelled = l.status === "CANCELLED";
          return (
            <li key={l.id} className="flex items-start gap-3 py-3">
              <span className="w-20 shrink-0 font-heading text-xl font-semibold">{cancelled ? t("portalHome.lessons.noLesson") : when(l)}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className={`break-words font-medium ${cancelled ? "line-through" : ""}`}>{l.title}</p>
                {extra(l) && <p className="break-words text-sm text-muted-foreground">{extra(l)}</p>}
                {cancelled && l.cancelReason && <p className="break-words text-sm">{t("portalHome.lessons.reason", { reason: l.cancelReason })}</p>}
              </div>
              <Tags lesson={l} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
