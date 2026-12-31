import { mockPermissions } from "@/mocks/permissions";
import { buildTabs } from "@/features/permissions/buildTabs";
import { menuCatalog } from "@/features/permissions/menuCatalog";
import { notificationTarget } from "@/features/notifications/notificationActions";
import type { NotificationType } from "@/features/notifications/useNotifications";
import { activeItemOf, canAccess, findRoute, hrefOf, portalTabs, routes, routeById, showsConnectionNotice, teacherGoesHome, usesManagementShell } from "./routes";

const t = (k: string) => k;
const ids = routes.map((r) => r.id);

describe("mapa de rotas (CA4)", () => {
  it("ids e endereços não se repetem", () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(routes.map((r) => r.path)).size).toBe(routes.length);
  });

  it("todo item do menu, toda aba do celular e todo destino de notificação existe no mapa", () => {
    for (const i of menuCatalog.flatMap((g) => g.items)) expect(ids).toContain(i.id);
    for (const tab of buildTabs(mockPermissions("COORDINATOR"), t)) expect(ids).toContain(tab.id);
    const types: NotificationType[] = ["PAYMENT_RECEIVED", "STUDENT_MAJORITY", "EMAIL_PROBLEM", "INVITE_PENDING", "CLOSURE_REQUEST", "PORTAL_REQUEST", "PAYMENT_PROOF", "PAYMENT_REFUSED", "PAYMENT_DISPUTED", "PAYMENT_DUPLICATE", "PAYMENT_UNMATCHED", "DATA_DELETION_REQUEST", "MP_DISCONNECTED", "SUBSCRIPTION_OVERDUE", "SUBSCRIPTION_INVOICE_DUE", "SUBSCRIPTION_STATUS_CHANGE", "SUBSCRIPTION_COURTESY_ENDING", "SUBSCRIPTION_PRICE_CHANGE", "SUBSCRIPTION_PRICE_CANCELED", "PLATFORM_NOTICE", "MODALITY_REACTIVATED", "CLASS_WITHOUT_TEACHER", "TWO_UNPAID_MONTHS"];
    for (const type of types) {
      for (const refType of [null, "student"]) {
        const to = notificationTarget({ type, refType, refId: refType ? "7" : null });
        expect(findRoute(to.split("?")[0]), to).toBeDefined();
      }
    }
    expect(notificationTarget({ type: "MP_DISCONNECTED", refType: null, refId: null, unitId: "u1" })).toBe("/configuracoes/academia?aba=recebimento");
    expect(notificationTarget({ type: "EMAIL_PROBLEM", refType: "student", refId: "7" })).toBe("/alunos/7");
    // RF-ASS-04 (D4): a notificação de assinatura leva à tela onde se paga.
    for (const type of types.filter((x) => x.startsWith("SUBSCRIPTION_"))) expect(notificationTarget({ type, refType: null, refId: null })).toBe("/configuracoes/assinatura");
  });

  it("o item ativo e a trilha vêm do mapa", () => {
    expect(activeItemOf(findRoute("/"))).toBe("home");
    expect(activeItemOf(findRoute("/alunos/nova-matricula"))).toBe("students");
    expect(findRoute("/alunos/nova-matricula")?.trail).toBe("enrollmentWizard.trail");
    expect(activeItemOf(findRoute("/alunos/12"))).toBe("students");
    expect(findRoute("/alunos/12")?.id).toBe("studentRecord");
    // Issue 788: ficha e edição são telas irmãs da lista (sem rota-mãe), cada uma com o trecho fixo da trilha.
    expect(findRoute("/alunos/12")?.parent).toBeUndefined();
    expect(findRoute("/alunos/12")?.trail).toBe("students.record.title");
    expect(findRoute("/alunos/12/editar")?.id).toBe("studentEdit");
    expect(findRoute("/alunos/12/editar")?.trail).toBe("students.edit.title");
    expect(findRoute("/alunos/nova-matricula")?.id).toBe("enrollment");
    expect(findRoute("/cobrancas/previa")?.id).toBe("chargePreview");
    expect(findRoute("/cobrancas/c1")?.id).toBe("chargePanel");
    expect(findRoute("/contas-a-pagar/resumo")?.id).toBe("payablesSummary");
    expect(findRoute("/contas-a-pagar/c4")?.id).toBe("payablePanel");
    expect(activeItemOf(findRoute("/contas-a-pagar/c4"))).toBe("payables");
    expect(findRoute("/planos/lista")?.id).toBe("plansList");
    expect(findRoute("/planos/p5")?.id).toBe("planPanel");
    expect(activeItemOf(findRoute("/cobrancas/previa"))).toBe("upcomingCharges");
    expect(activeItemOf(findRoute("/configuracoes"))).toBe("");
    expect(activeItemOf(findRoute("/agenda/aulas/3/alunos/4"))).toBe("agenda");
    // Issue 1268: a academia tem uma área só; os endereços de unidade levam a ela.
    expect(findRoute("/configuracoes/academia/permissoes")?.trail).toBe("permissionsTable.title");
    expect(activeItemOf(findRoute("/configuracoes/academia/permissoes"))).toBe("academySettings");
    expect(findRoute("/configuracoes/unidades/u1")?.id).toBe("unitSettingsOld");
    expect(findRoute("/configuracoes/unidades/nova")?.id).toBe("newUnitOld");
    expect(findRoute("/nao-existe")).toBeUndefined();
    expect(hrefOf("students")).toBe("/alunos");
  });

  it("issue 801 CA12: só aula, cobrança, conta a pagar e plano (consulta de um bloco, em gaveta) têm rota-mãe; os endereços novos não se confundem com :id", () => {
    expect(routes.filter((r) => r.parent).map((r) => r.id).sort()).toEqual(["agendaEvent", "auditRecord", "chargePanel", "lesson", "payablePanel", "planPanel", "recess"]);
    for (const [path, id] of [
      ["/professores/novo", "teacherNew"],
      ["/professores/t1", "teacherPanel"],
      ["/professores/t1/editar", "teacherEdit"],
      ["/turmas/nova", "classNew"],
      ["/turmas/c1", "classPanel"],
      ["/turmas/c1/editar", "classEdit"],
      ["/agenda/aulas/3/alunos/4", "teacherRecord"],
    ]) {
      expect(findRoute(path)?.id, path).toBe(id);
      expect(activeItemOf(findRoute(path))).toBe(id.startsWith("teacher") && id !== "teacherRecord" ? "teachers" : id.startsWith("class") ? "classes" : "agenda");
    }
    expect(findRoute("/professores/novo")?.trail).toBe("teachers.new.title");
    expect(findRoute("/turmas/nova")?.trail).toBe("classes.new.title");
    expect(findRoute("/turmas/c1/editar")?.trail).toBe("classes.edit.title");
  });

  it("CA6: endereço que mudou tem redirecionamento no mapa", () => {
    expect(routeById("plansList").redirect).toBe("/planos");
    expect(routeById("staffUsers").redirect).toBe("/administradores");
    // issue 1268: Organização e Unidade viraram a Academia; os endereços antigos levam a ela.
    for (const id of ["organizationSettingsOld", "unitsOld", "newUnitOld", "unitOld", "unitSettingsOld"]) expect(routeById(id).redirect, id).toBe("/configuracoes/academia");
    for (const id of ["permissionsTableOld", "permissionsTableUnit", "permissionsTableUnitId"]) expect(routeById(id).redirect, id).toBe("/configuracoes/academia/permissoes");
    // issue 909 (CA10): Feriados e Recessos saiu do menu; os dois endereços antigos levam à Agenda.
    expect(routeById("noClassDaysOld").redirect).toBe("/agenda");
    expect(routeById("noClassDaysOlder").redirect).toBe("/agenda");
    expect(findRoute("/feriados-e-recessos")?.id).toBe("noClassDaysOld");
    expect(findRoute("/dias-sem-aula")?.id).toBe("noClassDaysOlder");
    expect(menuCatalog.flatMap((g) => g.items).map((i) => i.id)).not.toContain("noClassDays");
    // #747: as telas que viraram abas, sem item no menu.
    for (const [id, tab] of [["modalities", "modalidades"], ["ageRanges", "faixas-etarias"], ["terms", "termos"]]) {
      expect(routeById(id).redirect).toBe(`/configuracoes/academia?aba=${tab}`);
      expect(activeItemOf(findRoute(routeById(id).path))).toBe("academySettings");
      expect(menuCatalog.flatMap((g) => g.items).map((i) => i.id)).not.toContain(id);
    }
  });

  it("item fora do menu não tem tela", () => {
    expect(findRoute("/relatorios")).toBeUndefined();
    expect(findRoute("/aulas-experimentais")).toBeUndefined();
  });
});

