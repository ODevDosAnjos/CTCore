import type { UnitReminders } from "@/features/units/useUnitSettings";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const FIRST = "00000000-0000-0000-0000-000000000021";
const SECOND = "00000000-0000-0000-0000-000000000022";
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const current = () => fetch("/api/v1/units/current");
const read = (id: string) => fetch(`/api/v1/units/${id}`);
// Sem versão explícita lê a atual (RNF-15); null omite o If-Match.
const put = async (id: string, body: unknown, ifMatch?: string | null) => {
  const version = ifMatch === undefined ? String((await (await read(id)).json()).version) : ifMatch;
  return fetch(`/api/v1/units/${id}`, { method: "PUT", headers: version === null ? json : { ...json, "If-Match": version }, body: JSON.stringify(body) });
};
const declared = (path: string, method: string) => Object.keys(openapi.paths[path][method].responses);
const keys = (name: string) => Object.keys(openapi.components.schemas[name].properties).sort();

type Body = { cnpj?: string; legalName?: string | null; settings: { dueDay: number; enrollmentFeeEnabled: boolean; enrollmentFeeCents: number; pixKey: string | null; reminders: UnitReminders; remindersEnabled?: boolean; remindersHour?: number; trialLimit?: number; portalRequests?: Record<string, unknown>; onlineMethods?: Record<string, unknown>; pixKeyFallbackEnabled?: boolean } };
const body = (change: (b: Body & Record<string, unknown>) => void = () => {}) => {
  const b = {
    email: "contato@unidade.example", // difere da unidade recém-criada: a primeira gravação sempre muda algo
    settings: {
      dueDay: 15,
      enrollmentFeeEnabled: true,
      enrollmentFeeCents: 15000,
      pixKey: null,
      reminders: {
        before: { enabled: false, days: 7 },
        due: { enabled: true },
        afterFirst: { enabled: true, days: 3 },
        afterSecond: { enabled: false, days: 15 },
      },
      remindersEnabled: true,
      remindersHour: 9,
      trialLimit: 2,
      teacherPermissions: { agendaEdit: false, studentContacts: true, trialClasses: true, studentRecord: true },
      directoryEnabled: true,
      trialLinkEnabled: true,
      selfRegistrationLinkEnabled: true,
      portalRequests: { classChange: true, newModality: true, planChange: true },
      onlineMethods: { pix: true, creditCard: true, debitCard: true, bankSlip: true },
      pixKeyFallbackEnabled: true,
    },
  } as Body & Record<string, unknown>;
  change(b);
  return b;
};

