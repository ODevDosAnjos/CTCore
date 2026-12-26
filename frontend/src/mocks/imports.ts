import { HttpResponse } from "msw";
import type { Route } from "./handlers";

// RF-IMP-01 (issue 152): modelos, lotes e desfazer, no formato do OpenAPI. Coordenador e Administrador (este só na unidade Centro).
type Batch = {
  id: string; unitId: string; type: string; createdAt: string; createdBy: string; totalRows: number; importedRows: number; errorRows: number;
  undoneAt: string | null; undoneBy: string | null; blockedReason: string | null;
};
type Deps = { access: () => Response | null; role: () => string | undefined; centro: string; actor: string };

const COLUMNS: Record<string, string> = {
  STUDENTS: "Nome;CPF;E-mail;Telefone;Nascimento", OLD_DEBTS: "CPF do aluno;Modalidade;Referência;Valor;Vencimento original",
  TEACHERS: "Nome;E-mail;Telefone;Modalidades;Nível;Grau", CLASSES: "Nome;Modalidade;Faixa etária;Dias e horários;Professor;Capacidade",
  PLANS: "Modalidade;Nome;Valor;Frequência", GRADUATIONS: "CPF do aluno;Modalidade;Nível;Grau;Data",
};

const error = (status: number, code: string) => HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "mock" }, { status });

// O que se desfez na sessão do simulado; o teste zera entre os casos.
const undone = new Map<string, string>();
export const resetImports = () => undone.clear();

export function importRoutes({ access, role, centro, actor }: Deps): Route[] {
  const batch = (n: number, type: string, createdAt: string, rows: number, errors: number, blockedReason: string | null): Batch => ({
    id: `00000000-0000-0000-0000-000000015${String(n).padStart(3, "0")}`, unitId: centro, type, createdAt, createdBy: actor, totalRows: rows, importedRows: rows - errors,
    errorRows: errors, undoneAt: null, undoneBy: null, blockedReason,
  });
  const seed = [batch(1, "STUDENTS", "2026-09-02T13:00:00Z", 42, 2, null), batch(2, "PLANS", "2026-08-20T17:30:00Z", 6, 0, "IN_USE")];
  const all = () => seed.map((b) => (undone.has(b.id) ? { ...b, undoneAt: undone.get(b.id)!, undoneBy: actor } : b));
  const guard = (unitId: string | null) => access() ?? (role() === "COORDINATOR" || unitId === centro ? null : error(403, "FORBIDDEN"));

  return [
    {
      method: "get",
      path: "/imports/templates/{type}",
      resolver: ({ request, params }) => {
        const url = new URL(request.url);
        const denied = guard(url.searchParams.get("unitId"));
        if (denied) return denied;
        const columns = COLUMNS[String(params.type)];
        if (!columns) return error(404, "NOT_FOUND");
        return new HttpResponse(`\uFEFF${columns}\r\n`, { headers: { "Content-Type": "text/csv;charset=UTF-8" } });
      },
    },
    {
      method: "get",
      path: "/imports/batches",
      resolver: ({ request }) => {
        const p = new URL(request.url).searchParams;
        const denied = guard(p.get("unitId"));
        if (denied) return denied;
        const found = all().filter((b) => b.unitId === p.get("unitId")).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const page = Number(p.get("page") ?? 1);
        const size = Number(p.get("size") ?? 25);
        const latest = [...new Set(found.filter((b) => !b.undoneAt).map((b) => b.type))].map((type) => {
          const { createdAt, importedRows } = found.find((b) => b.type === type && !b.undoneAt)!;
          return { type, createdAt, importedRows };
        });
        const items = found.slice((page - 1) * size, page * size).map((b) => ({ ...b, unitId: undefined, undoable: !b.undoneAt && !b.blockedReason }));
        return HttpResponse.json({ items, page, size, total: found.length, latest });
      },
    },
    {
      method: "post",
      path: "/imports/batches/{id}/undo",
      resolver: ({ params }) => {
        const found = all().find((b) => b.id === params.id);
        if (!found) return access() ?? error(404, "NOT_FOUND");
        const denied = guard(found.unitId);
        if (denied) return denied;
        if (found.undoneAt || found.blockedReason) return error(409, "CONFLICT");
        undone.set(found.id, new Date().toISOString());
        return new HttpResponse(null, { status: 204 });
      },
    },
  ];
}
