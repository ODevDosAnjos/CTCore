import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";

/** Chama uma ação da equipe sobre a organização (RF-PNL-04). Sucesso: recarrega a ficha e avisa; falha: devolve o texto do erro e a janela segue aberta. */
export function usePlatformOrganizationActions(id: string, reload: () => void) {
  const { t } = useTranslation();
  const toast = useToast();
  const base = `/platform/organizations/${id}`;
  function message(e: unknown) {
    if (!(e instanceof ApiError)) return t("platform.organization.actions.errors.generic");
    const k = e.code === "LAST_UNIT_ADMINISTRATOR" ? e.code : { 400: "validation", 403: "forbidden", 404: "notFound", 409: "conflict", 422: "unprocessable", 429: "tooMany" }[e.status];
    return t(`platform.organization.actions.errors.${k ?? "generic"}`);
  }
  async function run(path: string, method: "POST" | "PUT" | "DELETE", body: unknown, done: string) {
    try {
      await api(`${base}${path}`, { method, body });
    } catch (e) {
      throw new Error(message(e), { cause: e });
    }
    reload();
    toast.success(t(`platform.organization.actions.${done}`));
  }
  return { run };
}
