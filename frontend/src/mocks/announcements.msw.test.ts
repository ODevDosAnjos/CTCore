import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const send = (method: string, path: string) => fetch(`/api/v1${path}`, { method, headers: json });
const ADMIN_LINK = "00000000-0000-0000-0000-000000000011";
const STUDENT_LINK = "00000000-0000-0000-0000-000000000012";
const TEACHER_LINK = "00000000-0000-0000-0000-000000000013";
const MISSING = "00000000-0000-0000-0000-0000000000de";
const SENT_CLASS = "00000000-0000-0000-0000-000000000a01";
const SENT_ALL = "00000000-0000-0000-0000-000000000a02";
const SCHEDULED_UNIT = "00000000-0000-0000-0000-000000000a03";
const SCHEDULED_TEACHER = "00000000-0000-0000-0000-000000000a04";
const CLASS = "00000000-0000-0000-0000-000000000601";
const titles = async (query = "") => ((await (await send("GET", `/announcements${query}`)).json()).items as { title: string }[]).map((i) => i.title);

describe("comunicados x OpenAPI (RF-COM-01, #81, CA13)", () => {
  it("1112 CA1, CA2: o GET do agendado tem os campos do contrato e os erros da edição; a lista marca editable", async () => {
    const path = `/announcements/${SCHEDULED_UNIT}`;
    expect((await send("GET", path)).status).toBe(401);
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await send("GET", path)).status).toBe(403);
    await login("ana@exemplo.com");
    const body = await (await send("GET", path)).json();
    expect(Object.keys(body).sort()).toEqual([...openapi.components.schemas.AnnouncementEditable.required].sort());
    expect(body).toMatchObject({ targetKind: "UNIT", studentIds: null, sendAt: "2099-01-01T12:00:00Z" });
    expect((await send("GET", `/announcements/${MISSING}`)).status).toBe(404);
    expect((await (await send("GET", `/announcements/${SENT_CLASS}`)).json()).code).toBe("ANNOUNCEMENT_ALREADY_SENT");
    expect((await send("GET", "/announcements/targets")).status).toBe(200);
    const items = (await (await send("GET", "/announcements")).json()).items as { status: string; editable: boolean }[];
    expect(items.map((i) => i.editable)).toEqual(items.map((i) => i.status === "SCHEDULED"));
  });

  it("o contrato declara as duas rotas, os esquemas e o código de erro", () => {
    expect(Object.keys(openapi.paths["/announcements"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/announcements/{id}"].delete.responses)).toEqual(expect.arrayContaining(["204", "401", "403", "404", "409"]));
    expect(openapi.components.schemas.AnnouncementType.enum).toHaveLength(7);
    expect(openapi.components.schemas.AnnouncementItem.required).toEqual(expect.arrayContaining(["target", "status", "recipients", "reads"]));
    expect(openapi.components.schemas.Error.properties.code.enum).toContain("ANNOUNCEMENT_ALREADY_SENT");
  });

  it("sem sessão 401; Aluno 403 nas duas rotas; filtros inválidos 400; unidade desconhecida 404", async () => {
    expect((await send("GET", "/announcements")).status).toBe(401);
    expect((await send("DELETE", `/announcements/${SCHEDULED_UNIT}`)).status).toBe(401);
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await send("GET", "/announcements")).status).toBe(403);
    expect((await send("DELETE", `/announcements/${SCHEDULED_UNIT}`)).status).toBe(403);
    await login("ana@exemplo.com");
    for (const bad of ["?type=NOPE", "?from=2026-10-11&to=2026-10-10", "?from=ontem", "?sort=body,asc", "?size=10", "?classId=x"]) {
      expect((await send("GET", `/announcements${bad}`)).status, bad).toBe(400);
    }
    expect((await send("GET", `/announcements?unitId=${MISSING}`)).status).toBe(404);
  });

  it("o Coordenador vê tudo, do mais recente ao mais antigo, com recipients nulo e reads 0 no agendado", async () => {
    await login("ana@exemplo.com");
    const body = await (await send("GET", "/announcements")).json();
    expect(body.total).toBe(4);
    expect(body.items.map((i: { id: string }) => i.id)).toEqual([SCHEDULED_TEACHER, SCHEDULED_UNIT, SENT_ALL, SENT_CLASS]);
    expect(body.items[1]).toMatchObject({ status: "SCHEDULED", recipients: null, reads: 0, target: { kind: "UNIT", name: "Unidade Centro" } });
    expect(body.items[2]).toMatchObject({ status: "SENT", recipients: 40, reads: 18, target: { kind: "ORGANIZATION", id: null, name: null } });
    expect(body.items[3]).toMatchObject({ author: "Ana", type: "CANCELED_CLASS", target: { kind: "CLASS", name: "Jiu-Jitsu Adulto" } });
    expect(await titles("?sort=title,asc")).toEqual(["Aula de sexta cancelada", "Novo horário a partir de novembro", "Professor substituto", "Recesso de fim de ano"]);
  });

  it("filtra por tipo, turma e período (na data da unidade, inclusive nos extremos)", async () => {
    await login("ana@exemplo.com");
    expect(await titles("?type=GENERAL")).toEqual(["Recesso de fim de ano"]);
    expect(await titles(`?classId=${CLASS}`)).toEqual(["Professor substituto", "Aula de sexta cancelada"]);
    expect(await titles("?from=2026-10-20&to=2026-10-22")).toEqual(["Recesso de fim de ano", "Aula de sexta cancelada"]);
    expect(await titles("?from=2026-10-21&to=2026-10-21")).toEqual([]);
    expect(await titles("?from=2099-01-01")).toEqual(["Professor substituto", "Novo horário a partir de novembro"]);
  });

  it("o Administrador vê os da unidade dele e o da academia inteira; o Professor vê o que enviou e o da turma dele", async () => {
    await login("varios@exemplo.com", ADMIN_LINK);
    expect(await titles()).toEqual(["Professor substituto", "Novo horário a partir de novembro", "Recesso de fim de ano", "Aula de sexta cancelada"]);
    const management = (await (await send("GET", "/announcements")).json()).items;
    expect(management.every((i: { body: null }) => i.body === null)).toBe(true);
    await login("varios@exemplo.com", TEACHER_LINK);
    // Issue 1188 (RN-COM-01): o agendado ("Professor substituto") só aparece depois de enviado; o enviado vem com o texto, sem os sinais.
    expect(await titles()).toEqual(["Aula de sexta cancelada"]);
    const [sent] = (await (await send("GET", "/announcements")).json()).items;
    expect(sent.body).toBe("Atenção: não haverá aula na sexta.\n- O treino volta na segunda\n- Veja o calendário (https://exemplo.test/calendario)");
    expect(openapi.components.schemas.AnnouncementItem.properties.body.nullable).toBe(true);
  });

  it("cancela o agendado (204), o enviado dá 409, repetir dá 404; o Professor não cancela (403, issue 904)", async () => {
    await login("ana@exemplo.com");
    const sent = await send("DELETE", `/announcements/${SENT_CLASS}`);
    expect(sent.status).toBe(409);
    expect((await sent.json()).code).toBe("ANNOUNCEMENT_ALREADY_SENT");
    expect((await send("DELETE", `/announcements/${MISSING}`)).status).toBe(404);
    expect((await send("DELETE", `/announcements/${SCHEDULED_UNIT}`)).status).toBe(204);
    expect((await send("DELETE", `/announcements/${SCHEDULED_UNIT}`)).status).toBe(404);
    expect(await titles()).not.toContain("Novo horário a partir de novembro");
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await send("DELETE", `/announcements/${SENT_ALL}`)).status).toBe(403);
    expect((await send("DELETE", `/announcements/${SCHEDULED_TEACHER}`)).status).toBe(403);
  });
});

