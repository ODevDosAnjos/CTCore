import { generatePath, matchRoutes } from "react-router";
import type { FunctionKey, FunctionMap, Permission, PermissionMap } from "./features/permissions/types";

// RNF-43: mapa único de rotas. Dele saem as rotas do App, o menu, o item ativo, a trilha, as abas do celular e os destinos das notificações.
// O servidor continua sendo a barreira (403 em toda rota); o acesso daqui só evita mostrar tela que ele recusaria.

export const MANAGEMENT_ROLES = ["COORDINATOR", "ADMINISTRATOR", "TEACHER"];

export interface MenuGroupDef {
  id: string;
  /** Ícone do grupo no menu lateral. */
  icon?: string;
}
/** Nomes em pt-BR.json: menu.groups.<id>. A ordem daqui é a ordem do menu. */
export const menuGroups: MenuGroupDef[] = [
  { id: "home" },
  { id: "people", icon: "Users" },
  { id: "operation", icon: "CalendarDays" },
  { id: "finance", icon: "Wallet" },
  { id: "reports", icon: "ChartColumn" },
  { id: "settings", icon: "Settings" },
];

export interface MenuItemDef {
  group: string;
  icon: string;
  /** "off": ainda não aparece no menu (RNF-57). Sem valor: a tela existe. */
  state?: "off";
}

export interface AppRoute {
  id: string;
  path: string;
  /** "management": só Coordenador, Administrador e Professor; "portal": só os demais perfis; "both": qualquer perfil logado. */
  area: "management" | "portal" | "both" | "platform";
  /** Nível diferente de NONE na permissão do servidor libera a rota e mostra o item no menu (D1). */
  permission?: Permission;
  /** Função da academia (RN-ORG-18): desligada, a rota e o item de menu somem. */
  fn?: FunctionKey;
  /** Restringe a perfis quando não há permissão equivalente (D1). */
  roles?: string[];
  /** Quando é o item do menu, a rota se marca; senão, `menu` diz qual item fica marcado. */
  item?: MenuItemDef;
  menu?: string;
  /** Chave i18n do último trecho da trilha. */
  trail?: string;
  /** issue 789: rota da gestão que o Professor também alcança (na moldura do portal); as demais da gestão levam o Professor ao Início. */
  teacher?: true;
  /** Rota-mãe: a tela dela tem um `<Outlet />` para esta; só consulta de um bloco em gaveta (RNF-59): aula, cobrança, plano e registro de auditoria. */
  parent?: string;
  /** Endereço que mudou: leva ao novo (R6). */
  redirect?: string;
  /** Com `redirect`: o nome antigo da aba (`?aba=`) e o novo. */
  tabs?: Record<string, string>;
}

const m = (id: string, path: string, permission: Permission, group: string, icon: string, state?: MenuItemDef["state"]): AppRoute => ({
  id,
  path,
  area: "management",
  permission,
  item: { group, icon, state },
});
const sub = (id: string, path: string, menu: string, permission: Permission, extra: Partial<AppRoute> = {}): AppRoute => ({ id, path, area: "management", permission, menu, ...extra });

