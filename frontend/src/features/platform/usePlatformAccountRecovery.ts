import { api } from "@/lib/api";

// Espelha PlatformAccountLookup e TwoFactorResetInput do OpenAPI (RF-PNL-14).
export interface PlatformAccount {
  accountId: string;
  name: string | null;
  email: string;
  status: "INVITED" | "ACTIVE" | "DEACTIVATED";
  twoFactor: boolean;
  staffRole: "OWNER" | "SUPPORT" | null;
  links: { organization: string; role: string; status: "ACTIVE" | "PENDING" }[];
}
export const DOCUMENT_KINDS = ["RG", "CNH", "PASSPORT"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** O e-mail vai no corpo, para não aparecer no endereço nem no histórico. */
export const lookupAccount = (email: string) => api<PlatformAccount>("/platform/accounts/lookup", { method: "POST", body: { email } });

export const resetTwoFactor = (id: string, body: { reason?: string; reasonText?: string; documentKind: DocumentKind }, reauthToken: string) =>
  api<void>(`/platform/accounts/${id}/two-factor/reset`, { method: "POST", body, headers: { "X-Reauth-Token": reauthToken } });
