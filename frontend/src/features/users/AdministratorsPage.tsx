import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { csv, type FilterSection } from "@/components/query/FilterMenu";
import { ListPage } from "@/components/query/ListPage";
import type { Column } from "@/components/query/DataTable";
import type { Query } from "@/components/query/QueryPage";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu } from "@/components/query/RowMenu";
import { RelativeDate } from "@/components/RelativeDate";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Avatar, Person } from "@/components/ui/avatar";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { formatCurrency } from "@/lib/format";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { DeactivateUserDialog } from "./DeactivateUserDialog";
import { EditUnitsDialog } from "./EditUnitsDialog";
import { InviteUserDialog } from "./InviteUserDialog";
import { resendInvite, useUsers, type StaffUser } from "./useUsers";

const list = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

function Content() {
  const { t } = useTranslation();
  const api = useUsers();
  const { units } = useUnitScope();
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<StaffUser | null>(null);
  const [deactivating, setDeactivating] = useState<StaffUser | null>(null);
  const toast = useToast();
  const users = api.users;

  // D1: busca e filtros no cliente (a lista do servidor já vem inteira, até 200 vínculos); a página é fatiada aqui. Sem situação escolhida, os desligados ficam de fora.
  const fetchPage = useCallback(
    async (q: Query) => {
      const needle = q.q.trim().toLowerCase();
      const status = csv(q.filtros.situacao ?? "");
      const unit = csv(q.filtros.unidade ?? "");
      const shown = (users ?? []).filter(
        (u) =>
          (status.length > 0 ? status.includes(u.status) : u.status !== "ENDED") &&
          (unit.length === 0 || u.units.some((x) => unit.includes(x.id))) &&
          (!needle || u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle)),
      );
      return { rows: shown.slice((q.pagina - 1) * q.tamanho, q.pagina * q.tamanho), total: shown.length };
    },
    [users],
  );
  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (!users) return <ErrorState onRetry={api.retry} />;

  const done = (key: string) => () => {
    toast.success(t(key));
    void api.refresh();
  };
  async function resend(u: StaffUser) {
    try {
      await resendInvite(u.linkId);
      toast.success(t("administrators.resendDone"));
    } catch {
      toast.error(t("administrators.resendError"));
    }
  }

  const sections: FilterSection[] = [
    { key: "unidade", label: t("administrators.filter.unit"), options: units.map((u) => ({ id: u.id, name: u.name })) },
    { key: "situacao", label: t("administrators.filter.status"), options: ["ACTIVE", "PENDING"].map((id) => ({ id, name: t(`administrators.filters.${id}`) })) },
  ];
  const statusBadge = (u: StaffUser) =>
    u.status === "PENDING" ? <Badge tone="info">{t("administrators.statuses.PENDING")}</Badge> : <StatusBadge status={u.status} label={t(`administrators.statuses.${u.status}`)} />;
  // RN-ASS-21: o servidor diz quantas vagas a linha ocupa; aqui só se multiplica.
  const cost = (u: StaffUser) =>
    u.status === "PENDING" ? t("administrators.cost.pending") : u.seats === 0 ? t("administrators.cost.free") : t("administrators.cost.perMonth", { value: formatCurrency(u.seats * api.price) });
  const total = users.filter((u) => u.status === "ACTIVE").reduce((n, u) => n + u.seats, 0) * api.price;
  const unitNames = (u: StaffUser) => list.format(u.units.map((x) => x.name));
  // RNF-51: Reenviar convite (só no convite), Editar unidades e Desativar (vermelho, por último) ficam no menu "⋯".
  const actions = (u: StaffUser) =>
    u.canManage && (
      <RowMenu
        label={t("administrators.menuLabel", { name: u.name })}
        actions={[
          ...(u.status === "PENDING" ? [{ key: "resend", label: t("administrators.resend"), onSelect: () => void resend(u) }] : []),
          { key: "units", label: t("administrators.editUnits.button"), onSelect: () => setEditing(u) },
          { key: "deactivate", label: t("administrators.deactivate.button"), danger: true, onSelect: () => setDeactivating(u) },
        ]}
      />
    );
  const columns: Column<StaffUser>[] = [
    { key: "name", label: t("administrators.person"), render: (u) => <Person size="sm" name={u.name} secondary={u.email} /> },
    { key: "units", label: t("administrators.units"), render: (u) => unitNames(u) },
    { key: "last", label: t("administrators.lastAccess"), render: (u) => <RelativeDate value={u.lastAccessAt} /> },
    { key: "status", label: t("administrators.status"), render: statusBadge },
    { key: "cost", label: t("administrators.cost.column"), render: cost },
    { key: "actions", label: t("administrators.actions"), hideLabel: true, render: actions },
  ];

  const invite = (
    <Button className="w-full max-sm:order-first sm:w-auto" onClick={() => setInviting(true)}>
      <Plus aria-hidden="true" />
      {t("administrators.invite.button")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("administrators.title")} className="max-sm:[&>div:last-child]:w-full" actions={users.length > 0 && invite} />
      <p className="text-sm text-muted-foreground">{t("administrators.total", { total: formatCurrency(total) })}</p>
      {users.length === 0 ? (
        <EmptyState title={t("administrators.emptyTitle")} text={t("administrators.emptyText")} action={<Button onClick={() => setInviting(true)}>{t("administrators.invite.button")}</Button>} />
      ) : (
        <ListPage
          cacheKey="administrators"
          searchPlaceholder={t("administrators.search")}
          columns={columns}
          cards={(u) => (
            <RowCard
              lead={<Avatar name={u.name} decorative size="sm" />}
              title={u.name}
              meta={
                <>
                  <span className="break-all">{u.email}</span>
                  <span>
                    {unitNames(u)} · <RelativeDate value={u.lastAccessAt} />
                  </span>
                  <span>{cost(u)}</span>
                </>
              }
              badge={statusBadge(u)}
              action={actions(u)}
            />
          )}
          fetchPage={fetchPage}
          rowKey={(u) => u.linkId}
          filterKeys={["unidade", "situacao"]}
          sections={sections}
          texts={{ noResultTitle: t("administrators.noMatchTitle"), noResultText: t("administrators.noMatchText") }}
        />
      )}
      <InviteUserDialog open={inviting} price={api.price} onClose={() => setInviting(false)} onDone={done("administrators.invite.done")} />
      <EditUnitsDialog user={editing} price={api.price} onClose={() => setEditing(null)} onDone={done("administrators.editUnits.done")} />
      <DeactivateUserDialog user={deactivating} onClose={() => setDeactivating(null)} onDone={done("administrators.deactivate.done")} />
    </div>
  );
}

// RF-ACE-06: só o Coordenador; a barreira é o servidor (403 vira "sem permissão").
export function AdministratorsPage() {
  return <Content />;
}
