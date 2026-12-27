import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, Input } from "@/components/ui/field";
import { formatCurrency } from "@/lib/format";
import { checkCoupon, type CouponVerdict } from "./useSignup";

/** RN-CAD-08: confere o cupom depois de 500 ms sem digitar. Cupom inválido só mostra o motivo; nunca bloqueia o envio. */
export function CouponField({ value, onChange, document, serverReason }: { value: string; onChange: (v: string) => void; document: string; serverReason?: string }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<{ key: string; verdict: CouponVerdict | null } | null>(null);
  const code = value.trim();
  const key = `${code}|${document}`;

  useEffect(() => {
    if (!code) return;
    let alive = true;
    const id = setTimeout(() => {
      checkCoupon(code, document)
        .then((verdict) => alive && setResult({ key, verdict }))
        .catch(() => alive && setResult({ key, verdict: null })); // sem veredito (ex.: limite): o servidor confere de novo ao enviar
    }, 500);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [code, document, key]);

  const answered = result?.key === key;
  const verdict = answered ? result.verdict : null;
  const checking = code !== "" && !answered;

  let ok: string | undefined;
  let error = serverReason;
  if (verdict?.valid) {
    const amount = verdict.kind === "FIXED" ? formatCurrency(verdict.value ?? 0) : String(verdict.value);
    ok = [t(verdict.kind === "FIXED" ? "signup.couponValidFixed" : "signup.couponValidPercent", { value: amount }), verdict.cyclesTotal ? t("signup.couponCycles", { count: verdict.cyclesTotal }) : ""].join(" ").trim();
  } else if (verdict?.reason) error = t(`signup.couponReasons.${verdict.reason}`);

  return (
    <Field label={t("signup.coupon")} hint={checking ? t("signup.couponChecking") : (ok ?? (error ? undefined : t("signup.couponHint")))} error={error}>
      {(c) => <Input {...c} autoComplete="off" autoCapitalize="characters" value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}
