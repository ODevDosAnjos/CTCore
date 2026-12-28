import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { LastChange, type LastChangeValue } from "@/components/LastChange";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useTabParam } from "@/components/ui/useTabParam";
import { AuditTab } from "@/features/data-security/AuditTab";
import { ImportTab } from "@/features/data-security/ImportTab";
import { SupportAccessTab } from "@/features/data-security/SupportAccessTab";
import { usePermissions } from "@/features/permissions/usePermissions";
import { SwitchRow } from "@/features/units/SwitchRow";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { ActionError } from "@/components/errors/ActionError";

/** Espelha AdminTwoFactorPolicy do OpenAPI (RN-ACE-24). */
type Policy = { required: boolean; lastChange: LastChangeValue | null };
const PATH = "/organization/admin-two-factor";

// RN-ACE-24: uma opção só, gravada na hora (D6). Ligar pede confirmação, porque desconecta pessoas; desligar grava direto (D7).
function TwoFactorTab() {
  const { t } = useTranslation();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"error">();
  const [cause, setFailure] = useState<unknown>(null);

  const q = useApiQuery<Policy>(PATH);
  if (q.status === "loading" || q.status === "idle") return <LoadingState />;
  if (q.status === "forbidden") return <ForbiddenState />;
  if (!q.data) return <ErrorState onRetry={q.reload} />;
  const { required, lastChange } = q.data;

  async function save(value: boolean) {
    setSaving(true);
    setNotice(undefined);
    try {
      const saved = await api<Policy>(PATH, { method: "PUT", body: { required: value } });
      q.setData(() => saved);
      toast.success(t(`dataSecurity.twoFactor.saved.${value ? "on" : "off"}`));
    } catch (e) {
      // Com a janela de confirmação aberta (ligar) o erro fica nela; sem janela (desligar) vira aviso.
      if (value) {
        setFailure(e);
        setNotice("error");
      } else toast.error(<ActionError plain error={e} />);
      throw e; // mantém a janela de confirmação aberta
    } finally {
      setSaving(false);
    }
  }
  const failure = notice === "error" && <ActionError error={cause} />;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <SwitchRow
          label={t("dataSecurity.twoFactor.label")}
          description={t("dataSecurity.twoFactor.effect")}
          checked={required}
          disabled={saving}
          onChange={(value) => {
            setNotice(undefined);
            if (value) setConfirming(true);
            else void save(false).catch(() => undefined);
          }}
        />
        <div className="mt-3">
          <LastChange value={lastChange} />
        </div>
      </Card>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("dataSecurity.twoFactor.confirm.title")}
        summary={t("dataSecurity.twoFactor.confirm.text")}
        confirmLabel={t("dataSecurity.twoFactor.confirm.actionYes")}
        onConfirm={() => save(true)}
      >
        {failure}
      </ConfirmDialog>
    </div>
  );
}

// RF-ORG-09: Auditoria é a primeira aba; Duas etapas, só de quem exige; as outras entram com os itens que as criam.
export function DataSecurityPage() {
  const { t } = useTranslation();
  const { permissions } = usePermissions();
  const tabs = [
    { id: "auditoria", label: t("dataSecurity.tabs.audit"), content: <AuditTab /> },
    ...(permissions && permissions.IMPORT !== "NONE" ? [{ id: "importar-exportar", label: t("dataSecurity.tabs.importExport"), content: <ImportTab /> }] : []),
    ...(permissions && permissions.SUPPORT_ACCESS !== "NONE" ? [{ id: "acesso-suporte", label: t("dataSecurity.tabs.support"), content: <SupportAccessTab /> }] : []),
    ...(permissions && permissions.REQUIRE_ADMIN_TWO_FACTOR !== "NONE" ? [{ id: "duas-etapas", label: t("dataSecurity.tabs.twoFactor"), content: <TwoFactorTab /> }] : []),
  ];
  const [tab, setTab] = useTabParam(tabs.map((x) => x.id));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("dataSecurity.title")} />
      <Tabs label={t("dataSecurity.tabsLabel")} value={tab} onValueChange={setTab} tabs={tabs} />
      <Outlet />
    </div>
  );
}
