import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { formatCpfCnpj, isValidCpfOrCnpj, onlyDigits } from "@/components/fields/masks";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import type { Billing } from "./useSubscription";
import { ActionError } from "@/components/errors/ActionError";

type Errors = Partial<Record<"holderName" | "holderDocument" | "billingEmail", string>>;

// RF-ASS-01 (issue 128): dados do titular da cobrança, a única porta para editá-los (sai de Organização › Geral). Tudo é opcional; vazio limpa.
// O servidor valida de novo (CPF/CNPJ, e-mail e tamanho) e o erro dele cai no campo.
export function BillingDataCard({ billing }: { billing: Billing }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [name, setName] = useState(billing.holderName ?? "");
  const [doc, setDoc] = useState(billing.holderDocument ? formatCpfCnpj(billing.holderDocument) : "");
  const [email, setEmail] = useState(billing.billingEmail ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found: Errors = {};
    if (name.trim().length > 160) found.holderName = t("subscription.payment.nameTooLong");
    if (doc.trim() && !isValidCpfOrCnpj(doc)) found.holderDocument = t("subscription.payment.holderInvalid");
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) found.billingEmail = t("subscription.payment.emailInvalid");
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await api("/subscription/billing", { method: "PUT", body: { holderName: name.trim() || null, holderDocument: onlyDigits(doc) || null, billingEmail: email.trim() || null } });
      toast.success(t("subscription.payment.saved"));
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : [];
      if (fields.length > 0) {
        setErrors(Object.fromEntries(fields.map((f) => [f.field, t(f.field === "holderDocument" ? "subscription.payment.holderInvalid" : f.field === "billingEmail" ? "subscription.payment.emailInvalid" : "subscription.payment.nameTooLong")])));
      } else toast.error(<ActionError plain error={err} />);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card heading="h2" title={t("subscription.payment.billingTitle")}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t("subscription.payment.holderName")} error={errors.holderName}>
          {(c) => <Input {...c} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t("subscription.payment.holderDocument")} error={errors.holderDocument}>
          {(c) => <Input {...c} inputMode="numeric" value={doc} onChange={(e) => setDoc(formatCpfCnpj(e.target.value))} />}
        </Field>
        <Field label={t("subscription.payment.billingEmail")} hint={t("subscription.payment.billingEmailHint")} error={errors.billingEmail}>
          {(c) => <Input {...c} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <div>
          <Button type="submit" loading={busy}>
            {t("subscription.payment.save")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
