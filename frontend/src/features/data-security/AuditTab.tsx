import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import { ListPage } from "@/components/query/ListPage";
import { RowCard } from "@/components/query/RowCard";
import { listSearch } from "@/components/query/useListTo";
import { useQueryParams } from "@/components/query/useQueryParams";
import type { Column } from "@/components/query/DataTable";
import type { Page, Query } from "@/components/query/QueryPage";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { downloadCsv } from "@/lib/downloadCsv";
import { formatDate, formatDateTime, formatTime, todayIso } from "@/lib/format";
import { invalidateAll } from "@/lib/queryClient";
import { useApiQuery } from "@/lib/useApiQuery";
import { cn } from "@/lib/utils";
import { hrefOf } from "@/routes";

/** Espelha AuditItem do OpenAPI (RF-AUD-01). */
export type AuditItem = {
  id: string;
  at: string;
  actorType: "ACCOUNT" | "SYSTEM" | "PORTAL" | "SITE" | "PLATFORM_SUPPORT" | "PLATFORM_OWNER";
  actorName: string | null;
  actorProfile: string | null;
  action: string;
  subject: string | null;
  unit: { id: string; name: string } | null;
  area: string;
};
type Options = { people: { id: string; name: string }[]; units: { id: string; name: string }[] };

const AREAS = ["STUDENTS", "FINANCIAL", "AGENDA", "COMMUNICATION", "SETTINGS", "ACCESS"];

type Translate = (key: string) => string;

// R5: nenhum código de ação ou de perfil vai para a tela.
export function auditWhat(t: Translate, exists: (key: string) => boolean, e: AuditItem) {
  const key = e.action.replaceAll(".", "_");
  const found = [`audit.actions.${key}`, `students.record.history.actions.${key}`].find((k) => exists(k));
  const text = t(found ?? "audit.unknown");
  return e.subject ? `${text} · ${e.subject}` : text;
}

export function auditWho(t: Translate, exists: (key: string) => boolean, e: AuditItem) {
  if (e.actorType !== "ACCOUNT") {
    const actor = t(`audit.actors.${e.actorType}`);
    // Só o Portal tem pessoa; de Sistema, Site e plataforma não sai nome.
    return e.actorType === "PORTAL" && e.actorName ? `${e.actorName} (${actor})` : actor;
  }
  const role = e.actorProfile && exists(`chooseLink.roles.${e.actorProfile}`) ? t(`chooseLink.roles.${e.actorProfile}`) : null;
  const name = e.actorName ?? t("format.empty");
  return role ? `${name} (${role})` : name;
}

const FILTERS = ["from", "to", "actorId", "unitId", "area"];

const fetchAudit = async (q: Query): Promise<Page<AuditItem>> => {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  for (const k of FILTERS) if (q.filtros[k]) p.set(k, q.filtros[k]);
  const data = await api<{ items: AuditItem[]; total: number }>(`/audit?${p}`);
  return { rows: data.items, total: data.total };
};

/** RF-AUD-01: quem fez o quê, quando e onde. RF-AUD-03: o filtro atual em CSV. */
export function AuditTab() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  const options = useApiQuery<Options>("/audit/filters").data;
  const { get } = useQueryParams();
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  // O texto é o link do registro (RF-AUD-02); o clique na linha leva ao mesmo endereço.
  const to = (e: AuditItem) => ({ pathname: hrefOf("auditRecord", { id: e.id }), search: listSearch(search) });
  const what = (e: AuditItem, weight?: string) => (
    <Link to={to(e)} className={cn("hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", weight)}>
      {auditWhat(t, i18n.exists, e)}
    </Link>
  );
  const who = (e: AuditItem) => auditWho(t, i18n.exists, e);
  const unit = (e: AuditItem) => e.unit?.name ?? t("audit.allUnits");
  const area = (e: AuditItem) => t(`audit.areas.${e.area}`);

  const columns: Column<AuditItem>[] = [
    { key: "date", label: t("audit.columns.date"), render: (e) => formatDate(e.at) },
    { key: "time", label: t("audit.columns.time"), render: (e) => formatTime(e.at) },
    { key: "who", label: t("audit.columns.who"), render: who },
    { key: "what", label: t("audit.columns.what"), render: (e) => what(e, "font-semibold") },
    { key: "unit", label: t("audit.columns.unit"), render: unit },
    { key: "area", label: t("audit.columns.area"), render: area },
  ];
  // RN-EXP-01: as colunas e os textos do arquivo são os da tela.
  async function exportCsv() {
    setFailure(null);
    const p = new URLSearchParams();
    for (const k of FILTERS) if (get(k)) p.set(k, get(k));
    try {
      const { items } = await api<{ items: AuditItem[] }>(`/audit/export?${p}`);
      downloadCsv(
        `auditoria-${todayIso()}.csv`,
        columns.map((c) => c.label),
        items.map((e) => [formatDate(e.at), formatTime(e.at), who(e), auditWhat(t, i18n.exists, e), unit(e), area(e)]),
      );
    } catch (e) {
      setFailure(e);
      throw e; // mantém a janela aberta
    }
    invalidateAll(); // a própria exportação entrou na lista
  }

  return (
    <>
      <ListPage<AuditItem>
        cacheKey="audit"
        columns={columns}
        fetchPage={fetchAudit}
        rowKey={(e) => e.id}
        search={false}
        primaryAction={
          <Button
            variant="secondary"
            onClick={() => {
              setFailure(null);
              setConfirming(true);
            }}
          >
            {t("audit.export.button")}
          </Button>
        }
        period
        filterKeys={["actorId", "unitId", "area"]}
        sections={[
          { key: "actorId", label: t("audit.filters.person"), single: true, options: options?.people ?? [] },
          { key: "unitId", label: t("audit.filters.unit"), single: true, options: options?.units ?? [] },
          { key: "area", label: t("audit.filters.area"), single: true, options: AREAS.map((id) => ({ id, name: t(`audit.areas.${id}`) })) },
        ]}
        texts={{ emptyTitle: t("audit.emptyTitle"), emptyText: t("audit.emptyText"), noResultTitle: t("audit.noResultTitle"), noResultText: t("audit.noResultText") }}
        onRowClick={(e) => void navigate(to(e))}
        cards={(e) => (
          <RowCard title={what(e)} meta={<span className="break-words">{[formatDateTime(e.at), who(e), unit(e), area(e)].join(" · ")}</span>} />
        )}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("audit.export.title")}
        summary={t("audit.export.text")}
        confirmLabel={t("audit.export.confirm")}
        onConfirm={exportCsv}
      >
        {failure !== null && <ActionError error={failure} message={failure instanceof ApiError && failure.status === 422 ? t("audit.export.tooMany") : undefined} />}
      </ConfirmDialog>
    </>
  );
}
