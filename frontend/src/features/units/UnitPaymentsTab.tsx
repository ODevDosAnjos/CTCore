import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useBlockOn } from "@/features/permissions/usePermissions";
import { LIMITS } from "@/lib/limits";
import { Card } from "@/components/Card";
import { MoneyField, NumberField } from "@/components/fields/fields";
import { formatCpfCnpj, onlyDigits } from "@/components/fields/masks";
import { Field, Select } from "@/components/ui/field";
import { SummaryBox } from "@/components/ui/summary-box";
import { Switch } from "@/components/ui/switch";
import { UnitPaymentAccountCard, type UnitAccount } from "./UnitPaymentAccountCard";
import { SwitchRow } from "./SwitchRow";
import { Err, Text } from "./Text";
import type { TabProps } from "./unitDraft";
import { ONLINE_KEYS, type OnlineKey } from "./useUnitSettings";

const PIX_TYPES = ["CPF", "CNPJ", "EMAIL", "PHONE", "RANDOM"] as const;
type PixType = (typeof PIX_TYPES)[number];

// D4: o tipo é só da interface; sai da chave salva e o servidor continua validando.
function pixTypeOf(key: string): PixType {
  if (key.includes("@")) return "EMAIL";
  if (key.startsWith("+")) return "PHONE";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) return "RANDOM";
  return onlyDigits(key).length === 14 ? "CNPJ" : "CPF";
}

// Aba Recebimento (RF-ORG-04): conta que recebe (RN-PAG-01a), meios online, chave Pix e a chave 17a,
// dia de vencimento da unidade (RN-COB-01) e taxa de matrícula.
export function UnitPaymentsTab({ d, set, problems, errors, account, coordinator }: TabProps & { account: UnitAccount; coordinator: boolean }) {
  const { t } = useTranslation();
  const blockOn = useBlockOn();
  const [type, setType] = useState<PixType>(() => pixTypeOf(d.pixKey));
  const setOnline = (k: OnlineKey) => (on: boolean) => set("onlineMethods")({ ...d.onlineMethods, [k]: on });
  // RN-PAG-01a: sem pagamento online não há meios nem chave 17a para ligar (RNF-57).
  const online = account.status !== "NOT_USED";
  const inputMode = type === "EMAIL" ? "email" : type === "PHONE" ? "tel" : type === "RANDOM" ? "text" : "numeric";

  return (
    <div className="flex flex-col gap-4">
      {/* O Dono cuida da conta no cartão acima (issue 1268); aqui os demais só veem a situação. */}
      {!coordinator && <UnitPaymentAccountCard account={account} />}

      {online && account.status !== "CONNECTED" && (
        <Card heading="h2" title={t("unitSettings.whileDisconnected")}>
          <SummaryBox items={(blockOn ? [1, 2, 3, 4] : [1, 2, 3]).map((n) => t(`unitSettings.disconnectedEffects.${n}`))} />
        </Card>
      )}

      {online && (
        <Card heading="h2" title={t("unitSettings.feesTitle")}>
          <p className="mb-3 text-sm text-muted-foreground">{t("unitSettings.onlineHelp")}</p>
          <div className="overflow-hidden rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-surface-soft text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2">{t("unitSettings.feeMethod")}</th>
                  <th scope="col" className="px-3 py-2">{t("unitSettings.onlineColumn")}</th>
                </tr>
              </thead>
              <tbody>
                {ONLINE_KEYS.map((k) => (
                  <tr key={k} className="border-t">
                    <th scope="row" className="px-3 py-2 text-left font-normal">{t(`unitSettings.fees.${k}`)}</th>
                    <td className="px-3 py-2">
                      <Switch label={t("unitSettings.onlineSwitch", { method: t(`unitSettings.fees.${k}`) })} checked={d.onlineMethods[k]} onCheckedChange={setOnline(k)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Err text={problems.onlineMethods ?? errors["settings.onlineMethods"]} />
        </Card>
      )}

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
        <p className="mt-2 text-xs text-muted-foreground">{t(online ? "unitSettings.pixKeyHelp" : "unitSettings.pixKeyHelpOffline")}</p>
        {online && (
          <div className="mt-3">
            <SwitchRow label={t("unitSettings.pixFallback")} description={t("unitSettings.pixFallbackHelp")} checked={d.pixKeyFallbackEnabled} onChange={set("pixKeyFallbackEnabled")} />
            <Err text={errors["settings.pixKeyFallbackEnabled"]} />
          </div>
        )}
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
