import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LastChange } from "@/components/LastChange";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { useOrganization, type OrganizationView } from "./useOrganization";

export type Api = ReturnType<typeof useOrganization>;

// Estados, "Última alteração" e aviso de leitura que a Geral e as Regras repetem (RF-ORG-01, RF-ORG-08).
export function OrganizationPane({ canEdit, children }: { canEdit: boolean; children: (view: OrganizationView, api: Api) => ReactNode }) {
  const { t } = useTranslation();
  const api = useOrganization();
  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (!api.view) return <ErrorState onRetry={api.retry} />;
  return (
    <div className="flex flex-col gap-4">
      {!canEdit && <Banner tone="info">{t("organization.readOnly")}</Banner>}
      {children(api.view, api)}
      {/* R5: o texto de estado vem depois do conteúdo. */}
      <LastChange value={api.view.lastChange} />
    </div>
  );
}
