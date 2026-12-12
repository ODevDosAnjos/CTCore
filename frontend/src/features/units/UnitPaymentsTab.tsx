import { useState } from "react";
import { Eye } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LIMITS } from "@/lib/limits";
import { Card } from "@/components/Card";
import { MoneyField, NumberField } from "@/components/fields/fields";
import { formatCpfCnpj, onlyDigits } from "@/components/fields/masks";
import { Field, Select } from "@/components/ui/field";
import { SummaryBox } from "@/components/ui/summary-box";
import { Switch } from "@/components/ui/switch";
import { formatCurrency } from "@/lib/format";
import { PaymentConnectionCard, type PaymentConnection } from "./PaymentConnectionCard";
import { SwitchRow } from "./SwitchRow";
import { Err, Text } from "./Text";
import type { TabProps } from "./unitDraft";
import { ONLINE_KEYS, type FeeKey, type OnlineKey } from "./useUnitSettings";

const EXAMPLE_CENTS = 18000; // mensalidade de exemplo do canvas (D3)
const COUNTER: FeeKey[] = ["cash", "manualPix", "terminalCard", "transfer"];
const PIX_TYPES = ["CPF", "CNPJ", "EMAIL", "PHONE", "RANDOM"] as const;
type PixType = (typeof PIX_TYPES)[number];

// D4: o tipo é só da interface; sai da chave salva e o servidor continua validando.
function pixTypeOf(key: string): PixType {
  if (key.includes("@")) return "EMAIL";
  if (key.startsWith("+")) return "PHONE";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) return "RANDOM";
  return onlyDigits(key).length === 14 ? "CNPJ" : "CPF";
}

