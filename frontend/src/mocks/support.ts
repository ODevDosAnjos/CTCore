import { HttpResponse } from "msw";
import type { Route } from "./handlers";

// RN-PNL-03 (issue 133): liberações do suporte em memória, no formato do OpenAPI, e a barreira do modo suporte como no servidor.
type Grant = { id: string; grantedAt: string; grantedByName: string; expiresAt: string; endedAt: string | null; changes: number };

const DAY = 24 * 60 * 60 * 1000;
const initial = (): Grant[] => [
  { id: "00000000-0000-0000-0000-0000000005e2", grantedAt: "2026-10-12T14:00:00Z", grantedByName: "Ana", expiresAt: "2026-10-13T14:00:00Z", endedAt: "2026-10-12T16:30:00Z", changes: 2 },
  { id: "00000000-0000-0000-0000-0000000005e1", grantedAt: "2026-09-03T12:00:00Z", grantedByName: "Ana", expiresAt: "2026-09-04T12:00:00Z", endedAt: null, changes: 0 },
];
let grants = initial();
export const resetSupport = () => {
  grants = initial();
};

const running = (g: Grant) => g.endedAt === null && Date.parse(g.expiresAt) > Date.now();
const view = (g: Grant) => ({ ...g, status: running(g) ? "ACTIVE" : g.endedAt ? "ENDED" : "EXPIRED" });
export const activeGrant = () => grants.find(running);

const error = (status: number, code: string) => HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "mock" }, { status });

// As mesmas listas do SupportModeFilter do servidor.
const OUTSIDE = /^\/(auth|public|platform|simulator)\/|^\/(permissions|client-errors|webhooks\/payments)$/;
const FORBIDDEN = /^\/(support-access|support-tickets|subscription|notifications)(\/|$)|^\/organization\/(platform-terms|coordination-transfer)$|^\/units\/[^/]+\/deactivation$|^\/students\/[^/]+\/anonymization$|^\/users\/coordinator-appointment$/;
const EXPORT = /^\/audit\/export$|^\/students\/[^/]+\/data-export$/;

/** A recusa do modo suporte para o pedido, ou nada; a escrita aceita conta na liberação. `path` sem o prefixo /api/v1. */
export function supportRefusal(method: string, path: string, reasonHeader: string | null) {
  if (OUTSIDE.test(path)) return null;
  if (method === "get") return EXPORT.test(path) ? error(403, "SUPPORT_ACTION_FORBIDDEN") : null;
  if (FORBIDDEN.test(path) || (method === "delete" && /^\/payment-accounts\/[^/]+\/connection$/.test(path))) return error(403, "SUPPORT_ACTION_FORBIDDEN");
  const grant = activeGrant();
  if (!grant) return error(403, "SUPPORT_ACCESS_REQUIRED");
  const reason = decodeURIComponent(reasonHeader ?? "").trim();
  if (reason.length < 3 || reason.length > 500) return error(422, "SUPPORT_REASON_REQUIRED");
  grant.changes++;
  return null;
}

/** `access`: 401 ou 403 de quem não é o Coordenador. */
export const supportRoutes = ({ access, name }: { access: () => Response | null; name: () => string }): Route[] => [
  { method: "get", path: "/support-access", resolver: () => access() ?? HttpResponse.json({ items: grants.map(view) }) },
  {
    method: "post",
    path: "/support-access",
    resolver: () => {
      const no = access();
      if (no) return no;
      if (activeGrant()) return error(409, "CONFLICT");
      const now = Date.now();
      const grant = { id: crypto.randomUUID(), grantedAt: new Date(now).toISOString(), grantedByName: name(), expiresAt: new Date(now + DAY).toISOString(), endedAt: null, changes: 0 };
      grants = [grant, ...grants];
      return HttpResponse.json(view(grant), { status: 201 });
    },
  },
  {
    method: "post",
    path: "/support-access/{id}/end",
    resolver: ({ params }) => {
      const no = access();
      if (no) return no;
      const grant = grants.find((g) => g.id === params.id);
      if (!grant) return error(404, "NOT_FOUND");
      if (!running(grant)) return error(409, "CONFLICT");
      grant.endedAt = new Date().toISOString();
      return HttpResponse.json(view(grant));
    },
  },
];
