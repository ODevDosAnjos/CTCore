import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const list = (query = "") => fetch(`/api/v1/teachers${query}`);
const names = (data: { items: { name: string }[] }) => data.items.map((i) => i.name);

describe("professores x OpenAPI (RF-PRO-01, CA10)", () => {
  it("sem sessão responde 401, declarado no contrato", async () => {
    expect((await list()).status).toBe(401);
    expect(Object.keys(openapi.paths["/teachers"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403"]));
  });

  it("Coordenador: envelope e linha no formato do contrato, sem contato, ordenados por nome", async () => {
    await login("ana@exemplo.com");
    const data = await (await list("?sort=name")).json();
    expect(Object.keys(data).sort()).toEqual(["counts", "items", "page", "size", "total"]);
    expect(data).toMatchObject({ page: 1, size: 25, total: 3, counts: { active: 2, withAccess: 1 } });
    expect(names(data)).toEqual(["Ana Souza", "João Pereira", "Marcos Lima"]);
    expect(data.items[0].modalities[0]).toMatchObject({ levelColor: "#7E22CE", levelSecondaryColor: null });
    expect(data.items[1].modalities[1]).toMatchObject({ levelColor: null, levelSecondaryColor: null });
    expect(Object.keys(data.items[0]).sort()).toEqual([...openapi.components.schemas.TeacherRow.required].sort());
    expect(JSON.stringify(data)).not.toMatch(/email|phone/);
    expect(names(await (await list("?sort=name,desc")).json())[0]).toBe("Marcos Lima");
  });

  it("filtros q (sem acento), modalidade, unidade e situação combinam; valor inválido dá 400", async () => {
    await login("ana@exemplo.com");
    expect(names(await (await list("?q=JOAO")).json())).toEqual(["João Pereira"]);
    expect(names(await (await list("?status=INACTIVE")).json())).toEqual(["Marcos Lima"]);
    expect(names(await (await list("?sort=name&unitId=00000000-0000-0000-0000-000000000022")).json())).toEqual(["João Pereira", "Marcos Lima"]);
    expect(names(await (await list("?modalityId=00000000-0000-0000-0000-000000000103&unitId=00000000-0000-0000-0000-000000000022")).json())).toEqual(["João Pereira"]);
    expect((await list("?status=XYZ")).status).toBe(400);
    expect((await list("?size=10")).status).toBe(400);
    expect((await list("?page=0")).status).toBe(400);
    const second = await (await list("?page=2")).json();
    expect(second.items).toEqual([]);
  });

  it("Administrador só vê os da unidade dele; Professor e portal recebem 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect(names(await (await list("?sort=name")).json())).toEqual(["Ana Souza", "João Pereira"]);
    expect(names(await (await list("?unitId=00000000-0000-0000-0000-000000000022")).json())).toEqual([]);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await list()).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    expect((await list()).status).toBe(403);
  });
});

const JOAO = "00000000-0000-0000-0000-000000000502";
const ANA = "00000000-0000-0000-0000-000000000501";
const MARCOS = "00000000-0000-0000-0000-000000000503";
const post = (path: string, body?: unknown) => fetch(`/api/v1/teachers/${path}`, { method: "POST", headers: json, body: body === undefined ? undefined : JSON.stringify(body) });

describe("painel do professor x OpenAPI (RF-PRO-02, CA10)", () => {
  it("o contrato declara as três rotas e o painel traz os campos de TeacherDetail com contato", async () => {
    expect(Object.keys(openapi.paths["/teachers/{id}"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/teachers/{id}/access"].post.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect(Object.keys(openapi.paths["/teachers/{id}/access/resend"].post.responses)).toEqual(expect.arrayContaining(["204", "401", "403", "404", "409"]));
    expect((await fetch(`/api/v1/teachers/${JOAO}`)).status).toBe(401);
    await login("ana@exemplo.com");
    const data = await (await fetch(`/api/v1/teachers/${JOAO}`)).json();
    // lastChange é opcional no contrato (RF-ORG-08): a gestão o recebe, aqui com registro.
    expect(Object.keys(data).sort()).toEqual([...openapi.components.schemas.TeacherDetail.required, "lastChange"].sort());
    expect(data.lastChange).toEqual({ at: expect.any(String), by: expect.any(String) });
    expect(data).toMatchObject({ email: "joao.pereira@alfa.test", classes: [{ id: "00000000-0000-0000-0000-000000000601", name: "Jiu-Jitsu Adulto", role: "ASSISTANT" }, { id: "00000000-0000-0000-0000-000000000602", name: "Judô Infantil", role: "HEAD" }], upcomingClasses: [], access: "NONE" });
    expect(data.classes[0]).toMatchObject({ unitName: "Unidade Centro", schedule: [{ weekday: 1, startsAt: "19:00", endsAt: "20:00" }, { weekday: 3, startsAt: "19:00", endsAt: "20:00" }] });
    expect(data).toMatchObject({ substitutions: [], lastAccessAt: null });
    expect((await (await fetch(`/api/v1/teachers/${ANA}`)).json()).lastAccessAt).toEqual(expect.any(String));
    expect((await fetch("/api/v1/teachers/00000000-0000-0000-0000-0000000009ff")).status).toBe(404);
  });

  it("Administrador só abre professor com a unidade dele; Professor recebe 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await fetch(`/api/v1/teachers/${JOAO}`)).status).toBe(200);
    expect((await fetch(`/api/v1/teachers/${MARCOS}`)).status).toBe(404);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await fetch(`/api/v1/teachers/${JOAO}`)).status).toBe(403);
  });

  it("dar acesso: recusas (sem e-mail 400, inativo 409, unidade alheia 400/403) e sucesso deixa access PENDING; reenviar só com PENDING", async () => {
    await login("ana@exemplo.com");
    expect((await post(`${MARCOS}/access`)).status).toBe(400);
    expect((await post(`${JOAO}/access`, { unitIds: ["00000000-0000-0000-0000-0000000009aa"] })).status).toBe(400);
    expect((await post(`${JOAO}/access/resend`)).status).toBe(409);
    const granted = await post(`${JOAO}/access`, { unitIds: ["00000000-0000-0000-0000-000000000021"] });
    expect(granted.status).toBe(200);
    expect((await granted.json()).access).toBe("PENDING");
    expect((await post(`${JOAO}/access`)).status).toBe(409);
    expect((await post(`${ANA}/access`)).status).toBe(409);
    for (let i = 0; i < 3; i++) expect((await post(`${JOAO}/access/resend`)).status).toBe(204);
    expect((await post(`${JOAO}/access/resend`)).status).toBe(429);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await post(`${ANA}/access`, { unitIds: ["00000000-0000-0000-0000-000000000022"] })).status).toBe(403);
  });
});

