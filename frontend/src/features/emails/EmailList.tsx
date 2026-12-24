import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ListPage } from "@/components/query/ListPage";
import { RowCard } from "@/components/query/RowCard";
import { QueryPrefix } from "@/components/query/useQueryParams";
import type { Column } from "@/components/query/DataTable";
import type { Page, Query } from "@/components/query/QueryPage";
import { StatusBadge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { formatDate, formatTime } from "@/lib/format";

export type EmailItem = {
  id: string;
  recipient: string;
  subject: string;
  sentAt: string;
  status: "SENT" | "NOT_DELIVERED";
  kind: "ANNOUNCEMENT" | "AUTOMATIC";
  read: boolean | null;
  emailProblem: boolean;
};

/** Prefixo dos filtros no endereço: a aba divide a URL com a lista de comunicados e com o caminho de volta da ficha. */
export const EMAILS_PREFIX = "envios.";

const fetchEmails = (path: string) => async (q: Query): Promise<Page<EmailItem>> => {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  if (q.q) p.set("q", q.q);
  for (const k of ["from", "to", "status", "kind"]) if (q.filtros[k]) p.set(k, q.filtros[k]);
  const data = await api<{ items: EmailItem[]; total: number }>(`${path}?${p}`);
  return { rows: data.items, total: data.total };
};

/** RF-COM-04: e-mails enviados, da organização (`/emails`) ou de um aluno (`/students/{id}/emails`). */
export function EmailList({ path }: { path: string }) {
  const { t } = useTranslation();
  // Identidade estável: a QueryPage busca de novo quando `fetchPage` muda.
  const fetchPage = useMemo(() => fetchEmails(path), [path]);
  const status = (e: EmailItem) => (
    <span className="flex flex-wrap gap-1.5">
      <StatusBadge status={e.status === "SENT" ? "SENT" : "FAILED"} label={t(`emails.status.${e.status}`)} />
      {e.emailProblem && <StatusBadge status="EMAIL_PROBLEM" label={t("emails.emailProblem")} />}
    </span>
  );
  const read = (e: EmailItem) => (e.read ? t("emails.read") : t("format.empty"));
  const columns: Column<EmailItem>[] = [
    { key: "recipient", label: t("emails.columns.recipient"), render: (e) => e.recipient },
    { key: "subject", label: t("emails.columns.subject"), render: (e) => <span className="font-semibold">{e.subject}</span> },
    { key: "date", label: t("emails.columns.date"), render: (e) => formatDate(e.sentAt) },
    { key: "time", label: t("emails.columns.time"), render: (e) => formatTime(e.sentAt) },
    { key: "status", label: t("emails.columns.status"), render: status },
    { key: "read", label: t("emails.columns.read"), render: read },
  ];
  return (
    <QueryPrefix.Provider value={EMAILS_PREFIX}>
      <ListPage<EmailItem>
        cacheKey={`emails:${path}`}
        columns={columns}
        fetchPage={fetchPage}
        rowKey={(e) => e.id}
        pagerOnlyIfNeeded
        period
        searchPlaceholder={t("emails.search")}
        filterKeys={["status", "kind"]}
        sections={[
          { key: "status", label: t("emails.columns.status"), single: true, options: ["SENT", "NOT_DELIVERED"].map((id) => ({ id, name: t(`emails.status.${id}`) })) },
          { key: "kind", label: t("emails.kindLabel"), single: true, options: ["ANNOUNCEMENT", "AUTOMATIC"].map((id) => ({ id, name: t(`emails.kind.${id}`) })) },
        ]}
        texts={{ emptyTitle: t("emails.emptyTitle"), emptyText: t("emails.emptyText"), noResultTitle: t("emails.noResultTitle"), noResultText: t("emails.noResultText") }}
        cards={(e) => (
          <RowCard
            title={
              <span className="flex flex-col gap-1.5">
                {status(e)}
                <span className="font-semibold">{e.subject}</span>
              </span>
            }
            meta={<span className="break-words">{[e.recipient, `${formatDate(e.sentAt)} ${formatTime(e.sentAt)}`, ...(e.read ? [t("emails.read")] : [])].join(" · ")}</span>}
          />
        )}
      />
    </QueryPrefix.Provider>
  );
}
