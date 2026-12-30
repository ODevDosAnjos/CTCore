import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const get = (path: string) => fetch(`/api/v1${path}`);
const post = (path: string, body: unknown) => fetch(`/api/v1${path}`, { method: "POST", headers: json, body: JSON.stringify(body) });
const ADMIN_LINK = "00000000-0000-0000-0000-000000000011";
const STUDENT_LINK = "00000000-0000-0000-0000-000000000012";
const TEACHER_LINK = "00000000-0000-0000-0000-000000000013";
const CLASS = "00000000-0000-0000-0000-000000000601";
const OTHER_CLASS = "00000000-0000-0000-0000-000000000602";
const INACTIVE_CLASS = "00000000-0000-0000-0000-000000000603";
const UNIT = "00000000-0000-0000-0000-000000000021";
const FOREIGN_UNIT = "00000000-0000-0000-0000-000000000022"; // id que não é da academia
const MISSING = "00000000-0000-0000-0000-0000000000de";
const valid = { targetKind: "CLASS", classId: CLASS, type: "GENERAL", title: "Aviso", body: "Texto **importante**", channels: ["EMAIL"] };
const put = (id: string, body: unknown) => fetch(`/api/v1/announcements/${id}`, { method: "PUT", headers: json, body: JSON.stringify(body) });
const fieldOf = async (res: Response) => ((await res.json()).fields as { field: string }[])[0]?.field;

