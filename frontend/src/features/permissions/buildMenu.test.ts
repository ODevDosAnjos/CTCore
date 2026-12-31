import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { mockPermissions } from "@/mocks/permissions";
import { buildMenu } from "./buildMenu";
import { menuCatalog } from "./menuCatalog";

const t = (key: string) => key;
const allAvailable = menuCatalog.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, available: true })) }));
const groupIds = (role: string, catalog = allAvailable) => buildMenu(mockPermissions(role), t, catalog).map((g) => g.id);
const itemIds = (role: string) => buildMenu(mockPermissions(role), t, allAvailable).flatMap((g) => g.items.map((i) => i.id));

describe("buildMenu", () => {
  it("CA11: Professor não vê Financeiro nem Configurações; Administrador vê Academia (#746, issue 1268); Coordenador vê tudo", () => {
    expect(groupIds("TEACHER")).toEqual(["home", "operation", "reports"]);
    expect(groupIds("TEACHER")).not.toContain("finance");
    expect(itemIds("ADMINISTRATOR")).toContain("academySettings");
    expect(itemIds("ADMINISTRATOR")).not.toContain("subscription");
    expect(groupIds("COORDINATOR")).toEqual(menuCatalog.map((g) => g.id));
    expect(itemIds("COORDINATOR")).toContain("academySettings");
  });

  it("CA11: nível NONE some, grupo vazio some e a ordem é a do catálogo; portal não tem menu", () => {
    const menu = buildMenu(mockPermissions("TEACHER"), t, allAvailable);
    expect(menu.find((g) => g.id === "operation")!.items.map((i) => i.id)).toEqual(["agenda", "graduation", "trialClasses"]);
    expect(buildMenu(mockPermissions("STUDENT"), t, allAvailable)).toEqual([]);
    expect(buildMenu(mockPermissions(undefined), t, allAvailable)).toEqual([]);
  });

  it("CA12 / CA19 / CA16 (#29), CA21 (#31) e #37, #46, #49 e #53: com o catálogo real, e #746 CA1 / CA2: Configurações na ordem do RF-ORG-09, sem Relatórios nem Assinatura (#787) e issue 114: Dados e segurança para quem tem AUDIT, e RF-ORG-10: Visão geral primeiro", () => {
    const home = { id: "home", label: "menu.groups.home", items: [{ id: "home", label: "menu.items.home", href: "/" }] };
    const it_ = (id: string, href: string, extra: object = {}) => ({ id, label: `menu.items.${id}`, href, ...extra });
    const grp = (id: string, items: object[]) => ({ id, label: `menu.groups.${id}`, items });
    const agenda = it_("agenda", "/agenda");
    const announcements = it_("announcements", "/operacao/comunicados");
    // issue 105: o Professor tem leitura de GRADUATION, mas não usa este menu (moldura do portal, issue 789) e a rota o leva ao Início.
    const graduation = it_("graduation", "/graduacao");
    expect(bare(buildMenu(mockPermissions("TEACHER"), t))).toEqual([home, grp("operation", [agenda, graduation])]);
    const operation = grp("operation", [agenda, it_("classes", "/turmas"), it_("requests", "/operacao/pedidos"), announcements, graduation]);
    const people = grp("people", [it_("students", "/alunos"), it_("teachers", "/professores")]);
    const administrators = it_("administrators", "/administradores");
    const finance = grp("finance", [it_("collections", "/cobrancas"), it_("upcomingCharges", "/cobrancas/proximas-mensalidades"), it_("overdue", "/cobrancas/atrasados"), it_("dailyReceipts", "/cobrancas/recebimentos"), it_("payables", "/contas-a-pagar"), it_("plans", "/planos"), it_("benefits", "/beneficios")]);
    const dataSecurity = it_("dataSecurity", "/configuracoes/dados-e-seguranca");
    const subscription = it_("subscription", "/configuracoes/assinatura");
    const academy = it_("academySettings", "/configuracoes/academia");
    const rest = [home, people, operation, finance];
    const coordinatorRest = [home, grp("people", [...people.items, administrators]), operation, finance];
    expect(bare(buildMenu(mockPermissions("COORDINATOR"), t))).toEqual([...coordinatorRest, grp("settings", [academy, subscription, dataSecurity])]);
    expect(bare(buildMenu(mockPermissions("ADMINISTRATOR"), t))).toEqual([...rest, grp("settings", [academy, dataSecurity])]);
  });

  it("issue 909 (CA10): o menu não tem Feriados e Recessos", () => {
    const ids = buildMenu(mockPermissions("COORDINATOR"), t).flatMap((g) => g.items).map((i) => i.id);
    expect(ids).not.toContain("noClassDays");
  });

  it("T1: item sem tela não entra, Assinatura entra para o Coordenador (issue 128), nenhum item traz disabled; grupo traz o ícone", () => {
    const p = { ...mockPermissions("COORDINATOR"), AUDIT: "NONE" as const, REQUIRE_ADMIN_TWO_FACTOR: "NONE" as const };
    const menu = buildMenu(p, t);
    const settings = menu.find((g) => g.id === "settings")!;
    expect(settings.items.map((i) => i.id)).not.toContain("dataSecurity");
    expect(settings.items.map((i) => i.id)).toContain("subscription");
    expect(menu.flatMap((g) => g.items).some((i) => "disabled" in i)).toBe(false);
    expect(menu.map((g) => g.id)).not.toContain("reports");
    // issue 114: quem tem AUDIT vê Dados e segurança, mesmo sem exigir duas etapas
    expect(buildMenu({ ...mockPermissions("COORDINATOR"), REQUIRE_ADMIN_TWO_FACTOR: "NONE" as const, AUDIT: "FULL" as const }, t).find((g) => g.id === "settings")!.items.map((i) => i.id)).toContain("dataSecurity");
    expect(settings.icon).toBe("Settings");
  });

  it("A1 (#476): com o catálogo real, Cobranças aparece disponível para Coordenador e Administrador, e some para o Professor", () => {
    for (const role of ["COORDINATOR", "ADMINISTRATOR"]) {
      const item = buildMenu(mockPermissions(role), t, menuCatalog).flatMap((g) => g.items).find((i) => i.id === "collections");
      expect(item).toMatchObject({ href: "/cobrancas" });
      expect(item).not.toHaveProperty("disabled");
    }
    expect(buildMenu(mockPermissions("TEACHER"), t, menuCatalog).flatMap((g) => g.items).map((i) => i.id)).not.toContain("collections");
  });

  it("RN-ORG-18 (#1274): função desligada tira o item e deixa o resto do grupo", () => {
    const ids = (functions?: { payables: boolean }) => buildMenu(mockPermissions("COORDINATOR"), t, menuCatalog, functions).flatMap((g) => g.items.map((i) => i.id));
    expect(ids({ payables: false })).not.toContain("payables");
    expect(ids({ payables: false })).toContain("collections");
    expect(ids({ payables: true })).toContain("payables");
    expect(ids()).toContain("payables");
  });

  it("#437: sem COLLECTIONS ou ANNOUNCEMENTS o item correspondente não aparece", () => {
    const p = { ...mockPermissions("COORDINATOR"), COLLECTIONS: "NONE" as const, ANNOUNCEMENTS: "NONE" as const };
    const ids = buildMenu(p, t).flatMap((g) => g.items.map((i) => i.id));
    expect(ids).not.toContain("collections");
    expect(ids).not.toContain("announcements");
  });
});

describe("mock de permissões x OpenAPI (CA14)", () => {
  const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));

  it("tem exatamente os códigos e níveis do contrato e o handler responde 401 sem sessão", async () => {
    expect(Object.keys(openapi.paths["/permissions"].get.responses)).toEqual(expect.arrayContaining(["200", "401"]));
    const codes: string[] = openapi.components.schemas.Permission.enum;
    const levels: string[] = openapi.components.schemas.Access.enum;
    for (const role of ["COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", undefined]) {
      const map = mockPermissions(role);
      expect(Object.keys(map).sort()).toEqual([...codes].sort());
      for (const level of Object.values(map)) expect(levels).toContain(level);
    }
    expect((await fetch("/api/v1/permissions")).status).toBe(401);
  });
});

// O ícone é só visual: a regra por perfil compara id, nome e endereço.
const bare = (menu: ReturnType<typeof buildMenu>) => menu.map(({ icon: groupIcon, ...g }) => (void groupIcon, { ...g, items: g.items.map(({ icon, ...i }) => (void icon, i)) }));
