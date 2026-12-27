import { delay, http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { ApiError, api, endExpired, getConnection, peekSession, reportClientError, retryPolicy, sentence, setReadOnlyHandler, setSessionExpiredHandler } from "./api";

describe("api", () => {
  afterEach(() => {
    document.cookie = "XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("SUBSCRIPTION_READ_ONLY avisa o ouvinte e segue como erro", async () => {
    const seen = vi.fn();
    setReadOnlyHandler(seen);
    server.use(http.post("/api/v1/x", () => HttpResponse.json({ code: "SUBSCRIPTION_READ_ONLY" }, { status: 403 })));
    await expect(api("/x", { method: "POST" })).rejects.toMatchObject({ status: 403, code: "SUBSCRIPTION_READ_ONLY" });
    expect(seen).toHaveBeenCalledOnce();
    setReadOnlyHandler(undefined);
  });

  // #1200 CA13: a mensagem do servidor chega à tela como frase; o que é dado chega como veio.
  it.each([
    ["startsOn", "já existe recesso neste período", "Já existe recesso neste período."],
    ["file", "obrigatório", "Campo obrigatório."],
    ["email", "inválido", "Valor inválido."],
    ["name", "de 2 a 80 caracteres", "De 2 a 80 caracteres."],
    ["note", "tente de novo!", "Tente de novo!"],
    ["email", "Este e-mail já é de Bia.", "Este e-mail já é de Bia."],
    ["class", "jiu-jitsu kids", "jiu-jitsu kids"],
    ["student", "ana souza · Judô", "ana souza · Judô"],
    ["items[0]", "ana souza: já está no último nível", "ana souza: já está no último nível"],
    ["activeStudents", "12", "12"],
    ["unitId", "a3f1c2d4-0000-4000-8000-000000000001", "a3f1c2d4-0000-4000-8000-000000000001"],
    ["reason", "NOT_FOUND", "NOT_FOUND"],
  ])("CA13: campo %s, %j vira %j", (field, message, shown) => {
    expect(sentence({ field, message })).toBe(shown);
  });

  it("CA13: só os códigos de regra geral passam pela frase; código próprio leva dado", async () => {
    const answer = (code: string) => server.use(http.post("/api/v1/x", () => HttpResponse.json({ code, fields: [{ field: "name", message: "bia lima" }] }, { status: 409 })));
    for (const code of ["VALIDATION_ERROR", "UNPROCESSABLE", "CONFLICT"]) {
      answer(code);
      await expect(api("/x", { method: "POST" })).rejects.toMatchObject({ fields: [{ field: "name", message: "Bia lima." }] });
    }
    answer("STUDENT_CPF_EXISTS");
    await expect(api("/x", { method: "POST" })).rejects.toMatchObject({ fields: [{ field: "name", message: "bia lima" }] });
  });

  it("202 sem corpo é sucesso", async () => {
    server.use(http.post("/api/v1/x", () => new HttpResponse(null, { status: 202 })));
    expect(await api("/x", { method: "POST" })).toBeUndefined();
  });

  it("manda X-XSRF-TOKEN em POST e não em GET", async () => {
    document.cookie = "XSRF-TOKEN=abc%3D";
    const seen: Record<string, string | null> = {};
    server.use(
      http.post("/api/v1/x", ({ request }) => {
        seen.post = request.headers.get("X-XSRF-TOKEN");
        return HttpResponse.json({ ok: 1 });
      }),
      http.get("/api/v1/x", ({ request }) => {
        seen.get = request.headers.get("X-XSRF-TOKEN");
        return new HttpResponse(null, { status: 204 });
      }),
    );
    expect(await api("/x", { method: "POST", body: { a: 1 } })).toEqual({ ok: 1 });
    expect(await api("/x")).toBeUndefined();
    expect(seen).toEqual({ post: "abc=", get: null });
  });

  it("erro da API vira ApiError com código e campos; corpo ilegível vira INTERNAL_ERROR", async () => {
    server.use(
      http.get("/api/v1/e", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "a", message: "m" }] }, { status: 400 })),
      http.get("/api/v1/h", () => new HttpResponse("<html>", { status: 502 })),
    );
    await expect(api("/e")).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR", fields: [{ field: "a", message: "M." }] });
    await expect(api("/h")).rejects.toMatchObject({ status: 502, code: "SERVER_DOWN" });
  });

  it("rede fora vira status 0", async () => {
    server.use(http.get("/api/v1/n", () => HttpResponse.error()));
    const err = (await api("/n").catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
  });

  // RNF-61: falha passageira em leitura é tentada de novo; gravação e erro previsto, nunca.
  const counting = (path: string, respond: (call: number) => Response, method: "get" | "post" | "put" | "patch" | "delete" = "get") => {
    const seen = { calls: 0 };
    server.use(http[method](`/api/v1${path}`, () => respond(++seen.calls)));
    return seen;
  };
  const down = () => new HttpResponse(null, { status: 503 });

  it("GET que falha uma vez com 503 sem corpo e depois responde devolve o dado", async () => {
    const seen = counting("/r", (n) => (n === 1 ? down() : HttpResponse.json({ ok: 1 })));
    expect(await api("/r")).toEqual({ ok: 1 });
    expect(seen.calls).toBe(2);
    expect(getConnection()).toBe("ok");
  });

  it("GET que sempre falha faz 3 pedidos, avisa servidor fora e a resposta seguinte limpa", async () => {
    const seen = counting("/r", down);
    await expect(api("/r")).rejects.toMatchObject({ code: "SERVER_DOWN" });
    expect(seen.calls).toBe(3);
    expect(getConnection()).toBe("down");
    counting("/s", () => HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }));
    await expect(api("/s")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(getConnection()).toBe("ok");
  });

  it("sem internet, a leitura que desiste avisa offline", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.use(http.get("/api/v1/r", () => HttpResponse.error()));
    await expect(api("/r")).rejects.toMatchObject({ code: "NETWORK" });
    expect(getConnection()).toBe("offline");
    online.mockRestore();
  });

  it("passou do tempo máximo vira TIMEOUT", async () => {
    const { timeoutMs } = retryPolicy;
    retryPolicy.timeoutMs = 20;
    server.use(http.get("/api/v1/slow", () => delay("infinite")));
    await expect(api("/slow")).rejects.toMatchObject({ status: 0, code: "TIMEOUT" });
    retryPolicy.timeoutMs = timeoutMs;
  });

  it.each([
    ["500", () => new HttpResponse(null, { status: 500 })],
    ["erro previsto", () => HttpResponse.json({ code: "PAYMENT_UNAVAILABLE" }, { status: 503 })],
  ])("GET com %s faz um pedido só", async (_n, respond) => {
    const seen = counting("/r", respond);
    await expect(api("/r")).rejects.toBeInstanceOf(ApiError);
    expect(seen.calls).toBe(1);
    expect(getConnection()).toBe("ok");
  });

  it.each(["post", "put", "patch", "delete"] as const)("%s nunca é repetido nem abre a tela de conexão", async (method) => {
    const seen = counting("/w", down, method);
    await expect(api("/w", { method: method.toUpperCase() })).rejects.toMatchObject({ code: "SERVER_DOWN" });
    expect(seen.calls).toBe(1);
    expect(getConnection()).toBe("ok");
  });

  it("traceId vem do corpo ou, sem ele, do cabeçalho X-Trace-Id", async () => {
    counting("/a", () => HttpResponse.json({ code: "INTERNAL_ERROR", traceId: "abcd1234-x" }, { status: 500 }));
    counting("/b", () => new HttpResponse(null, { status: 500, headers: { "X-Trace-Id": "ffff0000-y" } }));
    await expect(api("/a")).rejects.toMatchObject({ traceId: "abcd1234-x" });
    await expect(api("/b")).rejects.toMatchObject({ traceId: "ffff0000-y" });
  });

  it("reportClientError devolve o traceId do registro; sem registro, nada", async () => {
    server.use(http.post("/api/v1/client-errors", () => new HttpResponse(null, { status: 204, headers: { "X-Trace-Id": "1234abcd-z" } })));
    expect(await reportClientError("/alunos", "TypeError")).toBe("1234abcd-z");
    server.use(http.post("/api/v1/client-errors", () => new HttpResponse(null, { status: 401 })));
    expect(await reportClientError("/alunos", "TypeError")).toBeUndefined();
  });
});

