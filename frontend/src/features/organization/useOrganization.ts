import type { LastChangeValue } from "@/components/LastChange";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

export type CrossUnitTraining = "plan" | "allowed" | "denied";
// RF-ORG-01 / RN-ORG-13: as cinco regras da organização (OrganizationRules do OpenAPI).
export interface OrganizationRules {
  deactivationDays: number;
  formerStudentRetentionMonths: number;
  trialRetentionMonths: number;
  crossUnitTraining: CrossUnitTraining;
  notifyGraduation: boolean;
}
export interface Coordinator {
  name: string | null;
  email: string;
  twoFactorEnabled: boolean;
}

// Espelha OrganizationView do OpenAPI (docs/openapi.yaml). `logoUrl` é a URL temporária assinada.
export interface OrganizationView {
  name: string;
  holderDocument: string | null;
  holderName: string | null;
  logoUrl: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  youtube: string | null;
  version: number;
  lastChange: LastChangeValue | null;
  rules: OrganizationRules;
  coordinator: Coordinator | null;
}
export interface OrganizationUpdate {
  name: string;
  holderDocument: string | null;
  holderName: string | null;
  website?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  youtube?: string | null;
  rules?: OrganizationRules;
}

// Organização de Configurações › Organização (RF-ORG-01). O servidor decide quem acessa (403) e quem altera.
export function useOrganization() {
  const q = useApiQuery<OrganizationView>("/organization");
  const status = q.status === "ready" ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" || q.status === "idle" ? "loading" : "error";

  // O servidor devolve a visão nova e ela entra no cache na hora.
  const apply = async (request: Promise<OrganizationView>) => {
    const view = await request;
    q.setData(() => view);
    return view;
  };
  return {
    status,
    view: q.data,
    retry: q.reload,
    // Erros sobem (ApiError) para a tela mostrar; a versão vai em If-Match (conflito 412).
    save: (body: OrganizationUpdate, version = q.data?.version) =>
      apply(api<OrganizationView>("/organization", { method: "PATCH", body, headers: { "If-Match": String(version) } })),
    fetchCurrent: () => api<OrganizationView>("/organization"),
    adopt: (view: OrganizationView) => q.setData(() => view),
    uploadLogo: (logo: Blob) => {
      const form = new FormData();
      form.append("file", logo, "logo.png");
      return apply(api<OrganizationView>("/organization/logo", { method: "PUT", body: form }));
    },
    removeLogo: () => apply(api<OrganizationView>("/organization/logo", { method: "DELETE" })),
  } as const;
}
