import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

describe("recuperação de senha x OpenAPI (CA12)", () => {
  const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
  const post = (url: string, body: unknown) =>
    fetch(`/api/v1/auth/password-reset${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  it("o pedido responde 200 com message", async () => {
    const res = await post("", { email: "a@exemplo.com" });
    expect(res.status).toBe(200);
    expect(Object.keys(openapi.paths["/auth/password-reset"].post.responses)).toContain("200");
    expect(await res.json()).toHaveProperty("message");
  });

  it("a nova senha responde os status do contrato, com SessionView no 200 e Error nos demais", async () => {
    const declared = Object.keys(openapi.paths["/auth/password-reset/{code}"].post.responses);
    for (const [code, password, status, errorCode] of [
      ["valido", "Senha123", 200, undefined],
      ["valido", "Password1", 400, "PASSWORD_LEAKED"],
      ["fraca", "Senha123", 400, "PASSWORD_WEAK"],
      ["vazada", "Senha123", 400, "PASSWORD_LEAKED"],
      ["vencido", "Senha123", 410, "RESET_LINK_INVALID"],
    ] as const) {
      const res = await post(`/${code}`, { password });
      expect(res.status).toBe(status);
      expect(declared).toContain(String(status));
      const body = await res.json();
      if (status === 200) for (const k of openapi.components.schemas.SessionView.required) expect(body).toHaveProperty(k);
      else expect(body.code).toBe(errorCode);
    }
  });

  it("RN-ACE-17: CA22: conta com duas etapas responde o bilhete, não a sessão, e o contrato declara os dois", async () => {
    const schema = openapi.paths["/auth/password-reset/{code}"].post.responses["200"].content["application/json"].schema;
    expect(schema.oneOf.map((s: { $ref: string }) => s.$ref.split("/").pop())).toEqual(["SessionView", "TwoFactorRequired"]);
    const res = await post("/duas-etapas", { password: "Senha123" });
    expect(res.status).toBe(200);
    const body = await res.json();
    for (const k of openapi.components.schemas.TwoFactorRequired.required) expect(body).toHaveProperty(k);
    expect(body).not.toHaveProperty("account");
    expect((await fetch("/api/v1/auth/session")).status).toBe(401);
  });
});
