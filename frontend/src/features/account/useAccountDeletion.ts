import { api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { useScopedQuery } from "@/lib/useApiQuery";

// Espelham AccountDeletionPreview, AccountDeletionInput e AccountDeletionResult do OpenAPI (RF-LGP-02).
export interface DeletionOrganization {
  organizationId: string;
  name: string;
  activeModalities: boolean;
  openDebtCents: number;
  request: { requestedAt: string; dueAt: string } | null;
}
export interface DeletionPreview {
  organizations: DeletionOrganization[];
}
export interface DeletionInput {
  confirmation: string;
  password: string;
  code?: string;
}
export interface DeletionResult {
  requests: { organizationId: string; name: string; requestedAt: string; dueAt: string }[];
}

const PATH = "/portal/account-deletion";

export const useAccountDeletion = () => useScopedQuery<DeletionPreview>(["account", PATH], () => api<DeletionPreview>(PATH));

export const requestAccountDeletion = (body: DeletionInput) => api<DeletionResult>(PATH, { method: "POST", body });

/** A frase de cada academia sai do que a API devolve (RF-LGP-02): pedido aberto, modalidades ativas, débito. */
export function deletionCase(o: DeletionOrganization, t: (key: string, opts?: Record<string, unknown>) => string): string {
  if (o.request) return t("account.deletion.case.requested", { date: formatDate(o.request.requestedAt), due: formatDate(o.request.dueAt) });
  const value = formatCurrency(o.openDebtCents);
  if (o.activeModalities && o.openDebtCents > 0) return t("account.deletion.case.both", { value });
  if (o.activeModalities) return t("account.deletion.case.active");
  if (o.openDebtCents > 0) return t("account.deletion.case.debt", { value });
  return t("account.deletion.case.none");
}
