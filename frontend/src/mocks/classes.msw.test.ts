import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { MODALITY_STYLES } from "./handlers";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const list = (query = "") => fetch(`/api/v1/classes${query}`);
const names = (data: { items: { name: string }[] }) => data.items.map((i) => i.name);

describe("turmas x OpenAPI (RF-TUR-01, CA11)", () => {
  it("sem sessão responde 401, declarado no contrato", async () => {
    expect((await list()).status).toBe(401);
    expect(Object.keys(openapi.paths["/classes"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403"]));
  });

  it("Coordenador: envelope e linha no formato do contrato, sem link do grupo, ordenadas por nome", async () => {
    await login("ana@exemplo.com");
    const data = await (await list("?sort=name")).json();
    expect(Object.keys(data).sort()).toEqual(["counts", "items", "page", "size", "total"]);
    expect(data.counts).toEqual({ active: 2, inactive: 1 });
    expect(openapi.components.schemas.ClassList.allOf[1].properties.counts.required).toEqual(["active", "inactive"]);
    expect(data).toMatchObject({ page: 1, size: 25, total: 3 });
    expect(names(data)).toEqual(["Boxe Noturno", "Jiu-Jitsu Adulto", "Judô Infantil"]);
    const schema = openapi.components.schemas.ClassRow;
    expect(Object.keys(data.items[0]).sort()).toEqual([...schema.required].sort());
    expect(Object.keys(data.items[1].schedule[0]).sort()).toEqual([...schema.properties.schedule.items.required].sort());
    expect(Object.keys(data.items[1].ageRange).sort()).toEqual([...schema.properties.ageRange.required].sort());
    expect(data.items[0].ageRange).toBeNull();
    expect(JSON.stringify(data)).not.toMatch(/groupLink|email|phone/);
    expect(names(await (await list("?sort=name,desc")).json())[0]).toBe("Judô Infantil");
  });

  it("filtros q (sem acento), professor (titular e auxiliar), dia e situação combinam; valor inválido dá 400", async () => {
    await login("ana@exemplo.com");
    expect(names(await (await list("?q=JUDO")).json())).toEqual(["Judô Infantil"]);
    expect(names(await (await list("?weekday=2")).json())).toEqual(["Judô Infantil"]);
    expect(names(await (await list("?status=INACTIVE")).json())).toEqual(["Boxe Noturno"]);
    expect(names(await (await list("?sort=name&teacherId=00000000-0000-0000-0000-000000000502")).json())).toEqual(["Jiu-Jitsu Adulto", "Judô Infantil"]);
    expect(names(await (await list("?teacherId=00000000-0000-0000-0000-000000000502&weekday=3")).json())).toEqual(["Jiu-Jitsu Adulto"]);
    expect((await list("?weekday=8")).status).toBe(400);
    expect((await list("?status=XYZ")).status).toBe(400);
    expect((await list("?size=10")).status).toBe(400);
    expect((await (await list("?page=2")).json()).items).toEqual([]);
    // counts.active ignora os filtros.
    expect((await (await list("?status=INACTIVE&q=boxe")).json()).counts).toEqual({ active: 2, inactive: 1 });
  });

  it("Administrador vê as turmas da academia; Professor e portal recebem 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect(names(await (await list("?sort=name")).json())).toEqual(["Boxe Noturno", "Jiu-Jitsu Adulto", "Judô Infantil"]);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await list()).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await list()).status).toBe(403);
  });
});

const JJ = "00000000-0000-0000-0000-000000000601";
const JUDO = "00000000-0000-0000-0000-000000000602";
const BOXE = "00000000-0000-0000-0000-000000000603";
const detail = (id: string) => fetch(`/api/v1/classes/${id}`);
const deactivate = (id: string) => fetch(`/api/v1/classes/${id}/deactivate`, { method: "POST" });

describe("painel da turma x OpenAPI (RF-TUR-02, CA10)", () => {
  it("sem sessão 401; contrato declara as duas rotas e o código novo", async () => {
    expect((await detail(JJ)).status).toBe(401);
    expect(Object.keys(openapi.paths["/classes/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/classes/{id}/deactivate"].post.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409"]));
    expect(openapi.components.schemas.Error.properties.code.enum).toContain("HAS_PRIMARY_STUDENTS");
  });

  it("Coordenador: detalhe no formato do contrato, com link só no detalhe e alunos vazios", async () => {
    await login("ana@exemplo.com");
    const data = await (await detail(JJ)).json();
    const schema = openapi.components.schemas.ClassDetail;
    const required = [...openapi.components.schemas.ClassRow.required, ...schema.allOf[1].required].sort();
    expect(Object.keys(data).sort()).toEqual(required);
    expect(data).toMatchObject({ name: "Jiu-Jitsu Adulto", nextClass: expect.objectContaining({ teacher: expect.objectContaining({ name: expect.any(String) }) }), students: [], lastChange: { at: "2026-09-20T13:05:00Z", by: "Carla Mendes" } });
    expect(data.deactivation).toEqual({ allowed: true, blockingStudents: 0, blockingList: [] });
    expect(await (await detail(JUDO)).json()).not.toHaveProperty("groupLink");
    expect((await detail("00000000-0000-0000-0000-0000000009ff")).status).toBe(404);
  });

  it("desativar: ok, repetido 409, com aluno principal 409 HAS_PRIMARY_STUDENTS com a contagem", async () => {
    await login("ana@exemplo.com");
    const blocked = await deactivate(JUDO);
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ code: "HAS_PRIMARY_STUDENTS", fields: [
      { field: "primaryStudents", message: "22" },
      { field: "student", message: "Davi Nogueira · Judô" },
      { field: "student", message: "Nicolas Pereira · Judô" },
    ] });
    const guarded = (await (await detail(JUDO)).json()).deactivation;
    expect(guarded).toMatchObject({ allowed: false, blockingStudents: 22 });
    expect(guarded.blockingList.map((b: { name: string }) => b.name)).toEqual(["Davi Nogueira", "Nicolas Pereira"]);
    const ok = await deactivate(JJ);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ status: "INACTIVE", deactivation: { allowed: false }, lastChange: { by: expect.any(String) } });
    expect((await deactivate(JJ)).status).toBe(409);
    expect((await deactivate(BOXE)).status).toBe(409);
  });

  it("Administrador abre turma da academia (404 em id de fora dela); Professor e portal 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await detail(JJ)).status).toBe(200);
    expect((await detail("00000000-0000-0000-0000-0000000009ff")).status).toBe(404);
    expect((await deactivate("00000000-0000-0000-0000-0000000009ff")).status).toBe(404);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await detail(JJ)).status).toBe(403);
    expect((await deactivate(JJ)).status).toBe(403);
  });
});

