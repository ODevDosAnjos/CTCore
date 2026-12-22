import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { SUGGESTION_AREAS, SUGGESTION_STATUSES } from "./suggestions";

// O simulado do painel segue o OpenAPI (RF-PNL-13): mesmas rotas, situações e áreas; 403 fora da equipe; a troca aparece na aba da gestão (memória compartilhada).
const doc = parse(readFileSync("../docs/openapi.yaml", "utf8"));
const send = (method: string, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const login = (email: string) => send("POST", "/auth/login", { email, password: "segredo123" });
const loginStaff = async () => {
  await login("plataforma@exemplo.com");
  await send("POST", "/auth/login/two-factor", { ticket: "bilhete", code: "123456" });
};

describe("MSW das sugestões do painel × OpenAPI (RF-PNL-13)", () => {
  it("as rotas, situações e áreas do simulado batem com o contrato", () => {
    expect(Object.keys(doc.paths["/platform/suggestions"])).toEqual(["get"]);
    expect(Object.keys(doc.paths["/platform/suggestions/{id}/status"])).toEqual(["put"]);
    expect(SUGGESTION_STATUSES).toEqual(doc.components.schemas.SuggestionStatus.enum);
    expect(SUGGESTION_AREAS).toEqual(doc.components.schemas.SuggestionArea.enum);
  });

  it("a equipe lista todas as organizações, filtra, valida (400 com campo) e a gestão e o professor levam 403", async () => {
    await loginStaff();
    const all = await (await send("GET", "/platform/suggestions")).json();
    expect(all.total).toBe(8);
    expect(all.items[0]).toEqual(expect.objectContaining({ organizationName: expect.any(String), organizationId: expect.any(String) }));
    expect(Object.keys(all.items[0]).sort()).toEqual(Object.keys(doc.components.schemas.PlatformSuggestion.properties).sort());
    expect((await (await send("GET", "/platform/suggestions?status=PLANNED")).json()).total).toBe(2);
    expect((await (await send("GET", "/platform/suggestions?status=PLANNED&area=reports")).json()).total).toBe(1);
    for (const bad of ["status=OPEN", "area=x", "size=7"]) expect((await send("GET", `/platform/suggestions?${bad}`)).status).toBe(400);
    await login("ana@exemplo.com");
    expect((await send("GET", "/platform/suggestions")).status).toBe(403);
    expect((await send("PUT", "/platform/suggestions/x/status", { status: "DONE" })).status).toBe(403);
  });

  it("troca a situação (204), recusa valor inválido (400) e id inexistente (404); a conta que sugeriu vê a nova situação", async () => {
    await loginStaff();
    const first = (await (await send("GET", "/platform/suggestions?status=RECEIVED&area=finance")).json()).items.find((s: { organizationName: string }) => s.organizationName === "Academia Alfa");
    expect((await send("PUT", `/platform/suggestions/${first.id}/status`, { status: "DONE" })).status).toBe(204);
    expect((await send("PUT", `/platform/suggestions/${first.id}/status`, { status: "OPEN" })).status).toBe(400);
    expect((await send("PUT", `/platform/suggestions/${first.id}/status`, {})).status).toBe(400);
    expect((await send("PUT", "/platform/suggestions/00000000-0000-0000-0000-000000000999/status", { status: "DONE" })).status).toBe(404);
    await login("ana@exemplo.com");
    const mine = (await (await send("GET", "/suggestions")).json()).items.find((s: { id: string }) => s.id === first.id);
    expect(mine.status).toBe("DONE");
  });
});
