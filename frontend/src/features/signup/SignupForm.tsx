import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input, Select } from "@/components/ui/field";
import { useFormErrors } from "@/components/fields/useFormErrors";
import { STATES } from "@/components/fields/states";
import { formatCpfCnpj, formatPhone, isValidCpfOrCnpj, isValidPhone, onlyDigits, normalizePhone } from "@/components/fields/masks";
import { ApiError } from "@/lib/api";
import { PasswordInput } from "@/features/auth/PasswordFields";
import { PasswordRules, isStrongPassword } from "@/features/auth/PasswordRules";
import { Turnstile } from "@/features/auth/Turnstile";
import { CouponField } from "./CouponField";
import { DuplicateDocumentDialog } from "./DuplicateDocumentDialog";
import { sendSignup, type SignupOptions } from "./useSignup";
import { ActionError } from "@/components/errors/ActionError";

const RANGES = ["UP_TO_20", "FROM_21_TO_50", "FROM_51_TO_100", "OVER_100"];

/** RF-CAD-01: "Seus dados". O estado fica aqui, por isso erro, limite e duplicidade nunca apagam o que foi digitado. */
export function SignupForm({ options, onDone }: { options: SignupOptions; onDone: (done: { signupId: string; academyName: string }) => void }) {
  const { t } = useTranslation();
  const [v, setV] = useState({ academyName: "", document: "", responsibleName: "", email: "", phone: "", password: "", studentsRange: "", city: "", uf: "", source: "", couponCode: "" });
  const [modalityIds, setModalityIds] = useState<string[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [server, setServer] = useState<Record<string, string>>({});
  const set = (key: keyof typeof v) => (value: string) => {
    setV((s) => ({ ...s, [key]: value }));
    setServer((s) => ({ ...s, [key]: "" }));
  };

  const required = t("signup.required");
  const form = useFormErrors(() => ({
    academyName: v.academyName.trim() ? undefined : required,
    document: isValidCpfOrCnpj(v.document) ? undefined : t("signup.documentInvalid"),
    responsibleName: v.responsibleName.trim() ? undefined : required,
    email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim()) ? undefined : t("signup.emailInvalid"),
    phone: isValidPhone(v.phone) && normalizePhone(v.phone).length === 11 ? undefined : t("signup.phoneInvalid"),
    password: isStrongPassword(v.password) ? undefined : t("password.weak"),
    modalities: modalityIds.length ? undefined : t("signup.modalitiesRequired"),
    city: v.city.trim() ? undefined : required,
    uf: v.uf ? undefined : required,
    source: v.source ? undefined : required,
  }));
  const err = (name: string) => server[name] || form.error(name);
  const modalitiesError = err("modalities");

  async function submit(confirmDuplicate = false) {
    if (sending) return;
    setNotice(null);
    setFailed(null);
    if (form.touchAll()) return;
    setSending(true);
    try {
      const done = await sendSignup({
        academyName: v.academyName.trim(),
        document: onlyDigits(v.document),
        responsibleName: v.responsibleName.trim(),
        email: v.email.trim(),
        phone: onlyDigits(normalizePhone(v.phone)),
        password: v.password,
        ...(v.studentsRange ? { studentsRange: v.studentsRange } : {}),
        modalityIds,
        city: v.city.trim(),
        uf: v.uf,
        source: v.source,
        ...(v.couponCode.trim() ? { couponCode: v.couponCode.trim() } : {}),
        ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
        ...(token ? { challengeToken: token } : {}),
      });
      onDone({ ...done, academyName: v.academyName.trim() });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      if (code === "SIGNUP_DOCUMENT_EXISTS") setDuplicate(true);
      else if (e instanceof ApiError && e.status === 429) setNotice(t("signup.tooMany"));
      else if (code === "CHALLENGE_FAILED") {
        setNotice(t("signup.challenge"));
        setResetKey((k) => k + 1);
      } else if (code === "PASSWORD_LEAKED") setServer((s) => ({ ...s, password: t("password.leaked") }));
      else if (code === "PASSWORD_WEAK") setServer((s) => ({ ...s, password: t("password.weak") }));
      else if (code === "COUPON_INVALID" && e instanceof ApiError) {
        setServer((s) => ({ ...s, couponCode: t(`signup.couponReasons.${e.fields[0]?.message ?? "NOT_FOUND"}`) }));
      } else if (code === "VALIDATION_ERROR" && e instanceof ApiError && e.fields.length) {
        setServer((s) => ({ ...s, ...Object.fromEntries(e.fields.map((f) => [f.field === "modalityIds" ? "modalities" : f.field, t(f.field === "document" ? "signup.documentInvalid" : "signup.required")])) }));
      } else setFailed(e);
    } finally {
      setSending(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };

  return (
    <>
      <form noValidate onSubmit={onSubmit} className="space-y-4" aria-busy={sending}>
        {failed != null && <ActionError error={failed} action={{ label: t("states.retry"), onClick: () => void submit() }} />}
        {notice && <Banner tone="danger">{notice}</Banner>}
        <Field label={t("signup.academyName")} required error={err("academyName")}>
          {(c) => <Input {...c} autoComplete="organization" maxLength={120} value={v.academyName} onChange={(e) => set("academyName")(e.target.value)} onBlur={() => form.touch("academyName")} />}
        </Field>
        <Field label={t("signup.document")} required error={err("document")}>
          {(c) => <Input {...c} inputMode="numeric" value={v.document} onChange={(e) => set("document")(formatCpfCnpj(e.target.value))} onBlur={() => form.touch("document")} />}
        </Field>
        <Field label={t("signup.responsibleName")} required error={err("responsibleName")}>
          {(c) => <Input {...c} autoComplete="name" maxLength={120} value={v.responsibleName} onChange={(e) => set("responsibleName")(e.target.value)} onBlur={() => form.touch("responsibleName")} />}
        </Field>
        <Field label={t("signup.email")} required error={err("email")}>
          {(c) => <Input {...c} type="email" autoComplete="email" value={v.email} onChange={(e) => set("email")(e.target.value)} onBlur={() => form.touch("email")} />}
        </Field>
        <Field label={t("signup.phone")} required error={err("phone")}>
          {(c) => <Input {...c} type="tel" inputMode="tel" autoComplete="tel" value={v.phone} onChange={(e) => set("phone")(formatPhone(e.target.value))} onBlur={() => form.touch("phone")} />}
        </Field>
        <Field label={t("signup.password")} required error={err("password")}>
          {(c) => (
            <PasswordInput
              {...c}
              show={showPassword}
              onToggle={() => setShowPassword((s) => !s)}
              labels={{ show: t("password.show"), hide: t("password.hide") }}
              autoComplete="new-password"
              value={v.password}
              onChange={(e) => set("password")(e.target.value)}
              onBlur={() => form.touch("password")}
            />
          )}
        </Field>
        <PasswordRules password={v.password} leaked={server.password === t("password.leaked")} />
        <Field label={t("signup.studentsRange")}>
          {(c) => (
            <Select {...c} value={v.studentsRange} onChange={(e) => set("studentsRange")(e.target.value)}>
              <option value="">{t("signup.studentsRangeNone")}</option>
              {RANGES.map((r) => (
                <option key={r} value={r}>
                  {t(`signup.studentsRanges.${r}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <fieldset className="space-y-1" aria-describedby={modalitiesError ? "signup-modalidades-erro" : undefined}>
          <legend className="text-sm font-medium">
            {t("signup.modalities")}
            <span aria-hidden> *</span>
          </legend>
          <div className="grid grid-cols-2 gap-x-2">
            {options.modalities.map((m) => (
              <Checkbox
                key={m.id}
                label={m.name}
                checked={modalityIds.includes(m.id)}
                onChange={(e) => {
                  setModalityIds((ids) => (e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id)));
                  form.touch("modalities");
                }}
              />
            ))}
          </div>
          {modalitiesError && (
            <p id="signup-modalidades-erro" className="text-xs text-danger-foreground">
              {modalitiesError}
            </p>
          )}
        </fieldset>
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
          <Field label={t("signup.city")} required error={err("city")}>
            {(c) => <Input {...c} autoComplete="address-level2" maxLength={80} value={v.city} onChange={(e) => set("city")(e.target.value)} onBlur={() => form.touch("city")} />}
          </Field>
          <Field label={t("signup.uf")} required error={err("uf")}>
            {(c) => (
              <Select {...c} autoComplete="address-level1" value={v.uf} onChange={(e) => set("uf")(e.target.value)} onBlur={() => form.touch("uf")}>
                <option value="">{t("signup.ufChoose")}</option>
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label={t("signup.source")} required error={err("source")}>
          {(c) => (
            <Select {...c} value={v.source} onChange={(e) => set("source")(e.target.value)} onBlur={() => form.touch("source")}>
              <option value="">{t("signup.sourceChoose")}</option>
              {options.sources.map((s) => (
                <option key={s} value={s}>
                  {t(`signup.sources.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <CouponField value={v.couponCode} onChange={set("couponCode")} document={isValidCpfOrCnpj(v.document) ? onlyDigits(v.document) : ""} serverReason={server.couponCode || undefined} />
        <Turnstile onToken={setToken} resetKey={resetKey} />
        <Button type="submit" size="lg" className="w-full" loading={sending}>
          {sending ? t("signup.sending") : t("signup.submit")}
        </Button>
      </form>
      <DuplicateDocumentDialog open={duplicate} onOpenChange={setDuplicate} onConfirm={() => submit(true)} />
    </>
  );
}
