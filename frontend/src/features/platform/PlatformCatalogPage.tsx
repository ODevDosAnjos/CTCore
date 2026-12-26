import { useState } from "react";
import type { WriteError } from "./platformWrite";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable, type Column } from "@/components/query/DataTable";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu } from "@/components/query/RowMenu";
import { useBelowSm } from "@/components/query/useBelowSm";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { PlatformGraduationDialog } from "./PlatformGraduationDialog";
import { PlatformModalityDialog } from "./PlatformModalityDialog";
import { usePlatformCatalog, usePlatformCatalogActions, type PlatformModality, type PlatformModalityRequest } from "./usePlatformCatalog";

const graduation = (t: TFunction, m: PlatformModality) => (m.levels.length === 0 ? t("platform.catalog.noGraduation") : t("modalities.levels", { count: m.levels.length }));

// RF-PNL-05: Plataforma › Catálogo, só o Dono (o servidor é a barreira; o Suporte nem vê o item do menu). A moldura é da rota-pai (PlatformShell).
export function PlatformCatalogPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const narrow = useBelowSm();
  const q = usePlatformCatalog();
  const actions = usePlatformCatalogActions();
  // false = modalidade nova; pedido = incluir no catálogo; null = fechada
  const [form, setForm] = useState<PlatformModalityRequest | false | null>(null);
  const [refused, setRefused] = useState<PlatformModalityRequest | null>(null);
  const [editing, setEditing] = useState<PlatformModality | null>(null);

  const newButton = <Button onClick={() => setForm(false)}>{t("platform.catalog.new")}</Button>;
  const data = q.status === "ready" ? q.data : undefined;

  const include = (r: PlatformModalityRequest) => (
    <span className="flex items-center justify-end gap-1">
      <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setForm(r)}>
        {t("platform.catalog.include.open")}
      </Button>
      <RowMenu always label={t("platform.catalog.requests.actionsFor", { name: r.name })} actions={[{ key: "refuse", label: t("platform.catalog.refuse.open"), onSelect: () => setRefused(r), danger: true }]} />
    </span>
  );
  const edit = (m: PlatformModality) => (
    <Button variant="secondary" size="sm" className="min-h-11" aria-label={t("platform.catalog.graduation.editOf", { name: m.name })} onClick={() => setEditing(m)}>
      {t("platform.catalog.graduation.edit")}
    </Button>
  );
  const requestColumn = (key: string, render: Column<PlatformModalityRequest>["render"]): Column<PlatformModalityRequest> => ({ key, label: t(`platform.catalog.requests.columns.${key}`), render });
  const requestColumns = [
    requestColumn("name", (r) => <strong className="break-words">{r.name}</strong>),
    requestColumn("organization", (r) => r.organization.name),
    requestColumn("note", (r) => <span className="break-words">{r.note}</span>),
    requestColumn("date", (r) => formatDate(r.createdAt)),
    { ...requestColumn("actions", include), hideLabel: true },
  ];
  const column = (key: string, render: Column<PlatformModality>["render"], align?: Column<PlatformModality>["align"]): Column<PlatformModality> => ({ key, label: t(`platform.catalog.columns.${key}`), align, render });
  const columns = [
    column("name", (m) => <strong className="break-words">{m.name}</strong>),
    column("graduation", (m) => graduation(t, m)),
    column("organizations", (m) => m.organizations, "center"),
    { ...column("actions", edit, "end"), hideLabel: true },
  ];

  const list = <T extends { id: string }>(rows: T[], cols: Column<T>[], card: (row: T) => React.ReactNode) =>
    narrow ? (
      <ul className="flex flex-col divide-y">
        {rows.map((row) => (
          <li key={row.id} className="py-3">
            {card(row)}
          </li>
        ))}
      </ul>
    ) : (
      <DataTable columns={cols} rows={rows} rowKey={(row) => row.id} order="" onOrder={() => {}} />
    );

  let body: React.ReactNode;
  if (q.status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (q.status === "loading") body = <LoadingState variant="card" />;
  else if (!data) body = <ErrorState variant="card" onRetry={q.reload} />;
  else
    body = (
      <>
        <Card heading="h2" title={t("platform.catalog.requests.title", { count: data.requests.length })}>
          {data.requests.length === 0 ? (
            <p className="text-muted-foreground">{t("platform.catalog.requests.empty")}</p>
          ) : (
            list(data.requests, requestColumns, (r) => (
              <RowCard
                title={r.name}
                meta={
                  <>
                    <span>{`${r.organization.name} · ${formatDate(r.createdAt)}`}</span>
                    {r.note && <span className="break-words">{r.note}</span>}
                    {include(r)}
                  </>
                }
              />
            ))
          )}
        </Card>
        {data.modalities.length === 0 ? (
          <EmptyState variant="card" title={t("platform.catalog.emptyTitle")} text={t("platform.catalog.emptyText")} action={newButton} />
        ) : (
          <Card heading="h2" title={t("platform.catalog.listTitle")}>
            {list(data.modalities, columns, (m) => (
              <RowCard title={m.name} meta={<span>{`${graduation(t, m)} · ${t("platform.catalog.organizations", { count: m.organizations })}`}</span>} action={edit(m)} />
            ))}
          </Card>
        )}
      </>
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("platform.catalog.title")} actions={data && data.modalities.length > 0 ? newButton : undefined} />
      {body}
      {form !== null && <PlatformModalityDialog request={form || null} onClose={() => setForm(null)} onSaved={q.reload} />}
      {editing && <PlatformGraduationDialog modality={editing} onClose={() => setEditing(null)} onSaved={q.reload} />}
      {refused && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setRefused(null)}
          title={t("platform.catalog.refuse.title")}
          summary={t("platform.catalog.refuse.summary")}
          summaryItems={[`${refused.name} · ${refused.organization.name}`]}
          confirmLabel={t("platform.catalog.refuse.confirm")}
          tone="danger"
          onConfirm={async () => {
            try {
              await actions.dismiss(refused.id);
            } catch (e) {
              toast.error((e as WriteError).failure);
              throw e;
            }
            toast.success(t("platform.catalog.refuse.done"));
            q.reload();
            setRefused(null);
          }}
        />
      )}
    </div>
  );
}