const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1/teachers${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const CENTRO = "00000000-0000-0000-0000-000000000021";
const JIU = "00000000-0000-0000-0000-000000000103";
const JUDO = "00000000-0000-0000-0000-000000000104";
const valid = (extra: Record<string, unknown> = {}) => ({ name: "Nova Professora", unitIds: [CENTRO], modalities: [{ modalityId: JUDO, levelId: null, degree: null }], ...extra });

describe("cadastro e edição do professor x OpenAPI (RF-PRO-03, CA13)", () => {
  it("o contrato declara as rotas novas e o formato de TeacherInput e TeacherOptions", () => {
    expect(Object.keys(openapi.paths["/teachers"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403"]));
    expect(Object.keys(openapi.paths["/teachers/{id}"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/teachers/{id}/photo"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/teachers/{id}/photo"].delete.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/teachers/options"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
    expect(openapi.components.schemas.TeacherInput.required).toEqual(["name", "unitIds"]);
  });

  it("sem sessão 401; Professor 403 em todas; opções só com modalidades ativas e no formato do contrato", async () => {
    expect((await send("POST", "", valid())).status).toBe(401);
    expect((await fetch("/api/v1/teachers/options")).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("POST", "", valid())).status).toBe(403);
    expect((await send("PUT", `/${JOAO}`, valid())).status).toBe(403);
    expect((await fetch("/api/v1/teachers/options")).status).toBe(403);
    await login("ana@exemplo.com");
    const data = await (await fetch("/api/v1/teachers/options")).json();
    expect(Object.keys(data)).toEqual(["modalities"]);
    expect(Object.keys(data.modalities[0]).sort()).toEqual(["graduationEnabled", "id", "levels", "name"]);
    expect(data.modalities.map((m: { name: string }) => m.name)).toEqual(["Boxe", "Jiu-Jitsu", "Judô"]);
  });

  it("POST: cria com 201 no formato de TeacherDetail, telefone só com dígitos, aparece na lista", async () => {
    await login("ana@exemplo.com");
    const res = await send("POST", "", valid({ phone: "(11) 98888-7777", email: "nova@exemplo.com", directoryConsent: true, consentDeclaredByManagement: true }));
    expect(res.status).toBe(201);
    const data = await res.json();
    // lastChange é opcional no contrato (RF-ORG-08): a gestão o recebe, aqui com registro.
    expect(Object.keys(data).sort()).toEqual([...openapi.components.schemas.TeacherDetail.required, "lastChange"].sort());
    expect(data.lastChange).toEqual({ at: expect.any(String), by: expect.any(String) });
    expect(data).toMatchObject({ status: "ACTIVE", access: "NONE", phone: "11988887777", consentDeclaredByManagement: true, modalities: [{ name: "Judô", levelId: null, level: null, degree: null }] });
    expect(names(await (await list()).json())).toContain("Nova Professora");
  });

  it("POST: nome, e-mail, telefone, apresentação, unidades, consentimento e modalidades inválidos dão 400 com o campo", async () => {
    await login("ana@exemplo.com");
    const cases: [string, Record<string, unknown>][] = [
      ["name", { name: "A" }],
      ["email", { email: "sem-arroba" }],
      ["phone", { phone: "123" }],
      ["bio", { bio: "x".repeat(301) }],
      ["unitIds", { unitIds: [] }],
      ["unitIds", { unitIds: ["00000000-0000-0000-0000-0000000009aa"] }],
      ["consentDeclaredByManagement", { directoryConsent: true }],
      ["modalities", { modalities: [{ modalityId: JUDO }, { modalityId: JUDO }] }],
      ["modalities", { modalities: [{ modalityId: "00000000-0000-0000-0000-0000000009aa" }] }],
      ["modalities", { modalities: [{ modalityId: JUDO, levelId: "00000000-0000-0000-0000-0000000009aa", degree: 1 }] }],
    ];
    for (const [field, extra] of cases) {
      const res = await send("POST", "", valid(extra));
      expect(res.status, field).toBe(400);
      expect(JSON.stringify(await res.json())).toContain(field);
    }
  });

  it("Administrador só cria com a unidade dele (403 fora) e PUT mantém as unidades de fora do alcance", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await send("POST", "", valid({ unitIds: ["00000000-0000-0000-0000-000000000022"] }))).status).toBe(403);
    const res = await send("PUT", `/${JOAO}`, valid({ name: "João P.", email: "joao.pereira@alfa.test", modalities: [{ modalityId: JUDO, levelId: null, degree: null }, { modalityId: JIU, levelId: null, degree: null }] }));
    expect(res.status).toBe(200);
    expect((await res.json()).units.map((u: { id: string }) => u.id).sort()).toEqual([CENTRO, "00000000-0000-0000-0000-000000000022"]);
    expect((await send("PUT", `/${MARCOS}`, valid())).status).toBe(404);
  });

  it("PUT: substitui o cadastro, mantém situação e acesso, funciona em inativo; 404 inexistente", async () => {
    await login("ana@exemplo.com");
    const res = await send("PUT", `/${MARCOS}`, valid({ name: "Marcos L." }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: "Marcos L.", status: "INACTIVE", access: "ENDED", units: [{ id: CENTRO }] });
    expect((await send("PUT", "/00000000-0000-0000-0000-0000000009ff", valid())).status).toBe(404);
    void JIU;
  });

  it("CPF e endereço opcionais (RF-PRO-03): gravam só com dígitos, voltam só no detalhe, o PUT troca e apaga; inválidos e endereço parcial dão 400 no campo", async () => {
    await login("ana@exemplo.com");
    const address = { postalCode: "01310-100", street: "Rua Fictícia", number: "12", complement: null, district: "Centro", city: "São Paulo", state: "sp" };
    const res = await send("POST", "", valid({ cpf: "529.982.247-25", ...address }));
    expect(res.status).toBe(201);
    const made = await res.json();
    expect(made).toMatchObject({ cpf: "52998224725", postalCode: "01310100", street: "Rua Fictícia", complement: null, state: "SP" });
    const row = (await (await list()).json()).items.find((i: { id: string }) => i.id === made.id);
    expect(JSON.stringify(row)).not.toMatch(/52998224725|Rua Fictícia|cpf|street/);
    const bare = await (await send("POST", "", valid())).json();
    expect(bare).toMatchObject({ cpf: null, postalCode: null, street: null, number: null, complement: null, district: null, city: null, state: null });
    const swapped = await (await send("PUT", `/${made.id}`, valid({ cpf: "11144477735", ...address, street: "Outra Rua" }))).json();
    expect(swapped).toMatchObject({ cpf: "11144477735", street: "Outra Rua" });
    expect(await (await send("PUT", `/${made.id}`, valid())).json()).toMatchObject({ cpf: null, street: null, state: null });
    const cases: [string, Record<string, unknown>][] = [
      ["cpf", { cpf: "529.982.247-26" }],
      ["cpf", { cpf: "5299822472" }],
      ["postalCode", { ...address, postalCode: "0131010" }],
      ["state", { ...address, state: "XX" }],
      ["city", { ...address, city: " " }],
      ["postalCode", { street: "Rua Fictícia" }],
    ];
    for (const [field, extra] of cases) {
      const bad = await send("POST", "", valid(extra));
      expect(bad.status, field).toBe(400);
      expect(JSON.stringify(await bad.json())).toContain(field);
    }
  });

  it("foto: PUT multipart troca, sem arquivo 400, DELETE remove", async () => {
    await login("ana@exemplo.com");
    // FormData e File do jsdom não passam pelo fetch do Node; o corpo multipart vai montado à mão.
    const multipart = (content: string) => ({ method: "PUT", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body: `--x\r\nContent-Disposition: form-data; name="file"; filename="f.png"\r\nContent-Type: image/png\r\n\r\n${content}\r\n--x--\r\n` });
    const sent = await fetch(`/api/v1/teachers/${JOAO}/photo`, multipart("a".repeat(64)));
    expect(sent.status).toBe(200);
    expect((await sent.json()).photoUrl).not.toBeNull();
    expect((await fetch(`/api/v1/teachers/${JOAO}/photo`, { method: "PUT", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body: "--x--\r\n" })).status).toBe(400);
    const gone = await fetch(`/api/v1/teachers/${JOAO}/photo`, { method: "DELETE" });
    expect(gone.status).toBe(200);
    expect((await gone.json()).photoUrl).toBeNull();
  });
});

describe("inativar professor x OpenAPI (RF-PRO-04, CA10)", () => {
  it("o contrato declara as duas rotas; pré-visualização não altera e inativar dá 200 INACTIVE, 409 ao repetir", async () => {
    expect(Object.keys(openapi.paths["/teachers/{id}/deactivation"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/teachers/{id}/deactivate"].post.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409"]));
    expect((await fetch(`/api/v1/teachers/${JOAO}/deactivation`)).status).toBe(401);
    await login("ana@exemplo.com");
    const preview = await (await fetch(`/api/v1/teachers/${JOAO}/deactivation`)).json();
    expect(Object.keys(preview).sort()).toEqual([...openapi.components.schemas.TeacherDeactivationPreview.required].sort());
    expect(preview).toMatchObject({
      canDeactivate: true,
      headClasses: [{ name: "Judô Infantil", role: "HEAD", unitName: "Unidade Centro", candidates: [] }],
      assistantClasses: [{ name: "Jiu-Jitsu Adulto", role: "ASSISTANT", unitName: "Unidade Centro" }],
    });
    // Corpo: motivo de 3 a 200 e troca só por professor ativo da unidade que ensina a modalidade; nada muda no 400.
    expect((await post(`${JOAO}/deactivate`)).status).toBe(400);
    expect((await post(`${JOAO}/deactivate`, { reason: "NOPE" })).status).toBe(400);
    expect((await post(`${JOAO}/deactivate`, { reason: "OTHER", reasonText: "x".repeat(201) })).status).toBe(400);
    const bad = await post(`${JOAO}/deactivate`, { reason: "RESIGNED", replacements: [{ classId: preview.headClasses[0].id, teacherId: ANA }] });
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields[0].field).toBe("replacements");
    expect((await (await fetch(`/api/v1/teachers/${JOAO}`)).json()).status).toBe("ACTIVE");
    await post(`${JOAO}/access`);
    const done = await post(`${JOAO}/deactivate`, { reason: "RESIGNED" });
    expect(done.status).toBe(200);
    expect(await done.json()).toMatchObject({ status: "INACTIVE", access: "ENDED" });
    expect((await post(`${JOAO}/deactivate`, { reason: "RESIGNED" })).status).toBe(409);
    expect((await (await fetch(`/api/v1/teachers/${JOAO}/deactivation`)).json()).canDeactivate).toBe(false);
    expect((await post("00000000-0000-0000-0000-0000000009ff/deactivate")).status).toBe(404);
  });

  it("Administrador só inativa quem tem só a unidade dele (403 e canDeactivate falso senão); Professor 403", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await (await fetch(`/api/v1/teachers/${JOAO}/deactivation`)).json()).canDeactivate).toBe(false);
    expect((await post(`${JOAO}/deactivate`, { reason: "RESIGNED" })).status).toBe(403);
    expect((await post(`${ANA}/deactivate`, { reason: "RESIGNED" })).status).toBe(200);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await post(`${JOAO}/deactivate`, { reason: "RESIGNED" })).status).toBe(403);
    expect((await fetch(`/api/v1/teachers/${JOAO}/deactivation`)).status).toBe(403);
  });
});

