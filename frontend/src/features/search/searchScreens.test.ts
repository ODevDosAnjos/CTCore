import i18n from "@/i18n";
import { mockPermissions } from "@/mocks/permissions";
import { searchScreens } from "./searchScreens";

const t = (k: string) => i18n.t(k);
const names = (term: string, role = "ADMINISTRATOR") => searchScreens(term, role, mockPermissions(role), t).map((h) => h.label);

// RF-BUS-01 (R6, CA10)
describe("searchScreens", () => {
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
    expect(names("usuarios")).not.toContain("Administradores");
    expect(names("usuarios", "COORDINATOR")).toContain("Administradores");
  });

  it("não mostra tela que ainda não existe (RNF-57) e termo vazio não acha nada", () => {
    expect(names("relatorios", "COORDINATOR")).toEqual([]);
    expect(names("   ")).toEqual([]);
  });
});