// Aba Cobrança (R4, D2 a D4): situação da conexão do Mercado Pago, meios online com taxa e exemplo, outros meios, chave Pix e a chave 17a,
// dia de vencimento da unidade (RN-COB-01) e taxa de matrícula.
export function UnitPaymentsTab({ d, set, problems, errors, connection }: TabProps & { connection: PaymentConnection }) {
  const { t } = useTranslation();
  const [type, setType] = useState<PixType>(() => pixTypeOf(d.pixKey));
  const fee = (k: FeeKey) => d.fees[k] ?? 0;
  const setFee = (k: FeeKey) => (v: number | null) => set("fees")({ ...d.fees, [k]: v });
  const money = (k: FeeKey) => (
    <div className="[&_label]:sr-only">
      <MoneyField label={t(`unitSettings.fees.${k}`)} initial={d.fees[k]} max={LIMITS.paymentFeeCents} onChange={setFee(k)} />
      <Err text={errors[`settings.feesCents.${k}`]} />
    </div>
  );
  const total = (k: FeeKey) => formatCurrency(EXAMPLE_CENTS + fee(k));
  const setOnline = (k: OnlineKey) => (on: boolean) => set("onlineMethods")({ ...d.onlineMethods, [k]: on });
  const line = (label: string, k: FeeKey) => t("unitSettings.portalLine", { label: t(`unitSettings.${label}`), value: total(k) });
  // RN-PAG-05: o aluno vê só os meios ligados; cartão de crédito e débito aparecem juntos como "Cartão" quando têm o mesmo valor.
  const portal = [
    d.onlineMethods.pix && line("fees.pix", "pix"),
    (d.onlineMethods.creditCard || d.onlineMethods.debitCard) && line("portalCard", d.onlineMethods.creditCard ? "creditCard" : "debitCard"),
    d.onlineMethods.bankSlip && line("fees.bankSlip", "bankSlip"),
  ].filter((v): v is string => !!v);
  const inputMode = type === "EMAIL" ? "email" : type === "PHONE" ? "tel" : type === "RANDOM" ? "text" : "numeric";

  return (
    <div className="flex flex-col gap-4">
      <PaymentConnectionCard connection={connection} />

      {connection.status !== "CONNECTED" && (
        <Card heading="h2" title={t("unitSettings.whileDisconnected")}>
          <SummaryBox items={[1, 2, 3, 4].map((n) => t(`unitSettings.disconnectedEffects.${n}`))} />
        </Card>
      )}

      <Card heading="h2" title={t("unitSettings.feesTitle")}>
        <p className="mb-3 text-sm text-muted-foreground">{t("unitSettings.feesHelp")}</p>
        <div className="overflow-hidden rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-surface-soft text-left text-xs font-semibold text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2">{t("unitSettings.feeMethod")}</th>
                <th scope="col" className="px-3 py-2">{t("unitSettings.onlineColumn")}</th>
                <th scope="col" className="px-3 py-2">{t("unitSettings.feePassed")}</th>
                <th scope="col" className="px-3 py-2 text-right">{t("unitSettings.feeExample", { value: formatCurrency(EXAMPLE_CENTS) })}</th>
              </tr>
            </thead>
            <tbody>
              {ONLINE_KEYS.map((k) => (
                <tr key={k} className="border-t">
                  <th scope="row" className="px-3 py-2 text-left font-normal">{t(`unitSettings.fees.${k}`)}</th>
                  <td className="px-3 py-2">
                    <Switch label={t("unitSettings.onlineSwitch", { method: t(`unitSettings.fees.${k}`) })} checked={d.onlineMethods[k]} onCheckedChange={setOnline(k)} />
                  </td>
                  <td className="px-3 py-2">{money(k)}</td>
                  <td className="px-3 py-2 text-right font-semibold">{total(k)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Err text={problems.onlineMethods ?? errors["settings.onlineMethods"]} />
        <p className="mt-3 flex items-center gap-2 rounded-md bg-surface-soft px-4 py-3 text-sm">
          <Eye aria-hidden className="size-4 shrink-0" />
          <span>
            {t("unitSettings.portalSees")}{" "}
            {portal.length === 0 ? t("unitSettings.portalNone") : portal.map((p, i) => (
              <span key={p}>
                {i > 0 && " · "}
                <strong>{p}</strong>
              </span>
            ))}
          </span>
        </p>
      </Card>

      <Card heading="h2" title={t("unitSettings.otherMethods")}>
        <p className="mb-3 text-sm text-muted-foreground">{t("unitSettings.otherMethodsHelp")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {COUNTER.map((k) => (
            <div key={k}>
              <MoneyField label={t(`unitSettings.fees.${k}`)} initial={d.fees[k]} max={LIMITS.paymentFeeCents} onChange={setFee(k)} />
              <Err text={errors[`settings.feesCents.${k}`]} />
            </div>
          ))}
        </div>
      </Card>

      <Card heading="h2" title={t("unitSettings.pixTitle")}>
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <Field label={t("unitSettings.pixType")}>
            {(c) => (
              <Select {...c} value={type} onChange={(e) => setType(e.target.value as PixType)}>
                {PIX_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {t(`unitSettings.pixTypes.${p}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Text
            label={t("unitSettings.pixKey")}
            value={d.pixKey}
            onChange={(v) => set("pixKey")(type === "CPF" || type === "CNPJ" ? formatCpfCnpj(v) : v)}
            inputMode={inputMode}
            autoComplete="off"
            error={errors["settings.pixKey"]}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{t("unitSettings.pixKeyHelp")}</p>
        <div className="mt-3">
          <SwitchRow label={t("unitSettings.pixFallback")} description={t("unitSettings.pixFallbackHelp")} checked={d.pixKeyFallbackEnabled} onChange={set("pixKeyFallbackEnabled")} />
          <Err text={errors["settings.pixKeyFallbackEnabled"]} />
        </div>
      </Card>

      <Card heading="h2" title={t("unitSettings.sections.billing")}>
        <div className="flex flex-col gap-3">
          <div>
            <NumberField
              label={t("unitSettings.dueDayLabel")}
              min={5}
              max={28}
              className="w-24"
              value={d.dueDay}
              error={problems.dueDay ?? errors["settings.dueDay"]}
              onChange={set("dueDay")}
            />
            <p className="mt-1 text-xs text-muted-foreground">{t("unitSettings.dueDayHelp")}</p>
          </div>
          <SwitchRow label={t("unitSettings.enrollmentFee")} description={t("unitSettings.enrollmentFeeHelp")} checked={d.enrollmentFeeEnabled} onChange={set("enrollmentFeeEnabled")} />
          <div>
            <MoneyField label={t("unitSettings.enrollmentFeeValue")} initial={d.enrollmentFeeCents} max={LIMITS.enrollmentFeeCents} onChange={set("enrollmentFeeCents")} disabled={!d.enrollmentFeeEnabled} />
            <Err text={errors["settings.enrollmentFeeCents"]} />
          </div>
        </div>
      </Card>
    </div>
  );
}
