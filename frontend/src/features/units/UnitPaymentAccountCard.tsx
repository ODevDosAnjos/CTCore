import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { usePaymentAccounts } from "@/features/organization/usePaymentAccounts";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { hrefOf } from "@/routes";
import type { PaymentAccountState, PaymentChoice } from "./useUnitSettings";
import { ActionError } from "@/components/errors/ActionError";

export type UnitAccount = {
  status: PaymentAccountState;
  choice: PaymentChoice;
  /** A conta efetiva (a escolhida ou a padrão). */
  accountId: string | null;
  name: string | null;
  at: string | null;
  by: string | null;
  assign: (choice: PaymentChoice, accountId?: string) => Promise<void>;
};

const LABEL: Record<PaymentAccountState, string> = {
  CONNECTED: "unitSettings.connected",
  DISCONNECTED: "unitSettings.disconnected",
  TOKEN_EXPIRED: "unitSettings.tokenExpired",
  NOT_CONNECTED: "unitSettings.disconnected",
  NOT_USED: "unitSettings.notUsed",
};

const organizationTab = () => `${hrefOf("organizationSettings")}?aba=recebimento`;

// RN-PAG-01a: só o Coordenador escolhe. Fica dentro do formulário da unidade, com botão e gravação próprios (D10).
function ChoiceForm({ account }: { account: UnitAccount }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { status, accounts, retry } = usePaymentAccounts();
  const saved = account.choice === "ACCOUNT" ? (account.accountId ?? "DEFAULT") : account.choice;
  const [value, setValue] = useState<string>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (status === "loading") return <LoadingState />;
  if (status !== "ready") return <ErrorState onRetry={retry} />;

  // D4: só se passa para conta conectada; a já escolhida continua na lista mesmo caída.
  const options = accounts.filter((a) => (a.status === "CONNECTED" && !a.isDefault) || a.id === saved);

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      await (value === "DEFAULT" || value === "NONE" ? account.assign(value) : account.assign("ACCOUNT", value));
      toast.success(t("unitSettings.accountSaved"));
    } catch (e) {
      const field = e instanceof ApiError ? e.fields.find((f) => f.field === "accountId") : undefined;
      if (field) setError(field.message);
      else toast.error(<ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <Field className="min-w-0 flex-1 basis-60" label={t("unitSettings.accountLabel")} error={error}>
          {(c) => (
            <Select {...c} value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="DEFAULT">{t("unitSettings.accountDefault")}</option>
              {options.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nickname}
                </option>
              ))}
              <option value="NONE">{t("unitSettings.accountNone")}</option>
            </Select>
          )}
        </Field>
        <Button writes type="button" className="min-h-11" loading={busy} disabled={value === saved} onClick={() => void save()}>
          {t("unitSettings.accountSave")}
        </Button>
      </div>
      {accounts.length === 0 && (
        <Link to={organizationTab()} className="text-sm font-medium underline">
          {t("unitSettings.accountConnectFirst")}
        </Link>
      )}
    </div>
  );
}

// RF-PAG-01: a conta que recebe pela unidade e a situação dela. A referência da conta nunca chega ao navegador (RN-PAG-02).
export function UnitPaymentAccountCard({ account, coordinator }: { account: UnitAccount; coordinator: boolean }) {
  const { t } = useTranslation();
  const { status, at, by, name } = account;
  const date = at ? formatDate(at) : "";
  const lost = status === "DISCONNECTED" || status === "TOKEN_EXPIRED";
  const text =
    status === "CONNECTED"
      ? by
        ? t("unitSettings.connectedBy", { date, name: by })
        : t("unitSettings.connectedOn", { date })
      : status === "DISCONNECTED"
        ? t("unitSettings.lostDisconnected", { date })
        : status === "TOKEN_EXPIRED"
          ? t("unitSettings.lostTokenExpired", { date })
          : t(status === "NOT_USED" ? "unitSettings.notUsedText" : "unitSettings.disconnectedText");

  return (
    <Card>
      <div className="flex flex-col gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{t("unitSettings.accountTitle")}</h2>
            <Badge tone={status === "CONNECTED" ? "ok" : status === "NOT_USED" ? "neutral" : "danger"}>{t(LABEL[status])}</Badge>
          </div>
          {name && <p className="break-words text-sm font-medium">{name}</p>}
          <p className="text-sm text-muted-foreground">{text}</p>
          {lost &&
            (coordinator ? (
              <Link to={organizationTab()} className="text-sm font-medium underline">
                {t("unitSettings.reconnect")}
              </Link>
            ) : (
              <p className="text-sm font-medium">{t("unitSettings.askCoordinator")}</p>
            ))}
        </div>
        {coordinator ? <ChoiceForm key={`${account.choice}:${account.accountId}`} account={account} /> : <p className="text-sm text-muted-foreground">{t("unitSettings.accountByCoordinator")}</p>}
      </div>
    </Card>
  );
}
