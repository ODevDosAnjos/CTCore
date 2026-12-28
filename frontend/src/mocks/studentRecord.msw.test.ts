import { readFileSync } from "node:fs";
import { join } from "node:path";
import { onTestFinished, vi } from "vitest";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const send = (method: string, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const MINOR = "00000000-0000-0000-0000-000000000702";
const GUARDIAN = "00000000-0000-0000-0000-000000000801";

describe("ficha e histórico do aluno x OpenAPI (RF-ALU-03)", () => {
  it("o contrato declara as duas rotas, os esquemas e a chave do Professor", () => {
    expect(Object.keys(openapi.paths["/students/{id}/record"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/students/{id}/history"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
    expect(openapi.components.schemas.TeacherPermissions.required).toContain("studentRecord");
    expect(openapi.components.schemas.Permission.enum).toContain("STUDENT_RECORD");
  });

  it("sem sessão 401; Professor 403; Administrador alcança só a unidade dele (404 fora)", async () => {
    expect((await send("GET", `/students/${MINOR}/record`)).status).toBe(401);
    expect((await send("GET", `/students/${MINOR}/history`)).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("GET", `/students/${MINOR}/record`)).status).toBe(403);
    expect((await send("GET", `/students/${MINOR}/history`)).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await send("GET", `/students/${MINOR}/record`)).status).toBe(200);
    expect((await send("GET", `/students/00000000-0000-0000-0000-0000000009ff/record`)).status).toBe(404);
  });

  it("a ficha tem os campos do esquema e os selos da lista", async () => {
    await login("ana@exemplo.com");
    const record = await (await send("GET", `/students/${MINOR}/record`)).json();
    const schema = openapi.components.schemas.StudentRecord;
    for (const key of schema.required) expect(record).toHaveProperty(key);
    expect(Object.keys(record).every((k) => k in schema.properties)).toBe(true);
    expect(record).toMatchObject({ id: MINOR, minor: true, guardians: [{ guardianId: GUARDIAN, financial: true, access: "PENDING" }] });
    const listed = (await (await send("GET", "/students?q=Menor")).json()).items.find((i: { id: string }) => i.id === MINOR);
    expect(record.seals).toEqual(listed.seals);
    expect(record.age).toBe(listed.age);
    // RF-ORG-08: a gestão recebe a última alteração; o Professor (teste abaixo) não.
    expect(record.lastChange).toEqual({ at: expect.any(String), by: expect.any(String) });
  });

  it("o histórico começa pelo cadastro, a matrícula e a modalidade, acrescenta as ações de responsável (mais recente primeiro) e valida a paginação", async () => {
    // o cadastro do simulado tem data fixa e o padrão é de 12 meses
    vi.setSystemTime(new Date("2026-10-29T12:00:00-03:00"));
    onTestFinished(() => void vi.useRealTimers());
    await login("ana@exemplo.com");
    expect((await send("POST", `/students/${MINOR}/guardians/${GUARDIAN}/invite`)).status).toBe(204);
    const history = await (await send("GET", `/students/${MINOR}/history`)).json();
    expect(history).toMatchObject({ page: 1, size: 25, total: 4 });
    expect(history.items.map((i: { action: string }) => i.action)).toEqual(["student.guardian_invite_resent", "student.modality_added", "student.enrolled", "student.created"]);
    const entry = openapi.components.schemas.StudentHistoryEntry;
    for (const key of entry.required) expect(history.items[0]).toHaveProperty(key);
    expect(history.items[0]).not.toHaveProperty("before");
    expect((await send("GET", `/students/${MINOR}/history?size=7`)).status).toBe(400);
    expect((await send("GET", `/students/${MINOR}/history?page=0`)).status).toBe(400);
  });

  it("a chave studentRecord vem desligada por padrão na configuração da unidade", async () => {
    await login("ana@exemplo.com");
    const unit = await (await send("GET", "/units/00000000-0000-0000-0000-000000000021")).json();
    expect(unit.settings.teacherPermissions).toMatchObject({ studentRecord: false });
  });

  it("o Professor só abre a ficha de aluno de turma dele, com a chave ligada na unidade da turma, e recebe só os campos permitidos (R16, R17)", async () => {
    const ADULT = "00000000-0000-0000-0000-000000000701";
    const CENTRO = "00000000-0000-0000-0000-000000000021";
    const setKeys = async (keys: Record<string, boolean>) => {
      await login("ana@exemplo.com");
      const unit = await (await send("GET", `/units/${CENTRO}`)).json();
      const saved = await fetch(`/api/v1/units/${CENTRO}`, {
        method: "PUT", headers: { ...json, "If-Match": String(unit.version) },
        body: JSON.stringify({ ...unit, settings: { ...unit.settings, teacherPermissions: { ...unit.settings.teacherPermissions, ...keys } } }),
      });
      expect(saved.status).toBe(200);
    };
    await login("ana@exemplo.com");
    // Matricula o adulto na turma 601, titular Ana (o Professor do simulado); o menor segue sem matrícula.
    const enrolled = await send("POST", `/students/${ADULT}/modalities`, {
      modalities: [{ unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: "00000000-0000-0000-0000-000000000601", planId: "00000000-0000-0000-0000-000000000602", dueDay: 5 }],
    });
    expect(enrolled.status).toBe(201);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("GET", `/students/${ADULT}/record`)).status).toBe(403);
    await setKeys({ studentRecord: true, studentContacts: false });
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("GET", `/students/${MINOR}/record`)).status).toBe(404);
    const view = await (await send("GET", `/students/${ADULT}/record`)).json();
    for (const forbidden of ["birthDate", "seals", "cpf", "address", "contact", "emergency", "lastChange"]) expect(view).not.toHaveProperty(forbidden);
    expect(view).toMatchObject({ id: ADULT, name: "Aluno Adulto Fictício" });
    await setKeys({ studentContacts: true });
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    const withContacts = await (await send("GET", `/students/${ADULT}/record`)).json();
    expect(withContacts).toHaveProperty("contact");
    expect(withContacts).not.toHaveProperty("cpf");
  });
});