describe("comunicados x OpenAPI (#491): pinnedUntil, estimatedRecipients, adults/guardians e daily-limit", () => {
  const UNIT = "00000000-0000-0000-0000-000000000021";
  const get = async (path: string) => (await send("GET", path)).json();

  it("o contrato declara os campos e a rota novos", () => {
    expect(openapi.components.schemas.AnnouncementItem.properties).toHaveProperty("pinnedUntil");
    expect(openapi.components.schemas.AnnouncementItem.properties).toHaveProperty("estimatedRecipients");
    expect(openapi.components.schemas.AnnouncementPreview.required).toEqual(expect.arrayContaining(["students", "adults", "guardians"]));
    expect(Object.keys(openapi.paths["/announcements/daily-limit"].get.responses)).toEqual(["200", "401", "403"]);
  });

  it("a lista traz pinnedUntil (nulo) e estimatedRecipients só no agendado", async () => {
    await login("ana@exemplo.com");
    const items = (await get("/announcements")).items as { status: string; pinnedUntil: string | null; estimatedRecipients: number | null }[];
    expect(items.filter((i) => i.status === "SENT").every((i) => i.estimatedRecipients === null && i.pinnedUntil === null)).toBe(true);
    expect(items.filter((i) => i.status === "SCHEDULED").every((i) => Number.isInteger(i.estimatedRecipients))).toBe(true);
  });

  it("a prévia separa adultos e responsáveis (somam recipients)", async () => {
    await login("ana@exemplo.com");
    const res = await fetch("/api/v1/announcements/preview", { method: "POST", headers: json, body: JSON.stringify({ targetKind: "UNIT", unitId: UNIT, channels: [] }) });
    const p = await res.json();
    expect(p.adults + p.guardians).toBe(p.recipients);
    expect(p.guardians).toBeGreaterThan(0);
  });

  it("1268: daily-limit é o da academia, para Coordenador e Administrador; 401 sem sessão e 403 no portal e ao Professor", async () => {
    expect((await send("GET", "/announcements/daily-limit")).status).toBe(401);
    await login("ana@exemplo.com");
    expect(await get("/announcements/daily-limit")).toEqual({ used: 0, limit: 20 });
    await login("varios@exemplo.com", ADMIN_LINK);
    expect(await get("/announcements/daily-limit")).toEqual({ used: 0, limit: 20 });
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await send("GET", "/announcements/daily-limit")).status).toBe(403);
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await send("GET", "/announcements/daily-limit")).status).toBe(403);
  });

  it("1268: o Administrador envia para a academia inteira; o Professor, não", async () => {
    const preview = () => fetch("/api/v1/announcements/preview", { method: "POST", headers: json, body: JSON.stringify({ targetKind: "ORGANIZATION", channels: [] }) });
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await preview()).status).toBe(200);
    expect((await get("/announcements/targets")).organization).toBe(true);
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await preview()).status).toBe(403);
  });
});

