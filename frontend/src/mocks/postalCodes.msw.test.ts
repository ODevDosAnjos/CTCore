import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const get = (cep: string) => fetch(`/api/v1/postal-codes/${cep}`);

describe("CEP x OpenAPI (RN-MAT-25, CA12)", () => {
  it("sem sessão 401; o contrato declara 200, 400, 401, 403 e 404", async () => {
    expect((await get("01001000")).status).toBe(401);
    expect(Object.keys(openapi.paths["/postal-codes/{cep}"].get.responses)).toEqual(["200", "400", "401", "403", "404"]);
  });

  it("Coordenador: os quatro campos do contrato, com ou sem hífen; não achado 404; sem 8 dígitos 400", async () => {
    await login("ana@exemplo.com");
    const data = await (await get("01001-000")).json();
    expect(Object.keys(data).sort()).toEqual([...openapi.components.schemas.PostalCodeAddress.required].sort());
    expect(data).toEqual({ street: "Praça da Sé", district: "Sé", city: "São Paulo", state: "SP" });
    expect(await (await get("01001000")).json()).toEqual(data);
    expect((await get("00000000")).status).toBe(404);
    expect((await get("123")).status).toBe(400);
  });

  it("Professor recebe 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await get("01001000")).status).toBe(403);
  });
});
