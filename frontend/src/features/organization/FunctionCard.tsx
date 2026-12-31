import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import { formatMoney } from "@/components/fields/masks";
import type { LastChangeValue } from "@/components/LastChange";
import { ErrorState, LoadingState } from "@/components/states";
import { useToast } from "@/components/ui/toast";
import type { FunctionKey } from "@/features/permissions/types";
import { useReadOnly } from "@/features/subscription/ReadOnlyContext";
import { SwitchRow } from "@/features/units/SwitchRow";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";
import { hrefOf } from "@/routes";

export interface FunctionView {
  key: FunctionKey;
  enabled: boolean;
  /** Só no bloqueio por atraso. */
  days?: number;
  stopped?: "ACCOUNT_DISCONNECTED";
}
export interface FunctionList {
  functions: FunctionView[];
  lastChange: LastChangeValue | null;
}
export interface PendingGroup {
  kind: "OPEN_PAYABLES" | "RECURRING_PAYABLES" | "TEACHER_PAY" | "BLOCKED_STUDENTS" | "WARNED_STUDENTS" | "UNPAID_STUDENTS" | "PAUSED_STUDENTS";
  count: number;
  amountCents: number | null;
  items: { id: string; label: string; date: string | null; amountCents: number | null }[];
}
export interface PendingList {
  groups: PendingGroup[];
}

/** O texto de cada função em pt-BR.json: academyFunctions.<textos>.name, description e off. Função nova ganha a sua linha. */
const TEXTS: Record<FunctionKey, string> = { pause: "pause", "overdue-block": "overdue-block", payables: "payables" };

/** `children`: o ajuste da função, visível só ligada. `onTurnOn`: a função que pede algo antes de ligar abre a própria janela no lugar do envio direto. */
export function FunctionCard({ fn, canEdit, children, onTurnOn }: { fn: FunctionView; canEdit: boolean; children?: ReactNode; onTurnOn?: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const readOnly = useReadOnly();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = t(`academyFunctions.${TEXTS[fn.key]}.name`);

  // A escrita marca as consultas como velhas: a aba, o menu e as telas releem sozinhos.
  async function change(enabled: boolean) {
    setBusy(true);
    try {
      await api(`/organization/functions/${fn.key}`, { method: "PUT", body: { enabled } });
      toast.success(t(enabled ? "academyFunctions.turnedOn" : "academyFunctions.turnedOff", { name }));
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
      throw e;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <SwitchRow
        label={name}
        description={t(`academyFunctions.${TEXTS[fn.key]}.description`)}
        checked={fn.enabled}
        disabled={!canEdit || !!readOnly || busy}
        onChange={(on) => {
          if (!on) setAsking(true);
          else if (onTurnOn) onTurnOn();
          else void change(true).catch(() => undefined);
        }}
      />
      {canEdit && readOnly && <p className="text-sm text-muted-foreground">{typeof readOnly === "string" ? readOnly : t("subscription.readOnly.reason")}</p>}
      {fn.enabled && children}
      {asking && <TurnOffDialog fn={fn.key} name={name} onClose={() => setAsking(false)} onConfirm={() => change(false)} />}
    </Card>
  );
}

function TurnOffDialog({ fn, name, onClose, onConfirm }: { fn: FunctionKey; name: string; onClose: () => void; onConfirm: () => Promise<void> }) {
  const { t } = useTranslation();
  const q = useApiQuery<PendingList>(`/organization/functions/${fn}/pending`);
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("academyFunctions.confirmTitle", { name })}
      summary={t(`academyFunctions.${TEXTS[fn]}.off`)}
      confirmLabel={t("academyFunctions.actionYes")}
      confirmDisabled={!q.data}
      onConfirm={onConfirm}
    >
      <p>{t([`academyFunctions.${TEXTS[fn]}.keeps`, "academyFunctions.keeps"])}</p>
      {q.data ? <Pending groups={q.data.groups} /> : q.status === "loading" ? <LoadingState /> : <ErrorState onRetry={q.reload} />}
    </ConfirmDialog>
  );
}

function Pending({ groups }: { groups: PendingGroup[] }) {
  const { t } = useTranslation();
  if (groups.length === 0) return <p>{t("academyFunctions.pendingNone")}</p>;
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {groups.map((g) => (
        <li key={g.kind}>
          <p>
            {t(`academyFunctions.pending.${g.kind}`, { count: g.count })}
            {g.amountCents !== null && ` ${t("academyFunctions.total", { total: formatMoney(g.amountCents) })}`}
          </p>
          {g.kind === "BLOCKED_STUDENTS" && (
            <Link className="font-medium underline underline-offset-4" to={`${hrefOf("students")}?status=BLOCKED`}>
              {t("academyFunctions.overdue-block.blockedLink")}
            </Link>
          )}
          {g.items.length > 0 && (
            <ul className="mt-1 flex flex-col gap-0.5 pl-4 text-muted-foreground">
              {g.items.map((i) => (
                <li key={i.id}>
                  {[
                    i.label,
                    i.date ? t(g.kind === "PAUSED_STUDENTS" ? "academyFunctions.pause.back" : "academyFunctions.date", { date: formatDate(i.date) }) : "",
                    // Do pausado não há valor a mostrar; a conta sem valor combinado diz que não tem.
                    i.amountCents !== null ? formatMoney(i.amountCents) : g.kind === "PAUSED_STUDENTS" ? "" : t("academyFunctions.noAmount"),
                  ].filter(Boolean).join(" · ")}
                </li>
              ))}
              {g.count > g.items.length && <li>{t("academyFunctions.more", { count: g.count - g.items.length })}</li>}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
