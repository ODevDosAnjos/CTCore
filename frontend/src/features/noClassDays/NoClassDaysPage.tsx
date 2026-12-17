import { useState } from "react";
import { Link } from "react-router";
import { Plus, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useBelowSm } from "@/components/query/useBelowSm";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { br, brShort, toIso, weekday } from "@/features/agenda/agendaDates";
import { useSession } from "@/features/auth/SessionProvider";
import { usePermissions } from "@/features/permissions/usePermissions";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { hrefOf } from "@/routes";
import { NoClassDayDialog } from "./NoClassDayDialog";
import { UndoNoClassDayDialog } from "./UndoNoClassDayDialog";
import { dayReason, skipNotice, useNoClassDays, type Holiday, type NoClassDayItem, type Notice } from "./useNoClassDays";

type Dialog = { kind: "new" } | { kind: "edit"; item: NoClassDayItem } | { kind: "undo"; item: NoClassDayItem };

const sectionTitle = "font-heading text-lg font-semibold uppercase tracking-wide";
const th = "px-3 py-2 text-left";
const td = "px-3 py-2 align-middle";

function Content() {
  const { t } = useTranslation();
  const { state } = useSession();
  const { permissions } = usePermissions();
  const narrow = useBelowSm();
  // Com unidade escolhida no topo (RNF-58) ela manda e o seletor da tela some; em "Todas" a tela segue uma unidade por vez (D3).
  const { unitId: topUnit } = useSelectedUnit();
  const [picked, setPicked] = useState("");
  const unitId = topUnit ?? picked;
  const [dialog, setDialog] = useState<Dialog>();
  const [skipping, setSkipping] = useState<string>();
  const toast = useToast();
  const { status, data, last, retry } = useNoClassDays(unitId);
  const options = data ?? last;
  const role = state.status === "ready" ? state.session.links.find((l) => l.id === state.session.activeLinkId)?.role : undefined;
  const canNotify = !!permissions && permissions.ANNOUNCEMENTS !== "NONE";
  const canManage = !!permissions && permissions.NO_CLASS_DAYS !== "NONE" && !!options?.unit;
  const period = (d: NoClassDayItem) => (d.startsOn === d.endsOn ? t("noClassDays.list.single", { date: br(d.startsOn) }) : t("noClassDays.list.period", { from: br(d.startsOn), to: br(d.endsOn) }));
  const shortPeriod = (d: NoClassDayItem) => (d.startsOn === d.endsOn ? brShort(d.startsOn) : t("noClassDays.list.period", { from: brShort(d.startsOn), to: brShort(d.endsOn) }));
  const holidayName = (h: Holiday) => (h.code ? t(`noClassDays.holidays.${h.code}`) : t("noClassDays.holidaysSection.unnamed"));
  const affected = (n: number) => t("noClassDays.holidaysSection.affected", { count: n });
  const origin = (d: NoClassDayItem) => (d.origin === "COORDINATOR" && d.unitsInBatch > 1 ? t("noClassDays.origins.COORDINATOR_BATCH", { count: d.unitsInBatch }) : t(`noClassDays.origins.${d.origin}`));
  const sentDate = (iso: string | null) => (iso ? brShort(toIso(new Date(iso))) : "");
  const noticeText = (n: Notice) => t(`noClassDays.noticeStatus.${n.status}`, { date: sentDate(n.sendAt) });
  const noticeTone = (n: Notice) => (n.status === "SENT" ? "ok" : n.status === "SCHEDULED" ? "info" : "warn");
  const noticeLine = (n: Notice) => (n.status === "SENT" ? t("noClassDays.list.noticeSent", { date: sentDate(n.sentAt) }) : noticeText(n));
  // R5: "Não Avisar" só no feriado com aviso ainda não enviado e que ainda vai ser avisado.
  const canSkip = (h: Holiday) => canManage && h.notice.mode !== "NONE" && h.notice.status !== "SENT";

  async function skip(h: Holiday) {
    setSkipping(h.id);
    try {
      await skipNotice(h.id);
      toast.success(t("noClassDays.holidaysSection.skipped"));
      retry();
    } catch {
      toast.error(t("noClassDays.holidaysSection.skipFailed"));
    } finally {
      setSkipping(undefined);
    }
  }

  // Ações do feriado: "Não Avisar" e "Ver Aulas" (a Agenda na semana do feriado).
  const holidayActions = (h: Holiday) => (
    <>
      {canSkip(h) && (
        <Button writes variant="secondary" className="min-h-11" disabled={skipping === h.id} aria-label={t("noClassDays.holidaysSection.skipLabel", { name: holidayName(h), date: br(h.date) })} onClick={() => void skip(h)}>
          {t("noClassDays.holidaysSection.skip")}
        </Button>
      )}
      <Button variant="secondary" className="min-h-11" asChild>
        <Link aria-label={t("noClassDays.holidaysSection.lessonsLabel", { name: holidayName(h), date: br(h.date) })} to={`${hrefOf("agenda")}?${new URLSearchParams({ semana: h.date })}`}>
          {t("noClassDays.holidaysSection.lessons")}
        </Link>
      </Button>
    </>
  );

  // Ações do recesso (R4): "Avisar" só sem aviso e com permissão de comunicar; "Editar" e o ícone de desfazer só em recesso editável.
  const actions = (d: NoClassDayItem) => (
    <>
      {canNotify && d.notice.status === "NOT_NOTIFIED" && (
        <Button variant="secondary" className="min-h-11" asChild>
          <Link aria-label={t("noClassDays.list.notifyLabel", { reason: dayReason(t, d) })} to={`/operacao/comunicados/novo?${new URLSearchParams({ type: "NO_CLASS_DAY", unitId: d.unit.id, startsOn: d.startsOn, endsOn: d.endsOn, reason: dayReason(t, d), noClassDayId: d.id })}`}>
            {t("noClassDays.list.notify")}
          </Link>
        </Button>
      )}
      {canManage && d.canEdit && (
        <>
          <Button writes variant="secondary" className="min-h-11" aria-label={t("noClassDays.list.editLabel", { reason: dayReason(t, d) })} onClick={() => setDialog({ kind: "edit", item: d })}>
            {t("noClassDays.list.edit")}
          </Button>
          <Button writes variant="ghost" size="icon" className="min-h-11" aria-label={t("noClassDays.list.undoLabel", { reason: dayReason(t, d) })} onClick={() => setDialog({ kind: "undo", item: d })}>
            <Undo2 aria-hidden="true" />
          </Button>
        </>
      )}
    </>
  );
  const newButton = canManage && (
    <Button writes className={narrow ? "w-full min-h-11" : "min-h-11"} onClick={() => setDialog({ kind: "new" })}>
      <Plus aria-hidden="true" />
      {t("noClassDays.new")}
    </Button>
  );

  if (status === "forbidden") {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t("noClassDays.title")} />
        <ForbiddenState />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("noClassDays.title")} actions={!narrow && newButton} />
      {options && !topUnit && options.units.length > 1 && (
        <label className="flex max-w-xs flex-col gap-1 text-sm">
          {t("noClassDays.unit")}
          <Select className="min-h-11" value={unitId || options.unit?.id || ""} onChange={(e) => setPicked(e.target.value)}>
            {options.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      {status === "loading" && <LoadingState />}
      {status === "error" && <ErrorState onRetry={retry} />}
      {status === "ready" && data && (
        <>
          {/* RNF-51: o vazio só aparece quando a tela inteira não tem nada (sem feriado e sem recesso). */}
          {data.holidays.length === 0 && data.days.length === 0 && <EmptyState title={t("noClassDays.emptyTitle")} text={t("noClassDays.emptyText")} />}
          {data.holidays.length > 0 && (
            <section aria-labelledby="holidays-title" className="flex flex-col gap-2">
              <h2 id="holidays-title" className={sectionTitle}>
                {t("noClassDays.holidaysSection.title")}
              </h2>
              {narrow ? (
                <ul className="flex flex-col gap-2">
                  {data.holidays.map((h) => (
                    <li key={h.id} className="flex flex-col gap-2 rounded-card border bg-card p-3">
                      <div className="min-w-0">
                        <p className="break-words font-medium">
                          {brShort(h.date)} · {holidayName(h)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {affected(h.affectedLessons)} · {noticeLine(h.notice)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">{holidayActions(h)}</div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="overflow-x-auto rounded-card border bg-card">
                  <table className="w-full text-sm">
                    <thead className="bg-surface-soft text-xs uppercase text-muted-foreground">
                      <tr>
                        <th scope="col" className={th}>{t("noClassDays.holidaysSection.date")}</th>
                        <th scope="col" className={th}>{t("noClassDays.holidaysSection.holiday")}</th>
                        <th scope="col" className={th}>{t("noClassDays.holidaysSection.affectedColumn")}</th>
                        <th scope="col" className={th}>{t("noClassDays.list.notice")}</th>
                        <th scope="col" className={th}>
                          <span className="sr-only">{t("noClassDays.list.actions")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.holidays.map((h) => (
                        <tr key={h.id} className="border-t border-divider">
                          <td className={`${td} whitespace-nowrap`}>
                            {br(h.date)} · {t(`noClassDays.weekdays.${weekday(h.date)}`)}
                          </td>
                          <td className={td}>{holidayName(h)}</td>
                          <td className={td}>{affected(h.affectedLessons)}</td>
                          <td className={td}>
                            <Badge tone={noticeTone(h.notice)}>{noticeText(h.notice)}</Badge>
                          </td>
                          <td className={`${td} text-right`}>
                            <div className="flex flex-wrap items-center justify-end gap-2">{holidayActions(h)}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
          {data.days.length > 0 && (
            <section aria-labelledby="days-title" className="flex flex-col gap-2">
              <h2 id="days-title" className={sectionTitle}>
                {t("noClassDays.list.title")}
              </h2>
              {narrow ? (
                <ul className="flex flex-col gap-2">
                  {data.days.map((d) => (
                    <li key={d.id} className="flex flex-col gap-2 rounded-card border bg-card p-3">
                      <div className="min-w-0">
                        <p className="break-words font-medium">
                          {shortPeriod(d)} · {dayReason(t, d)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("noClassDays.list.cancelled", { count: d.cancelledLessons })} · {noticeLine(d.notice)}
                        </p>
                        <p className="text-xs text-muted-foreground">{t("noClassDays.list.createdByLine", { name: d.createdBy?.name ?? t("format.system") })}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">{actions(d)}</div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="overflow-x-auto rounded-card border bg-card">
                  <table className="w-full text-sm">
                    <thead className="bg-surface-soft text-xs uppercase text-muted-foreground">
                      <tr>
                        <th scope="col" className={th}>{t("noClassDays.list.date")}</th>
                        <th scope="col" className={th}>{t("noClassDays.list.reason")}</th>
                        <th scope="col" className={th}>{t("noClassDays.list.classes")}</th>
                        <th scope="col" className={th}>{t("noClassDays.list.origin")}</th>
                        <th scope="col" className={th}>{t("noClassDays.list.createdBy")}</th>
                        <th scope="col" className={th}>{t("noClassDays.list.notice")}</th>
                        <th scope="col" className={th}>
                          <span className="sr-only">{t("noClassDays.list.actions")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.days.map((d) => (
                        <tr key={d.id} className="border-t border-divider">
                          <td className={`${td} whitespace-nowrap`}>{period(d)}</td>
                          <td className={`${td} break-words`}>{dayReason(t, d)}</td>
                          <td className={`${td} break-words`}>{d.allClasses ? t("noClassDays.list.allClasses") : d.classes.map((c) => c.name).join(", ")}</td>
                          <td className={td}>{origin(d)}</td>
                          <td className={`${td} break-words`}>{d.createdBy?.name ?? t("format.system")}</td>
                          <td className={td}>
                            <Badge tone={noticeTone(d.notice)}>{noticeText(d.notice)}</Badge>
                          </td>
                          <td className={`${td} text-right`}>
                            <div className="flex flex-wrap items-center justify-end gap-2">{actions(d)}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
          {narrow && newButton}
        </>
      )}
      {dialog && options?.unit && dialog.kind !== "undo" && (
        <NoClassDayDialog
          key={dialog.kind === "edit" ? dialog.item.id : "new"}
          units={options.units}
          unit={options.unit}
          multi={role === "COORDINATOR"}
          item={dialog.kind === "edit" ? dialog.item : undefined}
          onClose={() => setDialog(undefined)}
          onSaved={() => {
            toast.success(t("noClassDays.saved"));
            retry();
          }}
        />
      )}
      {dialog?.kind === "undo" && (
        <UndoNoClassDayDialog
          item={dialog.item}
          onClose={() => setDialog(undefined)}
          onDone={() => {
            toast.success(t("noClassDays.undone"));
            retry();
          }}
        />
      )}
    </div>
  );
}

// RF-AGE-05: feriados automáticos e recessos. A barreira de dados é o servidor (403 vira "sem permissão" na própria tela).
export function NoClassDaysPage() {
  return <Content />;
}
