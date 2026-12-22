import { HttpResponse } from "msw";
import type { Route } from "./handlers";

// RF-AJU-06 (issue 797): sugestões da gestão em memória, no formato do OpenAPI. Coordenador e Administrador; o resto recebe 403 (a conta vem de `access`).
// Cada conta vê só as suas; a conta de teste (ana) já tem uma sugestão em cada situação, em dias passados.
export const SUGGESTION_AREAS = ["home", "operation", "people", "finance", "reports", "settings"];
export const SUGGESTION_DAILY_LIMIT = 10;
type Suggestion = { id: string; area: string; text: string; status: string; createdAt: string };
type Deps = { access: () => Response | null; accountId: () => string; ownerId: string };

const error = (status: number, code: string, fields: { field: string; message: string }[] = []) => HttpResponse.json({ code, message: "m", changed: false, fields, traceId: "mock" }, { status });
const bad = (field: string, message: string) => error(400, "VALIDATION_ERROR", [{ field, message }]);
const uuid = (n: number) => `00000000-0000-0000-0000-0000000f${String(n).padStart(4, "0")}`;
const brasiliaDay = (iso: string) => new Date(iso).toLocaleDateString("sv", { timeZone: "America/Sao_Paulo" });

const initial = (owner: string): (Suggestion & { accountId: string })[] =>
  [
    ["finance", "Relatório de inadimplência por unidade, com filtro por faixa de atraso.", "RECEIVED", "2026-10-27T15:00:00Z"],
    ["people", "Importar alunos de uma planilha ao trocar de sistema.", "IN_REVIEW", "2026-10-22T15:00:00Z"],
    ["operation", "Chamada pelo celular com leitura de código no tatame.", "PLANNED", "2026-10-15T15:00:00Z"],
    ["reports", "Exportar a frequência do mês em planilha.", "DONE", "2026-10-08T15:00:00Z"],
    ["settings", "Tema com as cores da academia no portal do aluno.", "WONT_DO", "2026-10-01T15:00:00Z"],
  ].map(([area, text, status, createdAt], i) => ({ id: uuid(i + 1), accountId: owner, area, text, status, createdAt }));

const view = ({ id, area, text, status, createdAt }: Suggestion): Suggestion => ({ id, area, text, status, createdAt });

let rows: (Suggestion & { accountId: string })[] = [];
let seq = 100;
let started = false;

export const resetSuggestions = () => {
  started = false;
};

export function suggestionRoutes({ access, accountId, ownerId }: Deps): Route[] {
  const mine = () => {
    if (!started) {
      rows = initial(ownerId);
      seq = 100;
      started = true;
    }
    return rows.filter((r) => r.accountId === accountId());
  };
  return [
    {
      method: "get",
      path: "/suggestions",
      resolver: ({ request }) => {
        const denied = access();
        if (denied) return denied;
        const q = new URL(request.url).searchParams;
        const page = Number(q.get("page") ?? 1);
        const size = Number(q.get("size") ?? 25);
        if (!Number.isInteger(page) || page < 1) return bad("page", "deve ser 1 ou maior");
        if (![25, 50, 100].includes(size)) return bad("size", "deve ser 25, 50 ou 100");
        const all = mine().sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
        return HttpResponse.json({
          items: all.slice((page - 1) * size, page * size).map(view),
          page,
          size,
          total: all.length,
        });
      },
    },
    {
      method: "post",
      path: "/suggestions",
      resolver: async ({ request }) => {
        const denied = access();
        if (denied) return denied;
        const body = (await request.json().catch(() => ({}))) as { area?: unknown; text?: unknown };
        if (typeof body.area !== "string" || !SUGGESTION_AREAS.includes(body.area)) return bad("area", "escolha uma das áreas do menu");
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (text.length < 10 || text.length > 1000) return bad("text", "de 10 a 1000 caracteres");
        const now = new Date().toISOString();
        const own = mine();
        if (own.filter((r) => brasiliaDay(r.createdAt) === brasiliaDay(now)).length >= SUGGESTION_DAILY_LIMIT) return error(409, "SUGGESTION_LIMIT_REACHED");
        const created = { id: uuid(++seq), accountId: accountId(), area: body.area, text, status: "RECEIVED", createdAt: now };
        rows.push(created);
        return HttpResponse.json(view(created), { status: 201 });
      },
    },
  ];
}
