import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// RF-ORG-10: GET /organization/overview do MSW na forma do contrato.
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();
const declared = () => Object.keys(openapi.paths["/organization/overview"].get.responses);
const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
const overview = () => fetch("/api/v1/organization/overview");

describe("Visão geral x OpenAPI (RF-ORG-10)", () => {
  it("sem sessão responde o 401 do contrato", async () => {
    expect((await overview()).status).toBe(401);
    expect(declared()).toEqual(expect.arrayContaining(["200", "401", "403"]));
  });

  it("Coordenador: unidades ativas e a equipe, nos campos do contrato", async () => {
    await login("ana@exemplo.com");
    const response = await overview();
    expect(response.status).toBe(200);
    const view = await response.json();
    expect(Object.keys(view).sort()).toEqual(required("SettingsOverview"));
    expect(view.units.map((u: { name: string }) => u.name)).toEqual(["Unidade Centro"]);
    for (const u of view.units) expect(Object.keys(u).sort()).toEqual(required("SettingsOverviewUnit"));
    expect(view.units[0]).toMatchObject({ administratorCount: 1, dueDay: 10, remindersOn: 4, linksOn: 2, portalRequestsOn: 3, teacherPermissionsOn: 4 });
    expect(view.people.map((p: { role: string }) => p.role)).toEqual(["COORDINATOR", "ADMINISTRATOR"]);
    for (const p of view.people) expect(Object.keys(p).sort()).toEqual(required("SettingsOverviewPerson"));
  });

  it("CA5: o Administrador recebe só a unidade dele e people nulo; o Professor, 403", async () => {
    await login("admin@exemplo.com");
    const view = await (await overview()).json();
    expect(view.units.map((u: { id: string }) => u.id)).toEqual(["00000000-0000-0000-0000-000000000021"]);
    expect(view.people).toBeNull();
    await login("prof@exemplo.com");
    expect((await overview()).status).toBe(403);
  });
});
