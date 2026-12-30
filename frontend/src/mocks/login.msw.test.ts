const login = (email: string, password: string) =>
  fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });

describe("login travado x MSW (#445, CA7)", () => {
  it("limite@exemplo.com devolve 429 com retryAt no futuro", async () => {
    const res = await login("limite@exemplo.com", "qualquer");
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.fields[0].field).toBe("retryAt");
    expect(new Date(body.fields[0].message).getTime()).toBeGreaterThan(Date.now());
  });

  it("senha limite com outro e-mail devolve 429 sem retryAt", async () => {
    const res = await login("ana@exemplo.com", "limite");
    expect(res.status).toBe(429);
    expect((await res.json()).fields).toEqual([]);
  });
});

const post = (path: string, body: object) => fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const session = () => fetch("/api/v1/auth/session");

describe("entrar com um código x MSW (issue 1286)", () => {
  it("o pedido responde a mesma frase para qualquer e-mail", async () => {
    const known = await post("/auth/login/code/request", { email: "ana@exemplo.com" });
    const unknown = await post("/auth/login/code/request", { email: "ninguem@exemplo.test" });
    expect([known.status, unknown.status]).toEqual([200, 200]);
    expect(await known.json()).toEqual(await unknown.json());
  });

  it("limite@exemplo.com é travado, com retryAt, no pedido e no código", async () => {
    for (const res of [await post("/auth/login/code/request", { email: "limite@exemplo.com" }), await post("/auth/login/code", { email: "limite@exemplo.com", code: "123456" })]) {
      expect(res.status).toBe(429);
      expect((await res.json()).fields[0].field).toBe("retryAt");
    }
  });

  it("código errado é 401 INVALID_LOGIN_CODE e não abre sessão", async () => {
    const res = await post("/auth/login/code", { email: "aluno@exemplo.com", code: "000000" });
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("INVALID_LOGIN_CODE");
    expect((await session()).status).not.toBe(200);
  });

  it("código certo abre a sessão; com as duas etapas, só o bilhete", async () => {
    const two = await post("/auth/login/code", { email: "duas@exemplo.com", code: "123456" });
    expect(await two.json()).toMatchObject({ twoFactorRequired: true, ticket: "bilhete" });
    expect((await session()).status).not.toBe(200);
    expect((await post("/auth/login/code", { email: "aluno@exemplo.com", code: "123456" })).status).toBe(200);
    expect((await (await session()).json()).account.email).toBe("aluno@exemplo.com");
  });
});
