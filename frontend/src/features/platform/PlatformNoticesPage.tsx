import { useState } from "react";
import type { WriteError } from "./platformWrite";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Section } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable, type Column } from "@/components/query/DataTable";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { useTabParam } from "@/components/ui/useTabParam";
import { formatDate } from "@/lib/format";
import { PlatformNoticeDialog } from "./PlatformNoticeDialog";
import { PlatformReleaseNoteDialog } from "./PlatformReleaseNoteDialog";
import { usePlatformNoticeActions, usePlatformNotices, type PlatformNotice } from "./usePlatformNotices";
import { usePlatformReleaseNoteActions, usePlatformReleaseNotes, type ReleaseNote } from "./usePlatformReleaseNotes";

const TABS = ["avisos", "notas"] as const;
const emailKey = (n: PlatformNotice) => (n.important ? (n.emailSent ? "sent" : "pending") : "none");

type Query<T> = { status: string; data?: T[]; reload: () => void };
/** Os quatro estados de uma lista do painel (RNF-25); `ready` recebe as linhas. */
function Body<T>({ q, empty, children }: { q: Query<T>; empty: { title: string; text: string; action: React.ReactNode }; children: (rows: T[]) => React.ReactNode }) {
  if (q.status === "forbidden") return <ForbiddenState variant="card" />;
  if (q.status !== "ready" || !q.data) return q.status === "loading" || q.status === "idle" ? <LoadingState variant="card" /> : <ErrorState variant="card" onRetry={q.reload} />;
  if (q.data.length === 0) return <EmptyState variant="card" title={empty.title} text={empty.text} action={empty.action} />;
  return <>{children(q.data)}</>;
}

const noticeColumns = (t: TFunction, edit: (n: PlatformNotice) => void, end: (n: PlatformNotice) => void): Column<PlatformNotice>[] => [
  { key: "title", label: t("platform.notices.columns.title"), render: (n) => <strong>{n.title}</strong> },
  { key: "audience", label: t("platform.notices.columns.audience"), render: (n) => n.audience.map((a) => t(`platform.notices.audience.${a}`)).join(", ") },
  { key: "period", label: t("platform.notices.columns.period"), render: (n) => t("platform.notices.period", { start: formatDate(n.startsOn), end: formatDate(n.endsOn) }) },
  { key: "email", label: t("platform.notices.columns.email"), render: (n) => t(`platform.notices.email.${emailKey(n)}`) },
  { key: "status", label: t("platform.notices.columns.status"), render: (n) => <StatusBadge status={n.status} label={t(`platform.notices.status.${n.status}`)} /> },
  {
    key: "actions",
    label: t("platform.notices.columns.actions"),
    hideLabel: true,
    render: (n) =>
      n.status === "ENDED" ? null : (
        <span className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" aria-label={t("platform.notices.actions.editLabel", { title: n.title })} onClick={() => edit(n)}>
            {t("platform.notices.actions.edit")}
          </Button>
          <Button variant="ghost" size="sm" aria-label={t("platform.notices.actions.endLabel", { title: n.title })} onClick={() => end(n)}>
            {t("platform.notices.actions.end")}
          </Button>
        </span>
      ),
  },
];

const noteColumns = (t: TFunction, edit: (n: ReleaseNote) => void, remove: (n: ReleaseNote) => void): Column<ReleaseNote>[] => [
  { key: "date", label: t("platform.notices.columns.date"), render: (n) => formatDate(n.publishedOn) },
  { key: "area", label: t("platform.notices.columns.area"), render: (n) => t(`platform.notices.areas.${n.area}`) },
  { key: "title", label: t("platform.notices.columns.title"), render: (n) => <strong>{n.title}</strong> },
  {
    key: "actions",
    label: t("platform.notices.columns.actions"),
    hideLabel: true,
    render: (n) => (
      <span className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" aria-label={t("platform.notices.actions.editLabel", { title: n.title })} onClick={() => edit(n)}>
          {t("platform.notices.actions.edit")}
        </Button>
        <Button variant="ghost" size="sm" aria-label={t("platform.notices.actions.deleteLabel", { title: n.title })} onClick={() => remove(n)}>
          {t("platform.notices.actions.delete")}
        </Button>
      </span>
    ),
  },
];

