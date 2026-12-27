import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ActionError } from "@/components/errors/ActionError";
import { Modal } from "@/components/Modal";
import { ReasonSelect } from "@/components/ReasonSelect";
import { ForbiddenState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { SummaryBox } from "@/components/ui/summary-box";
import { useToast } from "@/components/ui/toast";
import { ReauthDialog } from "@/features/auth/ReauthDialog";
import { useSession } from "@/features/auth/SessionProvider";
import { OTHER, REASON_TEXT_MIN, type ReasonValue } from "@/features/reasons/reasons";
import { ApiError } from "@/lib/api";
import { DOCUMENT_KINDS, lookupAccount, resetTwoFactor, type DocumentKind, type PlatformAccount } from "./usePlatformAccountRecovery";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const FORM = "platform-recovery-form";

// RF-PNL-14 (#1176): recuperar o acesso de uma conta. Acha pelo e-mail exato, registra a conferência da identidade e, depois da confirmação
// de senha e código (RN-ACE-21), desliga as duas etapas. A confirmação entra no lugar desta janela, nunca por cima.
export function PlatformAccountRecoveryDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { state } = useSession();
  const me = state.status === "ready" ? state.session.account.id : undefined;
  const [email, setEmail] = useState("");
  const [account, setAccount] = useState<PlatformAccount | null>(null);
  const [reason, setReason] = useState<ReasonValue>({ code: "", text: "" });
  const [kind, setKind] = useState<DocumentKind | "">("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [warning, setWarning] = useState("");
  const [failure, setFailure] = useState<unknown>(null);
  const [forbidden, setForbidden] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const e = (key: string) => t(`platform.recovery.errors.${key}`);

  function clear() {
    setErrors({});
    setWarning("");
    setFailure(null);
  }

  async function search(address: string) {
    clear();
    if (!EMAIL.test(address)) return setErrors({ email: e("email") });
    setBusy(true);
    try {
      setAccount(await lookupAccount(address));
    } catch (err) {
      setAccount(null);
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 404) setErrors({ email: e("notFound") });
      else if (status === 400) setErrors({ email: e("email") });
      else if (status === 403) setForbidden(true);
      else setFailure(err);
    } finally {
      setBusy(false);
    }
  }

  function another() {
    clear();
    setAccount(null);
    setEmail("");
    setReason({ code: "", text: "" });
    setKind("");
  }

  function proceed() {
    clear();
    const found: Record<string, string> = {};
    if (!reason.code) found.reason = t("reasons.required");
    else if (reason.code === OTHER && reason.text.trim().length < REASON_TEXT_MIN) found.reasonText = t("reasons.textError");
    if (!kind) found.documentKind = e("documentKind");
    setErrors(found);
    if (Object.keys(found).length === 0) setConfirming(true);
  }

  async function reset(token: string) {
    setConfirming(false);
    if (!account || !kind) return;
    setBusy(true);
    try {
      await resetTwoFactor(account.accountId, { reason: reason.code, ...(reason.code === OTHER ? { reasonText: reason.text.trim() } : {}), documentKind: kind }, token);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const code = err instanceof ApiError ? err.code : "";
      const field = err instanceof ApiError ? err.fields[0]?.field : undefined;
      if (code === "REAUTH_REQUIRED") setWarning(e("reauth"));
      else if (status === 403) setForbidden(true);
      else if (status === 404 || status === 409) await search(account.email);
      else if (field === "reasonText") setErrors({ reasonText: e("documentNumber") });
      else if (field === "reason") setErrors({ reason: t("reasons.required") });
      else if (field === "documentKind") setErrors({ documentKind: e("documentKind") });
      else setFailure(err);
      setBusy(false);
      return;
    }
    toast.success(t("platform.recovery.done", { name: account.name ?? account.email }));
    onClose();
  }

  if (confirming) return <ReauthDialog open action="RESET_TWO_FACTOR" onClose={() => setConfirming(false)} onConfirmed={(token) => void reset(token)} />;

  const blocked = !account ? "" : account.accountId === me ? "self" : account.status !== "ACTIVE" ? account.status : account.twoFactor ? "" : "noTwoFactor";
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (busy) return;
    if (account) proceed();
    else void search(email.trim());
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t("platform.recovery.title")}
      footer={
        forbidden ? undefined : (
          <>
            <Button type="button" variant="ghost" disabled={busy} onClick={account ? another : onClose}>
              {t(account ? "platform.recovery.another" : "common.cancel")}
            </Button>
            {!blocked && (
              <Button type="submit" form={FORM} loading={busy}>
                {t(account ? "platform.recovery.continue" : "platform.recovery.search")}
              </Button>
            )}
          </>
        )
      }
    >
      {forbidden ? (
        <ForbiddenState />
      ) : (
        <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-4" aria-busy={busy}>
          {failure != null && <ActionError error={failure} action={{ label: t("states.retry"), onClick: () => (account ? proceed() : void search(email.trim())) }} />}
          {warning && <Banner tone="warn">{warning}</Banner>}
          {!account && (
            <Field label={t("platform.recovery.email")} required hint={t("platform.recovery.emailHint")} error={errors.email} alertError>
              {(c) => <Input {...c} type="email" value={email} maxLength={254} autoComplete="off" onChange={(ev) => setEmail(ev.target.value)} />}
            </Field>
          )}
          {account && (
            <div className="flex flex-col gap-1 text-sm">
              <strong className="break-words text-base">{account.name ?? t("format.empty")}</strong>
              <span className="break-all text-muted-foreground">{account.email}</span>
              {account.staffRole && <span>{t("platform.recovery.staff", { role: t(`platform.roles.${account.staffRole}`) })}</span>}
              {account.links.length > 0 && (
                <ul aria-label={t("platform.recovery.links")} className="flex flex-col gap-1">
                  {account.links.map((l) => (
                    <li key={`${l.organization}-${l.role}`} className="break-words">
                      {t(l.status === "PENDING" ? "platform.recovery.linkPending" : "platform.recovery.link", { role: t(`chooseLink.roles.${l.role}`), organization: l.organization })}
                    </li>
                  ))}
                </ul>
              )}
              {account.links.length === 0 && !account.staffRole && <span>{t("platform.recovery.noLinks")}</span>}
            </div>
          )}
          {blocked && <Banner tone="info">{t(`platform.recovery.blocked.${blocked}`)}</Banner>}
          {account && !blocked && (
            <>
              <Banner tone="warn">{t("platform.recovery.check")}</Banner>
              <ReasonSelect context="RESET_TWO_FACTOR" label={t("platform.recovery.reason")} value={reason} onChange={setReason} error={errors.reason} textError={errors.reasonText} />
              <Field label={t("platform.recovery.documentKind")} required error={errors.documentKind}>
                {(c) => (
                  <Select {...c} value={kind} onChange={(ev) => setKind(ev.target.value as DocumentKind | "")}>
                    <option value="">{t("platform.recovery.chooseDocument")}</option>
                    {DOCUMENT_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {t(`platform.recovery.documents.${k}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <SummaryBox label={t("platform.recovery.summary")} items={[t("platform.recovery.effect.access"), t("platform.recovery.effect.mail"), t("platform.recovery.effect.audit")]} />
            </>
          )}
        </form>
      )}
    </Modal>
  );
}