// Perfis que entram hoje, pela lista fixa do App.tsx antes da #675 (D1): o acesso por permissão libera os mesmos.
const ALL = ["COORDINATOR", "ADMINISTRATOR", "TEACHER"];
const GESTAO = ["COORDINATOR", "ADMINISTRATOR"];
const legacy: Record<string, string[]> = {
  agenda: ALL, lesson: ALL, agendaEvent: ALL, teacherRecord: ["TEACHER"], teacherNotices: ["TEACHER"], newAnnouncement: GESTAO,
  administrators: ["COORDINATOR"], administratorPanel: ["COORDINATOR"], administratorEdit: ["COORDINATOR"], dataSecurity: GESTAO,
};

describe("equivalência do acesso por permissão com a lista de perfis de hoje (CA5, D1)", () => {
  const management = routes.filter((r) => r.area === "management" && !r.redirect && !r.item?.state);
  it.each(management.map((r) => [r.id, r] as const))("%s libera os mesmos perfis", (id, route) => {
    const expected = legacy[id] ?? GESTAO;
    const allowed = ALL.filter((role) => canAccess(route, role, mockPermissions(role)));
    expect(allowed).toEqual(expected);
  });

  it("RN-ORG-18: rota de função desligada não abre para ninguém; ligada ou sem resposta, vale a permissão", () => {
    for (const id of ["payables", "payablePanel", "payablesSummary"]) {
      const perms = mockPermissions("COORDINATOR");
      expect(canAccess(routeById(id), "COORDINATOR", perms, { payables: false }), id).toBe(false);
      expect(canAccess(routeById(id), "COORDINATOR", perms, { payables: true }), id).toBe(true);
      expect(canAccess(routeById(id), "COORDINATOR", perms, {}), id).toBe(true);
    }
    expect(canAccess(routeById("collections"), "COORDINATOR", mockPermissions("COORDINATOR"), { payables: false })).toBe(true);
  });

  it("perfil do portal não entra em rota da gestão, nem o da gestão em rota do portal; sem perfil, nada", () => {
    expect(canAccess(routeById("students"), "STUDENT", mockPermissions("STUDENT"))).toBe(false);
    expect(canAccess(routeById("portalFinance"), "COORDINATOR", mockPermissions("COORDINATOR"))).toBe(false);
    expect(canAccess(routeById("portalFinance"), "STUDENT", undefined)).toBe(true);
    expect(canAccess(routeById("home"), undefined, undefined)).toBe(false);
  });

  it("#747 CA6: perfil do portal não entra na Academia nem nos endereços antigos", () => {
    for (const id of ["academySettings", "organizationSettingsOld", "modalities", "ageRanges", "terms"]) {
      expect(canAccess(routeById(id), "STUDENT", mockPermissions("STUDENT")), id).toBe(false);
    }
  });

  it("#789 CA9: o Professor não alcança nenhuma rota da gestão nem do portal; as dele e as comuns ficam", () => {
    const perms = mockPermissions("TEACHER");
    for (const r of routes.filter((x) => !x.redirect)) {
      const own = r.area === "both" || !!r.teacher;
      expect(teacherGoesHome(r, "TEACHER"), r.id).toBe(!own);
      if (!own) expect(canAccess(r, "TEACHER", perms), r.id).toBe(false);
    }
    expect(routes.filter((r) => r.teacher).map((r) => r.id)).toEqual(["home", "agenda", "lesson", "agendaEvent", "teacherRecord", "teacherNotices"]);
    expect(usesManagementShell("TEACHER")).toBe(false);
    expect(usesManagementShell("COORDINATOR") && usesManagementShell("ADMINISTRATOR")).toBe(true);
    expect(teacherGoesHome(routeById("students"), "COORDINATOR")).toBe(false);
  });

  it("#789 CA10: Coordenador e Administrador não entram em Avisos do Professor", () => {
    for (const role of GESTAO) expect(canAccess(routeById("teacherNotices"), role, mockPermissions(role)), role).toBe(false);
  });

  it("#789 CA4, CA8: a ficha pela aula do Professor depende da permissão do servidor; Enviar comunicado não é dele (issue 904)", () => {
    const perms = mockPermissions("TEACHER");
    expect(canAccess(routeById("teacherRecord"), "TEACHER", { ...perms, STUDENT_RECORD: "NONE" })).toBe(false);
    expect(canAccess(routeById("newAnnouncement"), "TEACHER", perms)).toBe(false);
    expect(teacherGoesHome(routeById("newAnnouncement"), "TEACHER")).toBe(true);
  });

  it("CA5: sem a chave do servidor a rota nega (Professor sem comunicados, Administrador sem a Academia)", () => {
    expect(canAccess(routeById("announcements"), "TEACHER", { ...mockPermissions("TEACHER"), ANNOUNCEMENTS: "NONE" })).toBe(false);
    expect(canAccess(routeById("academySettings"), "ADMINISTRATOR", { ...mockPermissions("ADMINISTRATOR"), UNIT_SETTINGS: "NONE" })).toBe(false);
  });
});