const UNIT_CENTRO = "00000000-0000-0000-0000-000000000021";
const JOAO = "00000000-0000-0000-0000-000000000502";
const send = (method: string, url: string, body: unknown) => fetch(`/api/v1${url}`, { method, headers: json, body: JSON.stringify(body) });
const ok = (over: Record<string, unknown> = {}) => ({
  unitId: UNIT_CENTRO,
  modalityId: "",
  schedule: [{ weekday: 5, startsAt: "20:00", endsAt: "21:00" }],
  headTeacherId: JOAO,
  ...over,
});

describe("janela de turma x OpenAPI (RF-TUR-03, CA14)", () => {
  it("contrato declara as três rotas e o esquema de entrada", () => {
    expect(Object.keys(openapi.paths["/classes"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403", "409"]));
    expect(Object.keys(openapi.paths["/classes/{id}"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect(Object.keys(openapi.paths["/classes/options"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
    expect(openapi.components.schemas.ClassInput.required).toEqual(["modalityId", "schedule", "headTeacherId"]);
    expect(openapi.components.schemas.ClassInput.properties).not.toHaveProperty("capacity");
    expect(openapi.components.schemas.ClassInput.properties).not.toHaveProperty("name");
    expect(openapi.components.schemas.ClassInput.properties.level.enum.filter(Boolean)).toEqual(["BEGINNER", "INTERMEDIATE", "ADVANCED", "COMPETITION", "WOMEN"]);
    expect(openapi.components.schemas.ClassChoice.required).toEqual(["code", "name"]);
  });

  it("RN-MOD-05: os estilos do simulado são os da migração", () => {
    const sql = readFileSync(join(process.cwd(), "../backend/src/main/resources/db/migration/V163__class_style_and_level.sql"), "utf8");
    const rows: Record<string, [string, string][]> = {};
    for (const [, modality, code, name] of sql.matchAll(/^\s*\('([^']+)', '([A-Z0-9_]+)', '([^']+)', \d+\)/gm)) (rows[modality] ??= []).push([code, name]);
    expect(MODALITY_STYLES).toEqual(rows);
  });

  it("opções: formato do contrato; Administrador só vê a unidade dele; Professor 403", async () => {
    await login("ana@exemplo.com");
    const all = await (await fetch("/api/v1/classes/options")).json();
    expect(Object.keys(all).sort()).toEqual([...openapi.components.schemas.ClassOptions.required].sort());
    expect(Object.keys(all.units[0]).sort()).toEqual([...openapi.components.schemas.ClassOptions.properties.units.items.required].sort());
    expect(all.units.map((u: { id: string }) => u.id)).toEqual([UNIT_CENTRO]);
    expect(all.units[0].teachers.map((t: { id: string }) => t.id)).not.toContain("00000000-0000-0000-0000-000000000503");
    // issue 656 CA11: feriados de hoje até 56 dias depois, com código e data.
    const limit = new Date(Date.now() + 56 * 86_400_000).toISOString().slice(0, 10);
    expect(all.units[0].holidays.every((h: { code: string; date: string }) => Object.keys(h).sort().join() === "code,date" && h.date < limit)).toBe(true);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await (await fetch("/api/v1/classes/options")).json()).units).toHaveLength(1);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await fetch("/api/v1/classes/options")).status).toBe(403);
  });

  it("cria: 201 com o nome gerado e aparece na lista; erro de campo 400; nome gerado repetido 409 sem campo (issue 656)", async () => {
    await login("ana@exemplo.com");
    const options = await (await fetch("/api/v1/classes/options")).json();
    const modalityId = options.units[0].modalities.find((m: { name: string }) => m.name === "Judô").id;
    const created = await send("POST", "/classes", ok({ modalityId, capacity: 10 })); // issue 1282: tela antiga ainda envia; é ignorada
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body).toMatchObject({ name: "Judô · Sex 20h", style: null, level: null, status: "ACTIVE" });
    expect(body).not.toHaveProperty("capacity");
    expect(body).not.toHaveProperty("overCapacity");
    expect(names(await (await list()).json())).toContain("Judô · Sex 20h");
    const leveled = await send("POST", "/classes", ok({ modalityId, level: "BEGINNER" }));
    expect(leveled.status).toBe(201);
    expect(await leveled.json()).toMatchObject({ name: "Judô · Iniciante · Sex 20h", level: { code: "BEGINNER", name: "Iniciante" } });
    const dup = await send("POST", "/classes", ok({ modalityId, name: "ignorado", schedule: [{ weekday: 5, startsAt: "20:00", endsAt: "22:00" }] }));
    expect(dup.status).toBe(409);
    expect((await dup.json()).fields ?? []).toEqual([]);
    for (const [over, field] of [[{ level: "KIDS" }, "level"], [{ style: "GI" }, "style"], [{ schedule: [] }, "schedule"], [{ headTeacherId: undefined }, "headTeacherId"], [{ headTeacherId: "00000000-0000-0000-0000-000000000503" }, "headTeacherId"]] as const) {
      const bad = await send("POST", "/classes", ok({ modalityId, level: "WOMEN", ...over }));
      expect(bad.status).toBe(400);
      expect((await bad.json()).fields[0].field).toBe(field);
    }
  });

  it("RN-TUR-01 (issue 1282): cada dia tem o próprio horário na criação e na edição; término antes do início dá 400 em schedule", async () => {
    await login("ana@exemplo.com");
    const modalityId = (await (await fetch("/api/v1/classes/options")).json()).units[0].modalities.find((m: { name: string }) => m.name === "Judô").id;
    const schedule = [{ weekday: 1, startsAt: "19:00", endsAt: "20:00" }, { weekday: 5, startsAt: "20:00", endsAt: "22:00" }];
    const created = await send("POST", "/classes", ok({ modalityId, schedule }));
    expect(created.status).toBe(201);
    const klass = await created.json();
    expect(klass.schedule).toEqual(schedule);
    expect(klass.name).toContain("Seg 19h, Sex 20h");
    const edited = await send("PUT", `/classes/${klass.id}`, ok({ modalityId, schedule: [schedule[0], { weekday: 5, startsAt: "21:00", endsAt: "22:00" }] }));
    expect(await edited.json()).toMatchObject({ scheduleChanged: true, name: expect.stringContaining("Seg 19h, Sex 21h") });
    const bad = await send("PUT", `/classes/${klass.id}`, ok({ modalityId, schedule: [schedule[0], { weekday: 5, startsAt: "21:00", endsAt: "21:00" }] }));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ fields: [{ field: "schedule" }] });
  });

  it("RN-TUR-05, RN-PRO-09: titular e auxiliar têm de ensinar a modalidade, as opções trazem modalityIds e tirar a modalidade com turma ativa dá 409", async () => {
    await login("ana@exemplo.com");
    const options = await (await fetch("/api/v1/classes/options")).json();
    const judo = options.units[0].modalities.find((m: { name: string }) => m.name === "Judô").id;
    const boxe = options.units[0].modalities.find((m: { name: string }) => m.name === "Boxe").id;
    const teachers = options.units[0].teachers;
    expect(teachers.every((t: { modalityIds: string[] }) => Array.isArray(t.modalityIds))).toBe(true);
    expect(teachers.find((t: { id: string }) => t.id === JOAO).modalityIds).toContain(judo);
    const bad = await send("POST", "/classes", ok({ modalityId: boxe, name: "Boxe Noite" }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields[0].field).toBe("headTeacherId");
    expect(openapi.components.schemas.ClassOptions.properties.units.items.properties.teachers.items.required).toEqual(["id", "name", "modalityIds"]);

    const refused = await send("PUT", `/teachers/${JOAO}`, { name: "João Pereira", modalities: [{ modalityId: boxe, levelId: null, degree: null }] });
    expect(refused.status).toBe(409);
    const body = await refused.json();
    expect(body.code).toBe("TEACHER_MODALITY_IN_USE");
    expect(body.fields).toEqual([{ field: "class", message: "Jiu-Jitsu Adulto" }, { field: "class", message: "Judô Infantil" }]);
    expect(Object.keys(openapi.paths["/teachers/{id}"].put.responses)).toContain("409");
  });

  it("edita: troca campos, scheduleChanged só quando os horários mudam, desativada 409, Administrador fora do alcance 404/403", async () => {
    await login("ana@exemplo.com");
    const modalityId = (await (await fetch("/api/v1/classes/options")).json()).units[0].modalities.find((m: { name: string }) => m.name === "Judô").id;
    const same = await send("PUT", `/classes/${JJ}`, ok({ modalityId, name: "Jiu-Jitsu Adulto", schedule: [{ weekday: 1, startsAt: "19:00", endsAt: "20:00" }, { weekday: 3, startsAt: "19:00", endsAt: "20:00" }] }));
    expect(same.status).toBe(200);
    expect(await same.json()).toMatchObject({ scheduleChanged: false, head: { id: JOAO }, unit: { id: UNIT_CENTRO } });
    const moved = await send("PUT", `/classes/${JJ}`, ok({ modalityId, name: "Jiu-Jitsu Adulto" }));
    expect(await moved.json()).toMatchObject({ scheduleChanged: true, schedule: [{ weekday: 5 }] });
    expect((await send("PUT", `/classes/${BOXE}`, ok({ modalityId }))).status).toBe(409);
    expect((await send("PUT", "/classes/00000000-0000-0000-0000-0000000009ff", ok({ modalityId }))).status).toBe(404);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await send("PUT", "/classes/00000000-0000-0000-0000-0000000009ff", ok({ modalityId }))).status).toBe(404);
    expect((await send("POST", "/classes", ok({ modalityId, unitId: "00000000-0000-0000-0000-000000000022" }))).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("POST", "/classes", ok({ modalityId }))).status).toBe(403);
  });

  it("CA13 (#1182): turma com aluno não troca de modalidade (409 em modalityId); os outros campos continuam livres", async () => {
    await login("ana@exemplo.com");
    const kids = "00000000-0000-0000-0000-000000000602";
    const row = (await (await list("?q=judo")).json()).items[0];
    const body = { name: row.name, unitId: row.unit.id, ageRangeId: row.ageRange.id, schedule: row.schedule, headTeacherId: row.head.id, assistantIds: [] };
    const options = (await (await fetch("/api/v1/classes/options")).json()).units.find((u: { id: string }) => u.id === row.unit.id);
    const other = options.modalities.find((m: { id: string }) => m.id !== row.modality.id && options.teachers.some((t: { id: string; modalityIds: string[] }) => t.id === row.head.id && t.modalityIds.includes(m.id)));
    const refused = await send("PUT", `/classes/${kids}`, { ...body, modalityId: other.id });
    expect(refused.status).toBe(409);
    expect((await refused.json()).fields[0].field).toBe("modalityId");
    expect((await send("PUT", `/classes/${kids}`, { ...body, modalityId: row.modality.id })).status).toBe(200);
  });
});

