import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField, NumberField, PercentField } from "@/components/fields/fields";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field, Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { todayIso } from "@/lib/format";
import { WriteError } from "./platformWrite";
import { usePlatformCouponActions, type Coupon } from "./usePlatformCoupons";

const CODE = /^[A-Z0-9]{3,30}$/;
const MAX_USES = 999_999;

// RF-PNL-12: janelas "Novo cupom" e "Editar cupom". Cupom já usado por um cadastro: código, tipo, valor e ciclos travados (D2).
export function PlatformCouponDialog({ coupon, onClose, onSaved }: { coupon: Coupon | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = usePlatformCouponActions();
  const locked = coupon?.locked ?? false;
  const [code, setCode] = useState(coupon?.code ?? "");
  const [codeTouched, setCodeTouched] = useState(false);
  const [kind, setKind] = useState<Coupon["kind"]>(coupon?.kind ?? "PERCENT");
  const [value, setValue] = useState<number | null>(coupon?.value ?? null);
  const [cyclesTotal, setCyclesTotal] = useState<number | null>(coupon?.cyclesTotal ?? null);
  const [validUntil, setValidUntil] = useState(coupon?.validUntil ?? "");
  const [maxUses, setMaxUses] = useState<number | null>(coupon?.maxUses ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ReactNode>("");
  const [busy, setBusy] = useState(false);
  const e = (key: string) => t(`platform.coupons.errors.${key}`);

  // Validade vencida pode ficar como está (só não se escolhe outra data passada).
  const dateError = validUntil && validUntil < todayIso() && validUntil !== coupon?.validUntil ? e("validUntil") : undefined;
  const codeError = codeTouched && code !== "" && !CODE.test(code) ? e("codeFormat") : undefined;

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const found: Record<string, string> = {};
    if (!locked && !CODE.test(code)) found.code = e("codeFormat");
    if (value === null || value < 1 || (kind === "PERCENT" && value > 100)) found.value = e("value");
    if (cyclesTotal !== null && (cyclesTotal < 1 || cyclesTotal > 120)) found.cyclesTotal = e("cyclesTotal");
    if (maxUses !== null && maxUses < 1) found.maxUses = e("maxUses");
    if (dateError) found.validUntil = dateError;
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const body = { code, kind, value: value as number, cyclesTotal, validUntil: validUntil || null, maxUses };
    try {
      if (coupon) await actions.update(coupon.id, body);
      else await actions.create(body);
    } catch (err) {
      const w = err instanceof WriteError ? err : new WriteError(e("generic"));
      setErrors(w.fields);
      setFailure(Object.keys(w.fields).length > 0 ? "" : w.failure);
      setBusy(false);
      return;
    }
    toast.success(t(coupon ? "platform.coupons.updated" : "platform.coupons.created"));
    onSaved();
    onClose();
  }

  const valueProps = { label: t("platform.coupons.fields.value"), required: true, disabled: locked, initial: value, error: errors.value, onChange: setValue };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t(coupon ? "platform.coupons.editTitle" : "platform.coupons.newTitle")}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("platform.coupons.cancel")}
          </Button>
          <Button type="submit" form="platform-coupon-form" disabled={busy}>
            {t(coupon ? "platform.coupons.save" : "platform.coupons.submit")}
          </Button>
        </>
      }
    >
      <form id="platform-coupon-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {failure && <Banner tone="danger">{failure}</Banner>}
        {locked && <Banner tone="info">{t("platform.coupons.lockedNotice")}</Banner>}
        <Field label={t("platform.coupons.fields.code")} required hint={t("platform.coupons.codeHint")} error={errors.code ?? codeError}>
          {(c) => <Input {...c} value={code} maxLength={30} disabled={locked} autoComplete="off" onChange={(ev) => setCode(ev.target.value.toUpperCase())} onBlur={() => setCodeTouched(true)} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("platform.coupons.fields.kind")} required error={errors.kind}>
            {(c) => (
              <Select
                {...c}
                value={kind}
                disabled={locked}
                onChange={(ev) => {
                  setKind(ev.target.value as Coupon["kind"]);
                  setValue(null);
                }}
              >
                <option value="PERCENT">{t("platform.coupons.kinds.PERCENT")}</option>
                <option value="FIXED">{t("platform.coupons.kinds.FIXED")}</option>
              </Select>
            )}
          </Field>
          {kind === "PERCENT" ? <PercentField key="percent" {...valueProps} /> : <MoneyField key="fixed" {...valueProps} />}
          <NumberField label={t("platform.coupons.fields.cycles")} hint={t("platform.coupons.cyclesHint")} min={1} max={120} disabled={locked} initial={cyclesTotal} error={errors.cyclesTotal} onChange={setCyclesTotal} />
          <NumberField label={t("platform.coupons.fields.maxUses")} hint={t("platform.coupons.maxUsesHint")} min={1} max={MAX_USES} initial={maxUses} error={errors.maxUses} onChange={setMaxUses} />
        </div>
        <Field label={t("platform.coupons.fields.validUntil")} hint={t("platform.coupons.validUntilHint")} error={errors.validUntil ?? dateError}>
          {(c) => <DateField {...c} min={todayIso()} value={validUntil} onChange={(ev) => setValidUntil(ev.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
