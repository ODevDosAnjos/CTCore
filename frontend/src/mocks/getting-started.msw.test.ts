import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// RF-CAD-05: GET /home/getting-started do MSW na forma do contrato.
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const login = (email: string) => send("POST", "/auth/login", { email, password: "segredo123" });
const steps = () => send("GET", "/home/getting-started");

describe("Primeiros passos x OpenAPI (RF-CAD-05)", () => {
  it("o contrato declara a rota e as respostas", () => {
    expect(Object.keys(openapi.paths["/home/getting-started"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
  });

  it("sem sessão 401", async () => {
    expect((await steps()).status).toBe(401);
  });

  it("Administrador recebe os seis passos dele, nos campos e ids do contrato", async () => {
    await login("admin@exemplo.com");
    const view = await (await steps()).json();
    expect(view.steps.map((s: { id: string }) => s.id)).toEqual(["UNIT_DATA", "PLANS", "TEACHERS", "CLASSES", "STUDENTS", "PIX_KEY"]);
    for (const s of view.steps) {
      expect(Object.keys(s).sort()).toEqual(["done", "id", "unitId"]);
      expect(openapi.components.schemas.GettingStartedStepId.enum).toContain(s.id);
    }
  });
});
