import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const benefits = (query = "") => fetch(`/api/v1/benefits${query}`);
const names = (data: { items: { student: { name: string } }[] }) => data.items.map((i) => i.student.name);

describe("tabela de benefícios x OpenAPI (RF-BEN-01, CA12)", () => {
  it("sem sessão 401; contrato declara a rota e os filtros", async () => {
    expect((await benefits()).status).toBe(401);
    const get = openapi.paths["/benefits"].get;
    expect(Object.keys(get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403"]));
    expect(get.parameters.map((p: { name?: string }) => p.name).filter(Boolean)).toEqual(expect.arrayContaining(["q", "type", "modalityId", "unitId", "status", "studentId"]));
    expect(get.parameters.map((p: { name?: string }) => p.name)).not.toContain("high");
  });

  it("Coordenador: itens no formato do contrato, do mais recente ao mais antigo; filtros combinam; valores inválidos dão 400", async () => {
    await login("ana@exemplo.com");
    const data = await (await benefits()).json();
    const required = openapi.components.schemas.BenefitRow.required as string[];
    expect(data.total).toBe(5);
    for (const item of data.items) expect(Object.keys(item).sort()).toEqual([...required].sort());
    expect(names(data)).toEqual(["Eva Melo", "Davi Rocha", "Carla Dias", "Bruno Lima", "Ana Souza"]);
    // #654: não existe benefício alto; o parâmetro desconhecido é ignorado.
    expect((await (await benefits("?high=true")).json()).total).toBe(5);
    expect(data.items[0]).not.toHaveProperty("high");
    expect((await (await benefits("?status=EXPIRED&type=PERCENT")).json()).total).toBe(1);
    expect((await (await benefits("?q=bruno")).json()).items[0].monthlyValueCents).toBe(8000);
    expect((await benefits("?type=X")).status).toBe(400);
    // #1180 (RNF-51): os dois tipos juntos, como no contrato.
    expect(openapi.paths["/benefits"].get.parameters.find((p: { name?: string }) => p.name === "type")).toMatchObject({
      style: "form", explode: false, schema: { type: "array", maxItems: 50, items: { enum: ["PERCENT", "AMOUNT"] } },
    });
    expect((await (await benefits("?type=PERCENT,AMOUNT")).json()).total).toBe(5);
    expect((await (await benefits("?type=AMOUNT")).json()).total).toBeLessThan(5);
    expect((await benefits("?type=PERCENT,X")).status).toBe(400);
    expect((await benefits("?status=XYZ")).status).toBe(400);
    expect((await benefits("?size=10")).status).toBe(400);
  });

  it("RF-BEN-01 (#481): CLOSED junta encerrado e vencido; counts ignora status (sem high); linhas trazem planValueCents e nextChargeMonth", async () => {
    await login("ana@exemplo.com");
    expect(names(await (await benefits("?status=CLOSED")).json())).toEqual(["Eva Melo", "Carla Dias"]);
    const data = await (await benefits("?status=CLOSED")).json();
    expect(data.counts).toEqual({ active: 3, closed: 2 });
    expect((await (await benefits("?q=bruno")).json()).counts).toEqual({ active: 1, closed: 0 });
    const bruno = (await (await benefits("?q=bruno")).json()).items[0];
    expect(bruno.planValueCents).toBe(20000);
    expect(bruno.nextChargeMonth).toMatch(/^[0-9]{4}-[0-9]{2}$/);
    expect(bruno.plan.name).toBeTruthy();
    expect(bruno.modalityRowId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("901 CA4: studentId traz só os do aluno; os da ficha não entram na tabela; valor que não é UUID dá 400", async () => {
    await login("ana@exemplo.com");
    const student = "00000000-0000-0000-0000-000000000721";
    expect((await (await benefits(`?studentId=${student}&status=ACTIVE`)).json()).total).toBe(1);
    expect((await (await benefits(`?studentId=${student}`)).json()).total).toBe(2);
    expect((await (await benefits("?studentId=00000000-0000-0000-0000-000000000999")).json()).items).toEqual([]);
    expect((await (await benefits()).json()).total).toBe(5);
    expect((await benefits("?studentId=x")).status).toBe(400);
  });

  it("Administrador vê os benefícios da academia; Professor e portal recebem 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await (await benefits()).json()).total).toBe(5);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await benefits()).status).toBe(403);
  });
});
