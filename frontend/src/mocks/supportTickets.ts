import { HttpResponse } from "msw";
import type { Route } from "./handlers";

// RF-AJU-05 (issue 134): chamados ao suporte em memória, com as regras do servidor. Coordenador, Administrador e Professor; 10 por conta e organização por dia de Brasília.
export const SUPPORT_TICKET_LIMIT = 10;
export type MockSupportTicket = { id: string; createdAt: string; owner: string; screen: string; errorCode: string | null; message: string | null };

let rows: MockSupportTicket[] = [];
export const resetSupportTickets = () => {
  rows = [];
};
export const supportTickets = () => rows;

const error = (status: number, code: string, fields: { field: string; message: string }[] = []) => HttpResponse.json({ code, message: "m", changed: false, fields, traceId: "mock" }, { status });
const bad = (field: string, message: string) => error(400, "VALIDATION_ERROR", [{ field, message }]);
const brasiliaDay = (iso: string) => new Date(iso).toLocaleDateString("sv", { timeZone: "America/Sao_Paulo" });

/** `access`: 401 ou 403 de quem não é da equipe; `owner`: conta e organização da sessão. */
export const supportTicketRoutes = ({ access, owner }: { access: () => Response | null; owner: () => string }): Route[] => [
  {
    method: "post",
    path: "/support-tickets",
    resolver: async ({ request }) => {
      const denied = access();
      if (denied) return denied;
      const body = (await request.json().catch(() => ({}))) as { screen?: unknown; errorCode?: unknown; message?: unknown };
      if (typeof body.screen !== "string" || !/^\/[A-Za-z0-9/_-]{0,199}$/.test(body.screen)) return bad("screen", "caminho de tela inválido");
      if (body.errorCode != null && (typeof body.errorCode !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(body.errorCode))) return bad("errorCode", "código inválido");
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (message.length > 2000) return bad("message", "até 2000 caracteres");
      const createdAt = new Date().toISOString();
      if (rows.filter((r) => r.owner === owner() && brasiliaDay(r.createdAt) === brasiliaDay(createdAt)).length >= SUPPORT_TICKET_LIMIT) return error(409, "SUPPORT_TICKET_LIMIT_REACHED");
      const row = { id: crypto.randomUUID(), createdAt, owner: owner(), screen: body.screen, errorCode: (body.errorCode as string | undefined) ?? null, message: message || null };
      rows.push(row);
      return HttpResponse.json({ id: row.id, createdAt }, { status: 201 });
    },
  },
];
