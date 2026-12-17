import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const schemas = openapi.components.schemas;
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const search = (query: string) => fetch(`/api/v1/search${query}`);
const keys = (o: object) => Object.keys(o).sort();

// RF-BUS-01 (R11): o simulado tem a forma do contrato.
describe("search x OpenAPI (RF-BUS-01)", () => {
  it("contrato declara a rota com os status do servidor", () => {
    expect(Object.keys(openapi.paths["/search"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
  });

  it("sem sessão 401; Professor e portal 403", async () => {
    expect((await search("?q=silva")).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await search("?q=silva")).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await search("?q=silva")).status).toBe(403);
  });

  it("devolve os grupos no formato do contrato, sem CPF, com no máximo 5 por grupo e o total", async () => {
    await login("ana@exemplo.com");
    const r = await (await search("?q=silva")).json();
    expect(keys(r)).toEqual([...schemas.SearchResult.required].sort());
    expect(r.people).toHaveLength(5);
    expect(r.peopleTotal).toBe(7);
    for (const p of r.people) expect(keys(p)).toEqual(keys(schemas.SearchPerson.properties));
    expect(JSON.stringify(r)).not.toMatch(/cpf/i);
    const all = await (await search("?q=aluno%20adulto")).json();
    expect(keys(all.charges[0])).toEqual(keys(schemas.SearchCharge.properties));
    expect(keys((await (await search("?q=jiu")).json()).classes[0])).toEqual(keys(schemas.SearchClass.properties));
  });

  it("ignora acento e caixa; menos de 2 caracteres devolve tudo vazio; a unidade escolhida vem primeiro", async () => {
    await login("ana@exemplo.com");
    expect((await (await search("?q=JOAO")).json()).people).toHaveLength(2);
    expect((await (await search("?q=j")).json()).peopleTotal).toBe(0);
    const norte = "00000000-0000-0000-0000-000000000022";
    expect((await (await search(`?q=joao&unitId=${norte}`)).json()).people[0].unitName).toBe("Unidade Norte");
  });
});
