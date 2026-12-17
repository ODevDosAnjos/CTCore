import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, LoadingState } from "@/components/states";
import { ConfirmEmailStep } from "./ConfirmEmailStep";
import { SignupForm } from "./SignupForm";
import { useSignupOptions } from "./useSignup";

/** RF-CAD-01 e RF-CAD-02: página pública do cadastro da organização (etapas "Seus dados" e "E-mail"). Sem sessão e sem a moldura da gestão. */
export function SignupPage() {
  const { t } = useTranslation();
  const { status, options, reload } = useSignupOptions();
  const [done, setDone] = useState<{ signupId: string; academyName: string } | null>(null);

  if (done) return <ConfirmEmailStep signupId={done.signupId} />;
  return (
    <AuthShell title={t("signup.title")} subtitle={t("signup.subtitle")}>
      {status === "loading" && <LoadingState />}
      {status === "error" && <ErrorState title={t("signup.loadError")} onRetry={reload} />}
      {status === "ready" && options && <SignupForm options={options} onDone={setDone} />}
    </AuthShell>
  );
}
