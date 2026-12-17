import { useState } from "react";
import { CreditCard, OctagonAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ReauthDialog } from "@/features/auth/ReauthDialog";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { PaymentAccountState } from "./useUnitSettings";

export type PaymentConnection = {
  status: PaymentAccountState;
  at: string | null;
  by: string | null;
  connect: () => Promise<void>;
  /** Recebe o token de reautenticação (RN-ACE-21). */
  disconnect: (reauthToken: string) => Promise<void>;
};

// RF-PAG-01: situação da conexão de pagamentos da unidade, com Conectar, Reconectar e Desconectar (este com a senha).
// A conta só aparece como "conectada em [data] por [pessoa]": a referência dela nunca chega ao navegador (RN-PAG-02).
export function PaymentConnectionCard({ connection }: { connection: PaymentConnection }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const { status, at, by } = connection;
  const connected = status === "CONNECTED";
  const date = at ? formatDate(at) : "";

  async function run(work: () => Promise<void>, done: string, failed: string) {
    setBusy(true);
    try {
      await work();
      toast.success(t(done));
    } catch (e) {
      toast.error(t(e instanceof ApiError && e.status === 503 ? "unitSettings.connectUnavailable" : failed));
    } finally {
      setBusy(false);
    }
  }

  const text = connected
    ? by
      ? t("unitSettings.connectedBy", { date, name: by })
      : t("unitSettings.connectedOn", { date })
    : status === "DISCONNECTED"
      ? t("unitSettings.lostDisconnected", { date })
      : status === "TOKEN_EXPIRED"
        ? t("unitSettings.lostTokenExpired", { date })
        : t("unitSettings.disconnectedText");
  const label = t(connected ? "unitSettings.connected" : status === "TOKEN_EXPIRED" ? "unitSettings.tokenExpired" : "unitSettings.disconnected");

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4">
        <span aria-hidden className={`grid size-12 shrink-0 place-items-center rounded-md ${connected ? "bg-surface-soft" : "bg-danger text-danger-foreground"}`}>
          {connected ? <CreditCard className="size-5" /> : <OctagonAlert className="size-5" />}
        </span>
        <div className="min-w-48 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{t("unitSettings.mercadoPago")}</h2>
            <Badge tone={connected ? "ok" : "danger"}>{label}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{text}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {connected && (
            <Button writes type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setAsking(true)}>
              {t("unitSettings.disconnect")}
            </Button>
          )}
          <Button
            type="button"
            variant={connected ? "outline" : "primary"}
            className="min-h-11"
            loading={busy}
            onClick={() => void run(connection.connect, "unitSettings.connectDone", "unitSettings.connectError")}
          >
            {t(status === "NOT_CONNECTED" ? "unitSettings.connect" : "unitSettings.reconnect")}
          </Button>
        </div>
      </div>
      {asking && (
        <ReauthDialog
          open
          action="DISCONNECT_MERCADO_PAGO"
          onClose={() => setAsking(false)}
          onConfirmed={(token) => {
            setAsking(false);
            void run(() => connection.disconnect(token), "unitSettings.disconnectDone", "unitSettings.disconnectError");
          }}
        />
      )}
    </Card>
  );
}
