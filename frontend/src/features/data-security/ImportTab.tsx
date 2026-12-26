import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardGrid } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import type { Page, Query } from "@/components/query/QueryPage";
import { RowCard } from "@/components/query/RowCard";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { ALL, useUnitScope } from "@/features/units/UnitScopeProvider";
import { api, apiBlob, ApiError } from "@/lib/api";
import { formatDate, formatDateTime, formatTime } from "@/lib/format";
import { invalidateAll } from "@/lib/queryClient";
import { useApiQuery } from "@/lib/useApiQuery";

const TYPES = ["STUDENTS", "OLD_DEBTS", "TEACHERS", "CLASSES", "PLANS", "GRADUATIONS"] as const;
type ImportType = (typeof TYPES)[number];
const FORMATS = ["xlsx", "csv"] as const;

/** Espelha ImportBatchList do OpenAPI (RF-IMP-01, RN-IMP-10). */
export type ImportBatch = {
  id: string;
  type: ImportType;
  createdAt: string;
  createdBy: string;
  totalRows: number;
  importedRows: number;
  errorRows: number;
  undoneAt: string | null;
  undoneBy: string | null;
  undoable: boolean;
  blockedReason: "PAYMENT" | "EDITED" | "GRADUATION" | "ACCEPTANCE" | "IN_USE" | null;
};
type Batches = { items: ImportBatch[]; total: number; latest: { type: ImportType; createdAt: string; importedRows: number }[] };

