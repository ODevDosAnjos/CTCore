import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { PasswordFields } from "@/features/auth/PasswordFields";
import { isStrongPassword } from "@/features/auth/PasswordRules";
import { ApiError, api } from "@/lib/api";
import { ActionError } from "@/components/errors/ActionError";

// RF-ACE-04 / RN-ACE-20: a troca encerra as outras sessões; a tela avisa a lista para reler.
export function ChangePasswordForm({ onChanged, onClose }: { onChanged: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [newError, setNewError] = useState<string | null>(null);
  const [formError, setFormError] = useState<ReactNode>(null);
  const [sending, setSending] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLInputElement>(null);
  const valid =
    current !== "" && isStrongPassword(password) && password === confirm;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending || !valid) return;
    setCurrentError(null);
    setNewError(null);
    setFormError(null);
    setSending(true);
    try {
      await api<void>("/auth/password", {
        method: "POST",
        body: { currentPassword: current, newPassword: password },
      });
      setCurrent("");
      setPassword("");
      setConfirm("");
      toast.success(t("account.password.changed"));
      onChanged();
      onClose();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const code = err instanceof ApiError ? err.code : "";
      if (code === "PASSWORD_LEAKED" || code === "PASSWORD_WEAK") {
        setNewError(
          t(code === "PASSWORD_LEAKED" ? "password.leaked" : "password.weak"),
        );
        newRef.current?.focus();
      } else if (status === 400) {
        setCurrentError(t("account.password.currentWrong"));
        currentRef.current?.focus();
      } else if (status === 429) setFormError(t("twoFactor.errors.tooMany"));
      else setFormError(<ActionError plain error={err} />);
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("account.password.modalTitle")}
      size="sm"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("account.password.cancel")}
          </Button>
          <Button type="submit" writes={false} form="change-password-form" loading={sending} disabled={!valid} aria-label={t("account.password.submitLabel")}>
            {sending ? t("account.password.sending") : t("account.password.submit")}
          </Button>
        </>
      }
    >
      <form id="change-password-form" noValidate onSubmit={submit} className="space-y-4" aria-busy={sending}>
        <Field label={t("account.password.current")} error={currentError ?? undefined} alertError>
          {(c) => <Input {...c} ref={currentRef} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
        </Field>
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} error={newError} inputRef={newRef} idPrefix="acc" classic />
        {formError && <Banner tone="danger">{formError}</Banner>}
      </form>
    </Modal>
  );
}