describe("configurações da unidade x OpenAPI (CA22)", () => {
  it("sem sessão as três rotas respondem o 401 do contrato", async () => {
    expect((await current()).status).toBe(401);
    expect((await read(FIRST)).status).toBe(401);
    expect((await put(FIRST, body())).status).toBe(401);
    for (const [path, method] of [["/units/current", "get"], ["/units/{id}", "get"], ["/units/{id}", "put"]] as const) expect(declared(path, method)).toContain("401");
  });

  it("Coordenador: a unidade atual e a leitura trazem as chaves do contrato e o PUT guarda, ordena e não toca no que é só leitura", async () => {
    await login("ana@exemplo.com");
    const unit = await (await current()).json();
    expect(unit.id).toBe(FIRST);
    expect(Object.keys(unit).sort()).toEqual(keys("CurrentUnit"));
    const detail = await (await read(FIRST)).json();
    expect(Object.keys(detail).sort()).toEqual(keys("UnitDetail"));
    expect(Object.keys(detail.settings).sort()).toEqual(keys("UnitSettingsView"));
    expect(detail.settings).not.toHaveProperty("feesCents");

    const saved = await put(FIRST, body((b) => Object.assign(b, { timezone: "Europe/Lisbon", cnpj: "11.222.333/0001-81", postalCode: "01001-000" })));
    expect(saved.status).toBe(200);
    const next = await saved.json();
    expect(next.timezone).toBe("America/Sao_Paulo");
    expect(next).not.toHaveProperty("shortName");
    expect(next.cnpj).toBe("11222333000181");
    expect(next.latitude).toBe(-23.5505);
    expect(next.settings.dueDay).toBe(15);
    expect(next.settings.reminders).toEqual(body().settings.reminders);
    expect(Object.keys(next.settings.reminders).sort()).toEqual(keys("UnitReminders"));
    expect(next.settings.paymentAccount).toBe("NOT_CONNECTED");
    expect(await (await read(FIRST)).json()).toEqual(next);
    expect((await (await put(FIRST, body((b) => (b.settings.enrollmentFeeEnabled = false)))).json()).settings.enrollmentFeeCents).toBe(0);
    // RN-AEX-02: o limite é de cada unidade.
    expect((await (await put(FIRST, body((b) => (b.settings.trialLimit = 3)))).json()).settings.trialLimit).toBe(3);
    expect((await (await read(SECOND)).json()).settings.trialLimit).toBe(2);
    // RN-MAT-16a: chaves dos pedidos pelo portal, de cada unidade, ligadas por padrão.
    expect(Object.keys(next.settings.portalRequests).sort()).toEqual(keys("PortalRequestSwitches"));
    const off = { classChange: true, newModality: false, planChange: true };
    expect((await (await put(FIRST, body((b) => (b.settings.portalRequests = off)))).json()).settings.portalRequests).toEqual(off);
    expect((await (await read(SECOND)).json()).settings.portalRequests).toEqual({ classChange: true, newModality: true, planChange: true });
    // RN-PAG-04a e 17a: meios online e chave Pix de contingência, de cada unidade.
    expect(Object.keys(next.settings.onlineMethods).sort()).toEqual(keys("OnlineMethodSwitches"));
    const onlinePix = { pix: true, creditCard: false, debitCard: false, bankSlip: true };
    const withOnline = await (await put(FIRST, body((b) => { b.settings.onlineMethods = onlinePix; b.settings.pixKeyFallbackEnabled = false; }))).json();
    expect(withOnline.settings).toMatchObject({ onlineMethods: onlinePix, pixKeyFallbackEnabled: false });
    expect((await (await read(SECOND)).json()).settings).toMatchObject({ pixKeyFallbackEnabled: true });
  });

  it("#638 CA4: os limites 1, 30 e 60 passam", async () => {
    await login("ana@exemplo.com");
    for (const [before, first, second] of [[1, 1, 60], [30, 60, 1]] as const) {
      const res = await put(FIRST, body((b) => {
        b.settings.reminders.before.days = before;
        b.settings.reminders.afterFirst.days = first;
        b.settings.reminders.afterSecond.days = second;
      }));
      expect(res.status).toBe(200);
    }
  });

  it("400 com o campo, 404 para unidade que não existe; ambos estão no contrato", async () => {
    await login("ana@exemplo.com");
    const cases: [(b: Body) => void, string][] = [
      [(b) => (b.cnpj = "11.222.333/0001-82"), "cnpj"],
      [(b) => (b.settings.dueDay = 4), "settings.dueDay"],
      [(b) => (b.settings.dueDay = 29), "settings.dueDay"],
      [(b) => (b.settings.pixKey = "abc"), "settings.pixKey"],
      [(b) => delete (b.settings as Partial<Body["settings"]>).reminders, "settings.reminders"],
      [(b) => delete (b.settings.reminders as Partial<UnitReminders>).due, "settings.reminders.due"],
      [(b) => delete (b.settings.reminders.due as Partial<UnitReminders["due"]>).enabled, "settings.reminders.due.enabled"],
      [(b) => delete (b.settings.reminders.afterFirst as Partial<UnitReminders["before"]>).days, "settings.reminders.afterFirst.days"],
      [(b) => (b.settings.reminders.before.days = 0), "settings.reminders.before.days"],
      [(b) => (b.settings.reminders.before.days = 31), "settings.reminders.before.days"],
      [(b) => (b.settings.reminders.afterFirst.days = 0), "settings.reminders.afterFirst.days"],
      [(b) => (b.settings.reminders.afterSecond.days = 61), "settings.reminders.afterSecond.days"],
      [(b) => (b.settings.reminders.afterSecond.days = 3), "settings.reminders.afterSecond.days"],
      [(b) => (b.settings.remindersHour = 24), "settings.remindersHour"],
      [(b) => (b.settings.remindersHour = -1), "settings.remindersHour"],
      [(b) => delete b.settings.remindersHour, "settings.remindersHour"],
      [(b) => delete b.settings.remindersEnabled, "settings.remindersEnabled"],
      [(b) => (b.settings.trialLimit = 0), "settings.trialLimit"],
      [(b) => (b.settings.trialLimit = 4), "settings.trialLimit"],
      [(b) => (b.settings.trialLimit = 1.5), "settings.trialLimit"],
      [(b) => delete b.settings.trialLimit, "settings.trialLimit"],
      [(b) => delete b.settings.portalRequests, "settings.portalRequests"],
      [(b) => delete b.settings.onlineMethods, "settings.onlineMethods"],
      [(b) => (b.settings.onlineMethods = { pix: false, creditCard: false, debitCard: false, bankSlip: false }), "settings.onlineMethods"],
      [(b) => (b.settings.onlineMethods = { pix: 1, creditCard: true, debitCard: true, bankSlip: true }), "settings.onlineMethods.pix"],
      [(b) => delete b.settings.pixKeyFallbackEnabled, "settings.pixKeyFallbackEnabled"],
      [(b) => (b.settings.portalRequests = { newModality: true, planChange: true }), "settings.portalRequests.classChange"],
      [(b) => (b.settings.portalRequests = { classChange: true, newModality: 1, planChange: true }), "settings.portalRequests.newModality"],
      [(b) => (b.settings.portalRequests = { classChange: true, newModality: true, planChange: "sim" }), "settings.portalRequests.planChange"],
    ];
    for (const [change, field] of cases) {
      const res = await put(FIRST, body(change));
      expect(res.status).toBe(400);
      const err = await res.json();
      expect(err.code).toBe("VALIDATION_ERROR");
      expect(err.fields.map((f: { field: string }) => f.field)).toContain(field);
    }
    expect((await (await read(FIRST)).json()).version).toBe(0);
    expect(declared("/units/{id}", "put")).toEqual(expect.arrayContaining(["400", "404"]));
    expect((await read("00000000-0000-0000-0000-0000000000ff")).status).toBe(404);
    expect((await put("00000000-0000-0000-0000-0000000000ff", body())).status).toBe(404);
  });

  it("Administrador vê só a sua unidade; na dos outros e Professor e portal, 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    const own = await (await current()).json();
    expect(own.id).toBe(FIRST);
    expect((await read(FIRST)).status).toBe(200);
    expect((await put(FIRST, body())).status).toBe(200);
    for (const res of [await read(SECOND), await put(SECOND, body())]) {
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("FORBIDDEN");
    }
    expect(declared("/units/{id}", "get")).toContain("403");
    for (const link of ["00000000-0000-0000-0000-000000000012", "00000000-0000-0000-0000-000000000013"]) {
      await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId: link }) });
      for (const res of [await read(FIRST), await put(FIRST, body())]) expect(res.status).toBe(403);
    }
    await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId: "00000000-0000-0000-0000-000000000012" }) });
    expect((await current()).status).toBe(403);
    expect(declared("/units/current", "get")).toContain("403");
  });
});

