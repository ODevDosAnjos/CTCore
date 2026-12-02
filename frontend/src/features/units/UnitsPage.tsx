import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate } from "react-router";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import type { Query } from "@/components/query/QueryPage";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu } from "@/components/query/RowMenu";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { ComingSoon } from "@/components/ui/coming-soon";
import { PageHeader } from "@/components/ui/page-header";
import { useSession } from "@/features/auth/SessionProvider";
import { formatDate } from "@/lib/format";
import { hrefOf } from "@/routes";
import { DeactivateUnitDialog } from "./DeactivateUnitDialog";
import { useSelectedUnit, useUnitScope } from "./UnitScopeProvider";
import { MAX_UNITS, useUnits, type UnitSummary } from "./useUnits";

function Content() {
  const { t } = useTranslation();
  const api = useUnits();
  const navigate = useNavigate();
  const { state } = useSession();
  const session = state.status === "ready" ? state.session : undefined;
  // RF-ORG-02: criar e desativar são só do Coordenador (a barreira é o servidor).
  const coordinator = session?.links.find((l) => l.id === session.activeLinkId)?.role === "COORDINATOR";
  const [deactivating, setDeactivating] = useState<UnitSummary | null>(null);
  const { unitId: topUnit } = useSelectedUnit();
  const { allUnits } = useUnitScope();
  const units = api.units;
  // A lista é pequena (até 10 unidades) e vem inteira; a página é fatiada aqui.
  const fetchPage = useCallback(async (q: Query) => ({ rows: (units ?? []).slice((q.pagina - 1) * q.tamanho, q.pagina * q.tamanho), total: (units ?? []).length }), [units]);
  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (!units) return <ErrorState onRetry={api.retry} />;

  // Item 746 (D6): o Administrador de uma unidade só, e ativa, vai direto a ela, sem a lista no histórico.
  if (!coordinator && units.length === 1 && units[0].active) return <Navigate to={hrefOf("unitSettings", { id: units[0].id })} replace />;
  // RF-ORG-02: com uma unidade escolhida no topo, abre direto a configuração dela; a lista é de "Todas as unidades".
  // Sem "Todas" no seletor (uma só unidade ao alcance, RN-ORG-04) a lista é o único caminho para "Nova unidade": não redireciona.
  if (allUnits && topUnit && units.some((u) => u.id === topUnit && u.active)) return <Navigate to={hrefOf("unitSettings", { id: topUnit })} replace />;
  const active = units.filter((u) => u.active);
  const full = coordinator && units.length >= MAX_UNITS;
  const statusBadge = (u: UnitSummary) => (
    <StatusBadge status={u.active ? "ACTIVE" : "INACTIVE"} label={u.active ? t("units.active") : u.deactivatedAt ? t("units.inactiveOn", { date: formatDate(u.deactivatedAt) }) : t("units.inactive")} />
  );
  // RNF-51: a linha da unidade ativa abre a configuração; "Desativar" fica no menu "⋯" (só do Coordenador); a desativada tem o histórico, em breve.
  const actions = (u: UnitSummary) =>
    u.active ? (
      coordinator && <RowMenu always label={t("units.menuLabel", { name: u.name })} actions={[{ key: "deactivate", label: t("units.deactivate.menu"), danger: true, onSelect: () => setDeactivating(u) }]} />
    ) : (
      <ComingSoon variant="button" label={t("units.history")} />
    );
  const columns: Column<UnitSummary>[] = [
    {
      key: "name",
      label: t("units.unit"),
      render: (u) =>
        u.active ? (
          <Link to={hrefOf("unitSettings", { id: u.id })} className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline">
            {u.name}
          </Link>
        ) : (
          <span className="font-medium">{u.name}</span>
        ),
    },
    { key: "city", label: t("units.city"), render: (u) => u.city ?? t("units.noCity") },
    { key: "activeStudents", label: t("units.activeStudents"), numeric: true, render: (u) => u.activeStudents },
    { key: "administrators", label: t("units.administrators"), render: (u) => (u.administrators.length ? u.administrators.map((a) => a.name).join(", ") : t("units.noAdministrators")) },
    { key: "status", label: t("units.status"), render: statusBadge },
    { key: "shortName", label: t("units.shortName"), render: (u) => <span className="font-mono text-xs">{u.shortName}</span> },
    { key: "actions", label: t("units.actions"), hideLabel: true, render: actions },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("units.title")}
        actions={
          !coordinator ? undefined : full ? (
            <Button disabled aria-describedby="units-limit">
              <Plus aria-hidden />
              {t("units.newButton")}
            </Button>
          ) : (
            <Button asChild>
              <Link to="/configuracoes/unidades/nova">
                <Plus aria-hidden />
                {t("units.newButton")}
              </Link>
            </Button>
          )
        }
      />
      {full && (
        <p id="units-limit" className="text-sm text-muted-foreground">
          {t("units.limitReached")}
        </p>
      )}
      <ListPage
        search={false}
        columns={columns}
        cards={(u) => (
          <RowCard
            title={u.active ? <Link to={hrefOf("unitSettings", { id: u.id })} className="inline-flex min-h-11 items-center font-medium">{u.name}</Link> : u.name}
            meta={
              <>
                <span>{u.city ?? t("units.noCity")}</span>
                <span>{t("units.studentsLine", { count: u.activeStudents })}</span>
              </>
            }
            badge={statusBadge(u)}
            action={actions(u)}
          />
        )}
        fetchPage={fetchPage}
        rowKey={(u) => u.id}
        onRowClick={(u) => u.active && void navigate(hrefOf("unitSettings", { id: u.id }))}
        texts={{ emptyTitle: t("units.emptyTitle"), emptyText: t("units.emptyText") }}
      />
      <DeactivateUnitDialog
        unit={deactivating}
        onlyActive={active.length === 1}
        onClose={() => setDeactivating(null)}
        onDone={() => {
          void api.refresh();
        }}
      />
    </div>
  );
}

// RF-ORG-02: Coordenador vê todas; Administrador, só as dele (a rota já nega os demais; a barreira de dados é o servidor).
export function UnitsPage() {
  return <Content />;
}
