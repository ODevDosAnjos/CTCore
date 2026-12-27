import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { resendSignupEmail, useSignupEmailStatus } from "./useSignup";
import { ActionError } from "@/components/errors/ActionError";

/** RF-CAD-02: etapa "E-mail" do cadastro, com endereço próprio: recarregar não perde o cadastro. Continua sozinha quando o link é aberto, mesmo em outro aparelho (consulta periódica). */
export function ConfirmEmailStep() {
  const { t } = useTranslation();
  const { signupId = "" } = useParams();
  const navigate = useNavigate();
  const { status, data, refresh, retry } = useSignupEmailStatus(signupId);
  const [wait, setWait] = useState(0);
  const [notice, setNotice] = useState<"sent" | "failed" | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const serverWait = data?.resendWaitSeconds;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a contagem local recomeça do valor que o servidor mandou
    if (serverWait !== undefined) setWait(serverWait);
  }, [serverWait]);
  const confirmed = data?.confirmed;
  useEffect(() => {
    // D12: confirmado o e-mail, o cadastro segue sozinho para a etapa "Aceite e pagamento"
    // (que também diz quando o cadastro venceu ou não existe).
    if (confirmed || status === "gone") navigate(`/cadastro/aceite/${signupId}`, { replace: true });
  }, [confirmed, status, navigate, signupId]);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function resend() {
    if (sending || wait > 0) return;
    setSending(true);
    setNotice(null);
    try {
      await resendSignupEmail(signupId);
      setNotice("sent");
      await refresh();
    } catch (e) {
      const seconds = e instanceof ApiError && e.status === 429 ? Number(e.fields.find((f) => f.field === "retryAfterSeconds")?.message) : NaN;
      if (Number.isFinite(seconds)) setWait(seconds);
      else {
        setFailure(e);
        setNotice("failed");
      }
    } finally {
      setSending(false);
    }
  }

  if (confirmed) {
    return (
      <AuthShell title={t("signup.emailStep.confirmedTitle")} focusTitle>
        <LoadingState />
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t("signup.emailStep.title")} focusTitle>
      {status === "loading" && <LoadingState />}
      {status === "error" && <ErrorState title={t("signup.emailStep.loadError")} onRetry={retry} />}
      {data && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("signup.emailStep.step", { current: 2, total: 3 })}</p>
          <p>{t("signup.emailStep.text", { email: data.emailMasked })}</p>
          {wait > 60 && <Banner tone="warn">{t("signup.emailStep.limit", { count: Math.ceil(wait / 60) })}</Banner>}
          {notice === "sent" && <Banner tone="ok">{t("signup.emailStep.sent")}</Banner>}
          {notice === "failed" && <ActionError error={failure} />}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={sending || wait > 0} onClick={() => void resend()}>
              {wait > 0 && wait <= 60 ? t("signup.emailStep.resendIn", { count: wait }) : t("signup.emailStep.resend")}
            </Button>
            <Button onClick={() => void refresh()}>{t("signup.emailStep.check")}</Button>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
