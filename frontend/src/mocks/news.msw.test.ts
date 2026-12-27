import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const send = (method: string, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const seen = async () => (await (await send("GET", "/auth/session")).json()).account.newsSeenUntil;

describe("novidades vistas x OpenAPI (RF-AJU-04)", () => {
  it("sem sessão 401 declarado; com sessão, data inválida 400, e a marca só avança", async () => {
    expect((await send("PUT", "/auth/news-seen", { until: "2026-12-17" })).status).toBe(401);
    expect(Object.keys(openapi.paths["/auth/news-seen"].put.responses)).toEqual(expect.arrayContaining(["204", "400", "401"]));
    await send("POST", "/auth/login", { email: "novidades@exemplo.com", password: "x" });
    expect(await seen()).toBeNull();
    expect((await send("PUT", "/auth/news-seen", { until: "17/12/2026" })).status).toBe(400);
    expect((await send("PUT", "/auth/news-seen", {})).status).toBe(400);
    expect((await send("PUT", "/auth/news-seen", { until: "2026-12-17" })).status).toBe(204);
    expect(await seen()).toBe("2026-12-17");
    expect((await send("PUT", "/auth/news-seen", { until: "2026-12-01" })).status).toBe(204);
    expect(await seen()).toBe("2026-12-17");
  });

  it("o campo da sessão está no contrato e a conta padrão já viu tudo", async () => {
    expect(openapi.components.schemas.AccountView.properties.newsSeenUntil.format).toBe("date");
    await send("POST", "/auth/login", { email: "a@b.c", password: "x" });
    expect(await seen()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