// Issue 1192: com o login por cima da tela, a leitura espera e se completa; a gravação falha e nunca é refeita.
describe("sessão vencida", () => {
  const expired = () => HttpResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 });
  const flush = () => new Promise((done) => setTimeout(done, 30));
  let live = false;
  let asked = vi.fn();
  let seen: string[] = [];
  beforeEach(() => {
    live = false;
    seen = [];
    asked = vi.fn(() => true);
    setSessionExpiredHandler(asked);
    server.use(
      http.all("/api/v1/s/*", ({ request }) => {
        const url = new URL(request.url);
        seen.push(`${request.method} ${url.pathname.slice(7)}${url.search}`);
        return live ? HttpResponse.json({ url: url.pathname.slice(7) + url.search }) : expired();
      }),
    );
  });
  afterEach(() => {
    setSessionExpiredHandler(undefined);
    document.cookie = "XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("CA7: cinco leituras e uma gravação com 401 pedem um login só, e cada leitura é refeita uma vez", async () => {
    const reads = [1, 2, 3, 4, 5].map((n) => api(`/s/${n}`));
    const write = api("/s/w", { method: "POST" });
    await expect(write).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await flush();
    expect(asked).toHaveBeenCalledOnce();
    seen = [];
    live = true;
    endExpired(true);
    expect(await Promise.all(reads)).toEqual([1, 2, 3, 4, 5].map((n) => ({ url: `/s/${n}` })));
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5].map((n) => `GET /s/${n}`));
  });

  it("a espera separa a consulta: outra unidade ou outro filtro não responde no lugar", async () => {
    const a = api("/s/x?unidade=1");
    const b = api("/s/x?unidade=2");
    await flush();
    live = true;
    endExpired(true);
    expect(await a).toEqual({ url: "/s/x?unidade=1" });
    expect(await b).toEqual({ url: "/s/x?unidade=2" });
  });

  it("CA4: com o login por cima nenhuma leitura vai à rede, e a consulta repetida guarda só a última", async () => {
    const first = api("/s/x").catch((e) => e.code);
    await flush();
    seen = [];
    live = true;
    const polls = [1, 2, 3].map(() => api("/s/x").catch((e) => e.code));
    await flush();
    expect(seen).toEqual([]);
    endExpired(true);
    expect(await Promise.all([first, ...polls])).toEqual(["UNAUTHENTICATED", "UNAUTHENTICATED", "UNAUTHENTICATED", { url: "/s/x" }]);
    expect(seen).toEqual(["GET /s/x"]);
  });

  it("quem desiste do login solta as leituras com erro; nenhuma fica presa", async () => {
    const read = api("/s/x");
    await flush();
    seen = [];
    endExpired(false);
    await expect(read).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(seen).toEqual([]);
  });

  it("CA7: o 401 atrasado, de pedido feito antes da entrada, não pede outro login", async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let calls = 0;
    server.use(
      http.all("/api/v1/late", async () => {
        calls++;
        if (calls <= 2) {
          await gate;
          return expired();
        }
        return HttpResponse.json({ ok: 1 });
      }),
    );
    const read = api("/late");
    const write = api("/late", { method: "POST" }).catch((e) => e.code);
    const other = api("/s/x");
    await flush();
    live = true;
    endExpired(true);
    await other;
    release();
    expect(await read).toEqual({ ok: 1 });
    expect(await write).toBe("UNAUTHENTICATED");
    expect(asked).toHaveBeenCalledOnce();
    expect(calls).toBe(3);
  });

  it("CA2: a gravação refeita pela pessoa leva o CSRF do momento", async () => {
    const tokens: (string | null)[] = [];
    server.use(http.post("/api/v1/w", ({ request }) => (tokens.push(request.headers.get("X-XSRF-TOKEN")), live ? HttpResponse.json({}) : expired())));
    document.cookie = "XSRF-TOKEN=antigo";
    await api("/w", { method: "POST" }).catch(() => undefined);
    live = true;
    document.cookie = "XSRF-TOKEN=novo";
    endExpired(true);
    await flush();
    expect(tokens).toEqual(["antigo"]);
    await api("/w", { method: "POST" });
    expect(tokens).toEqual(["antigo", "novo"]);
  });

  it.each(["INVALID_CREDENTIALS", "INVALID_TWO_FACTOR_CODE", "TWO_FACTOR_TICKET_INVALID", "SESSION_REPLACED"])("CA8: %s não é sessão vencida", async (code) => {
    server.use(http.post("/api/v1/w", () => HttpResponse.json({ code }, { status: 401 })));
    await expect(api("/w", { method: "POST" })).rejects.toMatchObject({ code });
    expect(asked).not.toHaveBeenCalled();
  });

  it("CA8: sem sessão na tela o 401 segue como erro", async () => {
    asked.mockReturnValue(false);
    await expect(api("/s/x")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    setSessionExpiredHandler(undefined);
    await expect(api("/s/x")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("CA9: a conferência da volta à aba avisa a sessão vencida e cala a falha de rede", async () => {
    server.use(http.get("/api/v1/auth/session", () => HttpResponse.error()));
    expect(await peekSession()).toBeUndefined();
    expect(getConnection()).toBe("ok");
    expect(asked).not.toHaveBeenCalled();
    server.use(http.get("/api/v1/auth/session", expired));
    expect(await peekSession()).toBeUndefined();
    expect(asked).toHaveBeenCalledOnce();
  });

  it("o registro de erro da tela não pede login", async () => {
    server.use(http.post("/api/v1/client-errors", expired));
    await reportClientError("/alunos", "TypeError");
    expect(asked).not.toHaveBeenCalled();
  });
});
