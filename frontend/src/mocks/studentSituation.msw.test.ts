import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

import { resetMockSession, setScenarios } from "./handlers";
import { ID } from "./cenarios/alunos";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const login = () => send("POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });

// RF-INA-02, RN-INA-06 (#1277): o mock do bloqueio, da pausa, da reativação e das acumuladas segue o contrato.
describe("situação do aluno x OpenAPI", () => {
  const studentIds = [ID.bruno, ID.carla];
  beforeEach(async () => {
    setScenarios(true);
    resetMockSession();
    await login();
  });

  it("o contrato declara as rotas novas e a inativação saiu", () => {
    for (const [path, codes] of [
      ["/students/block", ["200", "400", "401", "403", "404"]],
      ["/students/{id}/block", ["200", "400", "401", "403", "404", "409"]],
      ["/students/reactivation", ["200", "400", "401", "403", "404", "409"]],
      ["/students/reactivation/preview", ["200", "400", "401", "403", "404"]],
      ["/students/pause/preview", ["200", "400", "401", "403", "404"]],
      ["/students/pause", ["200", "400", "401", "403", "404", "409", "422"]],
      ["/students/accumulated-charges/preview", ["200", "400", "401", "403", "404"]],
      ["/students/accumulated-charges/cancel", ["200", "400", "401", "403", "404", "409"]],
    ] as const) expect(Object.keys(openapi.paths[path].post.responses)).toEqual(expect.arrayContaining([...codes]));
    expect(openapi.paths["/students/inactivation"]).toBeUndefined();
  });

  it("bloqueia e reativa vários, contando quem não muda", async () => {
    const ids = { studentIds, reason: "FINANCIAL" };
    expect(await (await send("POST", "/students/block", ids)).json()).toEqual({ changed: 2, unchanged: 0 });
    expect(await (await send("POST", "/students/block", ids)).json()).toEqual({ changed: 0, unchanged: 2 });
    expect((await send("POST", "/students/block", { ...ids, reason: "TRAVEL" })).status).toBe(400);
    const back = await (await send("POST", "/students/reactivation/preview", { studentIds })).json();
    expect(Object.keys(back).sort()).toEqual([...openapi.components.schemas.ReactivationPreview.required].sort());
    const again = { ...ids, reason: "AGREEMENT" };
    expect((await send("POST", "/students/reactivation", again)).status).toBe(400);
    expect((await send("POST", "/students/reactivation", { ...again, totalCents: back.totalCents + 1 })).status).toBe(409);
    expect(await (await send("POST", "/students/reactivation", { ...again, totalCents: back.totalCents })).json()).toEqual({ changed: 2, unchanged: 0 });
  });

  it("pausa com prévia, muda a data e a pausada volta na reativação", async () => {
    const on = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
    const terms = { studentIds: [ID.bruno], returnsOn: on, mode: "NO_CHARGE" };
    const preview = await (await send("POST", "/students/pause/preview", terms)).json();
    expect(Object.keys(preview).sort()).toEqual([...openapi.components.schemas.PausePreview.required].sort());
    expect(preview.students[0].blocker).toBeNull();
    const charges = preview.students[0].charges.map((c: { chargeId: string }) => ({ chargeId: c.chargeId, action: "CANCEL" }));
    expect((await send("POST", "/students/pause/preview", { ...terms, returnsOn: "2000-01-01" })).status).toBe(400);
    expect((await send("POST", "/students/pause/preview", { ...terms, mode: "FREE" })).status).toBe(400);
    expect((await send("POST", "/students/pause", { ...terms, charges, reason: "FINANCIAL" })).status).toBe(400);
    expect((await send("POST", "/students/pause", { ...terms, charges, reason: "TRAVEL", mode: "REDUCED" })).status).toBe(400);
    expect((await send("POST", "/students/pause", { ...terms, charges, reason: "TRAVEL", mode: "REDUCED", amountCents: 9_999_999 })).status).toBe(422);
    expect((await send("POST", "/students/pause", { ...terms, charges: [...charges, { chargeId: "x", action: "KEEP" }], reason: "TRAVEL" })).status).toBe(409);
    expect(await (await send("POST", "/students/pause", { ...terms, charges, reason: "TRAVEL" })).json()).toEqual({ changed: 1, unchanged: 0 });
    expect(await (await send("POST", "/students/pause", { ...terms, charges: [], reason: "TRAVEL" })).json()).toEqual({ changed: 0, unchanged: 1 });

    const record = await (await send("GET", `/students/${ID.bruno}/enrollment`)).json();
    const row = record.modalities.find((m: { status: string }) => m.status === "PAUSED");
    expect([record.status, row.returnsOn]).toEqual(["PAUSED", on]);
    const path = `/students/${ID.bruno}/modalities/${row.id}/pause`;
    const later = new Date(Date.now() + 70 * 86_400_000).toISOString().slice(0, 10);
    const change = await (await send("GET", `${path}/preview?returnsOn=${later}`)).json();
    expect(Object.keys(change).sort()).toEqual([...openapi.components.schemas.PauseChangePreview.required].sort());
    expect((await send("GET", `${path}/preview?returnsOn=2000-01-01`)).status).toBe(400);
    const entering = change.charges.map((c: { chargeId: string }) => ({ chargeId: c.chargeId, action: "CANCEL" }));
    expect((await send("PUT", path, { returnsOn: on, charges: [] })).status).toBe(422);
    expect((await send("PUT", path, { returnsOn: "2000-01-01", charges: [] })).status).toBe(400);
    expect((await send("PUT", path, { returnsOn: later, charges: [...entering, { chargeId: "x", action: "KEEP" }] })).status).toBe(409);
    expect((await (await send("PUT", path, { returnsOn: later, charges: entering })).json()).modalities.find((m: { id: string }) => m.id === row.id).returnsOn).toBe(later);

    const back = await (await send("POST", "/students/reactivation/preview", { studentIds: [ID.bruno] })).json();
    await send("POST", "/students/reactivation", { studentIds: [ID.bruno], reason: "AGREEMENT", totalCents: back.totalCents });
    expect((await (await send("GET", `/students/${ID.bruno}/enrollment`)).json()).status).toBe("ACTIVE");
    expect((await send("GET", `${path}/preview?returnsOn=${later}`)).status).toBe(409);
  });

  it("a prévia das acumuladas soma as vencidas, e o cancelamento exige o mesmo total", async () => {
    const preview = await (await send("POST", "/students/accumulated-charges/preview", { studentIds })).json();
    expect(Object.keys(preview).sort()).toEqual([...openapi.components.schemas.AccumulatedChargesPreview.required].sort());
    const body = { studentIds, reason: "AGREEMENT" };
    expect((await send("POST", "/students/accumulated-charges/cancel", { ...body, totalCents: preview.totalCents + 1 })).status).toBe(409);
    const done = await (await send("POST", "/students/accumulated-charges/cancel", { ...body, totalCents: preview.totalCents })).json();
    expect(done.canceled).toBe(preview.count);
    expect((await (await send("POST", "/students/accumulated-charges/preview", { studentIds })).json()).count).toBe(0);
  });
});
