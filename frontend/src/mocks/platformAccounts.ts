// RF-PNL-14 (#1176): recuperar o acesso de uma conta, em memória, com as regras do servidor (só o Dono). Dados fictícios.
import type { PlatformAccount } from "@/features/platform/usePlatformAccountRecovery";
import { reasonCheck } from "./reasons";

type Out = { status: number; body?: unknown };

/** A conta `plataforma@exemplo.com` dos handlers. */
const ME = "00000000-0000-0000-0000-0000000000a1";
const coordinator: PlatformAccount["links"] = [{ organization: "Academia Alfa", role: "COORDINATOR", status: "ACTIVE" }];
const initial = (): PlatformAccount[] => [
  { accountId: "00000000-0000-0000-0000-0000000000b1", name: "Ana Lima", email: "duas@exemplo.com", status: "ACTIVE", twoFactor: true, staffRole: null, links: coordinator },
  { accountId: "00000000-0000-0000-0000-0000000000b2", name: "Ana", email: "ana@exemplo.com", status: "ACTIVE", twoFactor: false, staffRole: null, links: coordinator },
  { accountId: "00000000-0000-0000-0000-0000000000b3", name: "Bruno Reis", email: "desativada@exemplo.com", status: "DEACTIVATED", twoFactor: true, staffRole: null, links: [] },
  { accountId: ME, name: "Vitor Lima", email: "plataforma@exemplo.com", status: "ACTIVE", twoFactor: true, staffRole: "OWNER", links: [] },
];

let accounts = initial();

export const resetPlatformAccounts = () => {
  accounts = initial();
};

const fail = (status: number, code: string, field?: string): Out => ({ status, body: { code, message: code, changed: false, fields: field ? [{ field, message: code }] : [], traceId: "t" } });

/** Sem `id`, a busca; com ele, o desligamento. */
export function platformAccounts(role: string | undefined, id: string | null, body: Record<string, unknown>, token: string | null): Out {
  if (role !== "OWNER") return fail(403, "FORBIDDEN");
  if (!id) {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(400, "VALIDATION_ERROR", "email");
    const found = accounts.find((a) => a.email === email);
    return found ? { status: 200, body: found } : fail(404, "NOT_FOUND");
  }
  const wrong = reasonCheck("RESET_TWO_FACTOR", body.reason, body.reasonText);
  if (wrong) return fail(400, "VALIDATION_ERROR", wrong.field);
  if (body.reason === "OTHER" && /\d(?:[ ./-]?\d){8,}/.test(String(body.reasonText))) return fail(400, "VALIDATION_ERROR", "reasonText");
  if (!["RG", "CNH", "PASSPORT"].includes(String(body.documentKind))) return fail(400, "VALIDATION_ERROR", "documentKind");
  const target = accounts.find((a) => a.accountId === id);
  if (!target) return fail(404, "NOT_FOUND");
  if (id === ME || target.status !== "ACTIVE" || !target.twoFactor) return fail(409, "CONFLICT");
  if (token !== "token-de-confirmacao") return fail(403, "REAUTH_REQUIRED");
  accounts = accounts.map((a) => (a.accountId === id ? { ...a, twoFactor: false } : a));
  return { status: 204 };
}
