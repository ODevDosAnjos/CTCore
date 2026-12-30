import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { addDays, todayIso } from "@/features/agenda/agendaDates";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const schemas = openapi.components.schemas;
const json = { "Content-Type": "application/json" };
const UNIT = "00000000-0000-0000-0000-000000000021";
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1/no-class-days${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const day = (over: Record<string, unknown> = {}) => ({ startsOn: addDays(todayIso(), 3), endsOn: addDays(todayIso(), 3), reason: "VACATION", ...over });
const keys = (o: object) => Object.keys(o).sort();

// Data fixa: quinta, 01/04/2027, meio-dia em São Paulo; Tiradentes (quarta, 21/04) cai dentro dos 56 dias da Agenda. Só Date, para não parar o MSW.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-01T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("no-class-days x OpenAPI (RF-AGE-05, CA18; issue 909)", () => {
  it("contrato declara as rotas com os status do servidor; a lista e o skip-notice saíram", () => {
    const p = openapi.paths;
    expect(p["/no-class-days"].get).toBeUndefined();
    expect(p["/no-class-days/{id}/skip-notice"]).toBeUndefined();
    expect(Object.keys(p["/no-class-days"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403", "404", "409", "422"]));
    expect(Object.keys(p["/no-class-days/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(p["/no-class-days/preview"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "403", "404"]));
    expect(Object.keys(p["/no-class-days/{id}"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "404", "409"]));
    expect(Object.keys(p["/no-class-days/{id}"].delete.responses)).toEqual(expect.arrayContaining(["204", "404", "409"]));
  });

  it("GET por id: sem sessão 401; Professor e portal 403; feriado e dia fora do alcance 404", async () => {
    expect((await send("GET", "/00000000-0000-0000-0000-0000000009ff")).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await send("GET", "/00000000-0000-0000-0000-0000000009ff")).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("GET", "/00000000-0000-0000-0000-0000000009ff")).status).toBe(403);
    await login("ana@exemplo.com");
    expect((await send("GET", "/00000000-0000-0000-0000-0000000009ff")).status).toBe(404);
    const [made] = await (await send("POST", "", day())).json();
    const got = await send("GET", `/${made.id}`);
    expect(got.status).toBe(200);
    expect(await got.json()).toMatchObject({ id: made.id, origin: "COORDINATOR" });
  });

  it("Agenda traz o feriado automático com id e origem HOLIDAY (RN-AGE-09); ele não tem painel, não se edita nem se desfaz", async () => {
    await login("ana@exemplo.com");
    // Tiradentes (quarta, 21/04/2027) cancela a aula de turma com o código HOLIDAY e sombreia o dia.
    const agenda = await (await fetch(`/api/v1/agenda?from=2027-04-18&to=2027-04-24&unitId=${UNIT}`)).json();
    const lesson = agenda.lessons.find((l: { date: string }) => l.date === "2027-04-21");
    expect(lesson).toMatchObject({ status: "CANCELLED", cancelReasonCode: "HOLIDAY", cancelReason: "Tiradentes" });
    const holiday = agenda.noClassDays.find((d: { startsOn: string }) => d.startsOn === "2027-04-21");
    expect(holiday).toMatchObject({ endsOn: "2027-04-21", reason: "Tiradentes", origin: "HOLIDAY" });
    expect((await send("GET", `/${holiday.id}`)).status).toBe(404);
    expect((await send("PUT", `/${holiday.id}`, day())).status).toBe(409);
    expect((await send("DELETE", `/${holiday.id}`)).status).toBe(409);
  });

  it("Dar Aula Mesmo Assim: a aula volta a Agendada; 409 na segunda vez; Professor 403", async () => {
    await login("ana@exemplo.com");
    const agenda = await (await fetch(`/api/v1/agenda?from=2027-04-18&to=2027-04-24&unitId=${UNIT}`)).json();
    const { id } = agenda.lessons.find((l: { date: string }) => l.date === "2027-04-21");
    const teach = () => fetch(`/api/v1/agenda/lessons/${id}/teach-anyway`, { method: "POST" });
    const detail = await (await fetch(`/api/v1/agenda/lessons/${id}`)).json();
    expect(detail.canTeachAnyway).toBe(true);
    const res = await teach();
    expect(res.status).toBe(200);
    const taught = await res.json();
    expect(keys(taught)).toEqual(expect.arrayContaining([...schemas.LessonDetail.required]));
    expect(taught).toMatchObject({ status: "SCHEDULED", cancelReasonCode: null, canTeachAnyway: false });
    expect((await teach()).status).toBe(409);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await teach()).status).toBe(403);
  });

  it("prévia traz as aulas e o POST seguinte cancela o mesmo número, sem gravar antes; o aviso já sai na criação", async () => {
    await login("ana@exemplo.com");
    const start = addDays(todayIso(), 1);
    const end = addDays(todayIso(), 7);
    const q = `?startsOn=${start}&endsOn=${end}`;
    const preview = await (await send("GET", `/preview${q}`)).json();
    expect(keys(preview)).toEqual([...schemas.NoClassDayPreview.required].sort());
    const lessons = preview.units[0].lessons;
    expect(lessons.length).toBeGreaterThan(0);
    expect(keys(lessons[0])).toEqual([...schemas.NoClassDayPreviewLesson.required].sort());
    const before = await (await fetch(`/api/v1/agenda?from=${start}&to=${end}&unitId=${UNIT}`)).json();
    expect(before.noClassDays.some((d: { origin: string }) => d.origin === "COORDINATOR")).toBe(false);
    const [created] = await (await send("POST", "", day({ startsOn: start, endsOn: end }))).json();
    expect(created.cancelledLessons).toBe(lessons.length);
    expect(created.origin).toBe("COORDINATOR");
    expect(created.notice.status).toBe("SENT");
    const agenda = await (await fetch(`/api/v1/agenda?from=${start}&to=${end}&unitId=${UNIT}`)).json();
    expect(agenda.noClassDays.some((d: { reason: string; id: string }) => d.reason === "Férias" && d.id === created.id)).toBe(true);
    expect(agenda.lessons.filter((l: { status: string }) => l.status === "CANCELLED")).toHaveLength(lessons.length);
    expect(JSON.stringify(created)).not.toMatch(/espera|presen|frequ/i);
  });

  it("validação como no servidor: 400 com o campo, 404, 422 e 409", async () => {
    await login("ana@exemplo.com");
    const cases: [Record<string, unknown>, string][] = [
      [{ reason: " " }, "reason"],
      [{ reason: "OTHER", reasonText: "x".repeat(201) }, "reasonText"],
      [{ reason: "NOPE" }, "reason"],
      [{ startsOn: "2026-13-40" }, "startsOn"],
      [{ endsOn: addDays(todayIso(), 1) }, "endsOn"],
      [{ startsOn: addDays(todayIso(), -1) }, "startsOn"],
      [{ endsOn: addDays(todayIso(), 95) }, "endsOn"],
    ];
    for (const [over, field] of cases) {
      const res = await send("POST", "", day(over));
      expect(res.status, field).toBe(400);
      expect((await res.json()).fields[0].field).toBe(field);
    }
    // issue 1268: unidade no corpo é ignorada; o recesso vai para a da academia.
    const far = addDays(todayIso(), 10);
    const [ignored] = await (await send("POST", "", day({ unitIds: ["00000000-0000-0000-0000-0000000009ff"], startsOn: far, endsOn: far }))).json();
    expect(ignored.unit.id).toBe(UNIT);
    expect((await send("POST", "", day({ classIds: ["00000000-0000-0000-0000-000000000603"] }))).status).toBe(422);
    expect((await send("POST", "", day({ classIds: ["00000000-0000-0000-0000-0000000009ff"] }))).status).toBe(404);
    expect((await send("POST", "", day())).status).toBe(201);
    expect((await send("POST", "", day())).status).toBe(409);
  });

  it("Administrador lança só na unidade dele, com origem UNIT; unidade mandada no corpo não muda o destino (issue 1268)", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    const res = await send("POST", "", day({ unitIds: ["00000000-0000-0000-0000-000000000022"] }));
    expect(res.status).toBe(201);
    const made = await res.json();
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ unit: { id: UNIT }, origin: "UNIT" });
  });

  it("edita e desfaz dia futuro; dia que já começou 409; inexistente 404", async () => {
    await login("ana@exemplo.com");
    const [made] = await (await send("POST", "", day())).json();
    const classId = "00000000-0000-0000-0000-000000000601";
    const edited = await send("PUT", `/${made.id}`, day({ reason: "MAINTENANCE", classIds: [classId], startsOn: addDays(todayIso(), 5), endsOn: addDays(todayIso(), 5) }));
    expect(edited.status).toBe(200);
    const item = await edited.json();
    expect(item.reason).toBe("MAINTENANCE");
    expect(item.allClasses).toBe(false);
    expect(item.classes).toEqual([{ id: classId, name: "Jiu-Jitsu Adulto" }]);
    expect((await send("PUT", `/${made.id}`, day({ reason: "" }))).status).toBe(400);
    expect((await send("PUT", "/00000000-0000-0000-0000-0000000009ff", day())).status).toBe(404);
    expect((await send("DELETE", `/${made.id}`)).status).toBe(204);
    expect((await send("DELETE", `/${made.id}`)).status).toBe(404);
    expect((await send("GET", `/${made.id}`)).status).toBe(404);
  });
});
