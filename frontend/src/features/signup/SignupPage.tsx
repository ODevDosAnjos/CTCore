import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, LoadingState } from "@/components/states";
import { SignupForm } from "./SignupForm";
import { useSignupOptions } from "./useSignup";

/** RF-CAD-01: página pública do cadastro da organização (etapa "Seus dados"); enviado, segue para a etapa "E-mail". Sem sessão e sem a moldura da gestão. */
export function SignupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status, options, reload } = useSignupOptions();

  return (
    <AuthShell title={t("signup.title")} subtitle={t("signup.subtitle")}>
      {status === "loading" && <LoadingState />}
      {status === "error" && <ErrorState title={t("signup.loadError")} onRetry={reload} />}
      {status === "ready" && options && <SignupForm options={options} onDone={({ signupId }) => void navigate(`/cadastro/email/${signupId}`, { replace: true })} />}
    </AuthShell>
  );
}
