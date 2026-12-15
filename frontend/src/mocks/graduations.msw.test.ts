import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const list = (query = "") => fetch(`/api/v1/graduations${query}`);
const body = async (query = "") => (await list(query)).json();
const names = (data: { items: { student: { name: string } }[] }) => data.items.map((i) => i.student.name);

describe("graduações x OpenAPI (RF-GRA-01)", () => {
  it("sem sessão 401; contrato declara rotas, respostas e filtros", async () => {
    expect((await list()).status).toBe(401);
    expect((await fetch("/api/v1/graduations/options")).status).toBe(401);
    const get = openapi.paths["/graduations"].get;
    expect(Object.keys(get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403"]));
    expect(get.parameters.map((p: { name?: string }) => p.name).filter(Boolean)).toEqual(["q", "modalityId", "classId", "levelId", "unitId", "from", "to"]);
  });

  it("CA3, CA4: linhas no formato do contrato, resumo do filtro inteiro, filtros e inválidos 400", async () => {
    await login("ana@exemplo.com");
    const data = await body();
    const required = openapi.components.schemas.GraduationRow.required as string[];
    for (const item of data.items) expect(Object.keys(item).sort()).toEqual([...required].sort());
    expect(data.summary).toEqual({ graduations: 5, degrees: 2, beltChanges: 2 });
    expect((await body("?page=2")).summary).toEqual(data.summary);
    expect(names(await body("?q=joao"))).toEqual(["João Exemplo"]);
    const [first] = data.items;
    expect((await body(`?classId=${first.trainingClass.id}`)).total).toBe(3);
    expect((await body(`?modalityId=${first.modality.id}`)).total).toBe(3);
    const options = await (await fetch("/api/v1/graduations/options")).json();
    const blue = options.modalities[0].levels.find((l: { name: string }) => l.name === "Azul").id;
    expect(names(await body(`?levelId=${blue}`))).toEqual(["Aluno Adulto Fictício", "Marina Exemplo"]);
    expect((await body("?from=2026-06-01&to=2026-08-31")).summary).toEqual({ graduations: 2, degrees: 1, beltChanges: 1 });
    const many = Array.from({ length: 51 }, (_, i) => i).join(",");
    for (const bad of ["?from=2026-10-10&to=2026-10-01", "?from=2024-01-01&to=2025-12-31", `?levelId=${many}`, "?size=10"]) {
      expect((await list(bad)).status).toBe(400);
    }
  });

  it("CA6: Administrador só a unidade dele, também nas opções", async () => {
    await login("admin@exemplo.com");
    const data = await body();
    expect(data.total).toBeGreaterThan(0);
    const units = new Set(data.items.map((i: { unit: { id: string } }) => i.unit.id));
    expect(units).toEqual(new Set(["00000000-0000-0000-0000-000000000021"]));
    expect((await body("?unitId=00000000-0000-0000-0000-000000000022")).total).toBe(0);
    const options = await (await fetch("/api/v1/graduations/options?unitId=00000000-0000-0000-0000-000000000022")).json();
    expect(options.classes).toEqual([]);
  });

  it("CA7: Professor 403 nas duas rotas", async () => {
    await login("prof@exemplo.com");
    expect((await list()).status).toBe(403);
    expect((await fetch("/api/v1/graduations/options")).status).toBe(403);
  });
});

describe("registrar graduação x OpenAPI (RF-GRA-02)", () => {
  const ADULT = "00000000-0000-0000-0000-000000000701";

  const context = (id: string) => fetch(`/api/v1/graduations/context?studentId=${id}`);
  const register = (payload: object) => fetch("/api/v1/graduations", { method: "POST", headers: json, body: JSON.stringify(payload) });
  const today = () => new Date().toISOString().slice(0, 10);
  const payload = async (studentId = ADULT, levelName = "Azul", degree = 3) => {
    const data = await (await context(studentId)).json();
    const [m] = data.modalities;
    const level = m.levels.find((l: { name: string }) => l.name === levelName);
    return { studentId, modalityId: m.id, levelId: level.id, degree, achievedOn: today(), teacherId: m.teachers[0].id };
  };
  const field = async (res: Response) => ((await res.json()) as { fields: { field: string }[] }).fields[0].field;

  it("contexto no formato do contrato; registro aparece primeiro na lista, sem mudar os de partida", async () => {
    expect((await context(ADULT)).status).toBe(401);
    await login("ana@exemplo.com");
    const data = await (await context(ADULT)).json();
    expect(Object.keys(data).sort()).toEqual([...openapi.components.schemas.GraduationContext.required].sort());
    expect(data.notifyDefault).toBe(true);
    expect((await register(await payload())).status).toBe(201);
    const after = await body();
    expect(after.total).toBe(6);
    expect(after.items[0]).toMatchObject({ student: { name: "Aluno Adulto Fictício" }, previous: { name: "Azul", degree: 2 }, current: { name: "Azul", degree: 3 }, registeredBy: expect.any(String) });
  });

  it("CA3, CA4: pular ou voltar pede motivo; repetir e data futura são recusados", async () => {
    await login("ana@exemplo.com");
    for (const [level, degree] of [["Roxa", 0], ["Branca", 4]] as const) {
      const p = await payload(ADULT, level, degree);
      expect(await field(await register(p))).toBe("reason");
      expect(await field(await register({ ...p, reason: "OTHER" }))).toBe("reasonText");
    }
    const next = await payload();
    expect(await field(await register({ ...next, degree: 2 }))).toBe("degree");
    expect(await field(await register({ ...next, achievedOn: "2999-01-01" }))).toBe("achievedOn");
    expect(await field(await register({ ...next, achievedOn: "2001-01-01" }))).toBe("achievedOn");
    expect(await field(await register({ ...next, teacherId: ADULT }))).toBe("teacherId");
    expect((await register({ ...(await payload(ADULT, "Roxa", 0)), reason: "COMPETITION_RESULT" })).status).toBe(201);
  });

  it("CA8: Administrador fora da unidade 404; Professor 403", async () => {
    await login("admin@exemplo.com");
    expect((await context(ADULT)).status).toBe(200);
    expect((await context("00000000-0000-0000-0000-000000000b13")).status).toBe(404);
    await login("prof@exemplo.com");
    expect((await context(ADULT)).status).toBe(403);
    expect((await register({})).status).toBe(403);
  });

  it("CA9: o Início do portal mostra a faixa nova, com \"Nova\" só quando o aviso foi marcado", async () => {
    const home = async (notify: boolean, degree: number) => {
      await login("ana@exemplo.com");
      expect((await register({ ...(await payload(ADULT, "Azul", degree)), notify })).status).toBe(201);
      await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
      const [term] = await (await fetch("/api/v1/portal/term")).json();
      if (term?.term) await fetch(`/api/v1/portal/students/${ADULT}/term-acceptance`, { method: "POST", headers: json, body: JSON.stringify({ version: term.term.version }) });
      const res = await (await fetch("/api/v1/portal/home")).json();
      return res.belts.find((b: { modality: { name: string } }) => b.modality.name === "Jiu-Jitsu");
    };
    expect(await home(false, 3)).toMatchObject({ levelName: "Azul", degree: 3, isNew: false });
    expect(await home(true, 4)).toMatchObject({ levelName: "Azul", degree: 4, isNew: true });
  });
});

describe("graduar vários alunos x OpenAPI (RF-GRA-03)", () => {
  // Relógio fixo, só Date, para não parar o MSW; o handler também lê a data daqui.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  const today = () => new Date().toISOString().slice(0, 10);
  const context = (classId: string) => fetch(`/api/v1/graduations/batch-context?classId=${classId}`);
  const batch = (payload: object) => fetch("/api/v1/graduations/batch", { method: "POST", headers: json, body: JSON.stringify(payload) });
  const classId = async () => (await body()).items[0].trainingClass.id as string;
  type Student = { id: string; name: string; current: { levelId: string; degree: number } };
  const setup = async () => {
    await login("ana@exemplo.com");
    const id = await classId();
    const data = await (await context(id)).json();
    const by = (name: string) => data.students.find((s: Student) => s.name.startsWith(name)) as Student;
    const item = (s: Student, action: string) => ({ studentId: s.id, fromLevelId: s.current.levelId, fromDegree: s.current.degree, action });
    const payload = (items: object[], extra: object = {}) => ({ classId: id, achievedOn: today(), teacherId: data.teachers[0].id, items, ...extra });
    return { id, data, by, item, payload };
  };
  const field = async (res: Response) => ((await res.json()) as { fields: { field: string }[] }).fields[0].field;

  it("CA2, CA6: contexto no formato do contrato, com os alunos graduáveis da turma por nome; sem sessão 401", async () => {
    expect((await context("x")).status).toBe(401);
    expect((await batch({})).status).toBe(401);
    expect(Object.keys(openapi.paths["/graduations/batch"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "403", "404", "409"]));
    expect(Object.keys(openapi.paths["/graduations/batch-context"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "403", "404"]));
    const { data } = await setup();
    expect(Object.keys(data).sort()).toEqual([...openapi.components.schemas.GraduationBatchContext.required].sort());
    expect(data.students.map((s: Student) => s.name)).toEqual(["Aluno Adulto Fictício", "João Exemplo", "Paulo Exemplo"]);
    expect(data.notifyDefault).toBe(true);
    expect(data.teachers.length).toBeGreaterThan(0);
  });

  it("CA1: três alunos de uma vez; a lista e a graduação atual mudam, os de partida ficam", async () => {
    const { id, by, item, payload } = await setup();
    const res = await batch(payload([item(by("Aluno"), "NEXT_DEGREE"), item(by("João"), "NEXT_DEGREE"), item(by("Paulo"), "NEXT_LEVEL")]));
    expect(res.status).toBe(201);
    expect(((await res.json()) as { ids: string[] }).ids).toHaveLength(3);
    expect((await body()).total).toBe(8);
    const after = (await (await context(id)).json()).students as Student[];
    expect(after.map((s) => s.current.degree)).toEqual([3, 1, 0]);
  });

  it("CA2, CA3: grau máximo ou último nível recusa o lote inteiro e aponta o aluno", async () => {
    const { by, item, payload } = await setup();
    const bad = await batch(payload([item(by("Paulo"), "NEXT_DEGREE"), item(by("João"), "NEXT_LEVEL")]));
    expect(bad.status).toBe(400);
    expect(await field(bad)).toBe("items[1]");
    expect((await body()).total).toBe(5);
    expect(await field(await batch(payload([item(by("Paulo"), "FLY")])))).toBe("items[0]");
  });

  it("CA4, CA5, CA6: data futura ou antiga, professor, repetido e turma sem graduação", async () => {
    const { id, by, item, payload } = await setup();
    const one = [item(by("Paulo"), "NEXT_DEGREE")];
    expect(await field(await batch(payload(one, { achievedOn: "2999-01-01" })))).toBe("achievedOn");
    expect(await field(await batch(payload(one, { achievedOn: "2001-01-01" })))).toBe("achievedOn");
    expect(await field(await batch(payload(one, { teacherId: id })))).toBe("teacherId");
    expect(await field(await batch(payload([...one, ...one])))).toBe("items[1]");
    expect(await field(await batch(payload([])))).toBe("items");
    expect((await body()).total).toBe(5);
  });

  it("CA7: o mesmo lote duas vezes grava uma vez só (409 com o nome)", async () => {
    const { by, item, payload } = await setup();
    const send = payload([item(by("Paulo"), "NEXT_DEGREE"), item(by("João"), "NEXT_DEGREE")]);
    expect((await batch(send)).status).toBe(201);
    const again = await batch(send);
    expect(again.status).toBe(409);
    expect(((await again.json()) as { fields: { field: string; message: string }[] }).fields[0]).toMatchObject({ field: "items[0]", message: expect.stringContaining("Paulo") });
    expect((await body()).total).toBe(7);
  });

  it("CA8: Administrador só na unidade dele, Professor 403, turma de fora 404", async () => {
    const { id, by, item, payload } = await setup();
    await login("admin@exemplo.com");
    expect((await context(id)).status).toBe(200);
    expect((await batch(payload([item(by("Paulo"), "NEXT_DEGREE")]))).status).toBe(201);
    expect((await context("00000000-0000-0000-0000-00000000dead")).status).toBe(404);
    await login("prof@exemplo.com");
    expect((await context(id)).status).toBe(403);
    expect((await batch(payload([]))).status).toBe(403);
  });
});

describe("linha do tempo e correção x OpenAPI (RF-GRA-04)", () => {
  const ADULT = "00000000-0000-0000-0000-000000000701";
  const timeline = (id = ADULT) => fetch(`/api/v1/students/${id}/graduations`);
  const correct = (id: string, payload: object) => fetch(`/api/v1/graduations/${id}/correction`, { method: "POST", headers: json, body: JSON.stringify(payload) });
  const field = async (res: Response) => ((await res.json()) as { fields: { field: string }[] }).fields[0].field;
  const setup = async () => {
    await login("ana@exemplo.com");
    const data = await (await timeline()).json();
    const [m] = data.modalities;
    const ctx = await (await fetch(`/api/v1/graduations/context?studentId=${ADULT}`)).json();
    const level = ctx.modalities[0].levels.find((l: { name: string }) => l.name === "Roxa");
    return { data, item: m.items[0], level, ok: { levelId: level.id, degree: 0, achievedOn: "2026-01-05", reason: "WRONG_DATE" } };
  };

  it("contrato: sem sessão 401; Professor sem alcance 404; linha no formato do contrato", async () => {
    expect((await timeline()).status).toBe(401);
    const { data, item } = await setup();
    expect(Object.keys(data).sort()).toEqual([...openapi.components.schemas.StudentGraduationTimeline.required].sort());
    expect(Object.keys(item)).toEqual(expect.arrayContaining(openapi.components.schemas.StudentGraduationTimeline.properties.modalities.items.properties.items.items.required));
    expect(data.canCorrect).toBe(true);
    expect(item).toMatchObject({ degree: 2, level: { name: "Azul" }, corrected: false, correction: false });
    expect(openapi.paths["/graduations/{id}/correction"].post.responses).toHaveProperty("409");
    await login("prof@exemplo.com");
    expect((await timeline("00000000-0000-0000-0000-000000000b13")).status).toBe(404);
  });

  it("CA: a correção cria o registro novo, marca o errado e troca a faixa atual da lista", async () => {
    const { item, ok } = await setup();
    const before = await (await fetch("/api/v1/graduations")).json();
    expect((await correct(item.id, { ...ok, reason: "OTHER", reasonText: "x" })).status).toBe(400);
    expect((await correct(item.id, ok)).status).toBe(201);
    const [m] = (await (await timeline()).json()).modalities;
    expect(m.items.find((i: { id: string }) => i.id === item.id)).toMatchObject({ corrected: true });
    expect(m.items.find((i: { correction: boolean }) => i.correction)).toMatchObject({ level: { name: "Roxa" }, degree: 0, reason: { code: "WRONG_DATE" } });
    const after = await (await fetch("/api/v1/graduations")).json();
    expect(after.total).toBe(before.total);
    expect(after.items.some((i: { id: string }) => i.id === item.id)).toBe(false);
    const history = await (await fetch(`/api/v1/students/${ADULT}/history`)).json();
    expect(history.items[0]).toMatchObject({ action: "student.graduation_corrected", reason: "WRONG_DATE" });
  });

  it("recusas: segunda correção 409, sem mudança, data futura, nível de fora, 404 e perfis", async () => {
    const { item, ok } = await setup();
    expect(await field(await correct(item.id, { ...ok, levelId: item.level.id, degree: item.degree, achievedOn: item.achievedOn }))).toBe("levelId");
    expect(await field(await correct(item.id, { ...ok, achievedOn: "2999-01-01" }))).toBe("achievedOn");
    expect(await field(await correct(item.id, { ...ok, levelId: ADULT }))).toBe("levelId");
    expect(await field(await correct(item.id, { ...ok, reason: undefined }))).toBe("reason");
    expect((await correct(item.id, ok)).status).toBe(201);
    expect((await correct(item.id, ok)).status).toBe(409);
    expect((await correct("00000000-0000-0000-0000-00000000dead", ok)).status).toBe(404);
    await login("prof@exemplo.com");
    expect((await correct(item.id, ok)).status).toBe(403);
  });
});