describe("acesso ao portal e dados do responsável pela ficha x OpenAPI (issue 1178)", () => {
  const ADULT = "00000000-0000-0000-0000-000000000701";
  const DATA = `/students/${MINOR}/guardians/${GUARDIAN}/data`;
  const read = async (path: string) => (await send("GET", path)).json();
  const adult = async (email: string) => {
    const d = await read(`/students/${ADULT}`);
    expect((await send("PUT", `/students/${ADULT}`, { ...d, email })).status).toBe(200);
  };

  it("o contrato declara as rotas, os esquemas e as situações novas", () => {
    const responses = (path: string, method: string) => Object.keys(openapi.paths[path][method].responses);
    expect(responses("/students/{id}/portal-invite", "post")).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409", "429"]));
    expect(responses("/students/{id}/portal-access/remove", "post")).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409"]));
    expect(responses("/students/{id}/guardians/{guardianId}/data", "get")).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(responses("/students/{id}/guardians/{guardianId}/data", "put")).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409", "429"]));
    expect(responses("/students/{id}/guardians/{guardianId}/access/remove", "post")).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409"]));
    const schemas = openapi.components.schemas;
    expect(schemas.StudentGuardianRow.properties.access.enum).toEqual(["PENDING", "ACTIVE", "ENDED", "EXPIRED"]);
    expect(schemas.StudentRecord.properties.portalAccess.enum).toEqual(["PENDING", "ACTIVE", "EXPIRED"]);
  });

  it("aluno adulto: convida o e-mail atual, tira o acesso e o quinto convite do dia dá 429; menor e pendente, 409", async () => {
    expect((await send("POST", `/students/${ADULT}/portal-invite`)).status).toBe(401);
    await login("ana@exemplo.com");
    expect(await (await send("POST", `/students/${ADULT}/portal-invite`)).json()).toEqual({ inviteStatus: "NO_EMAIL" });
    await adult("responsavel1@alfa.test");
    expect(await (await send("POST", `/students/${ADULT}/portal-invite`)).json()).toEqual({ inviteStatus: "EMAIL_IN_USE" });
    await adult("adulto@alfa.test");
    for (let i = 0; i < 4; i++) {
      expect(await (await send("POST", `/students/${ADULT}/portal-invite`)).json()).toEqual({ inviteStatus: "SENT" });
      expect((await read(`/students/${ADULT}/record`)).portalAccess).toBe("PENDING");
      expect((await send("POST", `/students/${ADULT}/portal-invite`)).status).toBe(409);
      expect((await send("POST", `/students/${ADULT}/portal-access/remove`)).status).toBe(200);
      expect(await read(`/students/${ADULT}/record`)).not.toHaveProperty("portalAccess");
    }
    expect((await send("POST", `/students/${ADULT}/portal-invite`)).status).toBe(429);
    expect((await send("POST", `/students/${ADULT}/portal-access/remove`)).status).toBe(409);
    expect((await send("POST", `/students/${MINOR}/portal-invite`)).status).toBe(409);
  });

  it("trocar o e-mail do adulto antes do aceite desfaz o acesso pendente", async () => {
    await login("ana@exemplo.com");
    await adult("um@alfa.test");
    await send("POST", `/students/${ADULT}/portal-invite`);
    await adult("dois@alfa.test");
    expect(await read(`/students/${ADULT}/record`)).not.toHaveProperty("portalAccess");
  });

  it("responsável: lê os dados do esquema, corrige, recusa o que é de outra pessoa e protege o login ativo", async () => {
    await login("ana@exemplo.com");
    const now = await read(DATA);
    expect(Object.keys(now).sort()).toEqual([...openapi.components.schemas.StudentGuardianData.required].sort());
    expect(now).toMatchObject({ cpf: "98765432100", access: "PENDING", canChangeIdentity: true, canChangeEmail: true, canRemoveAccess: false });
    const body = { name: now.name, cpf: now.cpf, email: now.email, phone: now.phone };
    expect((await send("PUT", DATA, { ...body, cpf: "1" })).status).toBe(400);
    const taken = await send("PUT", DATA, { ...body, cpf: "52998224725", email: "novo@alfa.test" });
    expect(taken.status).toBe(200);
    expect((await taken.json()).guardians[0]).toMatchObject({ email: "novo@alfa.test", access: "PENDING" });
    const linked = await (await send("POST", `/students/${MINOR}/guardians`, { name: "Resp Dois", cpf: "11144477735", email: "dois@alfa.test", phone: "21911112222", reason: "GUARDIAN_ADDED" })).json();
    expect(linked.guardians).toHaveLength(2);
    const conflict = await send("PUT", DATA, { ...body, email: "dois@alfa.test" });
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe("GUARDIAN_CONFLICT");
    expect((await send("POST", DATA.replace("/data", "/access/remove"))).status).toBe(409);
    expect((await send("GET", DATA.replace(GUARDIAN, "00000000-0000-0000-0000-0000000009ff"))).status).toBe(404);
  });
});
