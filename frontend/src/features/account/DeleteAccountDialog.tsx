import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ForbiddenState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { CodeField } from "@/features/auth/CodeField";
import { useSession } from "@/features/auth/SessionProvider";
import { ApiError } from "@/lib/api";
import { deletionCase, requestAccountDeletion, type DeletionOrganization } from "./useAccountDeletion";
import { ActionError } from "@/components/errors/ActionError";

const WORD = "EXCLUIR";
type Errors = { confirmation?: string; password?: string; code?: string; form?: ReactNode };

// RF-LGP-02: janela do pedido. Confirmação por palavra, senha e, com duas etapas ligadas, o código (RN-ACE-10).
export function DeleteAccountDialog({ organizations, onClose }: { organizations: DeletionOrganization[]; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { state, refresh } = useSession();
  const twoFactor = state.status === "ready" && state.session.twoFactor.enabled;
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [phase, setPhase] = useState<"form" | "failed" | "forbidden">("form");

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (sending) return;
    const next: Errors = {};
    if (confirmation.trim() !== WORD) next.confirmation = t("account.deletion.errors.confirmation");
    if (!password) next.password = t("account.deletion.errors.password");
    if (twoFactor && !code) next.code = t("account.deletion.errors.invalidCode");
    setErrors(next);
    if (Object.keys(next).length) return;
    setPhase("form");
    setSending(true);
    try {
      await requestAccountDeletion({ confirmation: confirmation.trim(), password, ...(twoFactor ? { code } : {}) });
      toast.success(t("account.deletion.done"));
      onClose();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const apiCode = err instanceof ApiError ? err.code : "";
      if (apiCode === "INVALID_CREDENTIALS") setErrors({ password: t("account.deletion.errors.invalidPassword") });
      else if (apiCode === "INVALID_TWO_FACTOR_CODE") setErrors({ code: t("account.deletion.errors.invalidCode") });
      else if (status === 429) setErrors({ form: t("account.deletion.errors.tooMany") });
      else if (status === 409) {
        toast.error(t("account.deletion.errors.already"));
        onClose(); // a escrita não aconteceu: a tela relê o estado das academias
      } else if (status === 401) void refresh(); // sessão expirada: volta ao login
      else if (status === 403) setPhase("forbidden");
      else if (status === 400) setErrors({ confirmation: t("account.deletion.errors.confirmation") });
      else {
        setFailure(err);
        setPhase("failed");
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && !sending && onClose()}
      title={t("account.deletion.dialog.title")}
      size="md"
      footer={
        phase === "form" && (
          <>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("account.deletion.dialog.cancel")}
            </Button>
            <Button type="submit" form="delete-account" variant="dangerSolid" loading={sending}>
              {sending ? t("account.deletion.dialog.sending") : t("account.deletion.dialog.submit")}
            </Button>
          </>
        )
      }
    >
      {phase === "forbidden" ? (
        <ForbiddenState />
      ) : (
        <form id="delete-account" noValidate onSubmit={submit} className="space-y-4" aria-busy={sending}>
          <p className="text-sm">{t("account.deletion.dialog.intro")}</p>
          {phase === "failed" && <ActionError error={failure} action={{ label: t("states.retry"), onClick: () => void submit() }} />}
          {errors.form && <Banner tone="danger">{errors.form}</Banner>}
          <ul aria-label={t("account.deletion.dialog.list")} className="divide-y rounded-md border text-sm">
            {organizations.map((o) => (
              <li key={o.organizationId} className="space-y-1 p-3">
                <p className="break-words font-semibold">{o.name}</p>
                <p className="text-muted-foreground">{deletionCase(o, t)}</p>
              </li>
            ))}
          </ul>
          <section aria-label={t("account.deletion.dialog.summary")} className="space-y-1 text-sm">
            <p className="font-semibold">{t("account.deletion.dialog.summary")}</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>{t("account.deletion.dialog.paid")}</li>
              <li>{t("account.deletion.dialog.login")}</li>
              <li>{t("account.deletion.dialog.irreversible")}</li>
            </ul>
          </section>
          <p className="text-sm">{t("account.deletion.dialog.confirmHint")}</p>
          <Field label={t("account.deletion.dialog.confirmLabel")} error={errors.confirmation} alertError>
            {(c) => <Input {...c} autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />}
          </Field>
          <Field label={t("account.deletion.dialog.password")} error={errors.password} alertError>
            {(c) => <Input {...c} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          {twoFactor && <CodeField id="delete-code" kind="any" label={t("account.deletion.dialog.code")} value={code} onChange={setCode} error={errors.code} />}
        </form>
      )}
    </Modal>
  );
}
