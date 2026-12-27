import { HttpResponse } from "msw";
import type { Route } from "./handlers";

// RF-CAD-04: só a conta de organização recém-nascida ("novo@exemplo.com") tem assistente; as demais respondem `available=false`.
export const ONBOARDING_EMAIL = "novo@exemplo.com";

const initial = () => ({ currentStep: 1, skipped: [] as number[], deferred: false, concluded: false });
let state = initial();
export const resetOnboarding = () => void (state = initial());
/** Login novo: o "Continuar depois" valia só para a sessão anterior. */
export const newOnboardingSession = () => void (state.deferred = false);

type Deps = { access: () => Response | null; email: () => string };

const error = (status: number, code: string) => HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "mock" }, { status });

export function onboardingRoutes({ access, email }: Deps): Route[] {
  const view = () =>
    email() === ONBOARDING_EMAIL
      ? { available: true, open: !state.concluded && !state.deferred, currentStep: state.currentStep, skipped: [...state.skipped].sort(), concluded: state.concluded }
      : { available: false, open: false, currentStep: 1, skipped: [], concluded: false };
  return [
    { method: "get", path: "/organization/onboarding", resolver: () => access() ?? HttpResponse.json(view()) },
    {
      method: "put",
      path: "/organization/onboarding",
      resolver: async ({ request }) => {
        const denied = access();
        if (denied) return denied;
        const { step, action } = (await request.json()) as { step: number; action: string };
        if (!(step >= 1 && step <= 7) || (action === "SKIP" && step === 7) || !["SAVE", "SKIP", "DEFER", "CONCLUDE"].includes(action)) return error(400, "VALIDATION_ERROR");
        if (email() !== ONBOARDING_EMAIL) return error(404, "NOT_FOUND");
        if (action === "SAVE") {
          if (step > state.currentStep) state.skipped = state.skipped.filter((n) => n !== step - 1);
          state.currentStep = step;
        } else if (action === "SKIP") {
          state.skipped = [...state.skipped.filter((n) => n !== step), step];
          state.currentStep = step + 1;
        } else if (action === "DEFER") state.deferred = true;
        else state.concluded = true;
        return HttpResponse.json(view());
      },
    },
  ];
}