describe("nome único da academia (issue 1268)", () => {
  it("o PUT da unidade ignora name e instagram; o PATCH da organização muda o nome da unidade junto", async () => {
    await login("ana@exemplo.com");
    const before = await (await read(FIRST)).json();
    const saved = await (await put(FIRST, body((b) => Object.assign(b, { name: "Invadida", instagram: "https://instagram.com/x" })))).json();
    expect(saved.name).toBe(before.name);
    expect(saved).not.toHaveProperty("instagram");
    const organization = await (await fetch("/api/v1/organization")).json();
    const renamed = await fetch("/api/v1/organization", { method: "PATCH", headers: { ...json, "If-Match": String(organization.version) }, body: JSON.stringify({ name: "Academia Nova" }) });
    expect(renamed.status).toBe(200);
    expect((await (await read(FIRST)).json()).name).toBe("Academia Nova");
    expect((await (await current()).json()).name).toBe("Academia Nova");
  });
});

describe("razão social da unidade x OpenAPI (RN-MAT-21)", () => {
  it("issue 768, CA7: o PUT apara, grava e devolve; vazio, nulo ou omitido apagam; 161 é recusado no campo", async () => {
    await login("ana@exemplo.com");
    for (const schema of ["UnitDetail", "UnitUpdate"]) expect(openapi.components.schemas[schema].properties.legalName).toMatchObject({ nullable: true, maxLength: 160 });
    for (const erase of ["", "   ", null, undefined]) {
      expect((await (await put(FIRST, body((b) => (b.legalName = "  Dojo Ltda.  ")))).json()).legalName).toBe("Dojo Ltda.");
      expect((await (await read(FIRST)).json()).legalName).toBe("Dojo Ltda.");
      expect((await (await put(FIRST, body((b) => (b.legalName = erase)))).json()).legalName).toBeNull();
    }
    expect((await put(FIRST, body((b) => (b.legalName = "x".repeat(160))))).status).toBe(200);
    const refused = await put(FIRST, body((b) => (b.legalName = "x".repeat(161))));
    expect(refused.status).toBe(400);
    expect((await refused.json()).fields.map((f: { field: string }) => f.field)).toContain("legalName");
    expect((await (await read(FIRST)).json()).legalName).toBe("x".repeat(160));
  });
});

