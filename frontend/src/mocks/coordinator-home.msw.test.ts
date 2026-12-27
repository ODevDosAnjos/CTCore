import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// RF-INI-01: GET /home/coordinator do MSW na forma do contrato.
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const login = async (email: string, linkId?: string) => {
  await send("POST", "/auth/login", { email, password: "segredo123" });
  if (linkId) await send("PUT", "/auth/session/link", { linkId });
};
const home = (unitId?: string) => send("GET", `/home/coordinator${unitId ? `?unitId=${unitId}` : ""}`);
const CENTRO = "00000000-0000-0000-0000-000000000021";
const NORTE = "00000000-0000-0000-0000-000000000022";
const STUDENT_LINK = "00000000-0000-0000-0000-000000000012";

describe("Início do Coordenador x OpenAPI (RF-INI-01)", () => {
  it("o contrato declara a rota, o parâmetro e as respostas", () => {
    const op = openapi.paths["/home/coordinator"].get;
    expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(op.parameters.map((p: { name: string }) => p.name)).toEqual(["unitId"]);
  });

  it("sem sessão 401", async () => {
    expect((await home()).status).toBe(401);
  });

  it("Coordenador: totais e unidades ativas nos campos do contrato", async () => {
    await login("ana@exemplo.com");
    const response = await home();
    expect(response.status).toBe(200);
    const view = await response.json();
    expect(Object.keys(view).sort()).toEqual(required("CoordinatorHome"));
    expect(view.units.map((u: { id: string }) => u.id)).toEqual([CENTRO]);
    for (const u of view.units) expect(Object.keys(u).sort()).toEqual(required("CoordinatorHomeUnit"));
    expect(view.activeStudents).toBe(view.units[0].activeStudents);
    // RF-LGP-03: pedidos de exclusão abertos, na forma do contrato.
    expect(view.deletionRequests).toHaveLength(1);
    expect(Object.keys(view.deletionRequests[0]).sort()).toEqual(required("CoordinatorHomeDeletionRequest"));
    expect(Object.keys(view.deletionRequests[0].students[0]).sort()).toEqual(["id", "name"]);
  });

  it("com unitId, só a unidade; unidade desativada ou inexistente 404", async () => {
    await login("ana@exemplo.com");
    const view = await (await home(CENTRO)).json();
    expect(view.units.map((u: { id: string }) => u.id)).toEqual([CENTRO]);
    expect((await home(NORTE)).status).toBe(404);
    expect((await home("00000000-0000-0000-0000-000000000999")).status).toBe(404);
  });

  it("issue 923: /charges/overdue aceita faixa=BLOCKING_SOON, só com quem bloqueia em até 5 dias", async () => {
    await login("ana@exemplo.com");
    const response = await send("GET", "/charges/overdue?faixa=BLOCKING_SOON");
    expect(response.status).toBe(200);
    for (const item of (await response.json()).items) expect(item.daysToBlock).toBeLessThanOrEqual(5);
    expect((await send("GET", "/charges/overdue?faixa=XX")).status).toBe(400);
  });

  it("Administrador, Professor e portal 403", async () => {
    for (const email of ["admin@exemplo.com", "prof@exemplo.com"]) {
      await login(email);
      expect((await home()).status).toBe(403);
    }
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await home()).status).toBe(403);
  });
});
