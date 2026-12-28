import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, Section } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import { DataTable, type Column } from "@/components/query/DataTable";
import { RowCard } from "@/components/query/RowCard";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/features/auth/SessionProvider";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";

/** Espelha SupportGrant do OpenAPI (RN-PNL-03). */
export type SupportGrant = {
  id: string;
  grantedAt: string;
  grantedByName: string;
  expiresAt: string;
  endedAt?: string | null;
  status: "ACTIVE" | "ENDED" | "EXPIRED";
  changes: number;
};
const PATH = "/support-access";

// RN-PNL-03 (D3): o Coordenador libera por 24 horas, encerra antes e vê os acessos anteriores. O suporte só lê.
export function SupportAccessTab() {
  const { t } = useTranslation();
  const toast = useToast();
  const { state } = useSession();
  const [asking, setAsking] = useState<"grant" | "end">();
  const [failure, setFailure] = useState<unknown>(null);
  const q = useApiQuery<{ items: SupportGrant[] }>(PATH);
  if (q.status === "loading" || q.status === "idle") return <LoadingState />;
  if (q.status === "forbidden") return <ForbiddenState />;
  if (!q.data) return <ErrorState onRetry={q.reload} />;
  const { items } = q.data;
  const active = items.find((g) => g.status === "ACTIVE");
  const support = state.status === "ready" && !!state.session.support;

  const open = (what: "grant" | "end") => {
    setFailure(null);
    setAsking(what);
  };
  async function save() {
    try {
      await api(asking === "end" ? `${PATH}/${active!.id}/end` : PATH, { method: "POST" });
      toast.success(t(asking === "end" ? "support.access.ended" : "support.access.granted"));
    } catch (e) {
      setFailure(e);
      q.reload(); // 409: outra pessoa já liberou ou encerrou
      throw e; // mantém a janela aberta
    }
  }

  const status = (g: SupportGrant) => <Badge tone={g.status === "ACTIVE" ? "ok" : "neutral"}>{t(`support.access.status.${g.status}`)}</Badge>;
  const validity = (g: SupportGrant) =>
    g.endedAt ? t("support.access.endedAt", { at: formatDateTime(g.endedAt) }) : t("support.access.until", { until: formatDateTime(g.expiresAt) });
  const columns: Column<SupportGrant>[] = [
    { key: "grantedAt", label: t("support.access.columns.grantedAt"), render: (g) => formatDateTime(g.grantedAt) },
    { key: "grantedBy", label: t("support.access.columns.grantedBy"), render: (g) => <span className="break-words">{g.grantedByName}</span> },
    { key: "expiresAt", label: t("support.access.columns.expiresAt"), render: validity },
    { key: "status", label: t("support.access.columns.status"), render: status },
    { key: "changes", label: t("support.access.columns.changes"), numeric: true, render: (g) => g.changes },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-col items-start gap-3 text-sm">
          <p>{t("support.access.text")}</p>
          {active && <p className="font-semibold">{t("support.access.activeUntil", { until: formatDateTime(active.expiresAt) })}</p>}
          {!support &&
            (active ? (
              <Button writes variant="danger" onClick={() => open("end")}>
                {t("support.access.end")}
              </Button>
            ) : (
              <Button writes onClick={() => open("grant")}>
                {t("support.access.grant")}
              </Button>
            ))}
        </div>
      </Card>
      <Section title={t("support.access.history")} heading="h2">
        {items.length === 0 ? (
          <EmptyState title={t("support.access.emptyTitle")} text={t("support.access.emptyText")} />
        ) : (
          <>
            <div className="max-sm:hidden">
              <DataTable columns={columns} rows={items} rowKey={(g) => g.id} order="" onOrder={() => {}} />
            </div>
            <ul className="flex flex-col divide-y divide-divider sm:hidden">
              {items.map((g) => (
                <li key={g.id} className="py-3">
                  <RowCard title={formatDateTime(g.grantedAt)} meta={<span className="break-words">{[g.grantedByName, validity(g), t("support.access.changes", { count: g.changes })].join(" · ")}</span>} badge={status(g)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
      <ConfirmDialog
        open={!!asking}
        onOpenChange={(o) => !o && setAsking(undefined)}
        title={t(`support.access.${asking ?? "grant"}Title`)}
        summary={t(`support.access.${asking ?? "grant"}Summary`)}
        confirmLabel={t(`support.access.${asking ?? "grant"}Confirm`)}
        onConfirm={save}
      >
        {failure !== null && <ActionError error={failure} />}
      </ConfirmDialog>
    </div>
  );
}
