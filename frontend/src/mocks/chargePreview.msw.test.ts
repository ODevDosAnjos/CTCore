import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const ADULT = "00000000-0000-0000-0000-000000000701"; // RN-MAT-23 (#659): o adulto cabe na turma Jiu-Jitsu Adulto
const CENTRO = "00000000-0000-0000-0000-000000000021";
const bjj = (extra: Record<string, unknown> = {}) => ({
  unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602", ...extra,
});
const preview = async () => (await send("GET", `/billing/generation-preview?unitId=${CENTRO}`)).json();
const enroll = async (modality = bjj()) => {
  await login("ana@exemplo.com");
  const done = await send("POST", `/students/${ADULT}/enrollment/conclude`, { modalities: [modality], units: [{ unitId: CENTRO }] });
  expect(done.status).toBe(201);
  return (await done.json()).enrollment.modalities[0].id as string;
};
const next = `/students/${ADULT}/modalities`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-10T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("prévia da geração e ajustes x OpenAPI (RF-COB-03, RN-COB-02, #74, #651)", () => {
  it("o contrato declara o cancelamento e não tem mais trocar vencimento nem gerar adiantado nem o parâmetro days", () => {
    expect(openapi.paths["/students/{id}/modalities/{modalityRowId}/next-charge"]).toBeUndefined();
    expect(openapi.paths["/students/{id}/modalities/{modalityRowId}/charges/advance"]).toBeUndefined();
    expect(openapi.paths["/billing/generation-preview"].get.parameters.map((p: { name: string }) => p.name)).toEqual(["unitId"]);
    expect(openapi.paths["/billing/generation-preview"].get.parameters[0].required).toBe(false);
    expect(Object.keys(openapi.paths["/students/{id}/modalities/{modalityRowId}/next-charge/cancel"].post.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409", "422"]));
  });

  it("prévia vazia sem matrículas, com o mês seguinte; sem unitId vale o alcance; sem sessão 401", async () => {
    expect((await send("GET", `/billing/generation-preview?unitId=${CENTRO}`)).status).toBe(401);
    await login("ana@exemplo.com");
    const empty = await preview();
    expect(Object.keys(empty).sort()).toEqual([...openapi.components.schemas.GenerationPreview.required].sort());
    expect(empty).toMatchObject({ referenceMonth: "2026-07-01", days: [], count: 0, totalCents: 0, skipped: [] });
    expect(await (await send("GET", "/billing/generation-preview")).json()).toEqual(empty);
  });

  it("com dados: a linha vem com os campos do contrato, ajustável, e o total bate", async () => {
    const rowId = await enroll();
    const p = await preview();
    expect(p.count).toBeGreaterThanOrEqual(1);
    const [day] = p.days;
    expect(Object.keys(day.lines[0]).sort()).toEqual([...openapi.components.schemas.GenerationPreviewLine.required].sort());
    expect(day.lines[0]).toMatchObject({ modalityRowId: rowId, adjustable: true, amountCents: 20000 });
    expect(p.totalCents).toBe(p.days.reduce((t: number, d: { totalCents: number }) => t + d.totalCents, 0));
    expect(p.days.flatMap((d: { lines: { adjustable: boolean }[] }) => d.lines).filter((l: { adjustable: boolean }) => l.adjustable)).toHaveLength(1);
    expect(p.previousMonthTotalCents).toBe(20000);
  });

  it("cancelar: 400 sem motivo, 409 com mês diferente do mostrado, 200 grava e a prévia perde a linha; repetir dá 409", async () => {
    const rowId = await enroll();
    const ref = (await preview()).days[0].lines[0].referenceMonth as string;
    const path = `${next}/${rowId}/next-charge/cancel`;
    expect((await send("POST", path, { reason: "OTHER", reasonText: "   " })).status).toBe(400);
    expect((await send("POST", path, { reason: "NOPE" })).status).toBe(400);
    expect((await send("POST", path, { reason: "DUPLICATE", referenceMonth: "1999-01-01" })).status).toBe(409);
    expect((await send("POST", `${next}/00000000-0000-0000-0000-00000000dead/next-charge/cancel`, { reason: "DUPLICATE" })).status).toBe(404);
    const ok = await send("POST", path, { reason: "OTHER", reasonText: " Aluno viajando ", referenceMonth: ref });
    expect(ok.status).toBe(200);
    expect(Object.keys(await ok.json()).sort()).toEqual([...openapi.components.schemas.NextChargeCanceled.required].sort());
    expect((await preview()).days).toEqual([]);
    expect((await send("POST", path, { reason: "DUPLICATE", referenceMonth: ref })).status).toBe(409);
  });

  it("bolsa de 100%: aparece em não cobrados e cancelar dá 422", async () => {
    const rowId = await enroll(bjj({ benefit: { type: "PERCENT", value: 100, reason: "Bolsa", decidedBy: "Mestre" } }));
    const p = await preview();
    expect(p.days).toEqual([]);
    expect(p.skipped).toHaveLength(1);
    expect(p.skipped[0]).toMatchObject({ reason: "FULL_BENEFIT", studentId: ADULT });
    expect((await send("POST", `${next}/${rowId}/next-charge/cancel`, { reason: "DUPLICATE" })).status).toBe(422);
  });

  it("issue 915: sem unitId soma as unidades, com o nome de cada uma; encerramento pedido no mês sai do total e vem em skipped", async () => {
    const rowId = await enroll();
    const all = await (await send("GET", "/billing/generation-preview")).json();
    expect(all).toEqual(await preview());
    expect(all.days[0].lines[0].unit).toBe("Unidade Centro");
    vi.setSystemTime(new Date("2026-07-10T15:00:00Z"));
    expect((await send("POST", `${next}/${rowId}/end`, { reason: "OTHER", reasonText: "Mudança" })).status).toBeLessThan(300);
    const after = await preview();
    expect(after.count).toBe(0);
    expect(after.skipped).toEqual([expect.objectContaining({ reason: "MODALITY_ENDED", unit: "Unidade Centro" })]);
    expect(Object.keys(after.skipped[0]).sort()).toEqual([...openapi.components.schemas.GenerationPreview.properties.skipped.items.required].sort());
    vi.setSystemTime(new Date("2026-08-10T15:00:00Z"));
    expect((await preview()).skipped).toEqual([]);
  });

  it("Administrador vê a própria unidade e recebe prévia vazia de outra", async () => {
    await enroll();
    await login("varios@exemplo.com");
    await send("PUT", "/auth/session/link", { linkId: "00000000-0000-0000-0000-000000000011" });
    expect((await preview()).count).toBeGreaterThanOrEqual(1);
    const other = await (await send("GET", "/billing/generation-preview?unitId=00000000-0000-0000-0000-000000000022")).json();
    expect(other.count).toBe(0);
  });
});

describe("prévia da geração: um dia só, o da unidade, gerado no dia 1º (#479, #651 CA10)", () => {
  it("o contrato exige os campos; o dia é o da unidade, gera em 1º do mês seguinte e a diferença é com o mês corrente", async () => {
    const schema = openapi.components.schemas.GenerationPreview;
    expect(schema.required).toContain("referenceMonth");
    expect(schema.required).not.toContain("alreadyGeneratedCents");
    expect(schema.properties.days.items.required).toEqual(expect.arrayContaining(["generatesOn", "previousTotalCents"]));
    await enroll();
    const p = await preview();
    expect(p.days).toHaveLength(1);
    const [day] = p.days;
    expect(day).toMatchObject({ dueOn: "2026-07-10", generatesOn: "2026-07-01", previousTotalCents: p.previousMonthTotalCents });
    expect(day.lines[0].referenceMonth).toBe("2026-07-01");
  });
});