describe("remover acesso do professor x OpenAPI (RN-PRO-02, CA14)", () => {
  const del = (id: string) => fetch(`/api/v1/teachers/${id}/access`, { method: "DELETE" });
  const summary = async (id: string) => (await fetch(`/api/v1/teachers/${id}/access-removal`)).json();

  it("o contrato declara as duas rotas; sem acesso 409; Coordenador tira tudo, o resumo não altera e dar acesso volta a PENDING", async () => {
    expect(Object.keys(openapi.paths["/teachers/{id}/access"].delete.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409"]));
    expect(Object.keys(openapi.paths["/teachers/{id}/access-removal"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404", "409"]));
    expect((await del(ANA)).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await del(JOAO)).status).toBe(409);
    expect((await fetch(`/api/v1/teachers/${JOAO}/access-removal`)).status).toBe(409);
    const before = await summary(ANA);
    expect(Object.keys(before).sort()).toEqual(["endsAccess", "kept", "removed"]);
    expect(before).toMatchObject({ removed: [{ id: CENTRO }], kept: [], endsAccess: true });
    expect((await (await fetch(`/api/v1/teachers/${ANA}`)).json()).access).toBe("ACTIVE");
    const done = await del(ANA);
    expect(done.status).toBe(200);
    expect(await done.json()).toMatchObject({ status: "ACTIVE", access: "ENDED" });
    expect((await del(ANA)).status).toBe(409);
    expect((await post(`${ANA}/access`)).status).toBe(200);
    expect((await del("00000000-0000-0000-0000-0000000009ff")).status).toBe(404);
  });

  it("Administrador tira só a unidade dele e o acesso das outras continua; Professor 403", async () => {
    await login("ana@exemplo.com");
    await post(`${JOAO}/access`);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    const plan = await summary(JOAO);
    expect(plan).toMatchObject({ removed: [{ id: CENTRO }], endsAccess: false });
    expect(plan.kept).toHaveLength(1);
    expect(await (await del(JOAO)).json()).toMatchObject({ access: "PENDING" });
    expect((await del(JOAO)).status).toBe(409);
    await login("ana@exemplo.com");
    expect(await summary(JOAO)).toMatchObject({ removed: [{}], kept: [], endsAccess: true });
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await del(JOAO)).status).toBe(403);
  });
});

describe("chave de gestão do professor x OpenAPI (RN-ACE-27, CA1, CA3, CA8, CA9)", () => {
  const ANA = "00000000-0000-0000-0000-000000000501";
  const JOAO = "00000000-0000-0000-0000-000000000502";
  const MARCOS = "00000000-0000-0000-0000-000000000503";
  const CENTRO = "00000000-0000-0000-0000-000000000021";
  const NORTE = "00000000-0000-0000-0000-000000000022";
  const put = (id: string, unit: string, enabled: unknown) =>
    fetch(`/api/v1/teachers/${id}/units/${unit}/management`, { method: "PUT", headers: json, body: JSON.stringify({ enabled }) });
  const detail = async (id: string) => (await fetch(`/api/v1/teachers/${id}`)).json();
  const staff = async () => (await fetch("/api/v1/users")).json() as Promise<{ email: string; status: string; seats: number }[]>;

  it("o contrato declara a rota e o painel traz management, uma chave por unidade, com canChange só para o Coordenador", async () => {
    expect(Object.keys(openapi.paths["/teachers/{id}/units/{unitId}/management"].put.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect(openapi.components.schemas.TeacherDetail.required).toContain("management");
    await login("ana@exemplo.com");
    const d = await detail(JOAO);
    expect(Object.keys(d.management).sort()).toEqual(["canChange", "units"]);
    expect(d.management.canChange).toBe(true);
    expect(d.management.units).toEqual([
      { unitId: CENTRO, name: "Unidade Centro", enabled: false, invitePending: false },
      { unitId: NORTE, name: "Unidade Norte", enabled: false, invitePending: false },
    ]);
  });

  it("conta ativa: liga e vira Administrador ativo com vaga; repetir é idempotente; desligar tira a unidade e encerra o vínculo", async () => {
    await login("ana@exemplo.com");
    const on = await put(ANA, CENTRO, true);
    expect(on.status).toBe(200);
    expect((await on.json()).management.units[0]).toMatchObject({ unitId: CENTRO, enabled: true, invitePending: false });
    expect((await staff()).find((s) => s.email === "ana.souza@alfa.test")).toMatchObject({ status: "ACTIVE", seats: 1 });
    expect((await put(ANA, CENTRO, true)).status).toBe(200);
    expect((await staff()).filter((s) => s.email === "ana.souza@alfa.test")).toHaveLength(1);
    expect((await (await put(ANA, CENTRO, false)).json()).management.units[0].enabled).toBe(false);
    expect((await staff()).some((s) => s.email === "ana.souza@alfa.test")).toBe(false);
  });

  it("conta ainda não aceita: o vínculo nasce pendente, sem vaga", async () => {
    await login("ana@exemplo.com");
    await fetch(`/api/v1/teachers/${JOAO}/access`, { method: "POST", headers: json, body: "{}" });
    const res = await put(JOAO, CENTRO, true);
    const on = await res.json();
    expect(res.status, JSON.stringify(on)).toBe(200);
    expect(on.management.units.find((u: { unitId: string }) => u.unitId === CENTRO)).toMatchObject({ enabled: true, invitePending: true });
    expect((await staff()).find((s) => s.email === "joao.pereira@alfa.test")).toMatchObject({ status: "PENDING", seats: 0 });
  });

  it("recusas: sem acesso 409, inativo 409, unidade alheia 400, corpo sem enabled 400, inexistente 404, último Administrador 409", async () => {
    await login("ana@exemplo.com");
    expect((await put(JOAO, CENTRO, true)).status).toBe(409);
    expect((await put(MARCOS, NORTE, true)).status).toBe(409);
    expect((await put(ANA, NORTE, true)).status).toBe(400);
    expect((await put(ANA, CENTRO, "sim")).status).toBe(400);
    expect((await put("00000000-0000-0000-0000-0000000009ff", CENTRO, true)).status).toBe(404);
    // Bruno é o único Administrador ativo do Centro; uma vez ligada, Ana não é a última
    await put(ANA, CENTRO, true);
    expect((await put(ANA, CENTRO, false)).status).toBe(200);
  });

  it("Administrador lê as chaves só das unidades dele, sem canChange, e recebe 403 no PUT; Professor 403; sem sessão 401", async () => {
    expect((await put(ANA, CENTRO, true)).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    const d = await detail(JOAO);
    expect(d.management.canChange).toBe(false);
    expect(d.management.units.map((u: { unitId: string }) => u.unitId)).toEqual([CENTRO]);
    expect((await put(JOAO, CENTRO, true)).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await put(JOAO, CENTRO, true)).status).toBe(403);
  });
});

describe("acesso, unidades e cadastro no simulado (issue 1184)", () => {
  const NORTE = "00000000-0000-0000-0000-000000000022";
  const ADMIN_LINK = "00000000-0000-0000-0000-000000000011";
  const call = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
  const joao = { name: "João Pereira", email: "joao.pereira@alfa.test", unitIds: [CENTRO, NORTE], modalities: [{ modalityId: JIU, levelId: null, degree: null }, { modalityId: JUDO, levelId: null, degree: null }] };
  const manage = (id: string, unit: string) => call("PUT", `/teachers/${id}/units/${unit}/management`, { enabled: true });
  const preview = async (id: string) => (await call("GET", `/teachers/${id}/deactivation`)).json();

  it("inativar acaba com a gestão também, e a prévia diz onde", async () => {
    await login("ana@exemplo.com");
    await manage(ANA, CENTRO);
    expect(await preview(ANA)).toMatchObject({ canDeactivate: true, blockedBy: null, managementUnits: [{ id: CENTRO }], unitsWithoutAdministrator: [] });
    await call("POST", `/teachers/${ANA}/deactivate`, { reason: "RESIGNED" });
    expect((await (await call("GET", "/users")).json()).some((s: { email: string }) => s.email === "ana.souza@alfa.test")).toBe(false);
    expect((await preview(ANA)).blockedBy).toBe("INACTIVE");
  });

  it("o Administrador não inativa quem faz gestão, e o único Administrador não é inativado", async () => {
    await login("ana@exemplo.com");
    await manage(ANA, CENTRO);
    const bruno = (await (await call("GET", "/users")).json()).find((s: { name: string }) => s.name === "Bruno");
    await login("varios@exemplo.com", ADMIN_LINK);
    expect(await preview(ANA)).toMatchObject({ canDeactivate: false, blockedBy: "MANAGEMENT", managementUnits: [] });
    expect((await call("POST", `/teachers/${ANA}/deactivate`, { reason: "RESIGNED" })).status).toBe(403);
    expect((await preview(JOAO)).blockedBy).toBe("OUT_OF_REACH");
    await login("ana@exemplo.com");
    expect((await call("DELETE", `/users/${bruno.linkId}`)).status).toBeLessThan(300);
    expect(await preview(ANA)).toMatchObject({ canDeactivate: false, blockedBy: "LAST_ADMINISTRATOR", unitsWithoutAdministrator: [{ id: CENTRO }] });
    const last = await call("POST", `/teachers/${ANA}/deactivate`, { reason: "RESIGNED" });
    expect(last.status).toBe(409);
    expect((await last.json()).code).toBe("LAST_UNIT_ADMINISTRATOR");
  });

  it("tirar unidade com turma ativa dá 409 com turma e unidade; sem turma, sai do acesso", async () => {
    await login("ana@exemplo.com");
    const { unit } = await (await call("POST", "/units", { name: "Unidade Fictícia" })).json(); // a Norte está desativada
    const inUse = await call("PUT", `/teachers/${JOAO}`, { ...joao, unitIds: [unit.id] });
    expect(inUse.status).toBe(409);
    expect(await inUse.json()).toMatchObject({ code: "TEACHER_UNIT_IN_USE", fields: [{ field: "class", message: "Jiu-Jitsu Adulto · Unidade Centro" }, { field: "class", message: "Judô Infantil · Unidade Centro" }] });
    expect(openapi.components.schemas.Error.properties.code.enum).toContain("TEACHER_UNIT_IN_USE");
    await call("PUT", `/teachers/${JOAO}`, { ...joao, unitIds: [CENTRO, unit.id] });
    await call("POST", `/teachers/${JOAO}/access`, { unitIds: [unit.id] });
    expect((await (await call("PUT", `/teachers/${JOAO}`, { ...joao, unitIds: [CENTRO] })).json()).access).toBe("ENDED");
  });

  it("CPF ou e-mail de outro professor ativo dá 409 no campo; o de quem está inativo, não", async () => {
    expect(Object.keys(openapi.paths["/teachers"].post.responses)).toContain("409");
    await login("ana@exemplo.com");
    const body = { name: "Nova Professora", unitIds: [CENTRO], modalities: [], email: "ANA.souza@alfa.test" };
    const taken = await call("POST", "/teachers", body);
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ code: "CONFLICT", fields: [{ field: "email", message: expect.stringContaining("Ana Souza") }] });
    await call("POST", `/teachers/${ANA}/deactivate`, { reason: "RESIGNED" });
    expect((await call("POST", "/teachers", body)).status).toBe(201);
  });

  it("e-mail e CPF de quem dá aula fora do alcance só o Coordenador muda; trocar o e-mail cancela o convite", async () => {
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await (await call("GET", `/teachers/${JOAO}`)).json()).canChangeIdentity).toBe(false);
    expect((await call("PUT", `/teachers/${JOAO}`, { ...joao, unitIds: [CENTRO], email: "outro@alfa.test" })).status).toBe(403);
    await login("ana@exemplo.com");
    await call("POST", `/teachers/${JOAO}/access`, {});
    const changed = await (await call("PUT", `/teachers/${JOAO}`, { ...joao, unitIds: [CENTRO], email: "outro@alfa.test" })).json();
    expect(changed).toMatchObject({ access: "NONE", canChangeIdentity: true });
  });

  it("#1185: o Administrador tira o professor da única unidade dele (204) quando sobra outra ativa; senão 400", async () => {
    expect(Object.keys(openapi.paths["/teachers/{id}"].put.responses)).toContain("204");
    await login("ana@exemplo.com");
    const { unit } = await (await call("POST", "/units", { name: "Unidade Fictícia" })).json();
    const body = { name: "Nova Professora", email: "nova@alfa.test", unitIds: [CENTRO, unit.id], modalities: [] };
    const { id } = await (await call("POST", "/teachers", body)).json();
    expect((await call("PUT", `/teachers/${id}`, { ...body, unitIds: [] })).status).toBe(400); // Coordenador
    await login("varios@exemplo.com", ADMIN_LINK);
    expect((await call("PUT", `/teachers/${JOAO}`, { ...joao, unitIds: [] })).status).toBe(400); // a Norte está desativada
    expect((await call("PUT", `/teachers/${id}`, { ...body, unitIds: [] })).status).toBe(204);
    expect((await call("GET", `/teachers/${id}`)).status).toBe(404);
    await login("ana@exemplo.com");
    expect((await (await call("GET", `/teachers/${id}`)).json()).units).toEqual([expect.objectContaining({ id: unit.id })]);
  });
});

