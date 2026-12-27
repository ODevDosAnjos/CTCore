import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { Modal } from "@/components/Modal";
import type { RowAction } from "@/components/query/RowMenu";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Drawer, type DrawerAction } from "@/components/ui/drawer";
import { useToast } from "@/components/ui/toast";
import { AnnounceLessonDialog, type LessonNotice } from "@/features/announcements/AnnounceLessonDialog";
import { usePermissions } from "@/features/permissions/usePermissions";
import { ApiError } from "@/lib/api";
import { br, hourLabel, weekday } from "./agendaDates";
import { EventFormDialog } from "./EventFormDialog";
import { RecessDialog } from "./RecessDialog";
import { UndoRecessDialog } from "./UndoRecessDialog";
import { deleteEvent, useAgendaEvent, type AgendaEvent } from "./useAgendaEvents";
import { dayReason, useRecess, type NoClassDayItem } from "./useRecess";
import { ActionError } from "@/components/errors/ActionError";

function BackLink() {
  const { t } = useTranslation();
  const { search } = useLocation();
  return (
    <Link to={{ pathname: "/agenda", search }} className="inline-flex min-h-11 items-center self-start text-sm underline">
      {t("agenda.panel.back")}
    </Link>
  );
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold text-muted-foreground">{label}</h3>
      <div className="break-words">{children}</div>
    </section>
  );
}