describe("turma sem professor ativo no simulado (RN-PRO-05, issue 1185)", () => {
  const ANA = "00000000-0000-0000-0000-000000000501";
  const homeCount = async () => (await (await fetch("/api/v1/home/coordinator")).json()).units.find((u: { id: string }) => u.id === UNIT_CENTRO).classesWithoutHeadCount;

  it("inativar o titular marca a turma na lista, na ficha e no Início e avisa no sino; o novo titular resolve; a desativada nunca conta", async () => {
    expect(openapi.paths["/classes"].get.parameters.map((p: { name?: string }) => p.name)).toContain("withoutActiveHead");
    await login("ana@exemplo.com");
    // Boxe Noturno está desativada, com o titular inativo.
    expect(names(await (await list("?withoutActiveHead=true")).json())).toEqual([]);
    expect(await homeCount()).toBe(0);
    expect((await send("POST", `/teachers/${ANA}/deactivate`, { reason: "RESIGNED" })).status).toBe(200);
    const found = await (await list("?withoutActiveHead=true")).json();
    expect(names(found)).toEqual(["Jiu-Jitsu Adulto"]);
    expect(found.items[0]).toMatchObject({ withoutActiveHead: true, head: { name: "Ana Souza" } });
    expect(await homeCount()).toBe(1);
    const klass = await (await fetch(`/api/v1/classes/${JJ}`)).json();
    expect(klass.withoutActiveHead).toBe(true);
    const notes = (await (await fetch("/api/v1/notifications")).json()).items.filter((n: { type: string }) => n.type === "CLASS_WITHOUT_TEACHER");
    expect(notes).toEqual([expect.objectContaining({ refId: null, params: { classId: JJ, className: "Jiu-Jitsu Adulto", teacherName: "Ana Souza" } })]);
    expect(openapi.components.schemas.NotificationType.enum).toContain("CLASS_WITHOUT_TEACHER");

    const saved = await send("PUT", `/classes/${JJ}`, { modalityId: klass.modality.id, ageRangeId: klass.ageRange.id, schedule: klass.schedule, headTeacherId: JOAO, assistantIds: [] });
    expect(await saved.json()).toMatchObject({ withoutActiveHead: false });
    expect(names(await (await list("?withoutActiveHead=true")).json())).toEqual([]);
    expect(await homeCount()).toBe(0);
  });
});
