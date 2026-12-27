import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { SUGGESTION_AREAS, SUGGESTION_DAILY_LIMIT } from "./suggestions";
import { cleanSuggestionText } from "@/features/news/suggestionFormat";

// O simulado segue o OpenAPI: mesmas áreas, mesmas situações e o mesmo limite de 10 por dia.
const doc = parse(readFileSync("../docs/openapi.yaml", "utf8"));
const send = (method: string, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const login = (email: string) => send("POST", "/auth/login", { email, password: "segredo123" });
const text = "Gostaria de ver o saldo do mês no Início.";

describe("MSW de sugestões × OpenAPI (RF-AJU-06)", () => {
  it("as áreas e o limite do simulado batem com o contrato", () => {
    expect(SUGGESTION_AREAS).toEqual(doc.components.schemas.SuggestionArea.enum);
    expect(Object.keys(doc.paths["/suggestions"])).toEqual(["get", "post"]);
    expect(SUGGESTION_DAILY_LIMIT).toBe(10);
  });

  it("lista as da conta, recusa tamanho inválido e valida o corpo (400 com campo)", async () => {
    await login("ana@exemplo.com");
    const list = await (await send("GET", "/suggestions")).json();
    expect(list).toMatchObject({ page: 1, size: 25, total: 5 });
    expect(list.items.map((s: { status: string }) => s.status)).toEqual(doc.components.schemas.SuggestionStatus.enum);
    expect((await send("GET", "/suggestions?size=7")).status).toBe(400);
    const bad = await send("POST", "/suggestions", { area: "x", text });
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields[0].field).toBe("area");
    expect((await send("POST", "/suggestions", { area: "home", text: "curto" })).status).toBe(400);
  });

  it("cria como Recebida no topo e recusa a 11ª do dia com 409; o Professor leva 403", async () => {
    await login("ana@exemplo.com");
    const first = await send("POST", "/suggestions", { area: "home", text: `  ${text}  ` });
    expect(first.status).toBe(201);
    expect(await first.json()).toMatchObject({ area: "home", text, status: "RECEIVED" });
    expect((await (await send("GET", "/suggestions")).json()).items[0].text).toBe(text);
    for (let i = 1; i < 10; i++) expect((await send("POST", "/suggestions", { area: "home", text })).status).toBe(201);
    const over = await send("POST", "/suggestions", { area: "home", text });
    expect(over.status).toBe(409);
    expect((await over.json()).code).toBe("SUGGESTION_LIMIT_REACHED");
    await login("prof@exemplo.com");
    expect((await send("GET", "/suggestions")).status).toBe(403);
    expect((await send("POST", "/suggestions", { area: "home", text })).status).toBe(403);
  });

  it("cleanSuggestionText apara e exige de 10 a 1000 caracteres", () => {
    expect(cleanSuggestionText("  123456789  ")).toBeNull();
    expect(cleanSuggestionText(`  ${"a".repeat(10)}  `)).toBe("a".repeat(10));
    expect(cleanSuggestionText("a".repeat(1001))).toBeNull();
  });
});
