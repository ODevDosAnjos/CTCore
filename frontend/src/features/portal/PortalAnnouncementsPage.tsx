import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PortalAnnouncementItem } from "./PortalAnnouncementItem";
import { PortalAnnouncementView } from "./PortalAnnouncementView";
import { PortalHeading } from "./PortalHeading";
import { markAllPortalAnnouncementsRead, usePortalAnnouncements, type AnnouncementFilter, type PortalAnnouncementsData } from "./usePortalAnnouncements";
import { ActionError } from "@/components/errors/ActionError";

const SLUG = { ALL: "todos", UNREAD: "nao-lidos", ACADEMY: "da-academia", FINANCIAL: "financeiro", MODALITY: "modalidade" } as const;
const FILTERS = Object.keys(SLUG) as AnnouncementFilter[];

// RF-POR-06: comunicados e avisos automáticos do aluno em `?aluno=`, `?filtro=`, `?modalidade=`, `?pagina=` e `?aviso=` (aberto). Abrir grava a leitura; "Marcar todos" só limpa a lista e o sino.
export function PortalAnnouncementsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const student = params.get("aluno");
  const slug = params.get("filtro");
  const filter = FILTERS.find((f) => SLUG[f] === slug) ?? "ALL";
  const modality = params.get("modalidade");
  const page = Math.max(Number(params.get("pagina")) || 1, 1);
  const opened = params.get("aviso");
  const { status, data, reload } = usePortalAnnouncements(student, filter, modality, page);
  // Os controles ficam na tela enquanto a lista nova carrega.
  const [last, setLast] = useState<PortalAnnouncementsData>();
  if (data && data !== last) setLast(data);
  const shown = data ?? last;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: ReactNode }>();

  const change = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  async function markAll() {
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const count = await markAllPortalAnnouncementsRead();
      setMessage({ ok: true, text: t("portalAnnouncements.cleared", { count }) });
      reload();
    } catch (e) {
      setMessage({ ok: false, text: <ActionError plain error={e} /> });
    } finally {
      setBusy(false);
    }
  }

  const pages = shown ? Math.max(Math.ceil(shown.total / shown.size), 1) : 1;
  const showControls = shown && !shown.reduced;
  const pills: { key: string; label: string; count: number; on: boolean; patch: Record<string, string | null> }[] = shown
    ? [
        { key: "ALL", label: t("portalAnnouncements.filter.ALL"), count: shown.allCount, on: filter === "ALL", patch: { filtro: null, modalidade: null } },
        { key: "UNREAD", label: t("portalAnnouncements.filter.UNREAD"), count: shown.unreadCount, on: filter === "UNREAD", patch: { filtro: SLUG.UNREAD, modalidade: null } },
        { key: "ACADEMY", label: t("portalAnnouncements.filter.ACADEMY"), count: shown.academyCount, on: filter === "ACADEMY", patch: { filtro: SLUG.ACADEMY, modalidade: null } },
        { key: "FINANCIAL", label: t("portalAnnouncements.filter.FINANCIAL"), count: shown.financialCount, on: filter === "FINANCIAL", patch: { filtro: SLUG.FINANCIAL, modalidade: null } },
        ...shown.modalities.map((m) => ({ key: m.id, label: m.name, count: m.count, on: filter === "MODALITY" && modality === m.id, patch: { filtro: SLUG.MODALITY, modalidade: m.id } })),
      ]
    : [];
  if (opened) {
    return (
      <>
        <PortalAnnouncementView id={opened} studentId={student} onBack={() => change({ aviso: null })} onRead={reload} />
      </>
    );
  }
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <PortalHeading label={t("portalAnnouncements.label")} title={t("portalAnnouncements.title")} />
        {showControls && (
          <Button variant="secondary" disabled={busy || shown.unreadCount === 0} onClick={() => void markAll()}>
            <Check aria-hidden="true" />
            <span className="max-sm:hidden">{t("portalAnnouncements.markAll")}</span>
            <span className="sm:hidden">{t("portalAnnouncements.markAllShort")}</span>
          </Button>
        )}
      </div>
      {message && (
        <div role={message.ok ? "status" : "alert"} className={`mb-3 text-sm ${message.ok ? "" : "text-danger-foreground"}`}>
          {message.text}
        </div>
      )}
      {showControls && (
        <div className="mb-4 flex flex-col gap-3">
          {shown.students.length > 1 && (
            <label className="flex items-center gap-2 text-sm font-medium">
              {t("portalAnnouncements.student")}
              <Select
                value={student ?? shown.studentId}
                onChange={(e) => change({ aluno: e.target.value, pagina: null, modalidade: null, filtro: filter === "MODALITY" ? null : slug })}
              >
                {shown.students.map((s) => {
                  const name = s.self ? t("portalAnnouncements.you") : s.name;
                  return (
                    <option key={s.id} value={s.id}>
                      {s.unreadCount > 0 ? t("portalAnnouncements.studentUnread", { name, count: s.unreadCount }) : name}
                    </option>
                  );
                })}
              </Select>
            </label>
          )}
          <div role="group" aria-label={t("portalAnnouncements.filterLabel")} className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            {pills.map((p) => (
              <button
                key={p.key}
                type="button"
                aria-pressed={p.on}
                className={`relative inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm after:absolute after:left-0 after:top-1/2 after:h-11 after:w-full after:-translate-y-1/2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${p.on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-surface-soft"}`}
                onClick={() => change({ ...p.patch, pagina: null })}
              >
                {p.label}{" "}
                <span className={p.on ? "" : "text-muted-foreground"}>{p.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {status === "loading" || status === "idle" ? (
        <LoadingState />
      ) : status === "forbidden" ? (
        <ForbiddenState />
      ) : status === "ready" && data ? (
        data.items.length === 0 ? (
          filter === "UNREAD" ? (
            <EmptyState title={t("portalAnnouncements.emptyUnreadTitle")} text={t("portalAnnouncements.emptyUnreadText")} />
          ) : filter === "FINANCIAL" ? (
            <EmptyState title={t("portalAnnouncements.emptyFinancialTitle")} text={t("portalAnnouncements.emptyFinancialText")} />
          ) : (
            <EmptyState title={t("portalAnnouncements.emptyTitle")} text={t("portalAnnouncements.emptyText")} />
          )
        ) : (
          <>
            <ul aria-label={t("portalAnnouncements.listLabel")} className="divide-y overflow-hidden rounded-lg border bg-card">
              {data.items.map((n) => (
                <PortalAnnouncementItem key={n.id} item={n} onOpen={(id) => change({ aviso: id })} />
              ))}
            </ul>
            {pages > 1 && (
              <nav aria-label={t("portalAnnouncements.pageNav")} className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" className="min-h-11 rounded-md border px-3 disabled:opacity-50" disabled={page <= 1} onClick={() => change({ pagina: page - 1 > 1 ? String(page - 1) : null })}>
                  {t("portalAnnouncements.prev")}
                </button>
                <span aria-live="polite">{t("portalAnnouncements.pageOf", { page, pages })}</span>
                <button type="button" className="min-h-11 rounded-md border px-3 disabled:opacity-50" disabled={page >= pages} onClick={() => change({ pagina: String(page + 1) })}>
                  {t("portalAnnouncements.next")}
                </button>
              </nav>
            )}
          </>
        )
      ) : (
        <ErrorState onRetry={reload} />
      )}
    </>
  );
}
