import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { listSearch, useListTo } from "@/components/query/useListTo";
import type { RowAction } from "@/components/query/RowMenu";
import { RecordEditButton } from "@/components/record/RecordEditButton";
import { RecordPage } from "@/components/record/RecordPage";
import { RecordField, RecordFields, RecordSection } from "@/components/record/RecordSection";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { RelativeDate } from "@/components/RelativeDate";
import { useTabParam } from "@/components/ui/useTabParam";
import { useToast } from "@/components/ui/toast";
import { hrefOf } from "@/routes";
import { DeactivateUserDialog } from "./DeactivateUserDialog";
import { PERMISSION_KEYS, resendInvite, useUsers, type StaffUser } from "./useUsers";
import { ActionError } from "@/components/errors/ActionError";

const list = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

function Panel({ user, onRefresh }: { user: StaffUser; onRefresh: () => Promise<void> }) {
  const { t } = useTranslation();
  const [deactivating, setDeactivating] = useState(false);
  const navigate = useNavigate();
  const { search } = useLocation();
  const toast = useToast();
  const [aba, setAba] = useTabParam(["resumo"]);

  async function resend() {
    try {
      await resendInvite(user.linkId);
      toast.success(t("administrators.resendDone"));
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
    }
  }

  // R7 (RNF-57): sem permissão, desativado ou o próprio Coordenador (`canManage` falso), a ação não aparece.
  const manage = user.canManage && user.status !== "ENDED";
  const actions: RowAction[] = manage && user.status === "PENDING" ? [{ key: "resend", label: t("administrators.resend"), onSelect: () => void resend() }] : [];
  const destructive: RowAction | undefined = manage ? { key: "deactivate", label: t("administrators.deactivate.button"), danger: true, onSelect: () => setDeactivating(true) } : undefined;

  return (
    <RecordPage
      avatar={<Avatar name={user.name} decorative size="lg" />}
      title={user.name}
      subtitle={t("administrators.panel.role")}
      badges={user.status === "PENDING" ? <Badge tone="info">{t("administrators.statuses.PENDING")}</Badge> : <StatusBadge status={user.status} label={t(`administrators.statuses.${user.status}`)} />}
      primaryAction={manage && <RecordEditButton onClick={() => void navigate(hrefOf("administratorEdit", { id: user.linkId }) + listSearch(search))} />}
      actions={actions}
      destructive={destructive}
      tabsLabel={t("administrators.panel.tabsLabel")}
      tab={aba}
      onTabChange={setAba}
      tabs={[
        {
          id: "resumo",
          label: t("administrators.panel.tab"),
          content: (
            <div className="flex flex-col gap-6">
              <RecordSection title={t("administrators.email")}>
                <p className="break-all">{user.email}</p>
              </RecordSection>
              <RecordSection title={t("administrators.units")}>
                <p>{list.format(user.units.map((x) => x.name))}</p>
              </RecordSection>
              <RecordSection title={t("administrators.permissions.title")}>
                <RecordFields>
                  {PERMISSION_KEYS.map((k) => (
                    <RecordField key={k} label={t(`administrators.permissions.${k}.name`)}>
                      {t(user.permissions[k] ? "administrators.permissions.on" : "administrators.permissions.off")}
                    </RecordField>
                  ))}
                </RecordFields>
              </RecordSection>
              <RecordSection title={t("administrators.panel.access")}>
                <RecordFields>
                  <RecordField label={t("administrators.status")}>{t(`administrators.statuses.${user.status}`)}</RecordField>
                  <RecordField label={t("administrators.lastAccess")}>
                    <RelativeDate value={user.lastAccessAt} />
                  </RecordField>
                </RecordFields>
              </RecordSection>
            </div>
          ),
        },
      ]}
    >
      <DeactivateUserDialog
        user={deactivating ? user : null}
        onClose={() => setDeactivating(false)}
        onDone={() => {
          toast.success(t("administrators.deactivate.done"));
          void onRefresh();
        }}
      />
    </RecordPage>
  );
}

function Content() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const api = useUsers(true);
  const listTo = useListTo("/administradores");
  const user = api.users?.find((u) => u.linkId === id && u.role === "ADMINISTRATOR");
  // RNF-59: ficha em tela irmã da lista; o nome entra na trilha depois do GET.
  useScreenTrail({ list: listTo, parts: [{ label: user?.name ?? t("administrators.panel.eyebrow") }] });
  if (api.status === "loading") return <LoadingState shape="record" />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (!api.users) return <ErrorState onRetry={api.retry} />;
  if (!user) return <EmptyState title={t("administrators.panel.notFoundTitle")} text={t("administrators.panel.notFoundText")} />;
  return <Panel user={user} onRefresh={api.refresh} />;
}

// RF-ACE-06 e RNF-59: ficha em tela irmã da lista; D1: o vínculo vem da lista do servidor (isolamento: vínculo de outra organização não existe nela).
export const AdministratorPanel = Content;
