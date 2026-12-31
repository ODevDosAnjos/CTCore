import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const login = async (email: string, linkId?: string) => {
  await send("POST", "/auth/login", { email, password: "segredo123" });
  if (linkId) await send("PUT", "/auth/session/link", { linkId });
};
const ADMIN_LINK = "00000000-0000-0000-0000-000000000011";
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();

// RF-ORG-11 (#1274): o mock das funções no formato do contrato, e o que a função desligada recusa.
describe("funções x OpenAPI", () => {
  it("o contrato declara as rotas e o código novo", () => {
    for (const [path, method, codes] of [
      ["/organization/functions", "get", ["200", "401", "403"]],
      ["/organization/functions/{key}/pending", "get", ["200", "401", "403", "404"]],
      ["/organization/functions/{key}", "put", ["200", "400", "401", "403", "404"]],
      ["/organization/functions/overdue-block/preview", "get", ["200", "400", "401", "403"]],
      ["/organization/functions/overdue-block/days", "put", ["200", "400", "401", "403"]],
    ] as const) expect(Object.keys(openapi.paths[path][method].responses)).toEqual(expect.arrayContaining([...codes]));
    expect(openapi.components.schemas.Error.properties.code.enum).toContain("FUNCTION_DISABLED");
  });

  it("o Dono desliga, contas a pagar passa a recusar e /permissions acompanha; ligando, volta", async () => {
    await login("ana@exemplo.com");
    const list = await (await send("GET", "/organization/functions")).json();
    expect(Object.keys(list).sort()).toEqual(required("AcademyFunctionList"));
    expect(list.functions).toEqual([{ key: "pause", enabled: true }, { key: "overdue-block", enabled: true, days: 30 }, { key: "payables", enabled: true }]);
    expect(openapi.components.schemas.AcademyFunctionKey.enum).toEqual(list.functions.map((f: { key: string }) => f.key));
    expect((await send("GET", "/payables")).status).toBe(200);
    const pending = await (await send("GET", "/organization/functions/payables/pending")).json();
    expect(pending.groups.map((g: { kind: string }) => g.kind)).toContain("OPEN_PAYABLES");

    expect((await send("PUT", "/organization/functions/payables", { enabled: false })).status).toBe(200);
    const refused = await send("GET", "/payables");
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe("FUNCTION_DISABLED");
    expect((await (await send("GET", "/permissions")).json()).functions).toEqual({ pause: true, "overdue-block": true, payables: false });

    expect((await send("PUT", "/organization/functions/payables", { enabled: true })).status).toBe(200);
    expect((await send("GET", "/payables")).status).toBe(200);
    expect((await send("PUT", "/organization/functions/payables", {})).status).toBe(400);
    expect((await send("PUT", "/organization/functions/unknown", { enabled: true })).status).toBe(404);
  });

  it("#1275: a prévia e o prazo do bloqueio seguem o contrato, e só o Dono os usa", async () => {
    await login("ana@exemplo.com");
    const preview = await (await send("GET", "/organization/functions/overdue-block/preview?days=45")).json();
    expect(Object.keys(preview).sort()).toEqual(required("OverdueBlockPreview"));
    expect((await send("GET", "/organization/functions/overdue-block/preview?days=14")).status).toBe(400);
    const saved = await (await send("PUT", "/organization/functions/overdue-block/days", { days: 45 })).json();
    expect(saved.functions[1]).toEqual({ key: "overdue-block", enabled: true, days: 45 });
    expect((await send("PUT", "/organization/functions/overdue-block/days", { days: 91 })).status).toBe(400);

    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await send("GET", "/organization/functions/overdue-block/preview?days=45")).status).toBe(403);
    expect((await send("PUT", "/organization/functions/overdue-block/days", { days: 30 })).status).toBe(403);
  });

  it("o Auxiliar consulta e não muda; sem sessão é 401", async () => {
    expect((await send("GET", "/organization/functions")).status).toBe(401);
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await send("GET", "/organization/functions")).status).toBe(200);
    expect((await send("GET", "/organization/functions/payables/pending")).status).toBe(403);
    expect((await send("PUT", "/organization/functions/payables", { enabled: false })).status).toBe(403);
  });
});
