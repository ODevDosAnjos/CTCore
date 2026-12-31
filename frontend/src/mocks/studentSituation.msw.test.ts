import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

import { resetMockSession, setScenarios } from "./handlers";
import { ID } from "./cenarios/alunos";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const login = () => send("POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });

// RF-INA-02, RN-INA-06 (#1277): o mock do bloqueio, da reativação e das acumuladas segue o contrato.
describe("situação do aluno x OpenAPI", () => {
  const studentIds = [ID.bruno, ID.carla];
  beforeEach(async () => {
    setScenarios(true);
    resetMockSession();
    await login();
  });

  it("o contrato declara as rotas novas e a inativação saiu", () => {
    for (const [path, codes] of [
      ["/students/block", ["200", "400", "401", "403", "404"]],
      ["/students/{id}/block", ["200", "400", "401", "403", "404", "409"]],
      ["/students/reactivation", ["200", "400", "401", "403", "404"]],
      ["/students/accumulated-charges/preview", ["200", "400", "401", "403", "404"]],
      ["/students/accumulated-charges/cancel", ["200", "400", "401", "403", "404", "409"]],
    ] as const) expect(Object.keys(openapi.paths[path].post.responses)).toEqual(expect.arrayContaining([...codes]));
    expect(openapi.paths["/students/inactivation"]).toBeUndefined();
  });

  it("bloqueia e reativa vários, contando quem não muda", async () => {
    const ids = { studentIds, reason: "FINANCIAL" };
    expect(await (await send("POST", "/students/block", ids)).json()).toEqual({ changed: 2, unchanged: 0 });
    expect(await (await send("POST", "/students/block", ids)).json()).toEqual({ changed: 0, unchanged: 2 });
    expect((await send("POST", "/students/block", { ...ids, reason: "TRAVEL" })).status).toBe(400);
    expect(await (await send("POST", "/students/reactivation", { ...ids, reason: "AGREEMENT" })).json()).toEqual({ changed: 2, unchanged: 0 });
  });

  it("a prévia das acumuladas soma as vencidas, e o cancelamento exige o mesmo total", async () => {
    const preview = await (await send("POST", "/students/accumulated-charges/preview", { studentIds })).json();
    expect(Object.keys(preview).sort()).toEqual([...openapi.components.schemas.AccumulatedChargesPreview.required].sort());
    const body = { studentIds, reason: "AGREEMENT" };
    expect((await send("POST", "/students/accumulated-charges/cancel", { ...body, totalCents: preview.totalCents + 1 })).status).toBe(409);
    const done = await (await send("POST", "/students/accumulated-charges/cancel", { ...body, totalCents: preview.totalCents })).json();
    expect(done.canceled).toBe(preview.count);
    expect((await (await send("POST", "/students/accumulated-charges/preview", { studentIds })).json()).count).toBe(0);
  });
});