// Gaveta sobre a Agenda: fechar volta a /agenda na mesma semana. `hidden`: a janela (editar, apagar) abre sozinha, sem gaveta por baixo.
function DrawerShell({ hidden, title, subtitle, action, moreActions, children }: { hidden?: boolean; title?: string; subtitle?: ReactNode; action?: DrawerAction; moreActions?: RowAction[]; children: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  if (hidden) return null;
  return (
    <Drawer scrim="canvas" open onOpenChange={(open) => !open && void navigate({ pathname: "/agenda", search })} title={title ?? t("agenda.event.panelEyebrow")} subtitle={subtitle} action={action} moreActions={moreActions}>
      {children}
    </Drawer>
  );
}

function DeleteEventDialog({ event, onClose, onDone }: { event: AgendaEvent; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>("");
  async function confirm() {
    setBusy(true);
    try {
      await deleteEvent(event.id);
      onClose();
      onDone();
    } catch (e) {
      setError(e instanceof ApiError && [403, 404].includes(e.status) ? t(`agenda.event.errors.${e.status}`) : <ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      size="sm"
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t("agenda.event.deleteTitle")}
      footer={
        <>
          <Button variant="secondary" className="min-h-11" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button writes variant="dangerSolid" className="min-h-11" onClick={() => void confirm()} loading={busy}>
            {t("agenda.event.deleteConfirm")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>{t("agenda.event.deleteSummary", { title: event.title })}</p>
        {error && <Banner tone="danger">{error}</Banner>}
      </div>
    </Modal>
  );
}

function EventPanel({ event, onChanged }: { event: AgendaEvent; onChanged: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const { search } = useLocation();
  const { permissions } = usePermissions();
  const [dialog, setDialog] = useState<"edit" | "delete">();
  const [notice, setNotice] = useState<LessonNotice | null>(null);
  const canNotify = !!permissions && permissions.ANNOUNCEMENTS !== "NONE" && event.kind !== "MEETING";
  const day = t(`agenda.weekdaysLong.${weekday(event.date)}`).split("-")[0];
  const list: (DrawerAction & { key: string; danger?: boolean })[] = [];
  const add = (on: boolean, key: string, label: string, onClick: () => void, danger?: boolean) => on && list.push({ key, label, onClick, danger });
  add(canNotify, "notify", t("agenda.panel.notify"), () =>
    setNotice({ target: { kind: "UNIT", unitId: event.unit.id, name: event.unit.name }, date: event.date, time: event.startsAt, cancelled: false, type: "EXTRA_CLASS" }),
  );
  add(event.canEdit, "edit", t("agenda.event.edit"), () => setDialog("edit"));
  add(event.canEdit, "delete", t("agenda.event.delete"), () => setDialog("delete"), true);
  const first = list.find((a) => !a.danger);
  const action = first && { label: first.label, onClick: first.onClick };
  const moreActions: RowAction[] = list.filter((a) => a !== first).map((a) => ({ key: a.key, label: a.label, onSelect: a.onClick, danger: a.danger }));
  return (
    <>
      <DrawerShell
        hidden={!!dialog || !!notice}
        title={event.title}
        action={action}
        moreActions={moreActions}
        subtitle={
          <>
            <div className="flex flex-wrap gap-2">
              <Badge tone="neutral">{t(`agenda.event.kinds.${event.kind}`)}</Badge>
            </div>
            <p className="break-words text-sm text-muted-foreground">
              {t("agenda.panel.whenLine", { day, date: br(event.date), from: hourLabel(event.startsAt), to: hourLabel(event.endsAt), unit: event.unit.name })}
            </p>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          {event.kind === "MEETING" && <Banner tone="info">{t("agenda.event.meetingHelp")}</Banner>}
          {event.notes && <Block label={t("agenda.event.notes")}>{event.notes}</Block>}
          <Block label={t("agenda.panel.createdBy")}>{event.createdBy?.name ?? t("format.system")}</Block>
        </div>
      </DrawerShell>
      {dialog === "edit" && (
        <EventFormDialog
          unit={event.unit}
          kind={event.kind}
          item={event}
          onClose={() => setDialog(undefined)}
          onSaved={() => {
            toast.success(t("agenda.event.saved"));
            onChanged();
          }}
        />
      )}
      {dialog === "delete" && (
        <DeleteEventDialog
          event={event}
          onClose={() => setDialog(undefined)}
          onDone={() => {
            toast.success(t("agenda.event.deleted"));
            void navigate({ pathname: "/agenda", search });
          }}
        />
      )}
      <AnnounceLessonDialog notice={notice} onClose={() => setNotice(null)} />
    </>
  );
}

// Painel do Evento Seminário, Reunião ou Outro (RF-AGE-04), em gaveta sobre a Agenda; a barreira de dados é o servidor.
export function EventPanelPage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const api = useAgendaEvent(id);
  const [kept, setKept] = useState<AgendaEvent>();
  if (api.event && api.event !== kept) setKept(api.event);
  const shown = api.event ?? (api.status === "loading" && kept?.id === id ? kept : undefined);
  if (api.status === "loading" && !shown)
    return (
      <DrawerShell>
        <LoadingState />
      </DrawerShell>
    );
  if (api.status === "forbidden")
    return (
      <DrawerShell>
        <ForbiddenState />
      </DrawerShell>
    );
  if (api.status === "notFound")
    return (
      <DrawerShell>
        <EmptyState title={t("agenda.event.notFoundTitle")} text={t("agenda.event.notFoundText")} action={<BackLink />} />
      </DrawerShell>
    );
  if (!shown)
    return (
      <DrawerShell>
        <ErrorState onRetry={api.retry} />
      </DrawerShell>
    );
  return <EventPanel event={shown} onChanged={api.retry} />;
}

function RecessPanel({ recess, onChanged }: { recess: NoClassDayItem; onChanged: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [dialog, setDialog] = useState<"edit" | "undo">();
  const period = recess.startsOn === recess.endsOn ? br(recess.startsOn) : t("noClassDays.list.period", { from: br(recess.startsOn), to: br(recess.endsOn) });
  // Só o Recesso que começa depois de hoje edita e desfaz (RN-AGE-10); o servidor confere de novo.
  const action: DrawerAction | undefined = recess.canEdit ? { label: t("noClassDays.list.edit"), onClick: () => setDialog("edit"), ariaLabel: t("noClassDays.list.editLabel", { reason: dayReason(t, recess) }) } : undefined;
  const moreActions: RowAction[] = recess.canEdit ? [{ key: "undo", label: t("noClassDays.list.undo"), onSelect: () => setDialog("undo"), danger: true }] : [];
  return (
    <>
      <DrawerShell
        hidden={!!dialog}
        title={dayReason(t, recess)}
        action={action}
        moreActions={moreActions}
        subtitle={
          <>
            <div className="flex flex-wrap gap-2">
              <Badge tone="neutral">{t("agenda.event.kinds.RECESS")}</Badge>
            </div>
            <p className="break-words text-sm text-muted-foreground">{t("agenda.recess.line", { period, unit: recess.unit.name })}</p>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <Block label={t("noClassDays.list.classes")}>{recess.allClasses ? t("noClassDays.list.allClasses") : recess.classes.map((c) => c.name).join(", ")}</Block>
          <Block label={t("agenda.recess.cancelled")}>{t("noClassDays.list.cancelled", { count: recess.cancelledLessons })}</Block>
          <Block label={t("noClassDays.list.createdBy")}>{recess.createdBy?.name ?? t("format.system")}</Block>
          {!recess.canEdit && <Banner tone="info">{t("agenda.recess.started")}</Banner>}
        </div>
      </DrawerShell>
      {dialog === "edit" && (
        <RecessDialog
          units={[recess.unit]}
          unit={recess.unit}
          multi={false}
          item={recess}
          onClose={() => setDialog(undefined)}
          onSaved={() => {
            toast.success(t("noClassDays.saved"));
            onChanged();
          }}
        />
      )}
      {dialog === "undo" && (
        <UndoRecessDialog
          item={recess}
          onClose={() => setDialog(undefined)}
          onDone={() => {
            toast.success(t("noClassDays.undone"));
            void navigate({ pathname: "/agenda", search });
          }}
        />
      )}
    </>
  );
}

// Painel do Recesso (RF-AGE-05): editar e desfazer antes do primeiro dia; o feriado automático não tem painel (404).
export function RecessPanelPage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const api = useRecess(id);
  const [kept, setKept] = useState<NoClassDayItem>();
  if (api.recess && api.recess !== kept) setKept(api.recess);
  const shown = api.recess ?? (api.status === "loading" && kept?.id === id ? kept : undefined);
  if (api.status === "loading" && !shown)
    return (
      <DrawerShell>
        <LoadingState />
      </DrawerShell>
    );
  if (api.status === "forbidden")
    return (
      <DrawerShell>
        <ForbiddenState />
      </DrawerShell>
    );
  if (api.status === "notFound")
    return (
      <DrawerShell>
        <EmptyState title={t("agenda.recess.notFoundTitle")} text={t("agenda.recess.notFoundText")} action={<BackLink />} />
      </DrawerShell>
    );
  if (!shown)
    return (
      <DrawerShell>
        <ErrorState onRetry={api.retry} />
      </DrawerShell>
    );
  return <RecessPanel recess={shown} onChanged={api.retry} />;
}
