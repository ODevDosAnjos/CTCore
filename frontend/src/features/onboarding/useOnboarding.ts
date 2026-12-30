import { api } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useApiQuery } from "@/lib/useApiQuery";

export const ONBOARDING_PATH = "/organization/onboarding";
export const ASSISTANT_PATH = "/assistente";

// Espelha Onboarding do OpenAPI (RF-CAD-04).
export interface OnboardingView {
  available: boolean;
  open: boolean;
  currentStep: number;
  skipped: number[];
  concluded: boolean;
}
export type OnboardingAction = "SAVE" | "SKIP" | "DEFER" | "CONCLUDE";

export function useOnboarding() {
  const q = useApiQuery<OnboardingView>(ONBOARDING_PATH);
  return {
    ...q,
    send: async (step: number, action: OnboardingAction) => {
      const view = await api<OnboardingView>(ONBOARDING_PATH, { method: "PUT", body: { step, action } });
      q.setData(() => view);
      // O Início guarda a consulta sob a unidade da academia: a cópia antiga o mandaria de volta para cá.
      queryClient.removeQueries({ type: "inactive", predicate: (query) => query.queryKey.at(-1) === ONBOARDING_PATH });
    },
  };
}