describe("comunicados: novo comunicado x OpenAPI (RF-COM-02, #82, CA27)", () => {
  it("o contrato declara as três rotas e o código do limite, sem rota de imagem", () => {
    expect(Object.keys(openapi.paths["/announcements/targets"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
    expect(Object.keys(openapi.paths["/announcements/preview"].post.responses)).toEqual(expect.arrayContaining(["200", "400", "403", "404"]));
    expect(Object.keys(openapi.paths["/announcements"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "403", "404", "409"]));
    expect(Object.keys(openapi.paths)).not.toContain("/announcements/image");
    expect(Object.keys(openapi.components.schemas.AnnouncementDraft.properties)).not.toContain("imageName");
    expect(openapi.components.schemas.Error.properties.code.enum).toContain("ANNOUNCEMENT_DAILY_LIMIT");
  });

  it("sem sessão 401; Aluno 403 nas três rotas", async () => {
    for (const [method, path] of [["GET", "/announcements/targets"], ["POST", "/announcements/preview"], ["POST", "/announcements"]]) {
      expect((await fetch(`/api/v1${path}`, { method, headers: json })).status, path).toBe(401);
    }
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await get("/announcements/targets")).status).toBe(403);
    expect((await post("/announcements/preview", valid)).status).toBe(403);
    expect((await post("/announcements", valid)).status).toBe(403);
  });

  it("destinos: o Coordenador vê tudo; o Administrador, a unidade da academia; o Professor não acessa (403, issue 904)", async () => {
    await login("ana@exemplo.com");
    const all = await (await get("/announcements/targets")).json();
    expect(all.organization).toBe(true);
    expect(all.units.map((u: { id: string }) => u.id)).toEqual([UNIT]);
    expect(all.classes.map((c: { id: string }) => c.id)).toEqual([CLASS, OTHER_CLASS]);
    expect(all.classes[0]).toMatchObject({ unitId: UNIT });
    expect(all.classes[0]).not.toHaveProperty("groupLink");
    expect(all.modalities.length).toBe(2);
    await login("varios@exemplo.com", ADMIN_LINK);
    const admin = await (await get("/announcements/targets")).json();
    expect(admin.organization).toBe(true);
    expect(admin.units).toHaveLength(1);
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await get("/announcements/targets")).status).toBe(403);
  });

  it("prévia: conta pessoas e canais, PUSH e WhatsApp 400, outro destino 404 e turma desativada 400", async () => {
    await login("ana@exemplo.com");
    expect(await (await post("/announcements/preview", { targetKind: "CLASS", classId: CLASS, channels: ["EMAIL"] })).json()).toEqual({
      recipients: 8, students: 8, adults: 6, guardians: 2, portal: 8, email: 6, channels: ["PORTAL", "EMAIL"],
    });
    const wa = await post("/announcements/preview", { targetKind: "CLASS", classId: OTHER_CLASS, channels: ["WHATSAPP"] });
    expect([wa.status, await fieldOf(wa)]).toEqual([400, "channels"]);
    expect((await (await post("/announcements/preview", { targetKind: "ORGANIZATION" })).json()).recipients).toBe(40);
    const push = await post("/announcements/preview", { targetKind: "UNIT", unitId: UNIT, channels: ["PUSH"] });
    expect([push.status, await fieldOf(push)]).toEqual([400, "channels"]);
    expect((await post("/announcements/preview", { targetKind: "CLASS", classId: MISSING, channels: [] })).status).toBe(404);
    const off = await post("/announcements/preview", { targetKind: "CLASS", classId: INACTIVE_CLASS, channels: [] });
    expect([off.status, await fieldOf(off)]).toEqual([400, "classId"]);
  });

  it("cria enviado e agendado, e o comunicado aparece na lista", async () => {
    await login("ana@exemplo.com");
    const sent = await post("/announcements", valid);
    expect(sent.status).toBe(201);
    expect(await sent.json()).toMatchObject({ status: "SENT", recipients: 8 });
    const later = new Date(Date.now() + 86_400_000).toISOString();
    const scheduled = await post("/announcements", { ...valid, title: "Depois", sendAt: later });
    expect(await scheduled.json()).toMatchObject({ status: "SCHEDULED", recipients: null });
    const items = (await (await get("/announcements?size=100")).json()).items as { title: string; status: string; type: string }[];
    expect(items.find((i) => i.title === "Aviso")).toMatchObject({ status: "SENT", type: "GENERAL" });
    expect(items.find((i) => i.title === "Depois")?.status).toBe("SCHEDULED");
  });

  it("valida os campos: título, texto, tipo, canal, link, data fixa, envio no passado e imagem", async () => {
    await login("ana@exemplo.com");
    const cases: [object, string][] = [
      [{ title: " " }, "title"],
      [{ title: "x".repeat(121) }, "title"],
      [{ body: "" }, "body"],
      [{ body: "x".repeat(2001) }, "body"],
      [{ body: "[clique](javascript:alert(1))" }, "body"],
      [{ type: "NOPE" }, "type"],
      [{ channels: ["PUSH"] }, "channels"],
      [{ pinnedUntil: "2020-01-01" }, "pinnedUntil"],
      [{ sendAt: "2020-01-01T10:00:00Z" }, "sendAt"],
      [{ imageName: "announcement-ab12.png" }, "imageName"],
    ];
    for (const [over, field] of cases) {
      const res = await post("/announcements", { ...valid, ...over });
      expect([res.status, await fieldOf(res)], JSON.stringify(over)).toEqual([400, field]);
    }
    expect((await post("/announcements", { ...valid, body: "[ok](https://exemplo.test)" })).status).toBe(201);
  });

  it("alcance: o Professor não envia (403); o Administrador envia para a academia inteira, e não para uma unidade de fora dela", async () => {
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await post("/announcements", valid)).status).toBe(403);
    expect((await post("/announcements", { ...valid, classId: OTHER_CLASS })).status).toBe(403);
    expect((await post("/announcements", { ...valid, targetKind: "UNIT", unitId: UNIT })).status).toBe(403);
    expect((await post("/announcements", { ...valid, targetKind: "ORGANIZATION" })).status).toBe(403);
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await post("/announcements", { ...valid, targetKind: "ORGANIZATION" })).status).toBe(201);
    expect((await post("/announcements", { ...valid, targetKind: "UNIT", unitId: FOREIGN_UNIT })).status).toBe(403);
    expect((await post("/announcements", { ...valid, targetKind: "UNIT", unitId: UNIT })).status).toBe(201);
    await login("ana@exemplo.com");
    expect((await post("/announcements", { ...valid, targetKind: "ORGANIZATION" })).status).toBe(201);
  });

  it("o 21º comunicado do dia da academia volta 409 ANNOUNCEMENT_DAILY_LIMIT, qualquer que seja o destino", async () => {
    await login("ana@exemplo.com");
    for (let i = 0; i < 19; i++) expect((await post("/announcements", { ...valid, targetKind: "UNIT", unitId: UNIT, classId: undefined, title: `n${i}` })).status).toBe(201);
    // 4 do simulado inicial caem em outros dias; os 19 + 1 chegam a 20
    expect((await post("/announcements", { ...valid, targetKind: "UNIT", unitId: UNIT, classId: undefined })).status).toBe(201);
    const over = await post("/announcements", { ...valid, targetKind: "UNIT", unitId: UNIT, classId: undefined });
    expect(over.status).toBe(409);
    expect((await over.json()).code).toBe("ANNOUNCEMENT_DAILY_LIMIT");
    expect((await post("/announcements", { ...valid, targetKind: "ORGANIZATION" })).status).toBe(409);
  });

});

