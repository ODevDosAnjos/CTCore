// RF-PNL-11: equipe da plataforma, em memória, com as regras do servidor (só o Dono). Dados fictícios.
import type { TeamMember } from "@/features/platform/usePlatformTeam";

type Out = { status: number; body?: unknown };

/** A conta `plataforma@exemplo.com` dos handlers é a primeira linha. */
const initial = (): TeamMember[] => [
  { accountId: "00000000-0000-0000-0000-0000000000a1", name: "Vitor Lima", email: "plataforma@exemplo.com", role: "OWNER", twoFactor: true, lastAccessAt: "2026-10-16T12:30:00Z" },
  { accountId: "00000000-0000-0000-0000-0000000000a2", name: "Carla Nunes", email: "carla@exemplo.com", role: "SUPPORT", twoFactor: false, lastAccessAt: null },
];

let team = initial();
let serial = 0;

export const resetPlatformTeam = () => {
  team = initial();
  serial = 0;
};

const fail = (status: number, code: string, field?: string): Out => ({ status, body: { code, message: code, changed: false, fields: field ? [{ field, message: code }] : [], traceId: "t" } });

export function platformTeam(role: string | undefined, method: string, id: string | null, body: Record<string, unknown>): Out {
  if (role !== "OWNER") return fail(403, "FORBIDDEN");
  if (method === "GET") return { status: 200, body: [...team].sort((a, b) => a.name.localeCompare(b.name)) };
  if (id) {
    if (id === initial()[0].accountId) return fail(409, "CONFLICT");
    if (!team.some((m) => m.accountId === id)) return fail(404, "NOT_FOUND");
    team = team.filter((m) => m.accountId !== id);
    return { status: 204 };
  }
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  if (!name || name.length > 120) return fail(400, "VALIDATION_ERROR", "name");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(400, "VALIDATION_ERROR", "email");
  if (body.role !== "OWNER" && body.role !== "SUPPORT") return fail(400, "VALIDATION_ERROR", "role");
  // Conta com vínculo com academia (RN-PNL-10).
  if (email.toLowerCase() === "ana@exemplo.com") return fail(400, "VALIDATION_ERROR", "email");
  if (team.some((m) => m.email.toLowerCase() === email.toLowerCase())) return fail(409, "CONFLICT");
  const accountId = `00000000-0000-0000-0000-a0${String(++serial).padStart(10, "0")}`;
  team = [...team, { accountId, name, email, role: body.role, twoFactor: false, lastAccessAt: null }];
  return { status: 201, body: { id: accountId } };
}
