import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// RF-INI-02: GET /home/administrator do MSW na forma do contrato.
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const login = async (email: string, linkId?: string) => {
  await send("POST", "/auth/login", { email, password: "segredo123" });
  if (linkId) await send("PUT", "/auth/session/link", { linkId });
};
const home = (unitId?: string) => send("GET", `/home/administrator${unitId ? `?unitId=${unitId}` : ""}`);
const CENTRO = "00000000-0000-0000-0000-000000000021";
const NORTE = "00000000-0000-0000-0000-000000000022";
const STUDENT_LINK = "00000000-0000-0000-0000-000000000012";

describe("Início do Administrador x OpenAPI (RF-INI-02)", () => {
  it("o contrato declara a rota, o parâmetro e as respostas", () => {
    const op = openapi.paths["/home/administrator"].get;
    expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(op.parameters.map((p: { name: string }) => p.name)).toEqual(["unitId"]);
  });

  it("sem sessão 401", async () => {
    expect((await home()).status).toBe(401);
  });

  it("Administrador: números, unidade e aulas nos campos do contrato", async () => {
    await login("admin@exemplo.com");
    const response = await home();
    expect(response.status).toBe(200);
    const view = await response.json();
    expect(Object.keys(view).sort()).toEqual(required("AdministratorHome"));
    expect(view.units.map((u: { id: string }) => u.id)).toEqual([CENTRO]);
    for (const u of view.units) expect(Object.keys(u).sort()).toEqual(required("AdministratorHomeUnit"));
    for (const l of view.lessonsToday) expect(Object.keys(l).sort()).toEqual(required("AdministratorHomeLesson"));
  });

  it("com unitId, só a unidade; fora do alcance ou inexistente 404", async () => {
    await login("admin@exemplo.com");
    const view = await (await home(CENTRO)).json();
    expect(view.units.map((u: { id: string }) => u.id)).toEqual([CENTRO]);
    expect((await home(NORTE)).status).toBe(404);
    expect((await home("00000000-0000-0000-0000-000000000999")).status).toBe(404);
  });

  it("Coordenador, Professor e portal 403", async () => {
    for (const email of ["ana@exemplo.com", "prof@exemplo.com"]) {
      await login(email);
      expect((await home()).status).toBe(403);
    }
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await home()).status).toBe(403);
  });
});
