import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { addDays, sundayOf, todayIso } from "@/features/agenda/agendaDates";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const week = () => `from=${sundayOf(todayIso())}&to=${addDays(sundayOf(todayIso()), 6)}`;
const get = (query: string) => fetch(`/api/v1/agenda?${query}`);

// #688: data fixa (terça, mesma semana do dia sem aula do mock, 27/11/2026); só Date, para não parar o MSW.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("agenda x OpenAPI (RF-AGE-01, CA17)", () => {
  it("sem sessão 401; contrato declara 200, 400, 401, 403 e 404", async () => {
    expect((await get(week())).status).toBe(401);
    expect(Object.keys(openapi.paths["/agenda"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
  });

  it("Coordenador: envelope e aula no formato do contrato, dia sem aula fixo (27/11) e as aulas dele canceladas", async () => {
    await login("ana@exemplo.com");
    const data = await (await get(week())).json();
    expect(Object.keys(data).sort()).toEqual([...openapi.components.schemas.Agenda.required].sort());
    expect(data.lessons.length).toBeGreaterThan(0);
    expect(Object.keys(data.lessons[0]).sort()).toEqual([...openapi.components.schemas.AgendaLesson.required].sort());
    expect(Object.keys(data.noClassDays[0]).sort()).toEqual([...openapi.components.schemas.NoClassDay.required].sort());
    expect(data.noClassDays[0].startsOn).toBe("2026-11-27");
    const holiday = data.lessons.filter((l: { date: string }) => l.date === "2026-11-27");
    expect(holiday.every((l: { status: string }) => l.status === "CANCELLED")).toBe(true);
    expect(data.lessons.filter((l: { date: string; status: string }) => l.date === todayIso() && l.status === "CANCELLED")).toEqual([]); // hoje não é dia sem aula
    const dates = data.lessons.map((l: { date: string; startsAt: string }) => l.date + l.startsAt);
    expect(dates).toEqual([...dates].sort());
    expect(JSON.stringify(data)).not.toMatch(/espera|presen|frequ/i);
  });

  it.each([
    ["2026-12-02T15:00:00Z", "2026-11-30", "2026-12-06", "2026-12-04"], // CA3: quarta
    ["2026-11-29T15:00:00Z", "2026-11-23", "2026-11-29", "2026-11-27"], // CA4: domingo
  ])("dia sem aula acompanha o relógio (%s)", async (now, from, to, friday) => {
    vi.setSystemTime(new Date(now));
    await login("ana@exemplo.com");
    const data = await (await get(`from=${from}&to=${to}`)).json();
    expect(data.noClassDays[0].startsOn).toBe(friday);
    const lessons = data.lessons.filter((l: { date: string }) => l.date === friday);
    expect(lessons.every((l: { status: string }) => l.status === "CANCELLED")).toBe(true);
    if (friday === "2026-12-04") expect((await (await get("from=2026-11-23&to=2026-11-29")).json()).noClassDays).toEqual([]);
  });

  it("filtros por professor e modalidade combinam; id desconhecido devolve lista vazia", async () => {
    await login("ana@exemplo.com");
    const all = await (await get(week())).json();
    const modality = all.lessons[0].modality.id;
    const only = await (await get(`${week()}&modalityId=${modality}`)).json();
    expect(only.lessons.length).toBeGreaterThan(0);
    expect(only.lessons.every((l: { modality: { id: string } }) => l.modality.id === modality)).toBe(true);
    expect((await (await get(`${week()}&teacherId=00000000-0000-0000-0000-0000000009ff`)).json()).lessons).toEqual([]);
  });

  it("issue 655 CA6: o filtro de modalidade traz só as modalidades que a unidade escolhida oferece", async () => {
    await login("ana@exemplo.com");
    const names = async (unitId: string) => (await (await get(`${week()}&unitId=${unitId}`)).json()).modalities.map((m: { name: string }) => m.name);
    // Boxe é modalidade da organização, mas a Unidade Centro não a oferece (a turma de Boxe é da Norte): fica de fora.
    expect(await names("00000000-0000-0000-0000-000000000021")).toEqual(["Jiu-Jitsu", "Judô"]);
  });

  it("parâmetros inválidos dão 400 com o campo; unidade fora do alcance 404; Administrador e Professor veem; portal 403", async () => {
    await login("ana@exemplo.com");
    for (const [query, field] of [["from=2026-13-01&to=2026-12-01", "from"], [`from=2026-03-10&to=2026-03-09`, "to"], [`from=2026-03-01&to=2026-04-01`, "to"], ["to=2026-03-01", "from"]]) {
      const res = await get(query);
      expect(res.status).toBe(400);
      expect((await res.json()).fields[0].field).toBe(field);
    }
    expect((await get(`${week()}&unitId=00000000-0000-0000-0000-0000000009ff`)).status).toBe(404);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await get(week())).status).toBe(200);
    expect((await get(`${week()}&unitId=00000000-0000-0000-0000-000000000022`)).status).toBe(404);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await get(week())).status).toBe(200);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await get(week())).status).toBe(403);
  });
});