// RF-PNL-08: Plataforma › Avisos e Novidades, só o Dono (o servidor é a barreira; o Suporte nem vê o item do menu). Aba ativa em ?aba=.
export function PlatformNoticesPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const [tab, setTab] = useTabParam(TABS);
  const notices = usePlatformNotices();
  const notes = usePlatformReleaseNotes();
  const noticeActions = usePlatformNoticeActions();
  const noteActions = usePlatformReleaseNoteActions();
  // false = janela de criação; objeto = edição; null = fechada
  const [noticeForm, setNoticeForm] = useState<PlatformNotice | false | null>(null);
  const [noteForm, setNoteForm] = useState<ReleaseNote | false | null>(null);
  const [ending, setEnding] = useState<PlatformNotice | null>(null);
  const [deleting, setDeleting] = useState<ReleaseNote | null>(null);

  const run = (act: () => Promise<unknown>, done: string, reload: () => void, close: () => void) => async () => {
    try {
      await act();
    } catch (e) {
      toast.error((e as WriteError).failure);
      throw e;
    }
    toast.success(t(done));
    reload();
    close();
  };

  const noticesTab = (
    <Section title={t("platform.notices.tabs.avisos")} heading="h2" action={notices.status !== "forbidden" && <Button onClick={() => setNoticeForm(false)}>{t("platform.notices.newNotice")}</Button>}>
      <Body q={notices} empty={{ title: t("platform.notices.empty.avisos.title"), text: t("platform.notices.empty.avisos.text"), action: null }}>
        {(rows) => <DataTable columns={noticeColumns(t, setNoticeForm, setEnding)} rows={rows} rowKey={(n) => n.id} order="" onOrder={() => {}} />}
      </Body>
    </Section>
  );
  const notesTab = (
    <Section title={t("platform.notices.tabs.notas")} heading="h2" action={notes.status !== "forbidden" && <Button onClick={() => setNoteForm(false)}>{t("platform.notices.newNote")}</Button>}>
      <Body q={notes} empty={{ title: t("platform.notices.empty.notas.title"), text: t("platform.notices.empty.notas.text"), action: null }}>
        {(rows) => <DataTable columns={noteColumns(t, setNoteForm, setDeleting)} rows={rows} rowKey={(n) => n.id} order="" onOrder={() => {}} />}
      </Body>
    </Section>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("platform.notices.title")} />
      <Tabs label={t("platform.notices.tabsLabel")} value={tab} onValueChange={setTab} tabs={[
        { id: "avisos", label: t("platform.notices.tabs.avisos"), content: noticesTab },
        { id: "notas", label: t("platform.notices.tabs.notas"), content: notesTab },
      ]} />
      {noticeForm !== null && <PlatformNoticeDialog notice={noticeForm || null} onClose={() => setNoticeForm(null)} onSaved={notices.reload} />}
      {noteForm !== null && <PlatformReleaseNoteDialog note={noteForm || null} onClose={() => setNoteForm(null)} onSaved={notes.reload} />}
      {ending && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setEnding(null)}
          title={t("platform.notices.end.title")}
          summary={t("platform.notices.end.summary")}
          summaryItems={[ending.title]}
          confirmLabel={t("platform.notices.end.confirm")}
          tone="danger"
          onConfirm={run(() => noticeActions.end(ending.id), "platform.notices.end.done", notices.reload, () => setEnding(null))}
        />
      )}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={t("platform.notices.delete.title")}
          summary={t("platform.notices.delete.summary")}
          summaryItems={[deleting.title]}
          confirmLabel={t("platform.notices.delete.confirm")}
          tone="danger"
          onConfirm={run(() => noteActions.remove(deleting.id), "platform.notices.delete.done", notes.reload, () => setDeleting(null))}
        />
      )}
    </div>
  );
}
