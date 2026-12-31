import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import { formatMoney } from "@/components/fields/masks";
import { LastChange, type LastChangeValue } from "@/components/LastChange";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { useToast } from "@/components/ui/toast";
import type { FunctionKey } from "@/features/permissions/types";
import { useReadOnly } from "@/features/subscription/ReadOnlyContext";
import { SwitchRow } from "@/features/units/SwitchRow";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";

export interface FunctionView {
  key: FunctionKey;
  enabled: boolean;
}
export interface FunctionList {
  functions: FunctionView[];
  lastChange: LastChangeValue | null;
}
export interface PendingGroup {
  kind: "OPEN_PAYABLES" | "RECURRING_PAYABLES" | "TEACHER_PAY";
  count: number;
  amountCents: number | null;
  items: { id: string; label: string; date: string | null; amountCents: number | null }[];
}
export interface PendingList {
  groups: PendingGroup[];
}

/** O texto de cada função em pt-BR.json: academyFunctions.<textos>.name, description e off. Função nova ganha a sua linha. */
const TEXTS: Record<FunctionKey, string> = { payables: "payables" };

// RF-ORG-11 (RN-ORG-18): um cartão por função. Muda na hora, sem "Salvar"; desligar pede confirmação com o que fica pendente.
export function FunctionsTab({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation();
  const q = useApiQuery<FunctionList>("/organization/functions");
  if (q.status === "loading") return <LoadingState />;
  if (q.status === "forbidden") return <ForbiddenState />;
  if (!q.data) return <ErrorState onRetry={q.reload} />;
  return (
    <div className="flex flex-col gap-4">
      {!canEdit && <Banner tone="info">{t("academyFunctions.readOnly")}</Banner>}
      {q.data.functions.length === 0 ? <EmptyState text={t("academyFunctions.emptyText")} /> : q.data.functions.map((fn) => <FunctionCard key={fn.key} fn={fn} canEdit={canEdit} />)}
      {/* R5: o texto de estado vem depois do conteúdo. */}
      <LastChange value={q.data.lastChange} />
    </div>
  );
}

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
      <p>{t("academyFunctions.keeps")}</p>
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
          {g.items.length > 0 && (
            <ul className="mt-1 flex flex-col gap-0.5 pl-4 text-muted-foreground">
              {g.items.map((i) => (
                <li key={i.id}>
                  {[i.label, i.date ? formatDate(i.date) : "", i.amountCents === null ? t("academyFunctions.noAmount") : formatMoney(i.amountCents)].filter(Boolean).join(" · ")}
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
