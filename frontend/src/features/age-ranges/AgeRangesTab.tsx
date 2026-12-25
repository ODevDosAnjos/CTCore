import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus } from "lucide-react";
import { LastChange } from "@/components/LastChange";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import type { Query } from "@/components/query/QueryPage";
import { RowCard } from "@/components/query/RowCard";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { AgeRangeDialog } from "./AgeRangeDialog";
import { useAgeRanges, type AgeRange } from "./useAgeRanges";
import { ActionError } from "@/components/errors/ActionError";

// Aberta com `target`: undefined = fechada, null = nova faixa, faixa = edição. `n` renova a janela a cada abertura.
type Editing = { n: number; target: AgeRange | null };

// RF-MOD-04: Coordenador altera; Administrador só consulta (canManage). A barreira de dados é o servidor.
export function AgeRangesTab() {
  const { t } = useTranslation();
  const toast = useToast();
  const api = useAgeRanges();
  const [editing, setEditing] = useState<Editing>();
  const [removing, setRemoving] = useState<AgeRange>();
  const items = api.items;
  // A lista é pequena e vem inteira; a página é fatiada aqui.
  const fetchPage = useCallback(async (q: Query) => ({ rows: (items ?? []).slice((q.pagina - 1) * q.tamanho, q.pagina * q.tamanho), total: (items ?? []).length }), [items]);
  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (!api.items) return <ErrorState onRetry={api.retry} />;

  const open = (target: AgeRange | null) => {
    setEditing({ n: Date.now(), target });
  };
  const ages = (r: AgeRange) =>
    r.maxAge === null ? t("ageRanges.openEnded", { count: r.minAge }) : t("ageRanges.range", { min: r.minAge, max: r.maxAge });

  const usedIn = (r: AgeRange) => {
    const { count, names } = r.usedIn;
    if (count === 0) return t("ageRanges.usedIn.none");
    if (count === 1) return names[0];
    return count === 2 ? t("ageRanges.usedIn.two", { first: names[0], second: names[1] }) : t("ageRanges.usedIn.many", { count });
  };
  const create = api.canManage && (
    <Button writes onClick={() => open(null)} aria-label={t("ageRanges.createLabel")}>
      <Plus aria-hidden="true" />
      {t("ageRanges.create")}
    </Button>
  );
  const pencil = (r: AgeRange) =>
    api.canManage ? (
      <Button writes type="button" variant="outline" size="icon" className="min-h-11 min-w-11" aria-label={t("ageRanges.editFor", { name: r.name })} title={t("ageRanges.edit")} onClick={() => open(r)}>
        <Pencil aria-hidden="true" />
      </Button>
    ) : null;
  const columns: Column<AgeRange>[] = [
    { key: "name", label: t("ageRanges.columns.name"), render: (r) => <span className="font-medium">{r.name}</span> },
    { key: "minAge", label: t("ageRanges.columns.minAge"), align: "center", render: (r) => r.minAge },
    { key: "maxAge", label: t("ageRanges.columns.maxAge"), align: "center", render: (r) => r.maxAge ?? t("ageRanges.noMax") },
    { key: "usedIn", label: t("ageRanges.columns.usedIn"), render: (r) => <span className="break-words">{usedIn(r)}</span> },
    ...(api.canManage ? [{ key: "actions", label: t("ageRanges.columns.actions"), hideLabel: true, render: pencil }] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      {api.items.length === 0 ? (
        <EmptyState title={t("ageRanges.emptyTitle")} text={t("ageRanges.emptyText")} action={create || undefined} />
      ) : (
        <ListPage
          cacheKey="age-ranges"
          primaryAction={create || undefined}
          search={false}
          columns={columns}
          cards={(r) => (
            <RowCard
              title={r.name}
              meta={
                <>
                  <span>{ages(r)}</span>
                  <span>{usedIn(r)}</span>
                </>
              }
              action={pencil(r)}
            />
          )}
          fetchPage={fetchPage}
          rowKey={(r) => r.id}
          onRowClick={api.canManage ? open : undefined}
        />
      )}
      <Banner tone="info">{t("ageRanges.competitionNote")}</Banner>
      <LastChange value={api.lastChange} />
      {editing && (
        <AgeRangeDialog
          key={editing.n}
          range={editing.target}
          open
          onDelete={
            editing.target
              ? () => {
                  setRemoving(editing.target ?? undefined);
                  setEditing(undefined);
                }
              : undefined
          }
          onClose={() => setEditing(undefined)}
          onSave={async (input) => {
            await (editing.target ? api.update(editing.target.id, input) : api.create(input));
            toast.success(t("ageRanges.saved"));
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== undefined}
        onOpenChange={(o) => !o && setRemoving(undefined)}
        title={t("ageRanges.confirm.title")}
        summary={t("ageRanges.confirm.summary", { name: removing?.name })}
        confirmLabel={t("ageRanges.deleteYes")}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await api.remove(removing.id);
            toast.success(t("ageRanges.deleted", { name: removing.name }));
          } catch (e) {
            toast.error(<ActionError plain error={e} />);
          }
        }}
      />
    </div>
  );
}
