import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Section } from "@/components/Card";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import type { PlatformOrganizationDetail } from "./usePlatformOrganization";
import { usePlatformOrganizationActions } from "./usePlatformOrganizationActions";
import type { WriteError } from "./platformWrite";

type Kind = "courtesy" | "discount" | "swapDiscount" | "endDiscount" | "suspend" | "reactivate" | "cancelSubscription" | "refund" | "resend" | "transfer";

// RF-PNL-04: ações da equipe sobre a organização. O Owner vê todas; o Support só a transferência de coordenação.
// O servidor confere o perfil em toda rota; aqui o botão só aparece para quem pode.
export function PlatformOrganizationActions({ id, role, detail, reload }: { id: string; role: "OWNER" | "SUPPORT"; detail: PlatformOrganizationDetail; reload: () => void }) {
  const { t: tr } = useTranslation();
  const { run } = usePlatformOrganizationActions(id, reload);
  const [open, setOpen] = useState<Kind | null>(null);
  const [error, setError] = useState<ReactNode>("");
  const [days, setDays] = useState("");
  const [kind, setKind] = useState("PERCENT");
  const [value, setValue] = useState("");
  const [cycles, setCycles] = useState("");
  const [target, setTarget] = useState("");
  const sub = detail.subscription;
  const admins = detail.people.filter((p) => p.role === "ADMINISTRATOR" && p.status === "ACTIVE");
  const pendingCoordinator = detail.people.some((p) => p.role === "COORDINATOR" && p.status === "PENDING");
  const hasCoordinator = detail.people.some((p) => p.role === "COORDINATOR");
  const live = sub !== null && sub.status !== "CANCELED";
  const discount = detail.activeDiscount;
  const t = (key: string, o?: Record<string, unknown>) => tr(`platform.organization.actions.${key}`, o);

  const buttons: { kind: Kind; show: boolean; danger?: boolean }[] =
    role === "OWNER"
      ? [
          { kind: "courtesy", show: live },
          { kind: "discount", show: live && !discount },
          { kind: "swapDiscount", show: live && !!discount },
          { kind: "endDiscount", show: live && !!discount },
          { kind: "suspend", show: live && !sub.suspendedAt },
          { kind: "reactivate", show: live && !!sub.suspendedAt },
          { kind: "cancelSubscription", show: live, danger: true },
          { kind: "refund", show: live, danger: true },
          { kind: "resend", show: pendingCoordinator },
          { kind: "transfer", show: hasCoordinator && admins.length > 0 },
        ]
      : [{ kind: "transfer", show: hasCoordinator && admins.length > 0 }];
  const shown = buttons.filter((b) => b.show);
  if (shown.length === 0) return null;

  function close(o: boolean) {
    if (o) return;
    setOpen(null);
    setError("");
    setDays("");
    setValue("");
    setCycles("");
    setTarget("");
  }
  // A janela mostra o erro do servidor e segue aberta; no sucesso o ConfirmDialog fecha e limpa.
  async function go(fn: () => Promise<void>) {
    setError("");
    try {
      await fn();
      close(false);
    } catch (e) {
      setError((e as WriteError).failure);
      throw e;
    }
  }
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  const spec = () => ({ kind, value: kind === "FIXED" ? Math.round(Number(value.replace(",", ".")) * 100) : Number(value), cyclesTotal: num(cycles) });
  const failure = error && <Banner tone="danger">{error}</Banner>;
  const common = { open: true, onOpenChange: close, title: "", summary: "", confirmLabel: "", cancelLabel: t("cancel") };

  const dialogs: Record<Kind, React.ReactNode> = {
    courtesy: (
      <ConfirmDialog {...common} title={t("courtesy.title")} summary={t("courtesy.summary")} confirmLabel={t("courtesy.confirm")} confirmDisabled={!days} onConfirm={() => go(() => run("/courtesy", "POST", { days: Number(days) }, "courtesy.done"))}>
        <Field label={t("courtesy.days")} hint={t("courtesy.hint")}>{(c) => <Input {...c} type="number" inputMode="numeric" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />}</Field>
        {failure}
      </ConfirmDialog>
    ),
    discount: discountDialog(false),
    swapDiscount: discountDialog(true),
    endDiscount: (
      <ConfirmDialog {...common} title={t("endDiscount.title")} summary={t("endDiscount.summary")} confirmLabel={t("endDiscount.confirm")} tone="danger" onConfirm={() => go(() => run(`/discount?discountId=${discount?.id}`, "DELETE", undefined, "endDiscount.done"))}>
        {failure}
      </ConfirmDialog>
    ),
    suspend: (
      <ConfirmDialog {...common} title={t("suspend.title")} summary={t("suspend.summary")} confirmLabel={t("suspend.confirm")} reason="required" reasonLabel={t("suspend.reason")} onConfirm={(reason) => go(() => run("/suspension", "POST", { reason }, "suspend.done"))}>
        {failure}
      </ConfirmDialog>
    ),
    reactivate: (
      <ConfirmDialog {...common} title={t("reactivate.title")} summary={t("reactivate.summary")} confirmLabel={t("reactivate.confirm")} onConfirm={() => go(() => run("/suspension", "DELETE", undefined, "reactivate.done"))}>
        {failure}
      </ConfirmDialog>
    ),
    cancelSubscription: (
      <ConfirmDialog {...common} title={t("cancelSubscription.title")} summary={t("cancelSubscription.summary")} confirmLabel={t("cancelSubscription.confirm")} tone="danger" reason="required" reasonLabel={t("cancelSubscription.reason")} onConfirm={(reason) => go(() => run("/cancellation", "POST", { reason }, "cancelSubscription.done"))}>
        {failure}
      </ConfirmDialog>
    ),
    refund: (
      <ConfirmDialog {...common} title={t("refund.title")} summary={t("refund.summary")} confirmLabel={t("refund.confirm")} tone="danger" reason="required" onConfirm={(reason) => go(() => run("/refund", "POST", { reason }, "refund.done"))}>
        {failure}
      </ConfirmDialog>
    ),
    resend: (
      <ConfirmDialog {...common} title={t("resend.title")} summary={t("resend.summary")} confirmLabel={t("resend.confirm")} onConfirm={() => go(() => run("/coordinator-invite/resend", "POST", undefined, "resend.done"))}>
        {failure}
      </ConfirmDialog>
    ),
    transfer: (
      <ConfirmDialog {...common} title={t("transfer.title")} summary={t("transfer.summary")} confirmLabel={t("transfer.confirm")} confirmDisabled={!target} reason="required" reasonLabel={t("transfer.proof")} onConfirm={(proof) => go(() => run("/coordination-transfer", "POST", { accountId: target, proof }, "transfer.done"))}>
        <Field label={t("transfer.person")}>
          {(c) => (
            <Select {...c} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">{t("transfer.choose")}</option>
              {admins.map((a) => (
                <option key={a.accountId} value={a.accountId}>{a.name}</option>
              ))}
            </Select>
          )}
        </Field>
        {failure}
      </ConfirmDialog>
    ),
  };

  function discountDialog(swap: boolean) {
    return (
      <ConfirmDialog
        {...common}
        title={t(swap ? "discount.swapTitle" : "discount.title")}
        summary={t(swap ? "discount.swapSummary" : "discount.summary")}
        confirmLabel={t(swap ? "discount.swapConfirm" : "discount.confirm")}
        confirmDisabled={!value}
        onConfirm={() => go(() => (swap ? run("/discount", "PUT", { discountId: discount?.id, ...spec() }, "discount.swapDone") : run("/discount", "POST", spec(), "discount.done")))}
      >
        <Field label={t("discount.kind")}>
          {(c) => (
            <Select {...c} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="PERCENT">{t("discount.percent")}</option>
              <option value="FIXED">{t("discount.fixed")}</option>
            </Select>
          )}
        </Field>
        <Field label={t(kind === "PERCENT" ? "discount.valuePercent" : "discount.valueFixed")}>{(c) => <Input {...c} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
        <Field label={t("discount.cycles")} hint={t("discount.cyclesHint")}>{(c) => <Input {...c} type="number" inputMode="numeric" min={1} value={cycles} onChange={(e) => setCycles(e.target.value)} />}</Field>
        {failure}
      </ConfirmDialog>
    );
  }

  return (
    <Section title={t("title")} heading="h2">
      <div className="flex flex-wrap gap-2">
        {shown.map((b) => (
          <Button key={b.kind} variant={b.danger ? "danger" : "secondary"} onClick={() => setOpen(b.kind)}>
            {t(`buttons.${b.kind}`)}
          </Button>
        ))}
      </div>
      {open && dialogs[open]}
    </Section>
  );
}
