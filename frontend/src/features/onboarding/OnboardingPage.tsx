import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router";
import { ActionError } from "@/components/errors/ActionError";
import { BrandMark } from "@/components/layout/BrandMark";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { WindowSteps } from "@/components/ui/window-steps";
import { AgeRangesTab } from "@/features/age-ranges/AgeRangesTab";
import { AreaUnavailablePage } from "@/features/auth/AreaUnavailablePage";
import { useSession } from "@/features/auth/SessionProvider";
import { ModalitiesTab } from "@/features/modalities/ModalitiesTab";
import { OrganizationStep } from "./OrganizationStep";
import { PaymentStep } from "./PaymentStep";
import { PlansStep } from "./PlansStep";
import { ShortcutsStep } from "./ShortcutsStep";
import { useOnboarding, type OnboardingAction } from "./useOnboarding";

const STEPS = ["organization", "modalities", "ageRanges", "plans", "teachers", "students", "payment"] as const;
const FORM_ID = "onboarding-form";

// RF-CAD-04, RN-CAD-05 (canvas Assistente e AssistentePagamento): tela sem moldura, só do Coordenador.
export function OnboardingPage() {
  const { state } = useSession();
  const session = state.status === "ready" ? state.session : undefined;
  const link = session?.links.find((l) => l.id === session.activeLinkId);
  if (link?.role !== "COORDINATOR") return <AreaUnavailablePage bare />;
  return <Assistant organization={link.organizationName} />;
}

function Assistant({ organization }: { organization: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const onboarding = useOnboarding();
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [pixDraft, setPixDraft] = useState<string>(); // R14: voltar guarda a chave Pix ainda não gravada
  const view = onboarding.data;
  const step = view?.currentStep;
  useEffect(() => heading.current?.focus(), [step]);

  if (view && (!view.available || view.concluded)) return <Navigate to="/" replace />;

  async function send(target: number, action: OnboardingAction, leave = false) {
    setBusy(true);
    try {
      await onboarding.send(target, action);
      if (leave) await navigate("/");
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
  }

  let body: ReactNode;
  if (onboarding.status === "forbidden") body = <ForbiddenState />;
  else if (!view) body = onboarding.status === "loading" ? <LoadingState /> : <ErrorState onRetry={onboarding.reload} />;
  else {
    const current = view.currentStep;
    const last = current === STEPS.length;
    const advance = () => void (last ? send(current, "CONCLUDE", true) : send(current + 1, "SAVE"));
    const content = [
      <OrganizationStep formId={FORM_ID} onSaved={advance} />,
      <ModalitiesTab />,
      <>
        <AgeRangesTab />
        <p className="text-sm text-muted-foreground">{t("onboarding.ageRanges.note")}</p>
      </>,
      <PlansStep />,
      <ShortcutsStep kind="teachers" />,
      <ShortcutsStep kind="students" />,
      <PaymentStep formId={FORM_ID} draft={pixDraft} onDraft={setPixDraft} onSaved={advance} skipped={view.skipped.map((n) => t(`onboarding.steps.${STEPS[n - 1]}`))} />,
    ][current - 1];
    body = (
      <>
        <WindowSteps steps={STEPS.map((id) => t(`onboarding.steps.${id}`))} current={current} />
        <section className="flex flex-col gap-4" aria-labelledby="onboarding-step">
          <h2 id="onboarding-step" ref={heading} tabIndex={-1} className="font-heading text-2xl font-semibold uppercase outline-none">
            {t(`onboarding.steps.${STEPS[current - 1]}`)}
          </h2>
          {content}
        </section>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          {current > 1 ? (
            <Button variant="ghost" disabled={busy} onClick={() => void send(current - 1, "SAVE")}>
              {t("onboarding.back")}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-2">
            {!last && (
              <Button variant="secondary" disabled={busy} onClick={() => void send(current, "SKIP")}>
                {t("onboarding.skip")}
              </Button>
            )}
            <Button
              loading={busy}
              onClick={() => {
                // as etapas 1 e 7 gravam o próprio formulário antes de avançar
                const form = document.getElementById(FORM_ID) as HTMLFormElement | null;
                if (form) form.requestSubmit();
                else advance();
              }}
            >
              {t(last ? "onboarding.conclude" : "onboarding.next")}
            </Button>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <BrandMark />
        {view && (
          <Button variant="ghost" disabled={busy} onClick={() => void send(view.currentStep, "DEFER", true)}>
            {t("onboarding.later")}
          </Button>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6">
        <PageHeader title={t("onboarding.title", { name: organization })} />
        {body}
      </main>
    </div>
  );
}
