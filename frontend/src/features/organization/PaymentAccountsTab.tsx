import { useState } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useBlockOn } from "@/features/permissions/usePermissions";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ReauthDialog } from "@/features/auth/ReauthDialog";
import { SwitchRow } from "@/features/units/SwitchRow";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { usePaymentAccounts, type PaymentAccount } from "./usePaymentAccounts";
import { ActionError } from "@/components/errors/ActionError";

type Asked = "connect" | "change" | "disconnect" | "online-off" | "online-on";

// RF-PAG-01 (RN-PAG-01, 01a): a conta que recebe pela academia e a chave "Usar pagamento online". A aba é só do Coordenador.
export function PaymentAccountsTab() {
  const { t } = useTranslation();
  const blockOn = useBlockOn();
  const toast = useToast();
  const api = usePaymentAccounts();
  const [asked, setAsked] = useState<Asked>();
  const [reauth, setReauth] = useState<PaymentAccount>();
  const [busy, setBusy] = useState(false);

  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (api.status === "error") return <ErrorState onRetry={api.retry} />;
  const { account, online } = api;
  const connected = account?.status === "CONNECTED";

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.success(t(done));
    } catch (e) {
      toast.error(e instanceof ApiError && e.code === "PAYMENT_UNAVAILABLE" ? t("unitSettings.connectUnavailable") : <ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
  }

  const situation = (a: PaymentAccount) => {
    const date = formatDate(a.statusAt);
    if (a.status === "DISCONNECTED") return t("unitSettings.lostDisconnected", { date });
    if (a.status === "TOKEN_EXPIRED") return t("unitSettings.lostTokenExpired", { date });
    return a.connectedBy ? t("unitSettings.connectedBy", { date, name: a.connectedBy }) : t("unitSettings.connectedOn", { date });
  };

  const connectButton = (
    <Button writes type="button" className="min-h-11" loading={busy} onClick={() => setAsked("connect")}>
      <Plus aria-hidden="true" />
      {t("organization.payments.connect")}
    </Button>
  );

  const confirmations = {
    connect: { title: "connectTitle", summary: "connectSummary", confirm: "connectConfirm", run: () => run(api.connect, "unitSettings.connectDone") },
    change: { title: "changeTitle", summary: "changeSummary", confirm: "changeConfirm", run: () => run(api.connect, "organization.payments.changeDone") },
    "online-off": { title: "offTitle", summary: blockOn ? "offSummary" : "offSummaryNoBlock", confirm: "offConfirm", run: () => run(() => api.setOnline(false), "organization.payments.offDone") },
    "online-on": { title: "onTitle", summary: "onSummary", confirm: "onConfirm", run: () => run(() => api.setOnline(true), "organization.payments.onDone") },
  } as const;
  const confirmation = asked && asked !== "disconnect" ? confirmations[asked] : undefined;

  return (
    <div className="flex flex-col gap-4">
      {!account ? (
        <EmptyState title={t("organization.payments.emptyTitle")} text={t("organization.payments.emptyText")} action={connectButton} />
      ) : (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-60">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words text-base font-semibold">{account.nickname}</h2>
                <Badge tone={connected ? "ok" : "danger"}>{t(connected ? "unitSettings.connected" : account.status === "TOKEN_EXPIRED" ? "unitSettings.tokenExpired" : "unitSettings.disconnected")}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{situation(account)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!connected && (
                <Button writes type="button" className="min-h-11" loading={busy} onClick={() => void run(() => api.reconnect(account.id), "unitSettings.connectDone")}>
                  {t("unitSettings.reconnect")}
                </Button>
              )}
              <Button writes type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setAsked("change")}>
                {t("organization.payments.change")}
              </Button>
              {connected && (
                <Button writes type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setAsked("disconnect")}>
                  {t("unitSettings.disconnect")}
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      <Card heading="h2" title={t("organization.payments.onlineTitle")}>
        <SwitchRow
          label={t("organization.payments.online")}
          description={t(online ? "organization.payments.onlineHelp" : blockOn ? "organization.payments.offlineHelp" : "organization.payments.offlineHelpNoBlock")}
          checked={online}
          disabled={busy}
          onChange={(on) => setAsked(on ? "online-on" : "online-off")}
        />
      </Card>

      {confirmation && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setAsked(undefined)}
          title={t(`organization.payments.${confirmation.title}`)}
          summary={t(`organization.payments.${confirmation.summary}`)}
          confirmLabel={t(`organization.payments.${confirmation.confirm}`)}
          onConfirm={() => {
            setAsked(undefined);
            void confirmation.run();
          }}
        />
      )}
      {asked === "disconnect" && account && (
        <ConfirmDialog
          open
          tone="danger"
          onOpenChange={(o) => !o && setAsked(undefined)}
          title={t("organization.payments.disconnectTitle", { name: account.nickname })}
          summary={t("organization.payments.pending", { count: account.pendingPayments })}
          confirmLabel={t("organization.payments.disconnectConfirm")}
          onConfirm={() => {
            setAsked(undefined);
            setReauth(account);
          }}
        />
      )}
      {reauth && (
        <ReauthDialog
          open
          action="DISCONNECT_MERCADO_PAGO"
          onClose={() => setReauth(undefined)}
          onConfirmed={(token) => {
            const { id } = reauth;
            setReauth(undefined);
            void run(() => api.disconnect(id, token), "unitSettings.disconnectDone");
          }}
        />
      )}
    </div>
  );
}
