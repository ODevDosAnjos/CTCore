import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { ActionError } from "@/components/errors/ActionError";
import { confirmSignupEmail, resendSignupEmail } from "./useSignup";

/** RF-CAD-02: abre o link do e-mail e confirma. A chamada acontece uma vez só (mesmo no StrictMode). Link vencido ou trocado reenvia o e-mail do mesmo cadastro. */
export function ConfirmEmailLinkPage() {
  const { t } = useTranslation();
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<"loading" | "ok" | "invalid" | "error">("loading");
  const [signupId, setSignupId] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const started = useRef(false);

  function run() {
    setState("loading");
    confirmSignupEmail(code)
      .then((r) => {
        setSignupId(r.signupId);
        setState("ok");
      })
      .catch((e) => {
        const invalid = e instanceof ApiError && e.code === "CONFIRMATION_INVALID";
        if (invalid) setSignupId(e.fields.find((f) => f.field === "signupId")?.message ?? "");
        setState(invalid ? "invalid" : "error");
      });
  }

  async function resend() {
    if (sending) return;
    setSending(true);
    setFailure(null);
    try {
      await resendSignupEmail(signupId);
    } catch (e) {
      // Ainda na espera do reenvio: a etapa "E-mail" mostra quanto falta.
      if (!(e instanceof ApiError && e.status === 429 && e.fields.some((f) => f.field === "retryAfterSeconds"))) {
        setFailure(e);
        setSending(false);
        return;
      }
    }
    void navigate(`/cadastro/email/${signupId}`);
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "ok") {
    return (
      <AuthShell title={t("signup.emailStep.confirmedTitle")} focusTitle>
        <div className="space-y-4">
          <Banner tone="ok">{t("signup.emailStep.linkOk")}</Banner>
          <Button onClick={() => navigate(`/cadastro/aceite/${signupId}`)}>{t("signup.emailStep.continue")}</Button>
        </div>
      </AuthShell>
    );
  }
  if (state === "invalid") {
    return (
      <AuthShell title={t("signup.emailStep.invalidTitle")} focusTitle>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t(signupId ? "signup.emailStep.invalidText" : "signup.emailStep.unknownText")}</p>
          {failure != null && <ActionError error={failure} />}
          {signupId ? (
            <Button loading={sending} onClick={() => void resend()}>
              {t("signup.emailStep.resend")}
            </Button>
          ) : (
            <Button onClick={() => navigate("/cadastro")}>{t("signup.payment.restart")}</Button>
          )}
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t("signup.emailStep.linkTitle")}>
      {state === "loading" ? <LoadingState /> : <ErrorState title={t("signup.emailStep.loadError")} onRetry={run} />}
    </AuthShell>
  );
}