/** Arquivo do modelo: menu com os dois formatos (RN-IMP-01). */
function TemplateMenu({ type, unitId }: { type: ImportType; unitId: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const name = t(`imports.types.${type}`);

  async function download(format: "xlsx" | "csv") {
    try {
      const url = URL.createObjectURL(await apiBlob(`/imports/templates/${type}?format=${format}&unitId=${unitId}`));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${t(`imports.fileNames.${type}`)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
    }
  }

  return (
    <Popover
      portal
      label={t("imports.templateOf", { type: name })}
      trigger={(props) => (
        <Button {...props} variant="secondary" className="min-h-11" aria-label={t("imports.templateOf", { type: name })}>
          {t("imports.template")}
        </Button>
      )}
    >
      {(_, dismiss) => (
        <div className="flex flex-col gap-2">
          {FORMATS.map((format) => (
            <Button
              key={format}
              variant="ghost"
              className="min-h-11"
              onClick={() => {
                dismiss();
                void download(format);
              }}
            >
              {t(`imports.formats.${format}`)}
            </Button>
          ))}
        </div>
      )}
    </Popover>
  );
}

function UnitImports({ unitId }: { unitId: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [undoing, setUndoing] = useState<ImportBatch>();
  const [failure, setFailure] = useState<unknown>(null);
  const q = useApiQuery<Batches>(`/imports/batches?unitId=${unitId}`);
  if (q.status === "loading" || q.status === "idle") return <LoadingState />;
  if (q.status === "forbidden") return <ForbiddenState />;
  if (!q.data) return <ErrorState onRetry={q.reload} />;
  const { latest } = q.data;

  const fetchPage = async (query: Query): Promise<Page<ImportBatch>> => {
    const data = await api<Batches>(`/imports/batches?unitId=${unitId}&page=${query.pagina}&size=${query.tamanho}`);
    return { rows: data.items, total: data.total };
  };
  const type = (b: ImportBatch) => t(`imports.types.${b.type}`);
  const status = (b: ImportBatch) => {
    if (b.undoneAt) return <span className="text-muted-foreground">{t("imports.undone", { date: formatDate(b.undoneAt), name: b.undoneBy })}</span>;
    if (!b.undoable) return <span className="text-muted-foreground">{t(`imports.blocked.${b.blockedReason}`)}</span>;
    return (
      <Button
        writes
        variant="secondary"
        className="min-h-11"
        aria-label={t("imports.undo.label", { type: type(b), date: formatDateTime(b.createdAt) })}
        onClick={() => {
          setFailure(null);
          setUndoing(b);
        }}
      >
        {t("imports.undo.button")}
      </Button>
    );
  };
  const columns: Column<ImportBatch>[] = [
    { key: "type", label: t("imports.columns.type"), render: (b) => <span className="font-semibold">{type(b)}</span> },
    { key: "date", label: t("imports.columns.date"), render: (b) => formatDate(b.createdAt) },
    { key: "time", label: t("imports.columns.time"), render: (b) => formatTime(b.createdAt) },
    { key: "author", label: t("imports.columns.author"), render: (b) => b.createdBy },
    { key: "total", label: t("imports.columns.total"), align: "center", render: (b) => b.totalRows },
    { key: "imported", label: t("imports.columns.imported"), align: "center", render: (b) => b.importedRows },
    { key: "errors", label: t("imports.columns.errors"), align: "center", render: (b) => b.errorRows },
    { key: "status", label: t("imports.columns.status"), render: status },
  ];

  async function undo() {
    setFailure(null);
    try {
      await api(`/imports/batches/${undoing!.id}/undo`, { method: "POST" });
    } catch (e) {
      setFailure(e);
      invalidateAll(); // o lote pode ter mudado desde que a lista foi lida
      throw e; // mantém a janela aberta
    }
    toast.success(t("imports.undo.done"));
  }

  return (
    <div className="flex flex-col gap-4">
      <CardGrid>
        {TYPES.map((id) => {
          const last = latest.find((l) => l.type === id);
          return (
            <Card key={id} title={t(`imports.types.${id}`)} heading="h2">
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-muted-foreground">{last ? t("imports.last", { date: formatDate(last.createdAt), count: last.importedRows }) : t("imports.never")}</p>
                <TemplateMenu type={id} unitId={unitId} />
              </div>
            </Card>
          );
        })}
      </CardGrid>
      <h2 className="text-lg font-semibold">{t("imports.batches")}</h2>
      <ListPage<ImportBatch>
        cacheKey="imports"
        columns={columns}
        fetchPage={fetchPage}
        rowKey={(b) => b.id}
        search={false}
        texts={{ emptyTitle: t("imports.emptyTitle"), emptyText: t("imports.emptyText") }}
        cards={(b) => (
          <RowCard title={type(b)} meta={<span>{[formatDateTime(b.createdAt), b.createdBy, t("imports.counts", { total: b.totalRows, imported: b.importedRows, errors: b.errorRows })].join(" · ")}</span>} badge={status(b)} />
        )}
      />
      <ConfirmDialog
        open={!!undoing}
        onOpenChange={(open) => !open && setUndoing(undefined)}
        title={t("imports.undo.title")}
        summary={undoing ? t("imports.undo.text", { type: type(undoing), date: formatDateTime(undoing.createdAt), count: undoing.importedRows }) : ""}
        confirmLabel={t("imports.undo.confirm")}
        tone="danger"
        onConfirm={undo}
      >
        {failure !== null && <ActionError error={failure} message={failure instanceof ApiError && failure.status === 409 ? t("imports.undo.conflict") : undefined} />}
      </ConfirmDialog>
    </div>
  );
}

/** RF-IMP-01: uma unidade por vez (RN-IMP-01); a unidade é a escolhida no topo. */
export function ImportTab() {
  const { t } = useTranslation();
  const scope = useUnitScope();
  if (scope.status === "loading") return <LoadingState />;
  if (scope.status === "forbidden") return <ForbiddenState />;
  if (scope.status === "error") return <ErrorState onRetry={scope.retry} />;
  if (!scope.selected || scope.selected === ALL) return <EmptyState title={t("imports.pickUnit.title")} text={t("imports.pickUnit.text")} />;
  return <UnitImports key={scope.selected} unitId={scope.selected} />;
}
