import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { concluding } from "./concluding";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = (email: string) => fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const ADULT = "00000000-0000-0000-0000-000000000701";
const MINOR = "00000000-0000-0000-0000-000000000702";
const NOBODY = "00000000-0000-0000-0000-00000000dead";
const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU_ADULTO = "00000000-0000-0000-0000-000000000601";
const JUDO_INFANTIL = "00000000-0000-0000-0000-000000000602";
const day = (plus: number) => new Date(Date.now() + plus * 86_400_000).toISOString().slice(0, 10);
const enroll = async (student: string) => {
  const done = await concluding(send, `/students/${student}/enrollment/conclude`, {
    modalities: [student === MINOR
      ? { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000104", primaryClassId: JUDO_INFANTIL, planId: "00000000-0000-0000-0000-000000000601" }
      : { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: JIU_ADULTO, planId: "00000000-0000-0000-0000-000000000602", dueDay: 5 }],
    units: [{ unitId: CENTRO }],
  });
  expect(done.status).toBe(201);
};
const body = (over: Record<string, unknown> = {}) => ({ requestId: crypto.randomUUID(), unitId: CENTRO, studentIds: [ADULT, MINOR], description: "Kimono A2", amountCents: 25000, dueOn: day(7), ...over });
const post = (b: unknown) => send("POST", "/charges/one-off", b);
const oneOffs = async () => (await (await send("GET", "/charges?type=ONE_OFF")).json()).items as { id: string }[];
// O menor (2014) tem 12 anos no relógio fixo: cabe na turma infantil.
const enrollBoth = async () => {
  await login("ana@exemplo.com");
  await enroll(ADULT);
  await enroll(MINOR);
};

describe("cobrança avulsa em grupo x OpenAPI (issue 1279, RN-COB-11)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("o contrato declara a rota, os códigos e os corpos", () => {
    const op = openapi.paths["/charges/one-off"].post;
    expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(["200", "201", "400", "401", "403", "404", "409", "422"]));
    expect(openapi.components.schemas.OneOffBatchInput.required).toEqual(["requestId", "unitId", "studentIds", "description", "amountCents", "dueOn"]);
    expect(openapi.components.schemas.OneOffBatchResult.required).toEqual(["created", "totalCents"]);
  });

  it("sem sessão é 401", async () => {
    expect((await post(body())).status).toBe(401);
  });

  it("201 com a contagem e o total; repetir o requestId é 200 sem criar de novo; dados diferentes são 409", async () => {
    await enrollBoth();
    const b = body();
    const created = await post(b);
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ created: 2, totalCents: 50000 });
    const again = await post({ ...b, studentIds: [MINOR, ADULT] });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ created: 2, totalCents: 50000 });
    expect((await post({ ...b, amountCents: 25001 })).status).toBe(409);
    expect(await oneOffs()).toHaveLength(2);
  });

  it("400 com o campo: requestId, lista vazia, repetida ou acima do limite e vencimento passado", async () => {
    await enrollBoth();
    const many = (n: number) => Array.from({ length: n }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`);
    const bad: [string, Record<string, unknown>][] = [
      ["requestId", { requestId: undefined }],
      ["unitId", { unitId: undefined }],
      ["description", { description: "  " }],
      ["studentIds", { studentIds: [] }],
      ["studentIds", { studentIds: [ADULT, ADULT] }],
      ["studentIds", { studentIds: many(101) }],
      ["studentIds", { studentIds: many(201), classId: JIU_ADULTO }],
      ["dueOn", { dueOn: day(-2) }],
    ];
    for (const [field, over] of bad) {
      const res = await post(body(over));
      expect(res.status, field).toBe(400);
      expect((await res.json()).fields[0].field).toBe(field);
    }
    expect((await post(body({ studentIds: many(101), classId: JIU_ADULTO }))).status).toBe(404);
    expect(await oneOffs()).toHaveLength(0);
  });

  it("aluno sem matrícula na unidade é 422 sem o nome, e nada é criado", async () => {
    await login("ana@exemplo.com");
    await enroll(ADULT);
    const res = await post(body());
    expect(res.status).toBe(422);
    expect((await res.json()).fields).toEqual([{ field: "studentIds[1]", message: "aluno sem matrícula nesta academia" }]);
    expect((await post(body({ studentIds: [ADULT, NOBODY] }))).status).toBe(404);
    expect((await post(body({ unitId: NOBODY }))).status).toBe(404);
    expect(await oneOffs()).toHaveLength(0);
  });

  it("alvo turma: quem não está nela é 409 com o nome; turma que não é da unidade é 404", async () => {
    await enrollBoth();
    const res = await post(body({ classId: JIU_ADULTO }));
    expect(res.status).toBe(409);
    expect((await res.json()).fields).toEqual([{ field: "studentIds[1]", message: "Aluno Menor Fictício: não está mais nesta turma" }]);
    expect((await post(body({ classId: NOBODY }))).status).toBe(404);
    expect(await oneOffs()).toHaveLength(0);
    expect((await post(body({ classId: JIU_ADULTO, studentIds: [ADULT] }))).status).toBe(201);
  });
});
