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
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/features/auth/SessionProvider";
import { formatDateTime } from "@/lib/format";
import { PlatformTeamDialog } from "./PlatformTeamDialog";
import { usePlatformTeam, usePlatformTeamActions, type TeamMember } from "./usePlatformTeam";

const lastAccess = (t: TFunction, m: TeamMember) => (m.lastAccessAt === null ? t("platform.team.never") : formatDateTime(m.lastAccessAt));
const twoFactor = (t: TFunction, m: TeamMember) => (
  <StatusBadge status={m.twoFactor ? "ACTIVE" : "PENDING"} label={t(`platform.team.twoFactor.${m.twoFactor ? "on" : "pending"}`)} />
);

// RF-PNL-11: Plataforma › Equipe, só o Dono (o servidor é a barreira; o Suporte nem vê o item do menu). A moldura é da rota-pai (PlatformShell).
export function PlatformTeamPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const narrow = useBelowSm();
  const { state } = useSession();
  const me = state.status === "ready" ? state.session.account.id : undefined;
  const q = usePlatformTeam();
  const actions = usePlatformTeamActions();
  const [inviting, setInviting] = useState(false);
  const [off, setOff] = useState<TeamMember | null>(null);

  // A própria conta não tem ação: ninguém desativa a si mesmo (D5).
  const menu = (m: TeamMember) =>
    m.accountId === me ? null : (
      <RowMenu always label={t("platform.team.actionsFor", { name: m.name })} actions={[{ key: "off", label: t("platform.team.deactivate"), onSelect: () => setOff(m), danger: true }]} />
    );
  const column = (key: string, render: Column<TeamMember>["render"]): Column<TeamMember> => ({ key, label: t(`platform.team.columns.${key}`), render });
  const columns: Column<TeamMember>[] = [
    column("name", (m) => <strong className="break-words">{m.name}</strong>),
    column("email", (m) => <span className="break-all">{m.email}</span>),
    column("role", (m) => t(`platform.roles.${m.role}`)),
    column("twoFactor", (m) => twoFactor(t, m)),
    column("lastAccess", (m) => lastAccess(t, m)),
    { ...column("actions", menu), hideLabel: true },
  ];

  const inviteButton = <Button onClick={() => setInviting(true)}>{t("platform.team.invite")}</Button>;
  const rows = q.status === "ready" ? q.data : undefined;
  let body: React.ReactNode;
  if (q.status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (q.status === "loading") body = <LoadingState variant="card" />;
  else if (!rows) body = <ErrorState variant="card" onRetry={q.reload} />;
  else if (rows.length === 0) body = <EmptyState variant="card" title={t("platform.team.emptyTitle")} text={t("platform.team.emptyText")} action={inviteButton} />;
  else if (narrow)
    body = (
      <ul className="flex flex-col gap-3">
        {rows.map((m) => (
          <li key={m.accountId}>
            <Card>
              <RowCard
                title={m.name}
                meta={
                  <>
                    <span className="break-all">{m.email}</span>
                    <span>{`${t(`platform.roles.${m.role}`)} · ${t("platform.team.columns.lastAccess")}: ${lastAccess(t, m)}`}</span>
                  </>
                }
                badge={twoFactor(t, m)}
                action={menu(m)}
              />
            </Card>
          </li>
        ))}
      </ul>
    );
  else
    body = (
      <Card>
        <DataTable columns={columns} rows={rows} rowKey={(m) => m.accountId} order="" onOrder={() => {}} />
      </Card>
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("platform.team.title")} actions={rows && rows.length > 0 ? inviteButton : undefined} />
      {body}
      {inviting && <PlatformTeamDialog onClose={() => setInviting(false)} onSaved={q.reload} />}
      {off && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setOff(null)}
          title={t("platform.team.off.title")}
          summary={t("platform.team.off.summary")}
          summaryItems={[off.name]}
          confirmLabel={t("platform.team.off.confirm")}
          tone="danger"
          onConfirm={async () => {
            try {
              await actions.deactivate(off.accountId);
            } catch (e) {
              toast.error((e as WriteError).failure);
              throw e;
            }
            toast.success(t("platform.team.off.done"));
            q.reload();
            setOff(null);
          }}
        />
      )}
    </div>
  );
}
