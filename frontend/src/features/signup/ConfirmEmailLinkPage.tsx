import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { confirmSignupEmail } from "./useSignup";

/** RF-CAD-02: abre o link do e-mail e confirma. O código é de uso único: a chamada acontece uma vez só (mesmo no StrictMode). */
export function ConfirmEmailLinkPage() {
  const { t } = useTranslation();
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<"loading" | "ok" | "invalid" | "error">("loading");
  const [signupId, setSignupId] = useState("");
  const started = useRef(false);

  function run() {
    setState("loading");
    confirmSignupEmail(code)
      .then((r) => {
        setSignupId(r.signupId);
        setState("ok");
      })
      .catch((e) => setState(e instanceof ApiError && e.code === "CONFIRMATION_INVALID" ? "invalid" : "error"));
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
        <p className="text-sm text-muted-foreground">{t("signup.emailStep.invalidText")}</p>
        <div className="mt-4">
          <Button onClick={() => navigate("/cadastro")}>{t("signup.emailStep.resend")}</Button>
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
