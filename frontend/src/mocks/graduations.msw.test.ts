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
