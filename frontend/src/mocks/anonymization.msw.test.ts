import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const ADULT = "00000000-0000-0000-0000-000000000701";
const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
const check = (id = ADULT) => fetch(`/api/v1/students/${id}/anonymization-check`);
const anonymize = (confirmation: string, token?: string, id = ADULT) =>
  fetch(`/api/v1/students/${id}/anonymization`, { method: "POST", headers: { ...json, ...(token ? { "X-Reauth-Token": token } : {}) }, body: JSON.stringify({ confirmation }) });
const declared = (path: string, method: string) => Object.keys(openapi.paths[path][method].responses);

describe("anonimizar aluno x OpenAPI (RF-LGP-04, CA17)", () => {
  it("sem sessão as duas rotas respondem 401, e o contrato declara os códigos usados", async () => {
    expect((await check()).status).toBe(401);
    expect((await anonymize("ANONIMIZAR", "t")).status).toBe(401);
    expect(declared("/students/{id}/anonymization", "post")).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect(declared("/students/{id}/anonymization-check", "get")).toEqual(expect.arrayContaining(["200", "403", "404"]));
    expect(openapi.components.schemas.Error.properties.code.enum).toEqual(expect.arrayContaining(["ANONYMIZATION_BLOCKED", "STUDENT_ANONYMIZED"]));
  });

  it("o resumo traz exatamente as chaves do contrato; aluno de fora é 404", async () => {
    await login("ana@exemplo.com");
    const required: string[] = openapi.components.schemas.StudentAnonymizationCheck.required;
    const body = await (await check()).json();
    expect(Object.keys(body).sort()).toEqual([...required].sort());
    expect(body).toMatchObject({ status: "NONE", activeModalities: 0, openDebtCents: 0, anonymized: false, canAnonymize: true });
    expect((await check("00000000-0000-0000-0000-0000000000ff")).status).toBe(404);
  });

  it("palavra errada 400, sem token 403, depois anonimiza, a ficha ganha anonymizedAt e a segunda tentativa é 409 STUDENT_ANONYMIZED", async () => {
    await login("ana@exemplo.com");
    const bad = await anonymize("ANONIMIZAR AGORA", "t");
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields[0].field).toBe("confirmation");
    expect((await anonymize("anonimizar ")).status).toBe(403);

    expect((await anonymize(" anonimizar ", "t")).status).toBe(200);
    const record = await (await fetch(`/api/v1/students/${ADULT}/record`)).json();
    expect(record).toMatchObject({ name: "Aluno anonimizado", cpf: null });
    expect(typeof record.anonymizedAt).toBe("string");
    expect(await (await check()).json()).toMatchObject({ anonymized: true, canAnonymize: false });
    const again = await anonymize("ANONIMIZAR", "t");
    expect(again.status).toBe(409);
    expect((await again.json()).code).toBe("STUDENT_ANONYMIZED");
  });

  it("Professor recebe 403 nas duas rotas", async () => {
    await login("prof@exemplo.com");
    expect((await check()).status).toBe(403);
    expect((await anonymize("ANONIMIZAR", "t")).status).toBe(403);
  });
});