describe("comunicados x OpenAPI (issue 658): tipos novos e janela do agendamento", () => {
  it("o contrato declara aboutDate e aboutTime no rascunho", () => {
    expect(Object.keys(openapi.components.schemas.AnnouncementDraft.properties)).toEqual(expect.arrayContaining(["aboutDate", "aboutTime"]));
  });

  it("templates trazem EXTRA_CLASS com texto e OTHER vazio; os dois tipos são aceitos", async () => {
    await login("ana@exemplo.com");
    const { templates } = await (await get("/announcements/templates")).json();
    expect(templates.EXTRA_CLASS.title).toBe("Aula avulsa");
    expect(templates.EXTRA_CLASS.body).toContain("{turma}");
    expect(templates.OTHER).toEqual({ title: "", body: "" });
    for (const type of ["EXTRA_CLASS", "OTHER"]) expect((await post("/announcements", { ...valid, type })).status, type).toBe(201);
  });

  it("agendar depois do início da aula é 400 em sendAt; antes passa; about mal formado é 400 no campo", async () => {
    await login("ana@exemplo.com");
    const lesson = { ...valid, aboutDate: "2099-05-10", aboutTime: "19:00" };
    expect(await fieldOf(await post("/announcements", { ...lesson, sendAt: "2099-05-10T19:01:00-03:00" }))).toBe("sendAt");
    expect((await post("/announcements", { ...lesson, sendAt: "2099-05-10T18:59:00-03:00" })).status).toBe(201);
    expect(await fieldOf(await post("/announcements", { ...valid, aboutDate: "2099-05-10", sendAt: "2099-05-10T00:30:00-03:00" }))).toBe("sendAt");
    expect(await fieldOf(await post("/announcements", { ...valid, aboutDate: "10/05/2099", sendAt: "2099-05-01T12:00:00-03:00" }))).toBe("aboutDate");
    expect(await fieldOf(await post("/announcements", { ...valid, aboutTime: "19:00", sendAt: "2099-05-01T12:00:00-03:00" }))).toBe("aboutTime");
  });
});

describe("comunicados: editar o agendado x OpenAPI (RN-COM-06, issue 375)", () => {
  const SENT = "00000000-0000-0000-0000-000000000a01";
  const SCHEDULED = "00000000-0000-0000-0000-000000000a03";
  const edit = { ...valid, title: "Editado", sendAt: "2099-03-01T12:00:00-03:00" };

  it("200 com a prévia e a lista alterada; 400 no campo, 404 e 409 no enviado", async () => {
    expect(Object.keys(openapi.paths["/announcements/{id}"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect((await put(SCHEDULED, edit)).status).toBe(401);
    await login("ana@exemplo.com");
    const res = await put(SCHEDULED, edit);
    expect([res.status, (await res.json()).recipients]).toEqual([200, 8]);
    const items = (await (await get("/announcements?size=100")).json()).items as { id: string; title: string; status: string }[];
    expect(items.find((i) => i.id === SCHEDULED)).toMatchObject({ title: "Editado", status: "SCHEDULED" });
    const noTime = await put(SCHEDULED, { ...edit, sendAt: undefined });
    expect([noTime.status, await fieldOf(noTime)]).toEqual([400, "sendAt"]);
    expect((await put(MISSING, edit)).status).toBe(404);
    const sent = await put(SENT, edit);
    expect([sent.status, (await sent.json()).code]).toEqual([409, "ANNOUNCEMENT_ALREADY_SENT"]);
  });

  it("Professor e Aluno: 403; o Administrador abre para a academia, e não leva para uma unidade de fora dela", async () => {
    await login("varios@exemplo.com", TEACHER_LINK);
    expect((await put(SCHEDULED, edit)).status).toBe(403);
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await put(SCHEDULED, edit)).status).toBe(403);
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await put(SCHEDULED, { ...edit, targetKind: "UNIT", unitId: FOREIGN_UNIT })).status).toBe(403);
    expect((await put(SCHEDULED, { ...edit, targetKind: "ORGANIZATION" })).status).toBe(200);
    expect((await put(SCHEDULED, edit)).status).toBe(200);
  });
});
