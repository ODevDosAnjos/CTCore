import i18n from "@/i18n";
import { mockPermissions } from "@/mocks/permissions";
import { popularScreens, quickActions, searchScreens } from "./searchScreens";

const t = (k: string) => i18n.t(k);
const names = (term: string, role = "ADMINISTRATOR") => searchScreens(term, role, mockPermissions(role), t).map((h) => h.label);

// RF-BUS-01 (R6, CA10)
describe("searchScreens", () => {
  it("RN-ORG-18 (#1274): a tela de uma função desligada sai da busca", () => {
    const perms = mockPermissions("COORDINATOR");
    const found = (functions?: { payables: boolean }) => searchScreens("despesas", "COORDINATOR", perms, t, functions).map((h) => h.label);
    expect(found()).toContain("Contas a Pagar");
    expect(found({ payables: false })).not.toContain("Contas a Pagar");
  });

  it("acha Graduações por 'faixa', sem acento nem maiúscula", () => {
    expect(names("faixa")).toContain("Graduações");
    expect(names("FAIXA")).toContain("Graduações");
    expect(names("graduacoes")).toContain("Graduações");
  });

  it("'editar aluno' acha Alunos e 'nova matrícula' acha a ação de matrícula", () => {
    expect(names("editar aluno")).toContain("Alunos");
    const hit = searchScreens("nova matricula", "ADMINISTRATOR", mockPermissions("ADMINISTRATOR"), t).find((h) => h.kind === "action");
    expect(hit).toMatchObject({ label: "Nova Matrícula", href: "/alunos/nova-matricula" });
  });

  it("só mostra o que o perfil acessa", () => {
    const perms = { ...mockPermissions("ADMINISTRATOR"), GRADUATION: "NONE" as const };
    expect(searchScreens("faixa", "ADMINISTRATOR", perms, t).map((h) => h.label)).not.toContain("Graduações");
    // Administradores (STAFF_USERS) é só do Coordenador
    expect(names("usuarios")).not.toContain("Auxiliares");
    expect(names("usuarios", "COORDINATOR")).toContain("Auxiliares");
  });

  it("'despesas' acha Contas a Pagar só para quem tem acesso (issue 795)", () => {
    expect(names("despesas", "COORDINATOR")).toContain("Contas a Pagar");
    const sem = { ...mockPermissions("COORDINATOR"), COLLECTIONS: "NONE" as const };
    expect(searchScreens("despesas", "COORDINATOR", sem, t).map((h) => h.label)).not.toContain("Contas a Pagar");
  });

  it("não mostra tela que ainda não existe (RNF-57) e termo vazio não acha nada", () => {
    expect(names("relatorios", "COORDINATOR")).toEqual([]);
    expect(names("   ")).toEqual([]);
  });
});

// RF-BUS-02 (CA1, CA2)
describe("atalhos da busca vazia", () => {
  const perms = mockPermissions("COORDINATOR");
  it("traz as telas e as ações na ordem fixa", () => {
    expect(popularScreens("COORDINATOR", perms, t).map((h) => h.label)).toEqual(["Cobranças", "Alunos", "Agenda", "Graduações"]);
    expect(quickActions("COORDINATOR", perms, t).map((h) => h.label)).toEqual(["Nova Matrícula", "Novo Comunicado", "Nova Turma", "Novo Professor"]);
    expect(quickActions("COORDINATOR", perms, t)[0].href).toBe("/alunos/nova-matricula");
  });

  it("some o que o perfil não acessa", () => {
    const sem = { ...perms, GRADUATION: "NONE" as const, COLLECTIONS: "NONE" as const };
    expect(popularScreens("COORDINATOR", sem, t).map((h) => h.label)).toEqual(["Alunos", "Agenda"]);
  });
});