describe("comunicados x OpenAPI (issue 658): autor, modalidade, autores e tipos novos", () => {
  const ANA = "00000000-0000-0000-0000-000000000001";
  const VERA = "00000000-0000-0000-0000-000000000009";

  it("o contrato declara os filtros, a rota de autores e os sete tipos", () => {
    const names = openapi.paths["/announcements"].get.parameters.map((p: { name?: string }) => p.name);
    expect(names).toEqual(expect.arrayContaining(["authorId", "modalityId"]));
    expect(Object.keys(openapi.paths["/announcements/authors"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
    expect(openapi.components.schemas.AnnouncementAuthors.properties.items.items.required).toEqual(["id", "name"]);
    expect(openapi.components.schemas.AnnouncementType.enum).toEqual(expect.arrayContaining(["EXTRA_CLASS", "OTHER"]));
  });

  it("filtra por autor e por modalidade (a da turma do destino); id inválido 400", async () => {
    await login("ana@exemplo.com");
    expect(await titles(`?authorId=${VERA}`)).toEqual(["Professor substituto"]);
    expect(await titles(`?authorId=${ANA},${VERA}`)).toHaveLength(4);
    const targets = await (await send("GET", "/announcements/targets")).json();
    const modality = targets.classes.find((c: { id: string }) => c.id === CLASS).modalityId;
    expect(await titles(`?modalityId=${modality}`)).toEqual(["Professor substituto", "Aula de sexta cancelada"]);
    expect(await titles(`?modalityId=${modality}&authorId=${ANA}`)).toEqual(["Aula de sexta cancelada"]);
    for (const bad of ["?authorId=x", "?modalityId=x"]) expect((await send("GET", `/announcements${bad}`)).status, bad).toBe(400);
  });

  it("autores no alcance da lista, por nome; 401 sem sessão e 403 no portal", async () => {
    expect((await send("GET", "/announcements/authors")).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await (await send("GET", "/announcements/authors")).json()).items).toEqual([{ id: ANA, name: "Ana" }, { id: VERA, name: "Vera" }]);
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await send("GET", "/announcements/authors")).status).toBe(403);
  });
});
