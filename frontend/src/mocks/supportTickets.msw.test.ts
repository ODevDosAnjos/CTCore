import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { resetSupportTickets, supportTickets, SUPPORT_TICKET_LIMIT } from "./supportTickets";

const doc = parse(readFileSync("../docs/openapi.yaml", "utf8"));
const send = (body: unknown) => fetch("/api/v1/support-tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "segredo123" }) });

describe("MSW de chamados × OpenAPI (RF-AJU-05)", () => {
  beforeEach(resetSupportTickets);

  it("a rota e os limites batem com o contrato", () => {
    expect(Object.keys(doc.paths["/support-tickets"])).toEqual(["post"]);
    expect(doc.components.schemas.SupportTicketInput.properties.message.maxLength).toBe(2000);
    expect(SUPPORT_TICKET_LIMIT).toBe(10);
  });

  it("RN-SUP-01: a equipe abre com ou sem texto; o que foge do formato volta 400 e nada é gravado", async () => {
    await login("prof@exemplo.com");
    expect((await send({ screen: "/agenda", errorCode: "abc-1", message: "  oi  " })).status).toBe(201);
    expect((await send({ screen: "/" })).status).toBe(201);
    expect(supportTickets().map((r) => [r.screen, r.errorCode, r.message])).toEqual([["/agenda", "abc-1", "oi"], ["/", null, null]]);
    for (const body of [{ screen: "/alunos?nome=ana" }, { screen: "/", errorCode: "a b" }, { screen: "/", message: "x".repeat(2001) }]) expect((await send(body)).status).toBe(400);
    expect(supportTickets()).toHaveLength(2);
  });

  it("RN-SUP-03: sem sessão 401; o Aluno leva 403; o 11º do dia leva 409", async () => {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    expect((await send({ screen: "/" })).status).toBe(401);
    await login("aluno@exemplo.com");
    expect((await send({ screen: "/" })).status).toBe(403);
    await login("ana@exemplo.com");
    for (let i = 0; i < SUPPORT_TICKET_LIMIT; i++) expect((await send({ screen: "/" })).status).toBe(201);
    const over = await send({ screen: "/" });
    expect(over.status).toBe(409);
    expect((await over.json()).code).toBe("SUPPORT_TICKET_LIMIT_REACHED");
  });
});
