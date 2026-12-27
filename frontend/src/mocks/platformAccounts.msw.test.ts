import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// RF-PNL-14 (#1176, CA18): as rotas do MSW respondem na forma do contrato, com as recusas do servidor.
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const send = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`/api/v1${path}`, { method: "POST", headers: { ...json, ...headers }, body: JSON.stringify(body) });
const token = { "X-Reauth-Token": "token-de-confirmacao" };
const why = { reason: "DEVICE_LOST", documentKind: "RG" };
const lookup = (email: string) => send("/platform/accounts/lookup", { email });
const idOf = async (email: string) => (await (await lookup(email)).json()).accountId as string;
const loginStaff = async () => {
  await send("/auth/login", { email: "plataforma@exemplo.com", password: "segredo123" });
  await send("/auth/login/two-factor", { ticket: "bilhete", code: "123456" });
};

describe("recuperar acesso de conta x OpenAPI (RF-PNL-14)", () => {
  it("o contrato declara as rotas, a ação de confirmação e as listas do servidor", () => {
    expect(Object.keys(openapi.paths["/platform/accounts/lookup"].post.responses)).toEqual(["200", "400", "401", "403", "404"]);
    expect(Object.keys(openapi.paths["/platform/accounts/{id}/two-factor/reset"].post.responses)).toEqual(["204", "400", "401", "403", "404", "409"]);
    expect(openapi.components.schemas.ReauthRequest.properties.action.enum).toContain("RESET_TWO_FACTOR");
    expect(openapi.components.schemas.TwoFactorResetInput.properties.documentKind.enum).toEqual(["RG", "CNH", "PASSPORT"]);
  });

  it("a busca devolve só os campos do contrato", async () => {
    expect((await lookup("duas@exemplo.com")).status).toBe(401);
    await loginStaff();
    const found = await (await lookup("DUAS@exemplo.com")).json();
    const schema = openapi.components.schemas.PlatformAccountLookup;
    expect(Object.keys(found).sort()).toEqual([...schema.required].sort());
    for (const l of found.links) expect(Object.keys(l).sort()).toEqual([...schema.properties.links.items.required].sort());
    expect((await lookup("x")).status).toBe(400);
    expect((await lookup("nenhuma@exemplo.com")).status).toBe(404);
  });

  it("desliga uma vez só, com token, motivo e documento", async () => {
    await loginStaff();
    const id = await idOf("duas@exemplo.com");
    const path = `/platform/accounts/${id}/two-factor/reset`;
    expect((await send(path, why)).status).toBe(403);
    for (const bad of [{ documentKind: "RG" }, { reason: "DEVICE_LOST" }, { reason: "OTHER", reasonText: "Doc 111.444.777-35", documentKind: "RG" }]) {
      expect((await send(path, bad, token)).status).toBe(400);
    }
    expect((await send(path, why, token)).status).toBe(204);
    expect((await send(path, why, token)).status).toBe(409);
    expect((await (await lookup("duas@exemplo.com")).json()).twoFactor).toBe(false);
    expect((await send("/platform/accounts/00000000-0000-0000-0000-0000000000ff/two-factor/reset", why, token)).status).toBe(404);
    for (const email of ["ana@exemplo.com", "desativada@exemplo.com", "plataforma@exemplo.com"]) {
      expect((await send(`/platform/accounts/${await idOf(email)}/two-factor/reset`, why, token)).status).toBe(409);
    }
  });
});