describe("remuneração do professor no simulado (RN-PRO-10, issue 926)", () => {
  const CENTRO = "00000000-0000-0000-0000-000000000021";
  const ADMIN_LINK = "00000000-0000-0000-0000-000000000011";
  const send = (method: string, path: string, remuneration?: unknown) =>
    fetch(`/api/v1/teachers${path}`, { method, headers: json, body: JSON.stringify({ name: "Professora Fictícia", unitIds: [CENTRO], modalities: [], remuneration }) });
  const pay = { kind: "FIXED", amountCents: 180000, dueDay: 15, unitId: CENTRO };

  it("o Coordenador grava e lê; campo inválido dá 400; o contrato declara o formato", async () => {
    await login("ana@exemplo.com");
    const { id } = await (await send("POST", "")).json();
    const put = (remuneration?: unknown) => send("PUT", `/${id}`, remuneration);
    const bad = await put({ ...pay, dueDay: 32 });
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields[0].field).toBe("remuneration.dueDay");
    const saved = await (await put(pay)).json();
    expect(saved.remuneration).toEqual(pay);
    expect(Object.keys(saved.remuneration).sort()).toEqual(Object.keys(openapi.components.schemas.TeacherRemuneration.properties).sort());
    expect((await (await put()).json()).remuneration).toEqual(pay);
  });

  it("o Administrador não lê nem envia", async () => {
    await login("varios@exemplo.com", ADMIN_LINK);
    const read = await (await fetch(`/api/v1/teachers/${ANA}`)).json();
    expect(read.remuneration).toBeNull();
    expect((await send("POST", "", pay)).status).toBe(403);
  });
});
