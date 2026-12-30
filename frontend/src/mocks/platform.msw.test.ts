import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// RF-PNL-01: GET /platform/overview do MSW na forma do contrato; só a equipe lê.
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const schema = openapi.components.schemas.PlatformOverview;
const keys = (o: object) => Object.keys(o).sort();
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const loginStaff = async () => {
  await send("POST", "/auth/login", { email: "plataforma@exemplo.com", password: "segredo123" });
  return send("POST", "/auth/login/two-factor", { ticket: "bilhete", code: "123456" });
};

describe("Início da plataforma x OpenAPI (RF-PNL-01)", () => {
  it("o contrato declara a rota com 200, 401 e 403", () => {
    expect(Object.keys(openapi.paths["/platform/overview"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
  });

  it("a sessão da equipe não tem vínculo e traz o perfil da plataforma", async () => {
    const session = await (await loginStaff()).json();
    expect(session.links).toEqual([]);
    expect(session.platform).toEqual({ role: "OWNER" });
  });

  it("a equipe lê os números nos campos do contrato", async () => {
    await loginStaff();
    const response = await send("GET", "/platform/overview");
    expect(response.status).toBe(200);
    const view = await response.json();
    expect(keys(view)).toEqual([...schema.required].sort());
    expect(keys(view.revenue)).toEqual([...schema.properties.revenue.required].sort());
    expect(keys(view.usage)).toEqual([...schema.properties.usage.required].sort());
    expect(keys(view.health)).toEqual([...schema.properties.health.required].sort());
    for (const s of view.funnel.steps) expect(keys(s)).toEqual([...schema.properties.funnel.properties.steps.items.required].sort());
    for (const a of view.alerts) expect(keys(a)).toEqual([...schema.properties.alerts.items.required].sort());
    expect(new Set(view.alerts.map((a: { kind: string }) => a.kind))).toEqual(new Set(["REFUND_REPEAT", "DIVERGENCE", "WEBHOOK_FAILURE"]));
  });

  it("quem tem vínculo recebe 403", async () => {
    await send("POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
    expect((await send("GET", "/platform/overview")).status).toBe(403);
  });
});

// RF-PNL-02: GET /platform/organizations na forma do contrato, com os mesmos filtros e contagens do servidor.
describe("Lista de organizações da plataforma x OpenAPI (RF-PNL-02)", () => {
  const list = openapi.components.schemas.PlatformOrganizationList.allOf[1];
  const row = openapi.components.schemas.PlatformOrganizationRow;

  it("o contrato declara a rota com 200, 400, 401 e 403", () => {
    expect(Object.keys(openapi.paths["/platform/organizations"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403"]));
  });

  it("a equipe lê a página com as linhas e as contagens nos campos do contrato", async () => {
    await loginStaff();
    const response = await send("GET", "/platform/organizations");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(keys(body)).toEqual(["counts", "items", "page", "size", "total"]);
    expect(keys(body.counts)).toEqual([...list.properties.counts.required].sort());
    for (const item of body.items) expect(keys(item)).toEqual([...row.required].sort());
    expect(body.counts).toEqual({ all: 8, overdue: 2, courtesy: 1, noAccess: 1, incomplete: 2, atRisk: 4 });
  });

  it("filtra por um filtro rápido, busca sem caixa nem acento e ordena pelos campos declarados; as contagens não mudam com o filtro", async () => {
    await loginStaff();
    const overdue = await (await send("GET", "/platform/organizations?filter=OVERDUE")).json();
    expect(overdue.items.map((i: { name: string }) => i.name)).toEqual(["Academia Dragão", "Judô Tradição"]);
    expect(overdue.counts.all).toBe(8);
    const search = await (await send("GET", "/platform/organizations?q=ACAO")).json();
    expect(search.items.map((i: { name: string }) => i.name)).toEqual(["Ação Marcial Sul"]);
    const desc = await (await send("GET", "/platform/organizations?sort=invoiceCents,desc")).json();
    expect(desc.items[0].name).toBe("Team Rocha");
    expect(desc.items.at(-1).invoiceCents).toBeNull();
    const byAdministrators = await (await send("GET", "/platform/organizations?sort=administrators,desc")).json();
    expect(byAdministrators.items.map((i: { administrators: number }) => i.administrators)).toEqual([2, 2, 1, 1, 1, 1, 1, 0]);
  });

  it("recusa ordem e filtro fora da lista com 400 e quem tem vínculo com 403", async () => {
    await loginStaff();
    expect((await send("GET", "/platform/organizations?sort=password,asc")).status).toBe(400);
    expect((await send("GET", "/platform/organizations?filter=OUTRO")).status).toBe(400);
    await send("POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
    expect((await send("GET", "/platform/organizations")).status).toBe(403);
  });
});

// RF-PNL-03: GET /platform/organizations/{id} na forma do contrato.
describe("Ficha da organização da plataforma x OpenAPI (RF-PNL-03)", () => {
  const detail = openapi.components.schemas.PlatformOrganizationDetail;
  const idOf = async (name: string) => (await (await send("GET", `/platform/organizations?q=${encodeURIComponent(name)}`)).json()).items[0].id as string;

  it("o contrato declara a rota com 200, 400, 401, 403 e 404", () => {
    expect(Object.keys(openapi.paths["/platform/organizations/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
  });

  it("a equipe lê a ficha nos campos do contrato, com o CPF mascarado e sem dado de contato", async () => {
    await loginStaff();
    for (const name of ["Team Rocha", "Academia Dragão", "Nova Academia", "Dojo Aurora"]) {
      const response = await send("GET", `/platform/organizations/${await idOf(name)}`);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(keys(body)).toEqual([...detail.required].sort());
      for (const u of body.units) expect(keys(u)).toEqual([...detail.properties.units.items.required].sort());
      for (const p of body.people) expect(keys(p)).toEqual([...detail.properties.people.items.required].sort());
      for (const i of body.invoices) expect(keys(i)).toEqual([...detail.properties.invoices.items.required].sort());
      if (body.subscription) expect(keys(body.subscription)).toEqual([...detail.properties.subscription.required].sort());
      expect(JSON.stringify(body)).not.toMatch(/@|\d{3}\.\d{3}\.\d{3}-\d{2}/);
    }
    const rocha = await (await send("GET", `/platform/organizations/${await idOf("Team Rocha")}`)).json();
    expect(rocha.coupon.code).toBe("PROMO20");
    const novo = await (await send("GET", `/platform/organizations/${await idOf("Nova Academia")}`)).json();
    expect(novo.subscription).toBeNull();
    const dragao = await (await send("GET", `/platform/organizations/${await idOf("Academia Dragão")}`)).json();
    expect(dragao.document).toEqual({ kind: "CPF", masked: "***.***.***-12" });
  });

  it("id desconhecido é 404 e quem tem vínculo recebe 403", async () => {
    await loginStaff();
    expect((await send("GET", "/platform/organizations/00000000-0000-0000-0000-000000000000")).status).toBe(404);
    await send("POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
    expect((await send("GET", "/platform/organizations/00000000-0000-0000-0000-0000000e0001")).status).toBe(403);
  });
});
