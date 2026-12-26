import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { CodeField } from "@/features/auth/CodeField";
import { useSession } from "@/features/auth/SessionProvider";
import { ApiError, api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { addDays } from "./useSubscription";
import { ActionError } from "@/components/errors/ActionError";

type Errors = { word?: string; password?: string; code?: string; form?: ReactNode };

// RF-ASS-03 (RN-ASS-10, RN-ACE-21): o cancelamento vale ao fim do ciclo pago; confirma com a palavra CANCELAR e a senha (mais o código, com as duas etapas).
// A senha vira o token de uso único em /auth/reauth e ele vai em X-Reauth-Token no cancelamento.
export function CancelSubscriptionDialog({ accessUntil, exportDays, onClose }: { accessUntil: string; exportDays: number; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { state } = useSession();
  const withCode = state.status === "ready" && state.session.twoFactor.enabled;
  const [word, setWord] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const word0 = t("subscription.cancel.word");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (word.trim().toUpperCase() !== word0) return setErrors({ word: t("subscription.cancel.wordInvalid") });
    if (!password || (withCode && !code)) return setErrors({ form: t("reauth.required") });
    setErrors({});
    setBusy(true);
    try {
      const { reauthToken } = await api<{ reauthToken: string }>("/auth/reauth", { method: "POST", body: { action: "CANCEL_SUBSCRIPTION", password, ...(withCode ? { code } : {}) } });
      await api("/subscription/cancel", { method: "POST", body: { confirmation: word0 }, headers: { "X-Reauth-Token": reauthToken } });
      toast.success(t("subscription.cancel.done", { date: formatDate(accessUntil) }));
      onClose();
    } catch (err) {
      const apiCode = err instanceof ApiError ? err.code : "";
      if (apiCode === "INVALID_CREDENTIALS") setErrors({ password: t("subscription.cancel.invalidPassword") });
      else if (apiCode === "INVALID_TWO_FACTOR_CODE") setErrors({ code: t("subscription.cancel.invalidCode") });
      else if (err instanceof ApiError && err.status === 429) setErrors({ form: t("subscription.cancel.tooMany") });
      else setErrors({ form: <ActionError plain error={err} /> });
      setBusy(false);
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && !busy && onClose()} title={t("subscription.cancel.title")} size="md" fullOnMobile tone="danger">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4" aria-busy={busy}>
        <p className="text-sm">{t("subscription.cancel.intro", { date: formatDate(accessUntil), days: exportDays, export: formatDate(addDays(accessUntil, exportDays)) })}</p>
        {errors.form && <Banner tone="danger">{errors.form}</Banner>}
        <Field label={t("subscription.cancel.typeLabel")} hint={`${t("subscription.cancel.confirmBefore")}${word0}${t("subscription.cancel.confirmAfter")}`} error={errors.word} alertError>
          {(c) => <Input {...c} autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} />}
        </Field>
        <Field label={t("subscription.cancel.password")} error={errors.password} alertError>
          {(c) => <Input {...c} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        {withCode && <CodeField id="cancel-code" kind="any" label={t("subscription.cancel.code")} value={code} onChange={setCode} error={errors.code} />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="dangerSolid" loading={busy}>
            {t("subscription.cancel.submit")}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("subscription.cancel.keep")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
