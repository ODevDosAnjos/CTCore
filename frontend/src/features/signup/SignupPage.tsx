import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { SignupForm } from "./SignupForm";
import { useSignupOptions } from "./useSignup";

/** RF-CAD-01: página pública do cadastro da organização (etapa "Seus dados"). Sem sessão e sem a moldura da gestão. */
export function SignupPage() {
  const { t } = useTranslation();
  const { status, options, reload } = useSignupOptions();
  const [done, setDone] = useState<{ signupId: string; academyName: string } | null>(null);

  if (done) {
    return (
      <AuthShell title={t("signup.done.title")} focusTitle>
        <Banner tone="ok">{t("signup.done.text", { name: done.academyName })}</Banner>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t("signup.title")} subtitle={t("signup.subtitle")}>
      {status === "loading" && <LoadingState />}
      {status === "error" && <ErrorState title={t("signup.loadError")} onRetry={reload} />}
      {status === "ready" && options && <SignupForm options={options} onDone={setDone} />}
    </AuthShell>
  );
}
