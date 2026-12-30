import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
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
import { hrefOf } from "@/routes";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { DeactivateUserDialog } from "./DeactivateUserDialog";
import { InviteUserDialog } from "./InviteUserDialog";
import { PERMISSION_KEYS, resendInvite, useUsers, type StaffUser } from "./useUsers";
import { ActionError } from "@/components/errors/ActionError";

const list = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

function Content() {
  const { t } = useTranslation();
  const api = useUsers();
  const { units } = useUnitScope();
  const [inviting, setInviting] = useState(false);
  const navigate = useNavigate();
  const { search } = useLocation();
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
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
    }
  }

  const sections: FilterSection[] = [
    { key: "unidade", label: t("administrators.filter.unit"), options: units.map((u) => ({ id: u.id, name: u.name })) },
    { key: "situacao", label: t("administrators.filter.status"), options: ["ACTIVE", "PENDING"].map((id) => ({ id, name: t(`administrators.filters.${id}`) })) },
  ];
  const statusBadge = (u: StaffUser) =>
    u.status === "PENDING" ? <Badge tone="info">{t("administrators.statuses.PENDING")}</Badge> : <StatusBadge status={u.status} label={t(`administrators.statuses.${u.status}`)} />;
  const unitNames = (u: StaffUser) => list.format(u.units.map((x) => x.name));
  // RN-ACE-32: o que está liberado, em texto.
  const releasedNames = (u: StaffUser) => {
    const on = PERMISSION_KEYS.filter((k) => u.permissions[k]).map((k) => t(`administrators.permissions.${k}.short`));
    return on.length > 0 ? list.format(on) : t("administrators.permissions.none");
  };
  // RNF-51: Reenviar convite (só no convite), Editar (abre a edição em tela) e Desativar (vermelho, por último) ficam no menu "⋯".
  const actions = (u: StaffUser) =>
    u.canManage && (
      <RowMenu
        label={t("administrators.menuLabel", { name: u.name })}
        actions={[
          ...(u.status === "PENDING" ? [{ key: "resend", label: t("administrators.resend"), onSelect: () => void resend(u) }] : []),
          { key: "edit", label: t("record.edit"), onSelect: () => void navigate(hrefOf("administratorEdit", { id: u.linkId }) + search) },
          { key: "deactivate", label: t("administrators.deactivate.button"), danger: true, onSelect: () => setDeactivating(u) },
        ]}
      />
    );
  const columns: Column<StaffUser>[] = [
    { key: "name", label: t("administrators.person"), render: (u) => <Person size="sm" name={u.name} secondary={u.email} /> },
    { key: "units", label: t("administrators.units"), render: (u) => unitNames(u) },
    { key: "released", label: t("administrators.permissions.column"), render: (u) => releasedNames(u) },
    { key: "last", label: t("administrators.lastAccess"), render: (u) => <RelativeDate value={u.lastAccessAt} /> },
    { key: "status", label: t("administrators.status"), render: statusBadge },
    { key: "actions", label: t("administrators.actions"), hideLabel: true, render: actions },
  ];

  const invite = (
    <Button writes onClick={() => setInviting(true)}>
      <Plus aria-hidden="true" />
      {t("administrators.invite.button")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("administrators.title")} />
      {users.length === 0 ? (
        <EmptyState title={t("administrators.emptyTitle")} text={t("administrators.emptyText")} action={<Button writes onClick={() => setInviting(true)}>{t("administrators.invite.button")}</Button>} />
      ) : (
        <ListPage
          cacheKey="administrators"
          primaryAction={invite}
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
                  <span>
                    {t("administrators.permissions.column")}: {releasedNames(u)}
                  </span>
                </>
              }
              badge={statusBadge(u)}
              action={actions(u)}
            />
          )}
          fetchPage={fetchPage}
          onRowClick={(u) => void navigate({ pathname: hrefOf("administratorPanel", { id: u.linkId }), search })}
          rowKey={(u) => u.linkId}
          filterKeys={["unidade", "situacao"]}
          sections={sections}
          texts={{ noResultTitle: t("administrators.noMatchTitle"), noResultText: t("administrators.noMatchText") }}
        />
      )}
      <InviteUserDialog open={inviting} onClose={() => setInviting(false)} onDone={done("administrators.invite.done")} />
      <DeactivateUserDialog user={deactivating} onClose={() => setDeactivating(null)} onDone={done("administrators.deactivate.done")} />
    </div>
  );
}

// RF-ACE-06: só o Coordenador; a barreira é o servidor (403 vira "sem permissão").
export function AdministratorsPage() {
  return <Content />;
}