describe("agenda do Professor (RN-AGE-07)", () => {
  const ana = "00000000-0000-0000-0000-000000000501";
  type L = { id: string; class: { name: string } | null; teacher: { id: string }; canEdit: boolean; canCancel: boolean };
  const next = () => `from=${addDays(todayIso(), 1)}&to=${addDays(todayIso(), 14)}`;
  const lessons = async (q = week()): Promise<L[]> => (await (await get(q)).json()).lessons;

  it("Professor lista só as dele; Coordenação e Administrador listam todas", async () => {
    await login("prof@exemplo.com");
    const mine = await lessons();
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.some((l) => l.class?.name === "Judô Infantil")).toBe(false);
    expect(mine.every((l) => l.class?.name === "Jiu-Jitsu Adulto" || l.teacher.id === ana)).toBe(true);
    for (const email of ["ana@exemplo.com", "admin@exemplo.com"]) {
      await login(email);
      expect((await lessons()).some((l) => l.class?.name === "Judô Infantil")).toBe(true);
    }
  });

  it("detalhe alheio 404, o dele 200 com canEdit e canCancel; filtro por outro professor vem vazio", async () => {
    await login("ana@exemplo.com");
    const other = (await lessons(next())).find((l) => l.class?.name === "Judô Infantil")!;
    await login("prof@exemplo.com");
    const own = (await lessons(next())).find((l) => l.canEdit)!;
    expect(own.canCancel).toBe(true);
    expect((await fetch(`/api/v1/agenda/lessons/${other.id}`)).status).toBe(404);
    const res = await fetch(`/api/v1/agenda/lessons/${own.id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ canEdit: true, canCancel: true });
    expect(await lessons(`${next()}&teacherId=00000000-0000-0000-0000-0000000009ff`)).toEqual([]);
  });
});

describe("painel da aula x OpenAPI (RF-AGE-02)", () => {
  const lessonOf = async (
    pick: (l: { substitute: boolean }) => boolean = () => true,
  ) => {
    const all = (
      await (
        await get(
          `from=${addDays(todayIso(), 1)}&to=${addDays(todayIso(), 14)}`,
        )
      ).json()
    ).lessons;
    return all.find(pick);
  };

  it("sem sessão 401; contrato declara 200, 400, 401, 403 e 404", async () => {
    expect((await fetch("/api/v1/agenda/lessons/x")).status).toBe(401);
    expect(
      Object.keys(openapi.paths["/agenda/lessons/{id}"].get.responses),
    ).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
  });

  it("Coordenador: corpo no formato do contrato; titular só na substituição; Professor sem canViewClass", async () => {
    await login("ana@exemplo.com");
    const plain = await lessonOf((l) => !l.substitute && (l as unknown as { class: { name: string } }).class?.name === "Jiu-Jitsu Adulto");
    const res = await fetch(`/api/v1/agenda/lessons/${plain.id}`);
    expect(res.status).toBe(200);
    const detail = await res.json();
    expect(Object.keys(detail).sort()).toEqual(
      [...openapi.components.schemas.LessonDetail.required].sort(),
    );
    expect(detail).toMatchObject({
      head: null,
      activeStudents: 0,
      trialClasses: 0,
      canViewClass: true,
    });
    expect(JSON.stringify(detail)).not.toMatch(/espera|presen|frequ/i);
    const sub = await lessonOf((l) => l.substitute);
    const swapped = await (
      await fetch(`/api/v1/agenda/lessons/${sub.id}`)
    ).json();
    expect(swapped.head).not.toBeNull();
    expect(swapped.head.id).not.toBe(swapped.teacher.id);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect(
      (await (await fetch(`/api/v1/agenda/lessons/${plain.id}`)).json())
        .canViewClass,
    ).toBe(false);
  });

  it("id desconhecido 404; portal 403", async () => {
    await login("ana@exemplo.com");
    expect((await fetch("/api/v1/agenda/lessons/inexistente")).status).toBe(
      404,
    );
    const known = await lessonOf();
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await fetch(`/api/v1/agenda/lessons/${known.id}`)).status).toBe(
      403,
    );
  });
});

describe("editar e cancelar aula x OpenAPI (RF-AGE-03)", () => {
  const send = (method: string, path: string, body: unknown) =>
    fetch(`/api/v1/agenda/lessons/${path}`, { method, headers: json, body: JSON.stringify(body) });
  const future = async () => {
    const all = (await (await get(`from=${addDays(todayIso(), 1)}&to=${addDays(todayIso(), 14)}`)).json()).lessons;
    return all.find((l: { substitute: boolean }) => !l.substitute);
  };
  const edit = (l: { date: string; teacher: { id: string } }, over: object = {}) => ({
    scope: "THIS",
    date: l.date,
    startsAt: "06:00",
    endsAt: "07:00",
    teacherId: l.teacher.id,
    ...over,
  });

  it("contrato declara PUT e POST com 200, 400, 401, 403, 404, 409 e 422; sem sessão 401", async () => {
    for (const op of [openapi.paths["/agenda/lessons/{id}"].put, openapi.paths["/agenda/lessons/{id}/cancel"].post]) {
      expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409", "422"]));
    }
    expect((await send("PUT", "x", {})).status).toBe(401);
    expect((await send("POST", "x/cancel", {})).status).toBe(401);
  });

  it("editar: formato do contrato, horário novo, professor da substituição e validações", async () => {
    await login("ana@exemplo.com");
    const l = await future();
    const res = await send("PUT", l.id, edit(l));
    expect(res.status).toBe(200);
    const d = await res.json();
    expect(Object.keys(d).sort()).toEqual([...openapi.components.schemas.LessonDetail.required].sort());
    expect(d.startsAt).toBe("06:00");
    const other = (await (await get(week())).json()).teachers.find((t: { id: string }) => t.id !== l.teacher.id);
    const swapped = await (await send("PUT", l.id, edit(l, { teacherId: other.id }))).json();
    expect(swapped).toMatchObject({ substitute: true, teacher: { id: other.id } });
    expect(swapped.head).not.toBeNull();
    expect((await send("PUT", l.id, edit(l, { endsAt: "05:00" }))).status).toBe(400);
    expect((await send("PUT", l.id, edit(l, { scope: "ALL" }))).status).toBe(400);
    expect((await send("PUT", l.id, edit(l, { date: addDays(todayIso(), -3) }))).status).toBe(400);
    const bad = await send("PUT", l.id, edit(l, { teacherId: "00000000-0000-0000-0000-0000000009ff" }));
    expect(bad.status).toBe(422);
    expect((await bad.json()).fields[0].field).toBe("teacherId");
    expect((await send("PUT", "inexistente", edit(l))).status).toBe(404);
  });

  it("cancelar: motivo, texto só em Outro, 409 na repetição e o motivo aparece no painel e na lista", async () => {
    await login("ana@exemplo.com");
    const l = await future();
    expect((await send("POST", `${l.id}/cancel`, { reason: "OTHER", channels: [] })).status).toBe(400);
    expect((await send("POST", `${l.id}/cancel`, { reason: "HOLIDAY", channels: ["SMS"] })).status).toBe(400);
    const res = await send("POST", `${l.id}/cancel`, { reason: "HOLIDAY", reasonText: "ignorado", channels: ["EMAIL"] });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "CANCELLED", cancelReasonCode: "HOLIDAY", cancelReason: null, canEdit: false, canCancel: false });
    expect((await send("POST", `${l.id}/cancel`, { reason: "HOLIDAY", channels: [] })).status).toBe(409);
    expect((await send("PUT", l.id, edit(l))).status).toBe(409);
    const listed = (await (await get(`from=${l.date}&to=${l.date}`)).json()).lessons.find((x: { id: string }) => x.id === l.id);
    expect(listed.cancelReasonCode).toBe("HOLIDAY");
    const another = (await (await get(`from=${addDays(todayIso(), 1)}&to=${addDays(todayIso(), 14)}`)).json()).lessons.find((x: { status: string }) => x.status === "SCHEDULED");
    const other = await (await send("POST", `${another.id}/cancel`, { reason: "OTHER", reasonText: "Chuva", channels: [] })).json();
    expect(other).toMatchObject({ cancelReasonCode: "OTHER", cancelReason: "Chuva" });
    expect(JSON.stringify(other)).not.toMatch(/espera|presen|frequ/i);
  });

  it("portal 403", async () => {
    await login("ana@exemplo.com");
    const l = await future();
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await send("PUT", l.id, edit(l))).status).toBe(403);
    expect((await send("POST", `${l.id}/cancel`, { reason: "HOLIDAY", channels: [] })).status).toBe(403);
  });
});

describe("aula avulsa x OpenAPI (RF-AGE-04)", () => {
  const create = (body: object) => fetch("/api/v1/agenda/lessons", { method: "POST", headers: json, body: JSON.stringify(body) });
  const setup = async () => {
    await login("ana@exemplo.com");
    const view = await (await get(week())).json();
    const lesson = view.lessons[0];
    return {
      unitId: view.unit.id as string,
      modalityId: lesson.modality.id as string,
      teacherId: lesson.teacher.id as string,
      modalityName: lesson.modality.name as string,
      body: (over: object = {}) => ({ unitId: view.unit.id, modalityId: lesson.modality.id, date: addDays(todayIso(), 3), startsAt: "10:00", endsAt: "11:30", teacherId: lesson.teacher.id, ...over }),
    };
  };

  it("contrato declara a rota; sem sessão 401; portal 403", async () => {
    expect(Object.keys(openapi.paths["/agenda/lessons"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403", "404", "422"]));
    expect((await create({})).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await create({})).status).toBe(403);
  });

  // issue 655 (D1): o título é gerado, "<Modalidade> · dd/MM"; um título enviado é ignorado.
  const titled = (name: string, iso: string) => `${name} · ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

  it("cria, devolve o painel no formato do contrato e a aula entra na agenda com o título gerado e class nulo", async () => {
    const s = await setup();
    const date = addDays(todayIso(), 3);
    const res = await create(s.body({ date, title: "Seminário" }));
    expect(res.status).toBe(201);
    const detail = await res.json();
    expect(Object.keys(detail).sort()).toEqual([...openapi.components.schemas.LessonDetail.required].sort());
    expect(detail).toMatchObject({ class: null, title: titled(s.modalityName, date), visibilityClass: null, head: null, substitute: false, status: "SCHEDULED", canViewClass: false });
    const listed = (await (await get(`from=${sundayOf(date)}&to=${addDays(sundayOf(date), 6)}&unitId=${s.unitId}&modalityId=${s.modalityId}`)).json()).lessons.find((l: { id: string }) => l.id === detail.id);
    expect(Object.keys(listed).sort()).toEqual([...openapi.components.schemas.AgendaLesson.required].sort());
    expect(listed).toMatchObject({ class: null, title: titled(s.modalityName, date) });
    expect((await fetch(`/api/v1/agenda/lessons/${detail.id}`)).status).toBe(200);
    expect(JSON.stringify(detail)).not.toMatch(/espera|presen|frequ/i);
  });

  it("validações com o campo; 422 para professor e modalidade; FOLLOWING em avulsa 400; cancela", async () => {
    const s = await setup();
    for (const [over, status, field] of [
      // issue 655 CA10: turma de visibilidade de outra modalidade
      [{ visibilityClassId: s.modalityId.endsWith("0103") ? "00000000-0000-0000-0000-000000000602" : "00000000-0000-0000-0000-000000000601" }, 422, "visibilityClassId"],
      [{ endsAt: "09:00" }, 400, "endsAt"],
      [{ date: addDays(todayIso(), -1) }, 400, "date"],
      [{ teacherId: "00000000-0000-0000-0000-0000000009ff" }, 422, "teacherId"],
      [{ modalityId: "00000000-0000-0000-0000-0000000009ff" }, 422, "modalityId"],
    ] as const) {
      const res = await create(s.body(over));
      expect(res.status).toBe(status);
      expect((await res.json()).fields[0].field).toBe(field);
    }
    expect((await create(s.body({ unitId: "00000000-0000-0000-0000-0000000009ff" }))).status).toBe(404);
    const id = (await (await create(s.body())).json()).id;
    const put = (scope: string) => fetch(`/api/v1/agenda/lessons/${id}`, { method: "PUT", headers: json, body: JSON.stringify({ scope, date: addDays(todayIso(), 4), startsAt: "11:00", endsAt: "12:00", teacherId: s.teacherId }) });
    expect((await put("FOLLOWING")).status).toBe(400);
    expect(await (await put("THIS")).json()).toMatchObject({ date: addDays(todayIso(), 4), substitute: false, title: titled(s.modalityName, addDays(todayIso(), 4)) });
    const cancelled = await fetch(`/api/v1/agenda/lessons/${id}/cancel`, { method: "POST", headers: json, body: JSON.stringify({ reason: "HOLIDAY", channels: [] }) });
    expect((await cancelled.json()).status).toBe("CANCELLED");
  });

  it("CA18 (#1182): professor inativado sai das aulas que ainda não começaram; as passadas mantêm o nome; editar escolhe outro", async () => {
    await login("ana@exemplo.com");
    const joao = "00000000-0000-0000-0000-000000000502";
    const head = (await (await fetch(`/api/v1/teachers/${joao}`)).json()) as { name: string };
    const range = `from=${addDays(todayIso(), -7)}&to=${addDays(todayIso(), 14)}`;
    type Row = { id: string; date: string; startsAt: string; endsAt: string; status: string; class: { name: string }; teacher: { id: string; name: string } | null };
    const kids = async () => ((await (await get(range)).json()).lessons as Row[]).filter((l) => l.class?.name === "Judô Infantil");
    expect((await kids()).every((l) => l.teacher?.id === joao)).toBe(true);
    expect((await fetch(`/api/v1/teachers/${joao}/deactivate`, { method: "POST", headers: json, body: JSON.stringify({ reason: "RESIGNED" }) })).status).toBe(200);
    const after = await kids();
    const ahead = after.filter((l) => l.date > todayIso());
    const past = after.filter((l) => l.date < todayIso());
    expect(ahead.length).toBeGreaterThan(0);
    expect(past.length).toBeGreaterThan(0);
    expect(ahead.every((l) => l.teacher === null)).toBe(true);
    expect(past.every((l) => l.teacher?.name === head.name)).toBe(true);
    expect(openapi.components.schemas.AgendaLesson.properties.teacher.nullable).toBe(true);
    const open = ahead.find((l) => l.status === "SCHEDULED")!;
    const chosen = (await (await get(range)).json()).teachers[0] as { id: string };
    const saved = await fetch(`/api/v1/agenda/lessons/${open.id}`, { method: "PUT", headers: json, body: JSON.stringify({ scope: "THIS", date: open.date, startsAt: open.startsAt, endsAt: open.endsAt, teacherId: chosen.id }) });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ teacher: { id: chosen.id }, substitute: true });
  });
});
