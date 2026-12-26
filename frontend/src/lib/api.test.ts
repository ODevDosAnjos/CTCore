import { delay, http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { ApiError, api, getConnection, reportClientError, retryPolicy, setReadOnlyHandler } from "./api";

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
    await expect(api("/e")).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR", fields: [{ field: "a", message: "m" }] });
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