describe("última alteração e versão da unidade x OpenAPI (RF-ORG-08, RNF-15)", () => {
  it("lastChange nulo no início; PUT que muda valor sobe a versão e preenche o ator; PUT idêntico não muda; 409 e 428 do contrato", async () => {
    await login("ana@exemplo.com");
    expect(await (await read(FIRST)).json()).toMatchObject({ version: 0, lastChange: null });
    const saved = await (await put(FIRST, body())).json();
    expect(saved.version).toBe(1);
    expect(saved.lastChange).toEqual({ at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/), by: "Ana" });
    expect(await (await put(FIRST, body())).json()).toEqual(saved);

    const stale = await put(FIRST, body((b) => (b.about = "Outro")), "0");
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("EDIT_CONFLICT");
    for (const header of [null, "x"]) {
      const res = await put(FIRST, body((b) => (b.about = "Outro")), header);
      expect(res.status).toBe(428);
      expect((await res.json()).code).toBe("PRECONDITION_REQUIRED");
    }
    expect((await (await read(FIRST)).json()).about).toBeNull();
    expect(declared("/units/{id}", "put")).toEqual(expect.arrayContaining(["409", "428"]));
  });
});

describe("dados públicos e fotos da unidade x OpenAPI (issue 627)", () => {
  const multipart = (size = 10) => ({
    headers: { "Content-Type": "multipart/form-data; boundary=x" },
    body: `--x\r\nContent-Disposition: form-data; name="file"; filename="foto.jpg"\r\nContent-Type: image/jpeg\r\n\r\n${"a".repeat(size)}\r\n--x--\r\n`,
  });
  const cover = () => fetch(`/api/v1/units/${FIRST}/photos/cover`, { method: "PUT", ...multipart() });
  const add = (unit = FIRST) => fetch(`/api/v1/units/${unit}/photos`, { method: "POST", ...multipart() });

  it("CA4 / CA5 / CA6: apresentação e horário gravam em ordem; 301, sobreposição e 5 no dia dão 400 no campo; encostados passam", async () => {
    await login("ana@exemplo.com");
    const hours = [
      { weekday: 1, start: "16:00", end: "22:00" },
      { weekday: 1, start: "06:00", end: "12:00" },
    ];
    const saved = await put(FIRST, body((b) => Object.assign(b, { about: " Dojo ", openingHours: hours })));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ about: "Dojo", openingHours: [hours[1], hours[0]] });
    const p = (weekday: number, start: string, end: string) => ({ weekday, start, end });
    const cases: [Record<string, unknown>, string][] = [
      [{ about: "x".repeat(301) }, "about"],
      [{ openingHours: [p(1, "12:00", "12:00")] }, "openingHours[0]"],
      [{ openingHours: [p(1, "08:00", "09:00"), p(1, "25:00", "26:00")] }, "openingHours[1]"],
      [{ openingHours: [p(8, "08:00", "09:00")] }, "openingHours[0]"],
      [{ openingHours: [p(1, "08:00", "12:00"), p(1, "11:00", "14:00")] }, "openingHours[1]"],
      [{ openingHours: [1, 3, 5, 7, 9].map((h) => p(2, `0${h}:00`.slice(-5), `0${h}:30`.slice(-5))) }, "openingHours[4]"],
    ];
    for (const [change, field] of cases) {
      const res = await put(FIRST, body((b) => Object.assign(b, change)));
      expect(res.status).toBe(400);
      expect((await res.json()).fields.map((f: { field: string }) => f.field)).toContain(field);
    }
    expect((await put(FIRST, body((b) => Object.assign(b, { openingHours: [p(1, "08:00", "12:00"), p(1, "12:00", "14:00")] })))).status).toBe(200);
  });

  it("CA7 / CA9 / CA10: capa troca; até 6 fotos e a 7ª dá 400 em file; remover tira a foto; id inexistente 404; capa vazia 200; tudo no contrato", async () => {
    await login("ana@exemplo.com");
    const version = (await (await read(FIRST)).json()).version;
    const withCover = await cover();
    expect(withCover.status).toBe(200);
    const detail = await withCover.json();
    expect(Object.keys(detail.coverPhoto).sort()).toEqual(keys("UnitPhoto"));
    expect(detail.version).toBe(version);
    let last = detail;
    for (let i = 0; i < 6; i++) {
      const res = await add();
      expect(res.status).toBe(201);
      last = await res.json();
    }
    expect(last.photos).toHaveLength(6);
    const seventh = await add();
    expect(seventh.status).toBe(400);
    expect((await seventh.json()).fields[0].field).toBe("file");
    const removed = await fetch(`/api/v1/units/${FIRST}/photos/${last.photos[0].id}`, { method: "DELETE" });
    expect((await removed.json()).photos).toHaveLength(5);
    expect((await fetch(`/api/v1/units/${FIRST}/photos/${last.photos[0].id}`, { method: "DELETE" })).status).toBe(404);
    expect((await (await fetch(`/api/v1/units/${FIRST}/photos/cover`, { method: "DELETE" })).json()).coverPhoto).toBeNull();
    expect((await fetch(`/api/v1/units/${FIRST}/photos/cover`, { method: "DELETE" })).status).toBe(200);
    expect((await fetch(`/api/v1/units/${FIRST}/photos/cover`, { method: "PUT", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body: "--x--" })).status).toBe(400);
    for (const [path, method, status] of [
      ["/units/{id}/photos/cover", "put", "200"],
      ["/units/{id}/photos/cover", "delete", "200"],
      ["/units/{id}/photos", "post", "201"],
      ["/units/{id}/photos/{photoId}", "delete", "200"],
    ] as const) {
      expect(declared(path, method)).toEqual(expect.arrayContaining([status, "403", "404"]));
    }
  });

  it("CA11: Administrador na unidade dos outros e Professor recebem 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await add(SECOND)).status).toBe(403);
    expect((await add(FIRST)).status).toBe(201);
    await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId: "00000000-0000-0000-0000-000000000012" }) });
    expect((await add(FIRST)).status).toBe(403);
  });
});