describe("abas do portal por perfil (#789 CA3)", () => {
  const tabs = (role: string, reduced = false, permissions = mockPermissions(role)) =>
    portalTabs.filter((x) => x.roles.includes(role) && !(reduced && x.full) && canAccess(routeById(x.routeId), role, permissions)).map((x) => x.routeId);

  it("Aluno e Responsável: Início, Agenda, Financeiro e Avisos; reduzido, só Financeiro (Minhas informações virou a aba Meus dados de Minha conta)", () => {
    for (const role of ["STUDENT", "GUARDIAN"]) {
      expect(tabs(role)).toEqual(["home", "portalAgenda", "portalFinance", "portalAnnouncements"]);
      expect(tabs(role, true)).toEqual(["portalFinance"]);
    }
  });

  it("Professor: Início, Agenda e Avisos, sem a aba Enviar comunicado (issue 904)", () => {
    expect(tabs("TEACHER")).toEqual(["home", "agenda", "teacherNotices"]);
  });

  it("toda aba aponta para uma rota do mapa", () => {
    for (const x of portalTabs) expect(ids).toContain(x.routeId);
  });
});

describe("aviso de conexão da unidade (issue 954 CA10)", () => {
  const shows = (path: string) => showsConnectionNotice(findRoute(path));
  it("aparece no Início e no Financeiro (com as telas filhas)", () => {
    for (const p of ["/", "/cobrancas", "/cobrancas/atrasados", "/cobrancas/recebimentos", "/cobrancas/abc", "/cobrancas/conferencia", "/planos", "/planos/abc", "/beneficios"]) expect(shows(p), p).toBe(true);
  });
  it("não aparece nas demais telas", () => {
    for (const p of ["/alunos", "/alunos/abc", "/professores", "/turmas", "/agenda", "/operacao/pedidos", "/configuracoes/academia", "/configuracoes/assinatura", "/conta"]) expect(shows(p), p).toBe(false);
    expect(showsConnectionNotice(undefined)).toBe(false);
  });
});
