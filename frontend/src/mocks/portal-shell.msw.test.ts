import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const send = (method: string, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const login = (email: string) => send("POST", "/auth/login", { email, password: "segredo123" });

describe("moldura do portal x OpenAPI (#88)", () => {
  it("o contrato declara a rota e o formato da resposta", () => {
    expect(Object.keys(openapi.paths["/portal/shell"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
    const schema = openapi.components.schemas.PortalShell;
    expect(schema.required).toEqual(["organization", "reduced", "unreadAnnouncements", "unit", "units", "pausedUntil"]);
    expect(Object.keys(schema.properties.units.items.properties)).toEqual(["id", "name", "coverUrl"]);
    expect(Object.keys(schema.properties.unit.properties)).toEqual(["name", "address", "phone", "email"]);
    expect(Object.keys(schema.properties.organization.properties)).toEqual(["name", "logoUrl"]);
  });

  it("sem sessão 401; gestão 403", async () => {
    expect((await send("GET", "/portal/shell")).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await send("GET", "/portal/shell")).status).toBe(403);
  });

  it("#789: o Professor recebe a moldura (marca, reduced falso, unit nulo, contador das notificações dele) e segue 403 nas demais rotas do portal", async () => {
    await login("prof@exemplo.com");
    const res = await send("GET", "/portal/shell");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 0, unit: null, units: [{ id: "00000000-0000-0000-0000-000000000021", name: "Academia Alfa", coverUrl: null }], pausedUntil: null });
    for (const path of ["/portal/home", "/portal/students", "/portal/announcements"]) expect((await send("GET", path)).status).toBe(403);
  });

  it("termo pendente 403 TERM_PENDING", async () => {
    await login("termo@exemplo.com");
    const res = await send("GET", "/portal/shell");
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("TERM_PENDING");
  });

  it("conta reduzida: reduced verdadeiro e contador 0", async () => {
    await login("reduzido@exemplo.com");
    expect(Object.keys((await (await send("GET", "/portal/shell")).json()).organization)).toEqual(["name", "logoUrl"]);
    expect(await (await send("GET", "/portal/shell")).json()).toMatchObject({ reduced: true, unreadAnnouncements: 0, units: [{ name: "Academia Alfa", coverUrl: null }], unit: { name: "Academia Alfa", email: "contato@unidade.example" }, organization: { name: "Academia Alfa", logoUrl: null } });
    expect((await send("GET", "/portal/term")).status).toBe(200);
    expect(await (await send("GET", "/portal/term")).json()).toEqual([]);
  });

  it("RN-INA-08, RN-INA-13: com tudo pausado o portal é reduzido, diz quando volta e a carteirinha fica Pausada", async () => {
    await login("pausado@exemplo.com");
    const shell = await (await send("GET", "/portal/shell")).json();
    expect(shell).toMatchObject({ reduced: true, unreadAnnouncements: 0, pausedUntil: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(await (await send("GET", "/portal/card")).json()).toMatchObject({ status: "PAUSED", modalities: [], returnsOn: shell.pausedUntil });
  });

  it("depois do aceite do termo a conta ativa recebe reduced falso e o contador", async () => {
    await login("termo@exemplo.com");
    const pending = await (await send("GET", "/portal/term")).json();
    await send("POST", `/portal/students/${pending[0].id}/term-acceptance`, { version: pending[0].term.version });
    expect(await (await send("GET", "/portal/shell")).json()).toMatchObject({ reduced: false, unreadAnnouncements: 3, unit: { name: "Academia Alfa", phone: "(21) 90000-0000", email: "contato@unidade.example" } });
  });
});