export const routes: AppRoute[] = [
  { id: "home", path: "/", area: "both", permission: "HOME", item: { group: "home", icon: "House" }, teacher: true },
  { id: "account", path: "/conta", area: "both" },
  // RF-AJU-04: Novidades pelo menu do avatar da gestão; sem item no menu lateral.
  { id: "news", path: "/novidades", area: "management", roles: ["COORDINATOR", "ADMINISTRATOR"] },
  { id: "confirmEmail", path: "/confirmar-email/:code", area: "both" },
  { id: "noAccess", path: "/sem-acesso", area: "both" },
  // RF-PNL-01: painel da plataforma; só a equipe (sessão sem vínculo, com `platform`), na moldura própria (PlatformShell).
  { id: "platformHome", path: "/plataforma", area: "platform" },
  // RF-PNL-02: lista de organizações do painel.
  { id: "platformOrganizations", path: "/plataforma/organizacoes", area: "platform" },
  // RF-PNL-03 (RNF-59): a ficha é tela irmã da lista, com trilha; o nome da organização entra pela tela (useScreenTrail).
  { id: "platformOrganization", path: "/plataforma/organizacoes/:id", area: "platform", menu: "platformOrganizations", trail: "platform.organization.trail" },
  // RF-PNL-08: avisos e notas de versão; só o Dono (o servidor é a barreira).
  { id: "platformNotices", path: "/plataforma/avisos", area: "platform" },
  // RF-PNL-12: cupons; só o Dono (o servidor é a barreira).
  { id: "platformCoupons", path: "/plataforma/cupons", area: "platform" },
  { id: "platformPrices", path: "/plataforma/precos", area: "platform" },
  { id: "platformCatalog", path: "/plataforma/catalogo", area: "platform" },
  // RF-PNL-07: modelos de termos e políticas; só o Dono (o servidor é a barreira).
  { id: "platformDocuments", path: "/plataforma/modelos", area: "platform" },
  // RF-PNL-13: sugestões das gestões; Dono e Suporte (o servidor é a barreira).
  { id: "platformSuggestions", path: "/plataforma/sugestoes", area: "platform" },
  // RF-PNL-11: equipe da plataforma (só o Dono).
  { id: "platformTeam", path: "/plataforma/equipe", area: "platform" },

  m("students", "/alunos", "STUDENT_MANAGE", "people", "Users"),
  // RNF-59 (issue 788): a ficha é tela irmã da lista, com trilha; o nome do aluno entra pela tela (useScreenTrail).
  sub("studentRecord", "/alunos/:id", "students", "STUDENT_MANAGE", { trail: "students.record.title" }),
  sub("studentEdit", "/alunos/:id/editar", "students", "STUDENT_MANAGE", { trail: "students.edit.title" }),
  sub("studentQuick", "/alunos/cadastro-rapido", "students", "STUDENT_MANAGE", { trail: "students.quickRegistration.trail" }),
  sub("enrollment", "/alunos/nova-matricula", "students", "STUDENT_MANAGE", { trail: "enrollmentWizard.trail" }),
  m("teachers", "/professores", "TEACHERS", "people", "UserCheck"),
  m("administrators", "/administradores", "STAFF_USERS", "people", "ShieldCheck"),
  // RNF-59 (issue 902): ficha e edição do Administrador são telas irmãs da lista, com trilha; o nome entra pela tela (useScreenTrail).
  sub("administratorPanel", "/administradores/:id", "administrators", "STAFF_USERS", { trail: "administrators.panel.eyebrow" }),
  sub("administratorEdit", "/administradores/:id/editar", "administrators", "STAFF_USERS", { trail: "administrators.edit.title" }),
  // RNF-59 (issue 801): ficha, cadastro e edição do professor são telas irmãs da lista, com trilha; o nome entra pela tela (useScreenTrail).
  sub("teacherPanel", "/professores/:id", "teachers", "TEACHERS", { trail: "teachers.panel.eyebrow" }),
  sub("teacherNew", "/professores/novo", "teachers", "TEACHERS", { trail: "teachers.new.title" }),
  sub("teacherEdit", "/professores/:id/editar", "teachers", "TEACHERS", { trail: "teachers.edit.title" }),

  { ...m("agenda", "/agenda", "AGENDA_VIEW", "operation", "CalendarDays"), teacher: true },
  sub("lesson", "/agenda/aulas/:id", "agenda", "AGENDA_VIEW", { parent: "agenda", teacher: true }),
  // Issue 909: painéis do Evento (Seminário, Reunião, Outro) e do Recesso, em gaveta sobre a Agenda como o da aula.
  sub("agendaEvent", "/agenda/eventos/:id", "agenda", "AGENDA_VIEW", { parent: "agenda", teacher: true }),
  sub("recess", "/agenda/recessos/:id", "agenda", "NO_CLASS_DAYS", { parent: "agenda" }),
  // A ficha pela aula abre só com "ver ficha do aluno" (issue 789, D3); é tela irmã da agenda (RNF-59, issue 801), com "Voltar para a aula" no lugar da trilha.
  sub("teacherRecord", "/agenda/aulas/:id/alunos/:studentId", "agenda", "STUDENT_RECORD", { roles: ["TEACHER"], teacher: true }),
  m("classes", "/turmas", "CLASSES_MANAGE", "operation", "LayoutGrid"),
  // RNF-59 (issue 801): ficha, cadastro e edição da turma são telas irmãs da lista, com trilha.
  sub("classPanel", "/turmas/:id", "classes", "CLASSES_MANAGE", { trail: "classes.panel.eyebrow" }),
  sub("classNew", "/turmas/nova", "classes", "CLASSES_MANAGE", { trail: "classes.new.title" }),
  sub("classEdit", "/turmas/:id/editar", "classes", "CLASSES_MANAGE", { trail: "classes.edit.title" }),
  m("requests", "/operacao/pedidos", "STUDENT_MANAGE", "operation", "Inbox"),
  sub("requestsOld", "/pedidos", "requests", "STUDENT_MANAGE", { redirect: "/operacao/pedidos" }),
  m("announcements", "/operacao/comunicados", "ANNOUNCEMENTS", "operation", "Megaphone"),
  sub("newAnnouncement", "/operacao/comunicados/novo", "announcements", "ANNOUNCEMENTS"),
  // Issue 1112 (RN-COM-06): edição do agendado, tela irmã da lista, com trilha.
  sub("editAnnouncement", "/operacao/comunicados/:id/editar", "announcements", "ANNOUNCEMENTS", { trail: "announcements.edit.title" }),
  sub("announcementsOld", "/comunicados", "announcements", "ANNOUNCEMENTS", { redirect: "/operacao/comunicados" }),
  sub("newAnnouncementOld", "/comunicados/novo", "announcements", "ANNOUNCEMENTS", { redirect: "/operacao/comunicados/novo" }),
  // Issue 909: Feriados e Recessos saiu do menu; o Recesso é um tipo de Evento da Agenda e os endereços antigos levam a ela.
  sub("noClassDaysOld", "/feriados-e-recessos", "agenda", "AGENDA_VIEW", { redirect: "/agenda" }),
  sub("noClassDaysOlder", "/dias-sem-aula", "agenda", "AGENDA_VIEW", { redirect: "/agenda" }),
  m("graduation", "/graduacao", "GRADUATION", "operation", "Award"),
  // RF-GRA-03 (issue 107): tela irmã da lista, com trilha.
  sub("graduationBatch", "/graduacao/lote", "graduation", "GRADUATION", { trail: "graduationBatch.trail" }),
  m("trialClasses", "/aulas-experimentais", "TRIAL_CLASSES", "operation", "Ticket", "off"),

  m("collections", "/cobrancas", "COLLECTIONS", "finance", "Wallet"),
  // RF-COB-03 (issue 915): a prévia da geração, com o nome novo; o endereço antigo leva a ele.
  m("upcomingCharges", "/cobrancas/proximas-mensalidades", "COLLECTIONS", "finance", "CalendarClock"),
  m("overdue", "/cobrancas/atrasados", "COLLECTIONS", "finance", "ClockAlert"),
  m("dailyReceipts", "/cobrancas/recebimentos", "COLLECTIONS", "finance", "Receipt"),
  // RF-CPG-02 (issues 793 e 795): Financeiro › Contas a Pagar.
  { ...m("payables", "/contas-a-pagar", "COLLECTIONS", "finance", "FileText"), fn: "payables" },
  // RN-CPG-07 (issue 1278): histórico da conta, em gaveta sobre a lista.
  sub("payablePanel", "/contas-a-pagar/:id", "payables", "COLLECTIONS", { parent: "payables", fn: "payables" }),
  sub("chargePanel", "/cobrancas/:id", "collections", "COLLECTIONS", { parent: "collections" }),
  sub("chargeRenegotiate", "/cobrancas/:id/renegociar", "collections", "COLLECTIONS", { trail: "charges.renegotiate.title" }),
  sub("chargePreview", "/cobrancas/previa", "upcomingCharges", "COLLECTIONS", { redirect: "/cobrancas/proximas-mensalidades" }),
  sub("paymentProofs", "/cobrancas/conferencia", "collections", "COLLECTIONS"),
  m("plans", "/planos", "PLANS", "finance", "Layers"),
  sub("planPanel", "/planos/:id", "plans", "PLANS", { parent: "plans" }),
  sub("plansList", "/planos/lista", "plans", "PLANS", { redirect: "/planos" }),
  m("benefits", "/beneficios", "BENEFITS", "finance", "Gift"),
  // RF-CPG-03 (issue 794): tela irmã da lista, aberta por um botão no cabeçalho dela; sem item de menu próprio (RNF-57, decisão do dono de 09/12/2026); marca Contas a Pagar.
  sub("payablesSummary", "/contas-a-pagar/resumo", "payables", "REVENUE", { trail: "payables.summary.trail", fn: "payables" }),

  // issue 789: Avisos do Professor (notificações e comunicados), só dele; sem item no menu (a moldura dele é a do portal).
  { id: "teacherNotices", path: "/avisos", area: "management", roles: ["TEACHER"], teacher: true },

  m("reports", "/relatorios", "REPORTS", "reports", "ChartColumn", "off"),

  // `/configuracoes` não é item do menu: nenhum item fica marcado nela.
  { id: "settings", path: "/configuracoes", area: "management", permission: "UNIT_SETTINGS" },
  // RF-ORG-09 (issue 1268): primeiro item de Configurações; os dados, o recebimento e as regras da academia numa área só.
  m("academySettings", "/configuracoes/academia", "UNIT_SETTINGS", "settings", "Building"),
  // Os endereços de Organização e de Unidade levam à Academia; `tabs` troca o nome da aba do endereço antigo.
  sub("organizationSettingsOld", "/configuracoes/organizacao", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia", tabs: { geral: "dados" } }),
  sub("unitsOld", "/configuracoes/unidades", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia" }),
  sub("newUnitOld", "/configuracoes/unidades/nova", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia" }),
  sub("unitOld", "/configuracoes/unidade", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia", tabs: { data: "dados", modalities: "modalidades", payments: "recebimento", rules: "regras" } }),
  sub("unitSettingsOld", "/configuracoes/unidades/:id", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia", tabs: { data: "dados", modalities: "modalidades", payments: "recebimento", rules: "regras" } }),
  // #747: viraram abas; os endereços antigos levam a elas.
  sub("modalities", "/configuracoes/modalidades", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia?aba=modalidades" }),
  sub("ageRanges", "/configuracoes/faixas-etarias", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia?aba=faixas-etarias" }),
  sub("terms", "/configuracoes/termos", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia?aba=termos" }),
  // #611: Usuários saiu de Configurações; os endereços antigos levam aos novos (R8).
  sub("staffUsers", "/configuracoes/usuarios", "administrators", "STAFF_USERS", { redirect: "/administradores" }),
  sub("permissionsTableOld", "/configuracoes/usuarios/permissoes", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia/permissoes" }),
  sub("permissionsTableUnit", "/configuracoes/unidade/permissoes", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia/permissoes" }),
  sub("permissionsTableUnitId", "/configuracoes/unidades/:id/permissoes", "academySettings", "UNIT_SETTINGS", { redirect: "/configuracoes/academia/permissoes" }),
  sub("permissionsTable", "/configuracoes/academia/permissoes", "academySettings", "UNIT_SETTINGS", { trail: "permissionsTable.title" }),
  m("subscription", "/configuracoes/assinatura", "SUBSCRIPTION", "settings", "CreditCard"),
  // RF-ORG-09: abas Auditoria, Importar e exportar e Duas etapas, cada uma pela permissão dela.
  m("dataSecurity", "/configuracoes/dados-e-seguranca", "AUDIT", "settings", "ScrollText"),
  // RF-AUD-02: o registro, em gaveta sobre a lista da aba Auditoria.
  sub("auditRecord", "/configuracoes/dados-e-seguranca/registros/:id", "dataSecurity", "AUDIT", { parent: "dataSecurity" }),

  { id: "portalRequests", path: "/portal/pedidos", area: "portal" },
  { id: "portalCard", path: "/portal/carteirinha", area: "portal" },
  { id: "portalAgenda", path: "/portal/agenda", area: "portal" },
  { id: "portalAnnouncements", path: "/portal/avisos", area: "portal" },
  { id: "portalFinance", path: "/portal/financeiro", area: "portal" },
  // Endereço antigo da aba Minhas informações, hoje Meus dados em Minha conta (RF-POR-07); mantém `?aluno=`.
  { id: "portalInfo", path: "/portal/minhas-informacoes", area: "portal", redirect: "/conta?aba=meus-dados" },
];

export const routeById = (id: string): AppRoute => {
  const r = routes.find((x) => x.id === id);
  if (!r) throw new Error(`rota desconhecida: ${id}`);
  return r;
};

/** Endereço de uma rota do mapa (com os parâmetros, se tiver). */
export const hrefOf = (id: string, params?: Record<string, string>): string => generatePath(routeById(id).path, params);

// Rotas com elemento: as que existem no roteador (as ainda fora do menu não têm tela).
export const hasScreen = (r: AppRoute) => !r.item?.state;

/** Rota do mapa para um endereço (a mais específica); undefined se não houver (página não encontrada). */
export function findRoute(pathname: string): AppRoute | undefined {
  const live = routes.filter(hasScreen);
  const hit = matchRoutes(live.map((r) => ({ id: r.id, path: r.path })), pathname)?.at(-1);
  return live.find((r) => r.id === hit?.route.id);
}

/** Id do item do menu que fica marcado na rota ("" se nenhum). */
export const activeItemOf = (r: AppRoute | undefined): string => (r?.item ? r.id : (r?.menu ?? ""));

/**
 * Aviso de conexão da unidade (Mercado Pago desconectado ou expirado, issue 954): só no Início e nas telas do Financeiro (e as filhas delas:
 * ficha da cobrança, prévia, conferência, plano). Nas demais telas ele atrapalha e não ajuda.
 */
export const showsConnectionNotice = (r: AppRoute | undefined): boolean => !!r && (r.id === "home" || (r.item?.group ?? routes.find((x) => x.id === r.menu)?.item?.group) === "finance");

export const isManagement = (role: string | undefined) => !!role && MANAGEMENT_ROLES.includes(role);

/** issue 789: a moldura da gestão (menu lateral) é do Coordenador e do Administrador; o Professor usa a do portal. */
export const usesManagementShell = (role: string | undefined) => role === "COORDINATOR" || role === "ADMINISTRATOR";

/** issue 789 (R6): o Professor que abre endereço de gestão ou de portal que não é dele vai ao Início (as rotas `both` ficam como estão). */
export const teacherGoesHome = (r: AppRoute, role: string | undefined) => role === "TEACHER" && r.area !== "both" && !r.teacher;

export interface PortalTabDef {
  /** Chave i18n: portalShell.tabs.<id> e portalShell.tabsShort.<id>. */
  id: string;
  routeId: string;
  /** Ícone (lucide) usado no celular. */
  icon: "House" | "CalendarDays" | "Wallet" | "Bell" | "Megaphone";
  roles: string[];
  /** Some no portal reduzido (RN-POR-08). */
  full?: true;
}
const PORTAL = ["STUDENT", "GUARDIAN"];
/** issue 789: abas da moldura do portal por perfil, na ordem da barra. A aba some sem a permissão da rota (`canAccess`). */
export const portalTabs: PortalTabDef[] = [
  { id: "home", routeId: "home", icon: "House", roles: [...PORTAL, "TEACHER"], full: true },
  { id: "schedule", routeId: "portalAgenda", icon: "CalendarDays", roles: PORTAL, full: true },
  { id: "agenda", routeId: "agenda", icon: "CalendarDays", roles: ["TEACHER"] },
  { id: "finance", routeId: "portalFinance", icon: "Wallet", roles: PORTAL },
  { id: "notices", routeId: "portalAnnouncements", icon: "Bell", roles: PORTAL, full: true },
  { id: "notices", routeId: "teacherNotices", icon: "Bell", roles: ["TEACHER"] },
];

/** O mesmo critério do menu (D1): perfil da área, permissão do servidor diferente de NONE e função da academia ligada (RN-ORG-18). */
export function canAccess(r: AppRoute, role: string | undefined, permissions: PermissionMap | undefined, functions?: FunctionMap): boolean {
  if (!role) return false;
  if (r.fn && functions?.[r.fn] === false) return false;
  if (r.area === "platform") return false; // a equipe não tem vínculo, então não tem perfil aqui
  if (r.area === "management" && !(usesManagementShell(role) || (role === "TEACHER" && r.teacher))) return false;
  if (r.area === "portal" && isManagement(role)) return false;
  if (r.roles && !r.roles.includes(role)) return false;
  if (r.permission && isManagement(role)) return !!permissions && permissions[r.permission] !== "NONE";
  return true;
}
