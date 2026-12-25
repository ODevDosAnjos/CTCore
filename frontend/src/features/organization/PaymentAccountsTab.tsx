import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Modal } from "@/components/Modal";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ReauthDialog } from "@/features/auth/ReauthDialog";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { usePaymentAccounts, type PaymentAccount } from "./usePaymentAccounts";
import { ActionError } from "@/components/errors/ActionError";

const FORM = "payment-account-form";

function ConnectDialog({ connect, onClose }: { connect: (nickname: string) => Promise<void>; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!nickname.trim()) return setError(t("organization.payments.nicknameRequired"));
    setBusy(true);
    setError(undefined);
    try {
      await connect(nickname.trim());
      toast.success(t("unitSettings.connectDone"));
      onClose();
    } catch (err) {
      const field = err instanceof ApiError ? err.fields.find((f) => f.field === "nickname") : undefined;
      if (field) setError(field.message);
      else toast.error(err instanceof ApiError && err.code === "PAYMENT_UNAVAILABLE" ? t("unitSettings.connectUnavailable") : <ActionError plain error={err} />);
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("organization.payments.connect")}
      size="sm"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={FORM} loading={busy}>
            {t("unitSettings.connect")}
          </Button>
        </>
      }
    >
      <form id={FORM} noValidate onSubmit={submit}>
        <Field label={t("organization.payments.nickname")} hint={t("organization.payments.nicknameHint")} error={error}>
          {(c) => <Input {...c} value={nickname} maxLength={60} autoComplete="off" onChange={(e) => setNickname(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

// RF-PAG-01 (RN-PAG-01, 01a): as contas que recebem pela organização. A aba é só do Coordenador.
export function PaymentAccountsTab() {
  const { t } = useTranslation();
  const toast = useToast();
  const api = usePaymentAccounts();
  const [connecting, setConnecting] = useState(false);
  const [leaving, setLeaving] = useState<PaymentAccount>();
  const [reauth, setReauth] = useState<PaymentAccount>();
  const [busy, setBusy] = useState<string>();

  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (api.status === "error") return <ErrorState onRetry={api.retry} />;

  async function run(id: string, work: () => Promise<void>, done: string) {
    setBusy(id);
    try {
      await work();
      toast.success(t(done));
    } catch (e) {
      toast.error(e instanceof ApiError && e.code === "PAYMENT_UNAVAILABLE" ? t("unitSettings.connectUnavailable") : <ActionError plain error={e} />);
    } finally {
      setBusy(undefined);
    }
  }

  const connectButton = (
    <Button writes type="button" className="min-h-11" onClick={() => setConnecting(true)}>
      <Plus aria-hidden="true" />
      {t("organization.payments.connect")}
    </Button>
  );

  const situation = (a: PaymentAccount) => {
    const date = formatDate(a.statusAt);
    if (a.status === "DISCONNECTED") return t("unitSettings.lostDisconnected", { date });
    if (a.status === "TOKEN_EXPIRED") return t("unitSettings.lostTokenExpired", { date });
    return a.connectedBy ? t("unitSettings.connectedBy", { date, name: a.connectedBy }) : t("unitSettings.connectedOn", { date });
  };

  return (
    <div className="flex flex-col gap-4">
      {api.accounts.length === 0 ? (
        <EmptyState title={t("organization.payments.emptyTitle")} text={t("organization.payments.emptyText")} action={connectButton} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{t("organization.payments.help")}</p>
            {connectButton}
          </div>
          <ul className="flex flex-col gap-3">
            {api.accounts.map((a) => {
              const connected = a.status === "CONNECTED";
              return (
                <li key={a.id}>
                  <Card>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-60">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="break-words text-base font-semibold">{a.nickname}</h2>
                          <Badge tone={connected ? "ok" : "danger"}>{t(connected ? "unitSettings.connected" : a.status === "TOKEN_EXPIRED" ? "unitSettings.tokenExpired" : "unitSettings.disconnected")}</Badge>
                          {a.isDefault && <Badge tone="info">{t("organization.payments.default")}</Badge>}
                        </div>
                        <p className="text-sm text-muted-foreground">{situation(a)}</p>
                        <p className="break-words text-sm">
                          {a.units.length ? t("organization.payments.usedBy", { units: a.units.map((u) => u.name).join(", ") }) : t("organization.payments.unused")}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {connected && !a.isDefault && (
                          <Button
                            writes
                            type="button"
                            variant="outline"
                            className="min-h-11"
                            loading={busy === a.id}
                            aria-label={t("organization.payments.makeDefaultOf", { name: a.nickname })}
                            onClick={() => void run(a.id, () => api.makeDefault(a.id), "organization.payments.defaultDone")}
                          >
                            {t("organization.payments.makeDefault")}
                          </Button>
                        )}
                        {connected ? (
                          <Button writes type="button" variant="outline" className="min-h-11" disabled={busy === a.id} aria-label={t("organization.payments.disconnectOf", { name: a.nickname })} onClick={() => setLeaving(a)}>
                            {t("unitSettings.disconnect")}
                          </Button>
                        ) : (
                          <Button
                            writes
                            type="button"
                            className="min-h-11"
                            loading={busy === a.id}
                            aria-label={t("organization.payments.reconnectOf", { name: a.nickname })}
                            onClick={() => void run(a.id, () => api.reconnect(a.id), "unitSettings.connectDone")}
                          >
                            {t("unitSettings.reconnect")}
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {connecting && <ConnectDialog connect={api.connect} onClose={() => setConnecting(false)} />}
      {leaving && (
        <ConfirmDialog
          open
          tone="danger"
          onOpenChange={(o) => !o && setLeaving(undefined)}
          title={t("organization.payments.disconnectTitle", { name: leaving.nickname })}
          summary={t("organization.payments.pending", { count: leaving.pendingPayments })}
          summaryLabel={t(leaving.units.length ? "organization.payments.affected" : "organization.payments.unused")}
          summaryItems={leaving.units.length ? leaving.units.map((u) => u.name) : undefined}
          confirmLabel={t("organization.payments.disconnectConfirm")}
          onConfirm={() => setReauth(leaving)}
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
            void run(id, () => api.disconnect(id, token), "unitSettings.disconnectDone");
          }}
        />
      )}
    </div>
  );
}
