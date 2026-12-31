import { http, HttpResponse, type HttpResponseResolver } from "msw";
import { isStrongPassword } from "@/features/auth/PasswordRules";
import { isValidCpf, isValidCpfOrCnpj, isValidPhone, normalizePhone, onlyDigits } from "@/components/fields/masks";
import { STATES } from "@/components/fields/states";
import { HOLIDAY_NAMES, nextHolidays, validateDay, type DayBody } from "./noClassDays";
import { gettingStartedSteps } from "./gettingStarted";
import { className } from "@/features/classes/classText";
import { activeGrant, resetSupport, supportRefusal, supportRoutes } from "./support";
import { platformAction, platformOrganizationDetail, platformOrganizationList, platformOverview } from "./platform";
import { isCalendarDate } from "@/lib/format";
import { latestDate, newsContent } from "@/features/news/content";
import { platformActiveNotices, platformNotices, platformPublishedNotes, platformReleaseNotes, resetPlatformNotices } from "./platformNotices";
import { platformCatalog, resetPlatformCatalog } from "./platformCatalog";
import { platformCoupons, resetPlatformCoupons } from "./platformCoupons";
import { platformPrices, publicPrices, resetPlatformPrices } from "./platformPrices";
import { platformDocuments, platformTerms, publicDocument, resetPlatformDocuments } from "./platformDocuments";
import { trialPage, trialRequest } from "./trial";
import { payByLinkStart, payByLinkView, resetPayByLink } from "./payByLink";
import { platformAccounts, resetPlatformAccounts } from "./platformAccounts";
import { platformTeam, resetPlatformTeam } from "./platformTeam";
import { ALL_KEYS, mockPermissions, NO_KEYS, type MockKeys } from "./permissions";
import { mockSearch } from "./busca";
import { payableRoutes } from "./payables";
import { functionOff, functionRoutes, mockFunctions, resetMockFunctions } from "./functions";
import { MANAGEMENT_ROLES } from "@/routes";
import { importRoutes, resetImports } from "./imports";
import { resetSupportTickets, supportTicketRoutes } from "./supportTickets";
import { platformSuggestionRoutes, resetSuggestions, suggestionRoutes } from "./suggestions";
import { signupRoutes } from "./signup";
import { ONBOARDING_EMAIL, newOnboardingSession, onboardingRoutes, resetOnboarding } from "./onboarding";
import { openSimulatedCheckout, simulatorRoutes } from "./simulator";
import { ABOUT_MAX, isWebLink, openingHoursProblems, type OpeningPeriod } from "@/features/organization/publicData";
import { reasonCheck, reasonDisplay, reasonStored } from "./reasons";
import { nextOf, stepKind } from "@/features/graduations/graduationStep";
import type { ReasonContext } from "@/features/reasons/reasons";
import { comEstadoForcado } from "./cenarios/estado";
import { consultaInvalida } from "./consultaInvalida";
import { alunosCenario } from "./cenarios/alunos";
import { cobrancasCenario } from "./cenarios/cobrancas";
import { portalCenario } from "./cenarios/portal";
import { listasCenario } from "./cenarios/listas";
import type { StudentSeal, StudentDetail, StudentGuardianData, StudentGuardianDataInput, StudentGuardianInput, StudentGuardianRow, StudentInput, StudentRow, StudentUpdate, QuickRegistrationInput, QuickRegistrationRow, QuickRowCheck } from "@/features/students/types";
import { isConfirmed, type AgeConfirmation } from "@/features/students/ageRange";
import { plainAnnouncement } from "@/features/announcements/announcementText";
import type { ChargeRow } from "@/features/charges/types";
import { summarize } from "@/features/students/studentFinancialSummary";

export type Method = "get" | "post" | "put" | "patch" | "delete";

export interface Route {
  method: Method;
  /** Caminho como no OpenAPI (sem o prefixo /api/v1), ex.: "/class-groups/{id}". */
  path: string;
  resolver: HttpResponseResolver;
}

const error = (status: number, code: string, message: string, fields: { field: string; message: string }[] = []) =>
  HttpResponse.json({ code, message, changed: false, fields, traceId: "mock" }, { status });

// Issue 1268: a academia tem uma unidade só, com o nome dela.
const ACADEMY = "Academia Alfa";
const session = {
  account: { id: "00000000-0000-0000-0000-000000000001", email: "ana@exemplo.com", name: "Ana", passwordChangedAt: "2026-08-12T12:00:00Z" as string | null, newsSeenUntil: latestDate(newsContent) as string | null },
  links: [
    { id: "00000000-0000-0000-0000-000000000002", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "COORDINATOR", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null },
  ],
  activeLinkId: "00000000-0000-0000-0000-000000000002" as string | null,
  twoFactor: { enabled: false, required: false, enabledAt: null as string | null },
};

// D7: "varios@exemplo.com" tem vínculos de Gestão e Portal em duas organizações e entra sem vínculo ativo.
const many = {
  account: { id: "00000000-0000-0000-0000-000000000009", email: "varios@exemplo.com", name: "Vera", passwordChangedAt: null as string | null },
  links: [
    { id: "00000000-0000-0000-0000-000000000011", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "ADMINISTRATOR", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: "2026-11-17T22:10:00Z" },
    { id: "00000000-0000-0000-0000-000000000012", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "STUDENT", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null },
    { id: "00000000-0000-0000-0000-000000000013", organizationId: "00000000-0000-0000-0000-000000000004", organizationName: "Academia Beta", role: "TEACHER", unitIds: [], unitNames: ["Academia Beta"], startsOn: null as string | null, studentNames: [] as string[], lastAccessAt: null },
  ],
  activeLinkId: null as string | null,
  twoFactor: { enabled: false, required: false, enabledAt: null as string | null },
};

// Duas etapas simuladas (RN-ACE-17): "duas@exemplo.com" tem as duas ligadas (login devolve bilhete);
// "vencida@exemplo.com" recebe um bilhete que o segundo passo recusa como vencido;
// "coord@exemplo.com" é Coordenador sem as duas etapas (configuração obrigatória).
// Código TOTP válido: 123456; código de reserva válido: RESERVA001; "limite" dá 429.
const withTwoFactor = (email: string, enabled: boolean, required: boolean) => ({
  ...session,
  account: { ...session.account, email },
  twoFactor: { enabled, required, enabledAt: enabled ? "2026-08-12T12:00:00Z" : null },
});
const accounts: Record<string, ReturnType<typeof withTwoFactor>> = {
  "duas@exemplo.com": withTwoFactor("duas@exemplo.com", true, true),
  "vencida@exemplo.com": withTwoFactor("vencida@exemplo.com", true, true),
  "coord@exemplo.com": withTwoFactor("coord@exemplo.com", false, true),
  // RF-CAD-04: Coordenador de organização recém-nascida do cadastro, com o assistente em aberto.
  [ONBOARDING_EMAIL]: withTwoFactor(ONBOARDING_EMAIL, false, false),
  // Aluno adulto com matrícula e termo pendente (#85): o portal leva ao aceite antes de qualquer tela.
  "termo@exemplo.com": {
    ...withTwoFactor("termo@exemplo.com", false, false),
    links: [{ id: "00000000-0000-0000-0000-000000000014", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "STUDENT", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-000000000014",
  },
  // Aluno cujas modalidades acabaram (#88): o portal abre reduzido (sem Agenda nem Avisos), sem termo pendente.
  "reduzido@exemplo.com": {
    ...withTwoFactor("reduzido@exemplo.com", false, false),
    account: { ...session.account, email: "reduzido@exemplo.com", name: "Gabriel Rocha" }, // canvas PortalReduzido: "Olá, Gabriel"
    links: [{ id: "00000000-0000-0000-0000-000000000015", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "STUDENT", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-000000000015",
  },
  // Aluno com tudo pausado (#1277): o portal abre reduzido e diz quando volta.
  "pausado@exemplo.com": {
    ...withTwoFactor("pausado@exemplo.com", false, false),
    account: { ...session.account, email: "pausado@exemplo.com", name: "Gabriel Rocha" },
    links: [{ id: "00000000-0000-0000-0000-000000000018", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "STUDENT", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-000000000018",
  },
  // Responsável com dois filhos (#89): o Início mostra a faixa de cartões e o total da família.
  "familia@exemplo.com": {
    ...withTwoFactor("familia@exemplo.com", false, false),
    links: [{ id: "00000000-0000-0000-0000-000000000016", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "GUARDIAN", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: ["Aluno Menor Fictício", "Filho Fictício Dois"], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-000000000016",
  },
  // Aluno adulto com portal completo (#418, teste visual da moldura do portal).
  "aluno@exemplo.com": {
    ...withTwoFactor("aluno@exemplo.com", false, false),
    links: [{ id: "00000000-0000-0000-0000-0000000000a1", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "STUDENT", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-0000000000a1",
  },
  // Gestão por perfil (#417, teste visual da moldura): Administrador e Professor com vínculo ativo.
  "admin@exemplo.com": {
    ...withTwoFactor("admin@exemplo.com", false, false),
    links: [{ id: "00000000-0000-0000-0000-000000000017", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "ADMINISTRATOR", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-000000000017",
  },
  "prof@exemplo.com": {
    ...withTwoFactor("prof@exemplo.com", false, false),
    links: [{ id: "00000000-0000-0000-0000-000000000018", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "TEACHER", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-000000000018",
  },
  // issue 1287: Administrador sem nenhuma das três liberações (estornar, cancelar cobrança e ver o faturamento).
  "restrito@exemplo.com": {
    ...withTwoFactor("restrito@exemplo.com", false, false),
    links: [{ id: "00000000-0000-0000-0000-00000000001b", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "ADMINISTRATOR", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-00000000001b",
  },
  // RN-ACE-27 / RF-ACE-10: a mesma pessoa é Administradora e Professora da Academia Alfa e troca pelo menu do avatar; entra na gestão.
  "doisvinculos@exemplo.com": {
    ...withTwoFactor("doisvinculos@exemplo.com", false, false),
    links: [{ id: "00000000-0000-0000-0000-000000000019", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "ADMINISTRATOR", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }, { id: "00000000-0000-0000-0000-00000000001a", organizationId: "00000000-0000-0000-0000-000000000003", organizationName: "Academia Alfa", role: "TEACHER", unitIds: [], unitNames: [ACADEMY], startsOn: "2026-01-10" as string | null, studentNames: [] as string[], lastAccessAt: null }],
    activeLinkId: "00000000-0000-0000-0000-000000000019",
  },
};
// RF-PNL-01: a equipe da plataforma não tem vínculo; a sessão traz `platform`. Entra com as duas etapas (RN-ACE-17).
const platformStaff = {
  ...withTwoFactor("plataforma@exemplo.com", true, true),
  account: { ...session.account, id: "00000000-0000-0000-0000-0000000000a1", email: "plataforma@exemplo.com", name: "Vitor Lima" },
  links: [] as typeof session.links,
  activeLinkId: null as string | null,
  platform: { role: "OWNER" as "OWNER" | "SUPPORT" },
};
accounts["plataforma@exemplo.com"] = platformStaff as unknown as (typeof accounts)[string];
// RF-AJU-04: a conta já viu as novidades, para o ponto do avatar não entrar nas outras telas; esta não viu nada.
accounts["novidades@exemplo.com"] = {
  ...withTwoFactor("novidades@exemplo.com", false, false),
  account: { ...session.account, email: "novidades@exemplo.com", newsSeenUntil: null },
};
const VALID_CODES = ["123456", "RESERVA001"];
// RF-LGP-02: o pedido de exclusão aberto da conta (um por academia; o simulado tem uma só).
let deletionRequest: { requestedAt: string; dueAt: string } | null = null;
const backupCodes = () => ({ backupCodes: Array.from({ length: 10 }, (_, i) => `RES${String(i + 1).padStart(2, "0")}A7K${String(i + 1).padStart(2, "0")}`) });
// phone e photoUrl só existem depois que o Perfil grava; a mudança troca o objeto, sem alterar os iniciais.
let current: typeof session & { account: { phone?: string | null; photoUrl?: string | null } } = session;

const initialSessions = () => [
  { id: "00000000-0000-0000-0000-000000000031", device: "Chrome em Windows", city: null as string | null, createdAt: "2026-10-17T12:00:00Z", lastUsedAt: "2026-10-18T09:00:00Z", current: true },
  { id: "00000000-0000-0000-0000-000000000032", device: "Safari em iOS", city: "São Paulo" as string | null, createdAt: "2026-10-10T08:00:00Z", lastUsedAt: "2026-10-16T20:00:00Z", current: false },
];
let sessions = initialSessions();
// RN-ACE-25: atividade recente (dados fictícios; IP já mascarado, como o servidor manda).
const accountActivity = [
  { at: "2026-10-18T09:00:00Z", result: "SIGNED_IN", device: "Edge em macOS", city: null as string | null, ip: "203.0.113" as string | null },
  { at: "2026-10-16T20:00:00Z", result: "SESSION_REPLACED", device: "Opera em Android", city: "São Paulo" as string | null, ip: "198.51.100" as string | null },
  { at: "2026-10-15T22:10:00Z", result: "LOCKED", device: "Firefox em Linux", city: null as string | null, ip: "2001:db8:abcd::/48" as string | null },
  { at: "2026-10-15T22:05:00Z", result: "WRONG_PASSWORD", device: "Firefox em Linux", city: null as string | null, ip: "2001:db8:abcd::/48" as string | null },
  { at: "2026-10-14T07:30:00Z", result: "WRONG_CODE", device: "Aparelho desconhecido", city: null as string | null, ip: null as string | null },
  { at: "2026-10-13T07:30:00Z", result: "WRONG_EMAIL_CODE", device: "Chrome em Android", city: null as string | null, ip: "203.0.113" as string | null },
];
let announcementEmail = true;

// Sessão simulada: abre com um login bem-sucedido. Senha "errada" dá 401, "limite" dá 429.
let loggedIn = false;
// Troca de aparelho e códigos de reserva (issue 764): contas já ligadas têm 8, como o login diz; ativar ou gerar volta a 10.
let backupRemaining = 8;
let replacePending = false;
let ticketAccount: string | null = null;
// RN-ACE-31: computadores confiáveis por conta, em memória. `here` é o deste navegador (o que teria o cookie).
type MockComputer = { id: string; device: string; createdAt: string; expiresAt: string; lastUsedAt: string | null; here: boolean };
let trustedComputers: Record<string, MockComputer[]> = {};
let trustedSequence = 0;
const trustedOf = (email: string) => (trustedComputers[email] ?? []).filter((c) => Date.parse(c.expiresAt) > Date.now());
/** Tudo o que encerra a confiança no servidor: senha, duas etapas e sessões encerradas. */
const forgetComputers = (email: string) => void delete trustedComputers[email];
const canTrust = (email: string) => !(accounts[email] as { platform?: unknown } | undefined)?.platform;
const trustThisComputer = (email: string) => {
  trustedSequence += 1;
  const now = Date.now();
  const computer: MockComputer = {
    id: `00000000-0000-0000-0000-0000000c${String(trustedSequence).padStart(4, "0")}`,
    device: "Chrome em Windows",
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 7 * 24 * 60 * 60_000).toISOString(),
    lastUsedAt: null,
    here: true,
  };
  trustedComputers[email] = [computer, ...trustedOf(email).filter((c) => !c.here)];
};
/** Conta com as duas etapas ligadas: só o computador confiável entra sem o código; senão, o bilhete, sem sessão (RN-ACE-17). */
const secondStep = (email: string) => {
  const here = trustedOf(email).find((c) => c.here);
  if (here) {
    here.lastUsedAt = new Date().toISOString();
    loggedIn = true;
    current = accounts[email] ?? session;
    rememberLogin(email);
    return HttpResponse.json(sessionView(current));
  }
  return askCode(email);
};
const askCode = (email: string) => {
  ticketAccount = email;
  return HttpResponse.json({ twoFactorRequired: true, ticket: email === "vencida@exemplo.com" ? "vencido" : "bilhete", backupCodesRemaining: 8, canTrustComputer: canTrust(email) });
};

/** RN-ACE-10: a trava, com a hora em que acaba. */
const locked = () => error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.", [{ field: "retryAt", message: new Date(Date.now() + 15 * 60_000).toISOString() }]);

// Cenários (#449): massa de dados fictícios para `npm run dev` e o teste visual. Desligado por padrão; os dados entram em `cenarios/`.
let scenariosOn = false;
const seedScenarios = () => {
  if (!scenariosOn) return;
  const a = alunosCenario({ centro: ADMIN_UNIT, modalities: modalityCatalog, teachers: { ana: TEACHER_ANA, joao: TEACHER_JOAO, marcos: TEACHER_MARCOS }, dayShift });
  mockStudents = [...mockStudents, ...a.students];
  Object.assign(guardianCpfs, a.guardianCpfs);
  Object.assign(mockEnrollments, a.enrollments);
  for (const [student, modality, level, degree] of a.belts) scenarioBelts.set(`${student}:${modality}`, { level, degree });
  for (const id of a.aceitos) portalAccepted.set(id, `${dayShift(-30)}T12:00:00.000Z`);
  mockPlans = [...mockPlans, a.planJiu3x];
  const c = cobrancasCenario({ centro: ADMIN_UNIT, dayShift, isoDay, by: { ana: { id: session.account.id, name: session.account.name }, other: { id: "00000000-0000-0000-0000-0000000000f1", name: "Marcos Gestor Fictício" } } }, a);
  mockCharges = [...mockCharges, ...c.charges];
  mockReceipts = [...mockReceipts, ...c.receipts];
  mockReminders = [...mockReminders, ...c.reminders];
  mockProofsSent = [...mockProofsSent, ...c.proofs];
  benefitRows = [...benefitRows, ...c.benefits];
  const minor = mockStudents.find((s) => s.id === STUDENT_MINOR)!;
  const p = portalCenario({ centro: ADMIN_UNIT, modalities: modalityCatalog, adult: STUDENT_ADULT, minor: STUDENT_MINOR, childTwo: CHILD_TWO, minorDetail: minor, dayShift });
  mockStudents = [...mockStudents, p.childTwo];
  Object.assign(mockEnrollments, p.enrollments);
  mockCharges = [...mockCharges, ...p.charges];
  mockPortalRequests = [...mockPortalRequests, ...p.requests];
  portalImage.set(STUDENT_ADULT, true);
  if (!familyTermPending) for (const id of [STUDENT_MINOR, CHILD_TWO]) portalAccepted.set(id, `${dayShift(-30)}T12:00:00.000Z`);
  const unit = unitDetail(ADMIN_UNIT);
  unitDetails[ADMIN_UNIT] = { ...unit, settings: { ...unit.settings, pixKey: "pix@alfa.example" } };
  mockClasses = [...mockClasses.map((c) => (c.id === "00000000-0000-0000-0000-000000000601" ? { ...c, scenario: a.classes.jiuAdulto } : c)), ...a.classes.novas];
  const l = listasCenario({ centro: ADMIN_UNIT, modalities: modalityCatalog, teachers: { ana: TEACHER_ANA, joao: TEACHER_JOAO }, accountId: session.account.id, classJudoInfantil: "00000000-0000-0000-0000-000000000602", dayShift });
  for (const [id, edit] of l.lessonEdits) lessonEdits.set(id, edit);
  mockAdhoc = [...mockAdhoc, ...l.adhoc];
  mockEvents = [...mockEvents, ...l.events];
  mockTeachers = [...mockTeachers, ...l.teachers];
  Object.assign(teacherContacts, l.contacts);
  staff = [...staff, ...l.staff];
  mockAnnouncements = [...mockAnnouncements, ...l.announcements];
  // Planos do canvas (#480): quatro ativos e um desativado, com alunos, histórico e quem alterou.
  // RN-PLA-07 (item 653): nome gerado da modalidade, frequência e faixa etária; o desativado não colide com nenhum ativo.
  const plan = (n: number, modalityIndex: number, age: string, valueCents: number, weeklyFrequency: PlanFreq, status: "ACTIVE" | "INACTIVE"): MockPlan => {
    const ageRangeId = ageRanges.find((r) => r.name === age)?.id ?? null;
    return { id: `00000000-0000-0000-0000-0000000006a${n}`, unitId: ADMIN_UNIT, unitName: ACADEMY, modalityIndex, ageRangeId, name: planName(modalityIndex, weeklyFrequency, ageRangeId), valueCents, weeklyFrequency, status };
  };
  const canvasPlans = [
    plan(1, 3, "Adulto", 18000, 3, "ACTIVE"),
    plan(2, 3, "Adulto", 22000, null, "ACTIVE"),
    plan(3, 3, "Infantil", 15000, 2, "ACTIVE"),
    plan(4, 11, "Adulto", 16000, 2, "ACTIVE"),
    plan(5, 3, "Adulto", 15000, 2, "INACTIVE"),
  ];
  mockPlans = [...mockPlans, ...canvasPlans];
  const by = { carla: "Carla Mendes", marcos: "Marcos Leão" };
  planExtras = {
    [canvasPlans[0].id]: { students: 58, unpaid: 6, lastChange: { at: "2026-09-12T14:30:00Z", by: by.marcos }, history: [{ startsOn: "2026-03-01", valueCents: 18000, changedBy: by.carla }, { startsOn: "2025-01-01", valueCents: 16000, changedBy: by.marcos }] },
    [canvasPlans[1].id]: { students: 21, lastChange: { at: "2026-09-12T14:30:00Z", by: by.marcos } },
    [canvasPlans[2].id]: { students: 22 },
    [canvasPlans[3].id]: { students: 30 },
    [canvasPlans[4].id]: {
      students: 3,
      lastChange: { at: "2026-08-01T12:00:00Z", by: by.carla },
      deactivation: { at: "2026-08-01T12:00:00Z", by: by.carla },
      history: [{ startsOn: "2025-03-01", valueCents: 15000, changedBy: by.carla }, { startsOn: "2024-01-01", valueCents: 13000, changedBy: by.marcos }],
    },
  };
};
export const scenariosEnabled = () => scenariosOn;
// `termoFamilia`: os dois filhos de `familia@` chegam com o termo pendente ("1 de 2"); por padrão já aceitaram, para o portal abrir cheio.
let familyTermPending = false;
export const setScenarios = (on: boolean, opts: { termoFamilia?: boolean } = {}) => {
  scenariosOn = on;
  familyTermPending = !!opts.termoFamilia;
  resetMockSession();
};
// F5 no navegador (e2e e `npm run dev`): o servidor simulado vive na aba, então o login sobrevive ao reload pelo sessionStorage.
const SESSION_KEY = "ctcore.msw.login";
/** RN-PNL-02: a sessão da equipe passa a trazer o vínculo que representa a organização. Organização inexistente: falso. */
const enterSupport = (organizationId: string) => {
  const found = platformOrganizationDetail(organizationId);
  if (found.status !== 200) return false;
  const name = (found.body.organization as { name: string }).name;
  current = {
    ...current,
    links: [{ id: organizationId, organizationId, organizationName: name, role: "COORDINATOR", unitIds: [], unitNames: [name], startsOn: null, studentNames: [], lastAccessAt: null }],
    activeLinkId: organizationId,
  };
  return true;
};
const leaveSupport = () => {
  current = { ...current, links: [], activeLinkId: null };
};
const rememberLogin = (email?: string) => {
  try {
    if (email) sessionStorage.setItem(SESSION_KEY, email);
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* sem armazenamento: o reload volta ao login */
  }
};
export const restoreMockLogin = () => {
  try {
    const email = sessionStorage.getItem(SESSION_KEY);
    if (!email) return;
    loggedIn = true;
    current = accounts[email] ?? session;
  } catch {
    /* sem armazenamento */
  }
};
export const resetMockSession = () => {
  Object.keys(mockPendingGuardians).forEach((id) => delete mockPendingGuardians[id]);
  rememberLogin();
  resetPayByLink();
  loggedIn = false;
  current = session;
  ticketAccount = null;
  trustedComputers = {};
  trustedSequence = 0;
  backupRemaining = 8;
  replacePending = false;
  organization = { ...initialOrganization };
  deletionRequest = null;
  adminTwoFactor = { required: false, lastChange: null };
  units = initialUnits();
  subscriptionInvoices = initialSubscriptionInvoices();
  subscriptionStatus = "ACTIVE";
  resetPlatformNotices();
  resetPlatformCoupons();
  resetPlatformPrices();
  resetPlatformDocuments();
  resetPlatformTeam();
  resetPlatformAccounts();
  resetPlatformCatalog();
  resetSuggestions();
  resetMockFunctions();
  resetSupport();
  resetSupportTickets();
  resetImports();
  resetOnboarding();
  subscriptionBilling = { ...initialSubscriptionBilling };
  invoiceAttempts.clear();
  unitDetails = {};
  staff = initialStaff();
  mockTeachers = initialTeachers();
  mockClasses = initialClasses();
  mockPlans = initialPlans();
  planExtras = {};
  benefitRows = initialBenefits();
  lessonEdits.clear();
  mockAdhoc = [];
  mockNoClassDays = [];
  mockEvents = [];
  mockTaughtAnyway.clear();
  teacherContacts = initialTeacherContacts();
  teacherPays = {};
  teacherResends = 0;
  mockStudents = initialStudents();
  studentAnonymizedAt = {};
  guardianResends = 0;
  studentPortalAccess = initialPortalAccess();
  portalInvites = {};
  mockEnrollments = {};
  mockProofs.clear();
  mockStartedUnits.length = 0;
  paymentAccounts = [];
  onlinePayment = true;
  for (const k of Object.keys(mockDrafts)) delete mockDrafts[k];
  mockCharges = [];
  mockBatches.clear();
  mockPaymentCases = initialPaymentCases();
  mockReminders = [];
  mockAnnouncements = initialAnnouncements();
  mockReceipts = [];
  studentLog = {};
  for (const k of Object.keys(guardianCpfs)) delete guardianCpfs[k];
  guardianCpfs["00000000-0000-0000-0000-000000000801"] = "98765432100";
  sessions = initialSessions();
  announcementEmail = true;
  activeModalities.clear();
  turnedOff.clear();
  unitModalities.clear();
  graduations.clear();
  scenarioBelts.clear();
  mockGraduationRecords = [];
  correctedSeeds.clear();
  modalityRequests = [];
  ageRanges = initialAgeRanges();
  termsVersions = { ENROLLMENT: [], IMAGE_USE: [] };
  mockNotifications = initialNotifications();
  notificationReceiveAll = false;
  portalAccepted.clear();
  portalImage.clear();
  portalInfoEdits.clear();
  portalConfirmed.clear();
  noticeRead.clear();
  noticeDismissed.clear();
  financeReview.clear();
  financePaid.clear();
  mockBoletos.clear();
  mockUnderReview.clear();
  attemptCharges.clear();
  portalAttempts.clear();
  mockPortalRequests = [];
  mockProofsSent = [];
  seedScenarios();
};

// Organização do vínculo ativo (RF-ORG-01), em memória: sem titular nem logo.
type MockLastChange = { at: string; by: string | null } | null;
const initialOrganization = {
  name: ACADEMY,
  logoUrl: null as string | null,
  website: null as string | null,
  instagram: null as string | null,
  facebook: null as string | null,
  youtube: null as string | null,
  version: 0,
  lastChange: null as MockLastChange,
  rules: { formerStudentRetentionMonths: 12, trialRetentionMonths: 6, notifyGraduation: true },
  coordinator: { name: "Ana", email: "ana@exemplo.com", twoFactorEnabled: true } as { name: string | null; email: string; twoFactorEnabled: boolean } | null,
};
// RF-ORG-01: faixas das regras da organização (as mesmas do servidor).
const ruleRanges: [string, number, number][] = [
  ["trialRetentionMonths", 1, 60],
];
// RNF-15: If-Match com a versão lida; ausente ou não numérico é 428, versão diferente da atual é 409.
// Sem `version`, só o formato é conferido (a versão é conferida depois da validação do corpo).
const precondition = (request: Request, version?: number) => {
  const header = request.headers.get("If-Match");
  if (header === null || !/^"?[0-9]+"?$/.test(header)) return error(428, "PRECONDITION_REQUIRED", "Recarregue a tela para obter a versão atual dos dados.");
  return version === undefined || Number(header.replace(/"/g, "")) === version ? null : error(409, "EDIT_CONFLICT", "Outra pessoa alterou estes dados.");
};
const changedNow = (): MockLastChange => ({ at: new Date().toISOString(), by: current.account.name });
let organization = { ...initialOrganization };
// RN-ACE-24: exigência de duas etapas dos Administradores, em memória. Ligada, toda conta com vínculo de Administrador é obrigada.
let adminTwoFactor = { required: false, lastChange: null as MockLastChange };
const inSupport = (s: typeof session) => !!(s as { platform?: unknown }).platform && s.links.length > 0;
const sessionView = (s: typeof session) => ({
  platform: null as { role: string } | null,
  ...s,
  support: inSupport(s) ? { organizationId: s.links[0].organizationId, organizationName: s.links[0].organizationName, canWrite: !!activeGrant(), until: activeGrant()?.expiresAt ?? null } : null,
  twoFactor: {
    ...s.twoFactor,
    required: s.twoFactor.required || (adminTwoFactor.required && s.links.some((l) => l.role === "ADMINISTRATOR")),
    backupCodesRemaining: s.twoFactor.enabled ? backupRemaining : 0,
  },
});
// PNG de 1 pixel: o mock não guarda o arquivo enviado, só que existe uma logo.
const MOCK_LOGO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==";
// Foto 4:3 da unidade (issue 627): o mock não guarda o arquivo, só uma imagem fixa por foto.
const MOCK_PHOTO =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'><rect width='4' height='3' fill='%2394a3b8'/><rect y='2' width='4' height='1' fill='%2364748b'/></svg>";
const LINK_KEYS = ["website", "instagram", "facebook", "youtube"] as const;
const POSTAL_CODES: Record<string, { street: string; district: string; city: string; state: string }> = {
  "01001000": { street: "Praça da Sé", district: "Sé", city: "São Paulo", state: "SP" },
  "20040020": { street: "Rua da Assembleia", district: "Centro", city: "Rio de Janeiro", state: "RJ" },
  "30130010": { street: "Avenida Afonso Pena", district: "Centro", city: "Belo Horizonte", state: "MG" },
  "80010000": { street: "Rua XV de Novembro", district: "Centro", city: "Curitiba", state: "PR" },
  "90010000": { street: "Rua dos Andradas", district: "Centro Histórico", city: "Porto Alegre", state: "RS" },
};
// RN-INA-03 e 12 (#1275): quem bloqueia vê os próximos bloqueios; quem não bloqueia, os alunos com 2 mensalidades sem pagar.
const blockCounts = () => (mockFunctions()["overdue-block"] ? { blockingSoonCount: 2, unpaidStudentsCount: 0 } : { blockingSoonCount: 0, unpaidStudentsCount: 3 });
const activeRole = () => current.links.find((l) => l.id === current.activeLinkId)?.role;
const isPortal = () => activeRole() === "STUDENT" || activeRole() === "GUARDIAN";
// RN-ACE-32 (issue 1287): o que o Dono liberou ao vínculo ativo; só o Administrador depende disto.
const RESTRICTED_LINK = "00000000-0000-0000-0000-00000000001b";
const sessionKeys = () => (current.activeLinkId === RESTRICTED_LINK ? NO_KEYS : ALL_KEYS);
const lacks = (key: keyof MockKeys) => activeRole() === "ADMINISTRATOR" && !sessionKeys()[key];
const notReleased = () => error(403, "FORBIDDEN", "Sem permissão.");
// RF-COM-04 (issue 925): dados fictícios, com datas fixas (Enviado, Não entregue, lido no portal e endereço Com problema).
const emailRow = (n: number, recipient: string, subject: string, sentAt: string, status: "SENT" | "NOT_DELIVERED", kind: "ANNOUNCEMENT" | "AUTOMATIC", read: boolean | null = null, emailProblem = false) =>
  ({ id: `00000000-0000-0000-0000-0000000009${String(n).padStart(2, "0")}`, recipient, subject, sentAt, status, kind, read, emailProblem });
const mockEmails = [
  emailRow(1, "ana.souza@ctcore.test", "Recesso de fim de ano", "2026-10-20T13:05:00Z", "SENT", "ANNOUNCEMENT", true),
  emailRow(2, "bruno.lima@ctcore.test", "Recesso de fim de ano", "2026-10-20T13:05:00Z", "SENT", "ANNOUNCEMENT", false),
  emailRow(3, "carla.dias@ctcore.test", "Nova cobrança da academia", "2026-10-18T11:00:00Z", "NOT_DELIVERED", "AUTOMATIC", null, true),
  emailRow(4, "ana.souza@ctcore.test", "Recibo do pagamento", "2026-10-15T18:30:00Z", "SENT", "AUTOMATIC"),
];
/** Com `addresses` (aba da ficha), as linhas fictícias saem nos endereços do aluno; sem endereço, vazio. */
function emailHistory(url: string, addresses?: string[]) {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
  const p = new URL(url).searchParams;
  const day = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const q = p.get("q")?.toLowerCase();
  const all = !addresses ? mockEmails : addresses.length ? mockEmails.map((e, i) => ({ ...e, recipient: addresses[i % addresses.length] })) : [];
  const found = all.filter(
    (e) =>
      (!q || e.recipient.includes(q)) &&
      (!p.get("status") || e.status === p.get("status")) &&
      (!p.get("kind") || e.kind === p.get("kind")) &&
      (!p.get("from") || day(e.sentAt) >= p.get("from")!) &&
      (!p.get("to") || day(e.sentAt) <= p.get("to")!),
  );
  const page = Number(p.get("page") ?? 1);
  const size = Number(p.get("size") ?? 25);
  return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length });
}

// RF-AUD-01 (issue 114): registros fictícios com datas fixas; o Administrador só vê os da unidade dele.
const AUDIT_UNIT = { id: "00000000-0000-0000-0000-000000000021", name: ACADEMY };
const AUDIT_PEOPLE = [{ id: "00000000-0000-0000-0000-000000000001", name: "Ana" }, { id: "00000000-0000-0000-0000-000000000041", name: "Bruno" }];
const auditRow = (n: number, at: string, actorType: string, person: number | null, actorProfile: string | null, action: string, subject: string | null, inUnit: boolean, area: string) => ({
  id: `00000000-0000-0000-0000-000000000a${String(n).padStart(2, "0")}`, at, actorType, actorName: person === null ? null : AUDIT_PEOPLE[person].name,
  actorId: person === null ? null : AUDIT_PEOPLE[person].id, actorProfile, action, subject, unit: inUnit ? AUDIT_UNIT : null, area,
});
const mockAudit = [
  auditRow(1, "2026-10-20T13:05:00Z", "ACCOUNT", 0, "COORDINATOR", "student.updated", "Aluno Fictício", true, "STUDENTS"),
  auditRow(2, "2026-10-19T21:30:00Z", "ACCOUNT", 1, "ADMINISTRATOR", "charge.canceled", "Aluna Fictícia", true, "FINANCIAL"),
  auditRow(3, "2026-10-18T11:00:00Z", "SYSTEM", null, null, "lesson.generated", null, true, "AGENDA"),
  auditRow(4, "2026-10-17T15:40:00Z", "ACCOUNT", 0, "COORDINATOR", "organization.update", null, false, "SETTINGS"),
  auditRow(5, "2026-10-16T09:15:00Z", "PLATFORM_SUPPORT", null, null, "subscription.courtesy_granted", null, false, "FINANCIAL"),
];
const auditScope = () => (activeRole() === "ADMINISTRATOR" ? mockAudit.filter((e) => e.unit?.id === ADMIN_UNIT) : mockAudit);
const auditRole = () => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  return role === "COORDINATOR" || role === "ADMINISTRATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
function auditFound(p: URLSearchParams) {
  const day = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return auditScope().filter(
    (e) =>
      (!p.get("actorId") || e.actorId === p.get("actorId")) &&
      (!p.get("area") || e.area === p.get("area")) &&
      (!p.get("from") || day(e.at) >= p.get("from")!) &&
      (!p.get("to") || day(e.at) <= p.get("to")!),
  ).map((e) => ({ ...e, actorId: undefined }));
}
function auditList(url: string) {
  const denied = auditRole();
  if (denied) return denied;
  const p = new URL(url).searchParams;
  const found = auditFound(p);
  const page = Number(p.get("page") ?? 1);
  const size = Number(p.get("size") ?? 25);
  return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length });
}
// RF-AUD-03 (issue 116): o filtro inteiro, sem página.
function auditExport(url: string) {
  return auditRole() ?? HttpResponse.json({ items: auditFound(new URL(url).searchParams) });
}
// RF-AUD-02: campo a campo dos registros acima; o 1 é uma mudança, o 2 tem motivo, o 3 não guarda valores e o 4 é de aluno anonimizado.
const AUDIT_DETAILS: Record<number, { changes?: { field: string; before: unknown; after: unknown }[]; reasonCode?: string; reason?: string; anonymized?: boolean; target?: { type: string; id: string } }> = {
  1: {
    changes: [
      { field: "name", before: "Aluno Antigo", after: "Aluno Fictício" },
      { field: "phone", before: "informado", after: "alterado" },
    ],
    target: { type: "student", id: "00000000-0000-0000-0000-000000000701" },
  },
  2: {
    changes: [
      { field: "status", before: "OPEN", after: "CANCELED" },
      { field: "amountCents", before: 18000, after: 18000 },
      { field: "dueOn", before: null, after: "2026-10-25" },
    ],
    reasonCode: "OTHER",
    reason: "Cobrança lançada em dobro",
    target: { type: "charge", id: "00000000-0000-0000-0000-000000000501" },
  },
  4: { anonymized: true },
};
function auditDetail(id: string) {
  const denied = auditRole();
  if (denied) return denied;
  const row = auditScope().find((e) => e.id === id);
  if (!row) return error(404, "NOT_FOUND", "Não encontrado.");
  const extra = AUDIT_DETAILS[mockAudit.indexOf(row) + 1];
  return HttpResponse.json({ changes: [], reasonCode: null, reason: null, anonymized: false, target: null, ...extra, ...row, actorId: undefined });
}
function auditFilters() {
  const denied = auditRole();
  if (denied) return denied;
  const rows = auditScope();
  return HttpResponse.json({ people: AUDIT_PEOPLE.filter((x) => rows.some((e) => e.actorId === x.id)) });
}

// Leitura: Coordenador e Administrador; escrita: só o Coordenador. Professor e portal: 403 (FORBIDDEN).
const organizationAccess = (write: boolean) => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  const allowed = role === "COORDINATOR" || (!write && role === "ADMINISTRATOR");
  return allowed ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
// A unidade da academia (issue 1268), em memória.
const initialUnits = () => [
  { id: "00000000-0000-0000-0000-000000000021", name: ACADEMY, city: "Rio de Janeiro" as string | null, active: true },
];
let units = initialUnits();
// Data de criação da unidade no fuso dela (RF-COB-08, issue 652).
const UNIT_CREATED_ON = "2025-01-01";
const unitsAccess = () => {
  if (!loggedIn) return unauthenticated();
  return activeRole() === "COORDINATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
// Modalidades (RF-MOD-01), em memória: catálogo fixo de 14, ativas por organização e pedidos enviados.
const MODALITY_NAMES = ["Boxe", "Capoeira", "Defesa pessoal", "Jiu-Jitsu", "Judô", "Karatê", "Kickboxing", "Krav Magá", "Kung Fu", "Luta Livre", "MMA", "Muay Thai", "Taekwondo", "Wrestling"];
const modalityCatalog = MODALITY_NAMES.map((name, i) => ({ id: `00000000-0000-0000-0000-0000000001${String(i).padStart(2, "0")}`, name }));
const activeModalities = new Set<string>();
// RN-MOD-03 (#1198): as desativadas nesta sessão; o plano delas sai da lista e do resumo e volta se forem reativadas.
const turnedOff = new Set<string>();
const planListed = (p: MockPlan) => !turnedOff.has(modalityCatalog[p.modalityIndex].id);
const unitModalities = new Map<string, Set<string>>();
type MockLevel = { id: string; name: string; color: string; secondaryColor: string | null; maxDegree: number; minAge: number | null; maxAge: number | null; kids: boolean };
type MockGraduation = { enabled: boolean; requireOriginProof: boolean; levels: MockLevel[] };
const graduations = new Map<string, MockGraduation>();
const jiuJitsuDefault = (): MockLevel[] =>
  [["Branca", "#FFFFFF", 4, 16], ["Azul", "#0000CD", 4, 16], ["Roxa", "#800080", 4, 16], ["Marrom", "#8B4513", 4, 18], ["Preta", "#000000", 6, 19]].map(
    ([name, color, maxDegree, minAge]) => ({ id: crypto.randomUUID(), name: name as string, color: color as string, secondaryColor: null, maxDegree: maxDegree as number, minAge: minAge as number, maxAge: null, kids: false }),
  );
const graduationOf = (id: string) => graduations.get(id) ?? { enabled: false, requireOriginProof: false, levels: [] };
// Issue 1268: uma lista só; "ativa" é a ativada na academia e oferecida na unidade dela.
const offeredModality = (id: string) => units.some((u) => u.active && unitModalities.get(u.id)?.has(id));
const modalityView = (m: { id: string; name: string }, canManage: boolean) => {
  const role = activeRole();
  const active = activeModalities.has(m.id) && offeredModality(m.id);
  const inScope = (unitId: string) => units.some((u) => u.id === unitId && u.active) && (role !== "ADMINISTRATOR" || unitId === ADMIN_UNIT);
  // issue 633 D1: turmas ativas e alunos com a modalidade ativa, no alcance do perfil (D3); inativa, 0 e 0.
  const activeClasses = !active ? 0 : mockClasses.filter((c) => c.modalityId === m.id && c.status === "ACTIVE" && inScope(c.unitId)).length;
  const activeStudents = !active
    ? 0
    : Object.values(mockEnrollments).filter((e) => e.modalities.some((x) => x.modalityId === m.id && x.status === "ACTIVE" && inScope(x.unitId))).length;
  return { ...m, active, canManage, graduationEnabled: graduationOf(m.id).enabled, levelCount: graduationOf(m.id).levels.length, activeClasses, activeStudents };
};
// issue 633 D3: padrão do catálogo, sem id, para o "Voltar ao padrão do catálogo"; só o Jiu-Jitsu tem padrão no simulado.
const catalogLevelsOf = (id: string) =>
  modalityCatalog.find((m) => m.id === id)?.name === "Jiu-Jitsu" ? jiuJitsuDefault().map((l) => ({ ...l, id: undefined })) : [];
let modalityRequests: { id: string; name: string; note: string | null; status: string; createdAt: string }[] = [];
// Faixas etárias (RF-MOD-04), em memória: as três padrão; nome único sem acento nem maiúsculas.
type MockAgeRange = { id: string; name: string; minAge: number; maxAge: number | null };
type AgeRangeInput = { name?: string; minAge?: number | null; maxAge?: number | null };
const initialAgeRanges = (): MockAgeRange[] => [
  { id: crypto.randomUUID(), name: "Infantil", minAge: 4, maxAge: 12 },
  { id: crypto.randomUUID(), name: "Juvenil", minAge: 13, maxAge: 17 },
  { id: crypto.randomUUID(), name: "Adulto", minAge: 18, maxAge: null },
];
let ageRanges = initialAgeRanges();
// Termos da organização (RF-MAT-05), em memória: sem publicação vale o texto padrão como versão 0. Texto igual ao atual ou fora de 20 a 20000 é 400.
type MockTermsVersion = { version: number; body: string; reaccept: boolean; publishedAt: string | null; publishedBy: string | null; acceptances: number };
const TERMS_TEMPLATES: Record<string, string> = {
  ENROLLMENT: "TERMO DE MATRÍCULA\n\nAo matricular-se, o aluno declara conhecer e aceitar o regulamento da academia.",
  IMAGE_USE: "TERMO DE USO DE IMAGEM\n\nO aluno autoriza o uso de fotos e vídeos das aulas nos canais da academia.",
};
let termsVersions: Record<string, MockTermsVersion[]> = { ENROLLMENT: [], IMAGE_USE: [] };
const termsCurrent = (kind: string): MockTermsVersion =>
  termsVersions[kind][0] ?? { version: 0, body: TERMS_TEMPLATES[kind], reaccept: false, publishedAt: null, publishedBy: null, acceptances: 0 };
// RN-MAT-21: campos automáticos, preenchidos como no servidor (um lugar só para a prévia e o portal).
const TERM_FIELDS = ["unidade", "razao_social", "cnpj", "endereco"];
const formatDocument = (d: string) =>
  d.length === 14 ? d.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, "$1.$2.$3/$4-$5") : d.length === 11 ? d.replace(/(.{3})(.{3})(.{3})(.{2})/, "$1.$2.$3-$4") : d;
const termUnit = (id: string) => {
  const u = unitDetail(id);
  // Com CNPJ, razão social e documento são os da unidade; sem CNPJ, os do titular.
  const [legalName, document] = u.cnpj ? [u.legalName, u.cnpj] : [subscriptionBilling.holderName, subscriptionBilling.holderDocument];
  const cep = u.postalCode?.replace(/^(\d{5})(\d{3})$/, "$1-$2");
  const raw = [u.name, legalName ?? "", formatDocument(document ?? ""), [u.address, u.city, cep && `CEP ${cep}`].filter(Boolean).join(", ")];
  const values: Record<string, string> = Object.fromEntries(TERM_FIELDS.map((f, i) => [f, raw[i] || "não informado"]));
  return {
    id,
    name: u.name,
    values,
    header: `Academia: ${values.unidade}\nRazão social: ${values.razao_social}\nCNPJ ou CPF: ${values.cnpj}\nEndereço: ${values.endereco}`,
    missing: TERM_FIELDS.filter((_, i) => !raw[i]),
  };
};
// Textos publicados com campos: a linha que é só rótulo + campo sai (o cabeçalho já a traz); o campo solto vira o nome comum.
const FIELD_LINE = /^[ \t]*(?:[^{}:\r\n]{1,40}:[ \t]*)?\{(?:unidade|razao_social|cnpj|endereco)\}[ \t]*[.;]?[ \t]*(?:\r?\n|$)/gm;
const TERM_NOUNS: Record<string, string> = { unidade: "unidade", razao_social: "contratante", cnpj: "CNPJ do contratante", endereco: "endereço do contratante" };
const fillTerm = (text: string, values: Record<string, string>) =>
  text.includes("{")
    ? text.replace(FIELD_LINE, "").replace(/(\r?\n){3,}/g, "\n\n").trim().replace(/\{([a-z_]+)\}/g, (all, f: string) => (Object.hasOwn(values, f) ? values[f] : all))
    : text;
// Textos iniciais dos comunicados (RF-COM-02, RN-COM-12): os da plataforma, iguais para todas as organizações.
const ANNOUNCEMENT_TEMPLATES: Record<string, { title: string; body: string }> = {
  CANCELED_CLASS: { title: "Aula cancelada", body: "A aula de {turma} do dia {data}, às {horario}, foi cancelada. Avisaremos quando houver reposição." },
  TEACHER_CHANGE: { title: "Troca de professor", body: "A aula de {turma} terá outro professor a partir de {data}." },
  SCHEDULE_CHANGE: { title: "Mudança de horário", body: "A aula de {turma} muda de horário a partir de {data}. O novo horário é {horario}." },
  NO_CLASS_DAY: { title: "Dia sem aula", body: "Não haverá aula em {periodo}: {motivo}." },
  GENERAL: { title: "Aviso geral", body: "" },
  EXTRA_CLASS: { title: "Aula avulsa", body: "Teremos uma aula avulsa de {turma} no dia {data}, às {horario}." },
  OTHER: { title: "", body: "" },
};
// "Usada em" (RF-MOD-04): turmas da faixa, ativas ou não; até dois nomes em ordem. Última alteração fixa do simulado (RF-ORG-08).
const usedIn = (r: MockAgeRange) => {
  const names = mockClasses.filter((c) => c.ageRange === r.name).map((c) => c.name).sort((a, b) => a.localeCompare(b));
  return { count: names.length, names: names.slice(0, 2) };
};
const withUsage = (r: MockAgeRange) => ({ ...r, usedIn: usedIn(r) });
const AGE_RANGE_LAST_CHANGE = { at: "2026-10-02T17:12:00Z", by: "Marcos Leão" };
const sortedAgeRanges = () => [...ageRanges].sort((a, b) => a.minAge - b.minAge || a.name.localeCompare(b.name)).map(withUsage);
const checkAgeRange = (body: AgeRangeInput, id: string | null): MockAgeRange | Response => {
  const bad = (field: string, message: string) => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
  const name = body.name?.trim() ?? "";
  if (name.length < 2 || name.length > 40) return bad("name", "de 2 a 40 caracteres");
  const { minAge } = body;
  const maxAge = body.maxAge ?? null;
  if (minAge === undefined || minAge === null) return bad("minAge", "obrigatório");
  if (!Number.isInteger(minAge) || minAge < 0 || minAge > 120) return bad("minAge", "de 0 a 120");
  if (maxAge !== null && (!Number.isInteger(maxAge) || maxAge < minAge || maxAge > 120)) return bad("maxAge", "da idade mínima a 120");
  const key = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (ageRanges.some((r) => r.id !== id && key(r.name) === key(name))) return error(409, "AGE_RANGE_NAME_TAKEN", "Já existe uma faixa etária com este nome.");
  return { id: id ?? crypto.randomUUID(), name, minAge, maxAge };
};
export const TRANSFER_TARGET = "admin@alfa.test";
let anonymousCode = "UNAUTHENTICATED";
/** Só os testes (`test/setup.ts`): quem troca apenas `/auth/session` não entrou aqui, e o 401 do sino não pode passar por sessão vencida (issue 1192). */
export const setAnonymousCode = (code: string) => {
  anonymousCode = code;
};
const unauthenticated = () => error(401, anonymousCode, "Sem sessão.");
const profileAccess = () => {
  if (!loggedIn) return unauthenticated();
  return !activeRole() || isPortal() ? error(403, "FORBIDDEN", "Sem permissão.") : null;
};
const profileInvalid = (field: string, message: string) => error(422, "UNPROCESSABLE", "Não foi possível processar.", [{ field, message }]);
const saveAccount = (changes: { name?: string; phone?: string | null; photoUrl?: string | null }) => {
  current = { ...current, account: { ...current.account, ...changes } };
  return HttpResponse.json(sessionView(current));
};

// Configurações da unidade (RF-ORG-04), em memória. Coordenador: qualquer unidade; Administrador: só a primeira (ADMIN_UNIT);
// Professor e portal: 403. Unidade que não existe: 404.
const ADMIN_UNIT = "00000000-0000-0000-0000-000000000021";

// RF-PLA-01/02: planos fictícios (3 ativos e 1 desativado).
type PlanFreq = 1 | 2 | 3 | 4 | 5 | 6 | null;
const initialPlans = () => [
  { id: "00000000-0000-0000-0000-000000000601", unitId: ADMIN_UNIT, unitName: ACADEMY, modalityIndex: 4, name: "Judô Mensal", valueCents: 15000, ageRangeId: null as string | null, weeklyFrequency: 2 as PlanFreq, status: "ACTIVE" as "ACTIVE" | "INACTIVE" },
  { id: "00000000-0000-0000-0000-000000000602", unitId: ADMIN_UNIT, unitName: ACADEMY, modalityIndex: 3, name: "Jiu-Jitsu Livre", valueCents: 20000, ageRangeId: null as string | null, weeklyFrequency: null as PlanFreq, status: "ACTIVE" as "ACTIVE" | "INACTIVE" },
  { id: "00000000-0000-0000-0000-000000000603", unitId: ADMIN_UNIT, unitName: ACADEMY, modalityIndex: 0, name: "Boxe 3x", valueCents: 30000, ageRangeId: null as string | null, weeklyFrequency: 3 as PlanFreq, status: "ACTIVE" as "ACTIVE" | "INACTIVE" },
  { id: "00000000-0000-0000-0000-000000000604", unitId: ADMIN_UNIT, unitName: ACADEMY, modalityIndex: 4, name: "Judô Antigo", valueCents: 12000, ageRangeId: null as string | null, weeklyFrequency: 2 as PlanFreq, status: "INACTIVE" as "ACTIVE" | "INACTIVE" },
];
let mockPlans = initialPlans();
// RN-PLA-06: dados extras do plano que a consulta (GET /plans/{id}) mostra; fora do cenário ficam vazios.
type PlanExtra = {
  students?: number;
  unpaid?: number;
  history?: { startsOn: string; valueCents: number; changedBy: string | null }[];
  lastChange?: { at: string; by: string | null } | null;
  deactivation?: { at: string; by: string | null } | null;
};
let planExtras: Record<string, PlanExtra> = {};
export type MockPlan = ReturnType<typeof initialPlans>[number];
const ageRangeRef = (id: string | null) => {
  const found = id ? ageRanges.find((r) => r.id === id) : undefined;
  return found ? { id: found.id, name: found.name } : null;
};
// RN-PLA-07: "<Modalidade> · <n>x por semana" ou "<Modalidade> · Livre", mais " · <Faixa etária>" (mesmo formato do servidor).
const planName = (modalityIndex: number, weeklyFrequency: PlanFreq, ageRangeId: string | null) => {
  const age = ageRangeRef(ageRangeId);
  return `${modalityCatalog[modalityIndex].name} · ${weeklyFrequency ? `${weeklyFrequency}x por semana` : "Livre"}${age ? ` · ${age.name}` : ""}`;
};
const planRow = ({ modalityIndex, unitName, unitId, ...x }: MockPlan) => ({
  id: x.id,
  unit: { id: unitId, name: unitName },
  modality: modalityCatalog[modalityIndex],
  ageRange: ageRangeRef(x.ageRangeId),
  name: x.name,
  valueCents: x.valueCents,
  weeklyFrequency: x.weeklyFrequency,
  studentsUsing: planExtras[x.id]?.students ?? 0,
  status: x.status,
});
// RF-BEN-01: benefícios fictícios. A modalidade da matrícula deles é fictícia (ver `benefitTarget`).
const mockBenefits = [
  { id: "00000000-0000-0000-0000-000000000701", student: "Ana Souza", planIndex: 0, type: "PERCENT", value: 30, reason: "Aluno de projeto social", validUntil: null as string | null, status: "ACTIVE" },
  { id: "00000000-0000-0000-0000-000000000702", student: "Bruno Lima", planIndex: 1, type: "AMOUNT", value: 12000, reason: "Situação financeira da família", validUntil: null, status: "ACTIVE" },
  { id: "00000000-0000-0000-0000-000000000703", student: "Carla Dias", planIndex: 2, type: "PERCENT", value: 20, reason: "Promoção de matrícula", validUntil: "2026-01-31", status: "EXPIRED" },
  { id: "00000000-0000-0000-0000-000000000704", student: "Davi Rocha", planIndex: 2, type: "PERCENT", value: 60, reason: "Atleta da equipe", validUntil: null, status: "ACTIVE" },
  { id: "00000000-0000-0000-0000-000000000705", student: "Eva Melo", planIndex: 0, type: "PERCENT", value: 10, reason: "Convênio encerrado", validUntil: null, status: "ENDED" },
];
const benefitRow = ({ planIndex, student, ...b }: (typeof mockBenefits)[number]) => {
  const plan = initialPlans()[planIndex];
  const discount = b.type === "PERCENT" ? Math.round((plan.valueCents * b.value) / 100) : b.value;
  return {
    id: b.id,
    student: { id: `s-${b.id}`, name: student },
    unit: { id: plan.unitId, name: plan.unitName },
    modality: modalityCatalog[plan.modalityIndex],
    plan: { id: plan.id, name: plan.name },
    type: b.type,
    value: b.value,
    reason: null as string | null,
    reasonText: b.reason as string | null,
    grantedBy: "Gestora Fictícia",
    validUntil: b.validUntil,
    status: b.status,
    monthlyValueCents: Math.max(0, plan.valueCents - discount),
    planValueCents: plan.valueCents,
  };
};
// RF-BEN-02: em memória; `rowId` liga o benefício à modalidade da matrícula (sai como `modalityRowId`).
export type MockBenefit = Omit<ReturnType<typeof benefitRow>, "planValueCents"> & { planValueCents?: number; rowId: string | null };
// Os fictícios iniciais não têm matrícula no mock: o id da modalidade é o do benefício com "f" no lugar do "0" (continua um uuid).
const seededRowId = (id: string) => `${id.slice(0, -3)}f${id.slice(-2)}`;
const initialBenefits = (): MockBenefit[] => mockBenefits.map((b) => ({ ...benefitRow(b), rowId: seededRowId(b.id) }));
let benefitRows = initialBenefits();
const publicBenefit = (b: MockBenefit) => {
  const { id, student, unit, modality, plan, type, value, reason, reasonText, grantedBy, validUntil, status, monthlyValueCents } = b;
  // RF-BEN-03 (#1269): o encerramento vale a partir da próxima mensalidade da modalidade.
  return { id, student, unit, modality, plan, modalityRowId: b.rowId ?? seededRowId(id), type, value, reason, reasonText, grantedBy, validUntil, status, monthlyValueCents, planValueCents: b.planValueCents ?? 0, nextDueOn: benefitNextDueOn(b.rowId) };
};
/** D9: o início do benefício; o mock não guarda a data da concessão, vale hoje. */
const benefitStart = () => isoDay(new Date());
// 901 (D5): benefícios do aluno da ficha (cenário); só saem no filtro por aluno, para não mudar as telas de Benefícios e Planos.
const RECORD_STUDENT = "00000000-0000-0000-0000-000000000721";
const recordBenefits = (): MockBenefit[] =>
  [
    { id: "00000000-0000-0000-0000-000000000706", student: "Bruno Alves Fictício", planIndex: 1, type: "PERCENT", value: 20, reason: "Atleta da equipe", validUntil: "2027-12-31", status: "ACTIVE" },
    { id: "00000000-0000-0000-0000-000000000707", student: "Bruno Alves Fictício", planIndex: 0, type: "PERCENT", value: 10, reason: "Convênio encerrado", validUntil: null, status: "ENDED" },
  ].map((b) => ({ ...benefitRow(b), student: { id: RECORD_STUDENT, name: b.student }, rowId: null }));
const visibleBenefits = (role: string | undefined, studentId: string | null = null) =>
  [...benefitRows, ...(studentId === RECORD_STUDENT ? recordBenefits() : [])]
    .filter((b) => (role === "COORDINATOR" || b.unit.id === ADMIN_UNIT) && (!studentId || b.student.id === studentId))
    .map(publicBenefit);
// RF-GRA-01 (#105): graduações registradas, só leitura; a mais recente primeiro (a posição é a criação). A graduação de origem não entra.
const gradBelt = (name: string, color: string, degree: number) => ({ name, color, secondaryColor: null, degree });
const GRAD_LEVELS = ["Branca", "Azul", "Roxa"].map((name, i) => ({ id: `00000000-0000-0000-0000-000000000b0${i + 1}`, name }));
const white = (degree: number) => gradBelt("Branca", "#FFFFFF", degree);
const blue = (degree: number) => gradBelt("Azul", "#0000CD", degree);
const purple = (degree: number) => gradBelt("Roxa", "#800080", degree);
const seedId = (n: string) => `00000000-0000-0000-0000-000000000a0${n}`;
type GradSeed = [id: string, studentId: string, studentName: string, classIndex: number, previous: ReturnType<typeof gradBelt> | null, current: ReturnType<typeof gradBelt>, achievedOn: string];
const gradSeeds = (): GradSeed[] => [
  ["1", STUDENT_ADULT, "Aluno Adulto Fictício", 0, blue(1), blue(2), "2026-09-12"],
  ["2", STUDENT_MINOR, "Aluno Menor Fictício", 1, white(3), white(4), "2026-08-22"],
  ["3", "00000000-0000-0000-0000-000000000b13", "João Exemplo", 0, blue(4), purple(0), "2026-06-20"],
  ["4", "00000000-0000-0000-0000-000000000b14", "Marina Exemplo", 2, white(4), blue(0), "2026-04-05"],
  ["5", "00000000-0000-0000-0000-000000000b15", "Paulo Exemplo", 0, null, white(1), "2025-11-15"],
];
// RF-GRA-02 (issue 106): os registros feitos no simulado, do mais novo para o mais antigo; os dados de partida não mudam.
// RN-GRA-12 (issue 108): `corrected` tira o registro errado de tudo; a correção é um registro novo (`correctsId`) com o motivo.
type MockRecord = { id: string; studentId: string; modalityId: string; levelId: string; degree: number; achievedOn: string; notify: boolean; corrected: boolean; correctsId: string | null;
  reason: { code: string; text: string | null } | null; teacherId: string | null; note: string | null; createdAt: string; row: ReturnType<typeof seedRows>[number] };
let mockGraduationRecords: MockRecord[] = [];
const correctedSeeds = new Set<string>();
/** Níveis do registro: os configurados na modalidade ou os três dos filtros da lista. */
const registrationLevels = (modalityId: string) =>
  (graduations.get(modalityId)?.levels.length
    ? graduations.get(modalityId)!.levels
    : GRAD_LEVELS.map((l, i) => ({ ...l, color: ["#FFFFFF", "#0000CD", "#800080"][i], secondaryColor: null, maxDegree: 4, minAge: 16, maxAge: null }))
  ).map((l, position) => ({ id: l.id, name: l.name, color: l.color, secondaryColor: l.secondaryColor, position, maxDegree: l.maxDegree, minAge: l.minAge, maxAge: l.maxAge }));
// Modalidades elegíveis (RN-GRA-11): as ativas da matrícula; sem matrícula no simulado, a turma das graduações de partida.
const registrationModalities = (studentId: string) => {
  const rows = mockEnrollments[studentId]
    ? mockEnrollments[studentId].modalities.filter((m) => m.status === "ACTIVE").map((m) => ({ modalityId: m.modalityId, unitId: m.unitId, classId: m.primaryClassId }))
    : gradSeeds().filter((g) => g[1] === studentId).map((g) => initialClasses()[g[3]]).map((c) => ({ modalityId: c.modalityId, unitId: c.unitId, classId: c.id }));
  return rows.filter((m) => graduations.get(m.modalityId)?.enabled !== false);
};
const currentGraduation = (studentId: string, modalityId: string) => {
  const own = mockGraduationRecords.find((r) => r.studentId === studentId && r.modalityId === modalityId && !r.corrected);
  if (own) return { levelId: own.levelId, degree: own.degree, achievedOn: own.achievedOn };
  const seed = gradSeeds().find((g) => g[1] === studentId && initialClasses()[g[3]].modalityId === modalityId && !correctedSeeds.has(seedId(g[0])));
  const level = seed && registrationLevels(modalityId).find((l) => l.name === seed[5].name);
  return seed && level ? { levelId: level.id, degree: seed[5].degree, achievedOn: seed[6] } : null;
};
type MockLevels = ReturnType<typeof registrationLevels>;
type MockNow = ReturnType<typeof currentGraduation>;
/** Guarda o registro no simulado (individual e em lote) e devolve o id; a lista e o Início do portal leem dele. */
const addGraduation = (student: { id: string; name: string }, modality: { modalityId: string; unitId: string; classId: string }, levels: MockLevels, level: MockLevels[number],
  degree: number, achievedOn: string, notify: boolean, now: MockNow) => {
  const before = now && levels.find((l) => l.id === now.levelId)!;
  const klass = mockClasses.find((c) => c.id === modality.classId);
  const id = crypto.randomUUID();
  mockGraduationRecords.unshift({
    id, studentId: student.id, modalityId: modality.modalityId, levelId: level.id, degree, achievedOn, notify,
    corrected: false, correctsId: null, reason: null, teacherId: null, note: null, createdAt: new Date().toISOString(),
    row: {
      id,
      student: { id: student.id, name: student.name },
      unit: { id: modality.unitId, name: units.find((u) => u.id === modality.unitId)!.name },
      modality: { id: modality.modalityId, name: modalityCatalog.find((m) => m.id === modality.modalityId)!.name },
      trainingClass: { id: modality.classId, name: klass?.name ?? "" },
      previous: before ? gradBelt(before.name, before.color, now!.degree) : null,
      current: gradBelt(level.name, level.color, degree),
      achievedOn,
      registeredBy: session.account.name,
    },
  });
  return id;
};
const registerGraduation = (body: Record<string, unknown>) => {
  const bad = (field: string, message = "inválido") => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
  for (const field of ["studentId", "modalityId", "levelId", "degree", "achievedOn", "teacherId"]) {
    if (body[field] === undefined || body[field] === null || body[field] === "") return bad(field, "obrigatório");
  }
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (note.length > 500) return bad("note", "no máximo 500 caracteres");
  const student = studentFor(body.studentId as string);
  if (student instanceof Response) return student;
  const modality = registrationModalities(student.id).find((m) => m.modalityId === body.modalityId);
  if (!modality) return bad("modalityId", "o aluno não tem esta modalidade ativa com graduação");
  if (activeRole() === "ADMINISTRATOR" && modality.unitId !== ADMIN_UNIT) return error(404, "NOT_FOUND", "Não encontrado.");
  const levels = registrationLevels(modality.modalityId);
  const level = levels.find((l) => l.id === body.levelId);
  if (!level) return bad("levelId", "nível de outra modalidade");
  const degree = body.degree as number;
  if (!Number.isInteger(degree) || degree < 0 || degree > level.maxDegree) return bad("degree", `de 0 a ${level.maxDegree}`);
  const now = currentGraduation(student.id, modality.modalityId);
  const achievedOn = body.achievedOn as string;
  if (achievedOn > isoDay(new Date())) return bad("achievedOn", "a data não pode ser futura");
  if (now?.achievedOn && achievedOn < now.achievedOn) return bad("achievedOn", "a data não pode ser anterior à da graduação atual");
  if (!mockTeachers.some((t) => t.id === body.teacherId && t.status === "ACTIVE" && t.modalities.some((m) => m.id === modality.modalityId))) {
    return bad("teacherId", "escolha um professor ativo que ensine a modalidade");
  }
  const step = stepKind(levels, now, level.id, degree);
  if (step === "repeat") return bad("degree", "o aluno já tem este grau ou um maior neste nível");
  const needsReason = step === "skip" || step === "back";
  const invalid = needsReason ? reasonCheck("SKIP_GRADUATION_STEP", body.reason, body.reasonText) : null;
  if (invalid) return bad(invalid.field, invalid.message);
  const id = addGraduation(student, modality, levels, level, degree, achievedOn, body.notify !== false, now);
  const why = needsReason ? reasonStored(body.reason, body.reasonText) : { reason: null, reasonText: null };
  Object.assign(mockGraduationRecords[0], { teacherId: body.teacherId as string, note: note || null, reason: why.reason ? { code: why.reason, text: why.reasonText } : null });
  logStudent(student.id, "student.graduation_registered", why.reason, why.reasonText);
  return HttpResponse.json({ id }, { status: 201 });
};
// RF-GRA-03 (issue 107): graduar vários alunos de uma turma, tudo ou nada. Alunos: os das graduações de partida dela, com a graduação atual.
const batchClass = (classId: string) => {
  const klass = initialClasses().find((c) => c.id === classId && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT));
  if (!klass) return error(404, "NOT_FOUND", "Não encontrado.");
  if (graduations.get(klass.modalityId)?.enabled === false) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "classId", message: "a modalidade da turma não tem graduação ligada" }]);
  return klass;
};
const batchStudents = (klass: { id: string; modalityId: string }) =>
  [...new Map(gradSeeds().filter((g) => initialClasses()[g[3]].id === klass.id).map((g) => [g[1], { id: g[1], name: g[2] }])).values()]
    .map((s) => ({ ...s, current: currentGraduation(s.id, klass.modalityId) }))
    .filter((s): s is typeof s & { current: NonNullable<typeof s.current> } => s.current !== null)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
const batchTeachers = (modalityId: string) => mockTeachers.filter((t) => t.status === "ACTIVE" && t.modalities.some((x) => x.id === modalityId)).map(({ id, name }) => ({ id, name }));
const registerBatch = (body: Record<string, unknown>) => {
  const bad = (field: string, message = "inválido") => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
  for (const field of ["classId", "achievedOn", "teacherId"]) if (!body[field]) return bad(field, "obrigatório");
  const items = body.items as { studentId?: string; fromLevelId?: string; fromDegree?: number; action?: string }[] | undefined;
  if (!Array.isArray(items) || items.length < 1 || items.length > 200) return bad("items", "de 1 a 200 alunos");
  const klass = batchClass(body.classId as string);
  if (klass instanceof Response) return klass;
  const achievedOn = body.achievedOn as string;
  if (achievedOn > isoDay(new Date())) return bad("achievedOn", "a data não pode ser futura");
  if (!batchTeachers(klass.modalityId).some((t) => t.id === body.teacherId)) return bad("teacherId", "escolha um professor ativo que ensine a modalidade");
  const levels = registrationLevels(klass.modalityId);
  const students = batchStudents(klass);
  const plan: { student: (typeof students)[number]; level: MockLevels[number]; degree: number }[] = [];
  for (const [n, item] of items.entries()) {
    const at = `items[${n}]`;
    const student = students.find((s) => s.id === item?.studentId);
    if (plan.some((p) => p.student.id === item?.studentId)) return bad(at, "aluno repetido no lote");
    if (!student) return bad(at, "o aluno não está na turma, não tem matrícula ativa ou não tem graduação anterior");
    if (student.current.levelId !== item.fromLevelId || student.current.degree !== item.fromDegree) {
      return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.", [{ field: at, message: `${student.name}: a graduação mudou, recarregue a tela` }]);
    }
    if (item.action !== "NEXT_DEGREE" && item.action !== "NEXT_LEVEL") return bad(at, "ação inválida");
    const next = nextOf(levels, student.current, item.action);
    if (!next) return bad(at, `${student.name}: ${item.action === "NEXT_DEGREE" ? "já está no grau máximo do nível" : "já está no último nível"}`);
    if (student.current.achievedOn && achievedOn < student.current.achievedOn) return bad("achievedOn", `${student.name}: a data não pode ser anterior à da graduação atual`);
    plan.push({ student, level: levels.find((l) => l.id === next.levelId)!, degree: next.degree });
  }
  const ids = plan.map(({ student, level, degree }) => {
    const modality = registrationModalities(student.id).find((m) => m.modalityId === klass.modalityId)!;
    const id = addGraduation(student, modality, levels, level, degree, achievedOn, body.notify !== false, student.current);
    logStudent(student.id, "student.graduation_registered", null, null);
    return id;
  });
  return HttpResponse.json({ ids }, { status: 201 });
};
const graduationRows = (role: string) => [
  ...mockGraduationRecords.filter((r) => !r.corrected).map((r) => r.row).filter((r) => role !== "ADMINISTRATOR" || r.unit.id === ADMIN_UNIT),
  ...seedRows(role),
];
// Unidade e turma são as da matrícula atual: no mock, as da turma fixa.
const seedRows = (role: string) =>
  gradSeeds().flatMap(([id, studentId, name, classIndex, previous, current, achievedOn]) => {
    const klass = initialClasses()[classIndex];
    if (role === "ADMINISTRATOR" && klass.unitId !== ADMIN_UNIT) return [];
    if (graduations.get(klass.modalityId)?.enabled === false || correctedSeeds.has(seedId(id))) return [];
    return [{
      id: seedId(id),
      student: { id: studentId, name },
      unit: { id: klass.unitId, name: units.find((u) => u.id === klass.unitId)!.name },
      modality: { id: klass.modalityId, name: modalityCatalog.find((m) => m.id === klass.modalityId)!.name },
      trainingClass: { id: klass.id, name: klass.name },
      previous,
      current,
      achievedOn,
      registeredBy: "Carla Mendes",
    }];
  });
// RF-GRA-04 (issue 108): a linha do tempo da ficha, por modalidade, da data mais recente para a mais antiga; os de partida entram como registros normais.
const gradTimeline = (student: { id: string }, canCorrect: boolean) => {
  const by = (name: string) => ({ id: "00000000-0000-0000-0000-0000000000c1", name });
  const modalities = registrationModalities(student.id).map((m) => {
    const levels = registrationLevels(m.modalityId);
    const levelOf = (id: string) => levels.find((l) => l.id === id)!;
    const own = mockGraduationRecords.filter((r) => r.studentId === student.id && r.modalityId === m.modalityId).map((r) => ({
      id: r.id, level: pickLevel(levelOf(r.levelId)), degree: r.degree, achievedOn: r.achievedOn, origin: false, hasProof: false, correction: r.correctsId !== null, corrected: r.corrected,
      reason: r.reason, teacher: mockTeachers.filter((t) => t.id === r.teacherId).map(({ id, name }) => ({ id, name }))[0] ?? null, registeredBy: by(r.row.registeredBy), note: r.note, createdAt: r.createdAt,
    }));
    const seeds = gradSeeds().filter((g) => g[1] === student.id && initialClasses()[g[3]].modalityId === m.modalityId).map((g) => ({
      id: seedId(g[0]), level: pickLevel(levels.find((l) => l.name === g[5].name)!), degree: g[5].degree, achievedOn: g[6], origin: false, hasProof: false, correction: false,
      corrected: correctedSeeds.has(seedId(g[0])), reason: null, teacher: null, registeredBy: by("Carla Mendes"), note: null, createdAt: `${g[6]}T12:00:00Z`,
    }));
    const items = [...own, ...seeds].sort((a, b) => (a.achievedOn < b.achievedOn ? 1 : a.achievedOn > b.achievedOn ? -1 : 0));
    return { modality: { id: m.modalityId, name: modalityCatalog.find((x) => x.id === m.modalityId)!.name }, items };
  });
  return { canCorrect, modalities };
};
const pickLevel = (l: { id: string; name: string; color: string; secondaryColor: string | null }) => ({ id: l.id, name: l.name, color: l.color, secondaryColor: l.secondaryColor });
const correctGraduation = (id: string, body: Record<string, unknown>) => {
  const bad = (field: string, message = "inválido") => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
  const seed = gradSeeds().find((g) => seedId(g[0]) === id);
  const record = mockGraduationRecords.find((r) => r.id === id);
  const target = record
    ? { studentId: record.studentId, modalityId: record.modalityId, levelId: record.levelId, degree: record.degree, achievedOn: record.achievedOn, corrected: record.corrected }
    : seed && (() => {
        const modalityId = initialClasses()[seed[3]].modalityId;
        const level = registrationLevels(modalityId).find((l) => l.name === seed[5].name)!;
        return { studentId: seed[1], modalityId, levelId: level.id, degree: seed[5].degree, achievedOn: seed[6], corrected: correctedSeeds.has(id) };
      })();
  const student = target && studentFor(target.studentId);
  if (!target || !student) return error(404, "NOT_FOUND", "Não encontrado.");
  if (student instanceof Response) return student;
  if (target.corrected) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
  for (const field of ["levelId", "degree", "achievedOn"]) if (body[field] === undefined || body[field] === null || body[field] === "") return bad(field, "obrigatório");
  const modality = registrationModalities(student.id).find((m) => m.modalityId === target.modalityId);
  if (!modality) return bad("levelId", "o aluno não tem esta modalidade ativa com graduação");
  const levels = registrationLevels(modality.modalityId);
  const level = levels.find((l) => l.id === body.levelId);
  if (!level) return bad("levelId", "nível de outra modalidade");
  const degree = body.degree as number;
  if (!Number.isInteger(degree) || degree < 0 || degree > level.maxDegree) return bad("degree", `de 0 a ${level.maxDegree}`);
  const achievedOn = body.achievedOn as string;
  if (achievedOn > isoDay(new Date())) return bad("achievedOn", "a data não pode ser futura");
  if (level.id === target.levelId && degree === target.degree && achievedOn === target.achievedOn) return bad("levelId", "a correção precisa mudar o nível, o grau ou a data");
  const invalid = reasonCheck("CORRECT_GRADUATION", body.reason, body.reasonText);
  if (invalid) return bad(invalid.field, invalid.message);
  const why = reasonStored(body.reason, body.reasonText);
  const now = currentGraduation(student.id, modality.modalityId);
  const newId = addGraduation(student, modality, levels, level, degree, achievedOn, false, now);
  const created = mockGraduationRecords[0];
  Object.assign(created, { correctsId: id, reason: { code: why.reason!, text: why.reasonText }, note: null, notify: false });
  if (record) { record.corrected = true; created.teacherId = record.teacherId; created.note = record.note; } else correctedSeeds.add(id);
  logStudent(student.id, "student.graduation_corrected", why.reason, why.reasonText);
  return HttpResponse.json({ id: newId }, { status: 201 });
};
const graduationAccess = () => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  return role === "COORDINATOR" || role === "ADMINISTRATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
// RF-PLA-03: escrita de planos; Coordenador e Administrador (só a unidade dele); demais 403. Unidade e modalidade não mudam ao editar.
type PlanBody = { unitId?: string; modalityId?: string; ageRangeId?: string | null; valueCents?: unknown; weeklyFrequency?: unknown; unpaidCharges?: string };
const planBad = (field: string, message = "inválido") => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
const planAccess = () => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  return role === "COORDINATOR" || role === "ADMINISTRATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
const planFor = (id: string) => {
  const found = mockPlans.find((p) => p.id === id && (activeRole() === "COORDINATOR" || p.unitId === ADMIN_UNIT));
  return found ?? error(404, "NOT_FOUND", "Não encontrado.");
};
const validCents = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 99_999_999;
// RN-PLA-07: um só plano ativo por modalidade, frequência e faixa etária na unidade.
const planTaken = (unitId: string, modalityIndex: number, weeklyFrequency: number | null, ageRangeId: string | null, self?: string) =>
  mockPlans.some((p) => p.id !== self && p.status === "ACTIVE" && p.unitId === unitId && p.modalityIndex === modalityIndex && p.weeklyFrequency === weeklyFrequency && p.ageRangeId === ageRangeId);
// RN-PLA-02: dias distintos (segunda a sábado) com turma ativa da modalidade na unidade; é o limite da frequência.
const planClassDays = (unitId: string, modalityId: string) =>
  new Set(mockClasses.filter((c) => c.status === "ACTIVE" && c.unitId === unitId && c.modalityId === modalityId).flatMap((c) => c.schedule.map(([d]) => d)).filter((d) => d >= 1 && d <= 6)).size;
const planOverLimit = (unitId: string, modalityIndex: number, freq: PlanFreq) =>
  freq !== null && freq > planClassDays(unitId, modalityCatalog[modalityIndex].id) ? planBad("weeklyFrequency", "maior que os dias da semana com turma da modalidade na unidade") : null;
const planConflict = () => error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
// Ao criar e ao editar: faixa etária, valor e frequência (o nome é gerado; o enviado é ignorado); devolve os campos limpos ou a resposta 400.
const planFields = (b: PlanBody) => {
  if (!validCents(b.valueCents)) return planBad("valueCents", "inteiro de 1 a 99999999 centavos");
  if (b.weeklyFrequency !== null && b.weeklyFrequency !== undefined && ![1, 2, 3, 4, 5, 6].includes(b.weeklyFrequency as number)) return planBad("weeklyFrequency", "de 1 a 6 ou vazio (livre)");
  if (b.ageRangeId && !ageRanges.some((r) => r.id === b.ageRangeId)) return planBad("ageRangeId", "escolha uma faixa etária da organização");
  if (b.unpaidCharges !== undefined && b.unpaidCharges !== "KEEP" && b.unpaidCharges !== "ADJUST") return planBad("unpaidCharges", "KEEP ou ADJUST");
  return { ageRangeId: b.ageRangeId || null, valueCents: b.valueCents, weeklyFrequency: (b.weeklyFrequency ?? null) as PlanFreq };
};
const defaultUnitSettings = () => ({
  enrollmentFeeEnabled: false,
  enrollmentFeeCents: 0,
  pixKey: null as string | null,
  paymentAccount: "NOT_CONNECTED" as "CONNECTED" | "NOT_CONNECTED" | "DISCONNECTED" | "TOKEN_EXPIRED" | "NOT_USED",
  paymentAccountAt: null as string | null,
  paymentAccountBy: null as string | null,
  paymentChoice: "DEFAULT" as "DEFAULT" | "ACCOUNT" | "NONE",
  paymentAccountId: null as string | null,
  paymentAccountName: null as string | null,
  reminders: {
    before: { enabled: true, days: 3 },
    due: { enabled: true },
    afterFirst: { enabled: true, days: 3 },
    afterSecond: { enabled: true, days: 10 },
  },
  remindersEnabled: true,
  remindersHour: 9,
  trialLimit: 2,
  teacherPermissions: { agendaEdit: true, studentContacts: true, trialClasses: true, studentRecord: false },
  directoryEnabled: false,
  trialLinkEnabled: false,
  selfRegistrationLinkEnabled: true,
  portalRequests: { classChange: true, newModality: true, planChange: true },
  onlineMethods: { pix: true, creditCard: true, debitCard: true, bankSlip: true },
  pixKeyFallbackEnabled: true,
});
/** RN-MAT-16a: os três pedidos pelo portal com chave por unidade (o encerramento não tem). */
const PORTAL_SWITCHES = ["classChange", "newModality", "planChange"] as const;
const PORTAL_SWITCH_OF: Record<string, (typeof PORTAL_SWITCHES)[number]> = { CLASS_CHANGE: "classChange", NEW_MODALITY: "newModality", PLAN_CHANGE: "planChange" };
/** Mesmo campo e mesma ordem do servidor (UnitUpdate.PortalRequestSwitches): o primeiro ausente ou não booleano. */
const portalSwitchError = (p: any): { field: string; message: string } | undefined => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const path = "settings.portalRequests";
  if (p == null || typeof p !== "object") return { field: path, message: "obrigatório" };
  const key = PORTAL_SWITCHES.find((k) => typeof p[k] !== "boolean");
  return key ? { field: `${path}.${key}`, message: p[key] == null ? "obrigatório" : "use verdadeiro ou falso" } : undefined;
};
/** RN-PAG-04a: mesmo campo e mesma ordem do servidor (UnitUpdate.OnlineMethodSwitches): ausente ou não booleano, depois "nenhum ligado". */
const ONLINE_METHODS = ["pix", "creditCard", "debitCard", "bankSlip"] as const;
const onlineMethodsError = (o: any): { field: string; message: string } | undefined => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const path = "settings.onlineMethods";
  if (o == null || typeof o !== "object") return { field: path, message: "obrigatório" };
  const key = ONLINE_METHODS.find((k) => typeof o[k] !== "boolean");
  if (key) return { field: `${path}.${key}`, message: o[key] == null ? "obrigatório" : "use verdadeiro ou falso" };
  return ONLINE_METHODS.some((k) => o[k]) ? undefined : { field: path, message: "mantenha ao menos um meio ligado" };
};
/** RN-COB-17: mesma ordem e mesmos campos de erro do servidor (UnitUpdate.Reminders). */
const unitReminderError = (r: any): { field: string; message: string } | undefined => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const error = (path: string, message = "obrigatório") => ({ field: `settings.reminders${path}`, message });
  if (!r) return error("");
  for (const [key, max] of [["before", 30], ["due", 0], ["afterFirst", 60], ["afterSecond", 60]] as const) {
    const one = r[key];
    if (!one) return error(`.${key}`);
    if (typeof one.enabled !== "boolean") return error(`.${key}.enabled`);
    if (max && !(Number.isInteger(one.days) && one.days >= 1 && one.days <= max)) return error(`.${key}.days`, `valores entre 1 e ${max}`);
  }
  return r.afterFirst.days === r.afterSecond.days ? error(".afterSecond.days", "use um dia diferente do primeiro lembrete depois") : undefined;
};
/** issue 921 (D3): mesmas faixas de CEP do servidor (UnitTimezone). */
const unitTimezone = (cep: string | null) => {
  const n = Number(cep);
  if (n >= 69900000 && n <= 69999999) return "America/Rio_Branco";
  if ((n >= 69000000 && n <= 69899999) || (n >= 76800000 && n <= 76999999) || (n >= 78000000 && n <= 79999999)) return "America/Manaus";
  return n >= 53990000 && n <= 53999999 ? "America/Noronha" : "America/Sao_Paulo";
};
type UnitDetailMock = ReturnType<typeof makeUnitDetail>;
const makeUnitDetail = (u: (typeof units)[number]) => ({
  id: u.id,
  name: u.name,
  postalCode: null as string | null,
  address: null as string | null,
  city: u.city,
  latitude: null as number | null,
  longitude: null as number | null,
  phone: null as string | null,
  email: null as string | null,
  cnpj: null as string | null,
  legalName: null as string | null,
  active: u.active,
  timezone: "America/Sao_Paulo",
  settings: defaultUnitSettings(),
  version: 0,
  lastChange: null as MockLastChange,
  about: null as string | null,
  openingHours: [] as OpeningPeriod[],
  coverPhoto: null as { id: string; url: string } | null,
  photos: [] as { id: string; url: string }[],
});
let unitDetails: Record<string, UnitDetailMock> = {};
// RF-PAG-01: contas de recebimento da organização; a situação da unidade sai da conta que ela usa (RN-PAG-01a), como na view do servidor.
type MockPaymentAccount = { id: string; nickname: string; status: "CONNECTED" | "DISCONNECTED" | "TOKEN_EXPIRED"; statusAt: string; connectedBy: string | null; isDefault: boolean };
let paymentAccounts: MockPaymentAccount[] = [];
// RN-PAG-01a: a chave "Usar pagamento online" é da academia; a conta em uso é a padrão.
let onlinePayment = true;
const accountInUse = () => paymentAccounts.find((a) => a.isDefault);
const unitDetail = (id: string) => {
  const unit = units.find((u) => u.id === id)!;
  // situação vem da lista
  const detail = (unitDetails[id] = { ...(unitDetails[id] ?? makeUnitDetail(unit)), active: unit.active });
  const paymentChoice = onlinePayment ? "DEFAULT" : "NONE";
  const account = onlinePayment ? accountInUse() : undefined;
  Object.assign(detail.settings, {
    paymentChoice,
    paymentAccount: paymentChoice === "NONE" ? "NOT_USED" : (account?.status ?? "NOT_CONNECTED"),
    paymentAccountAt: account?.statusAt ?? null,
    paymentAccountBy: account?.connectedBy ?? null,
    paymentAccountId: account?.id ?? null,
    paymentAccountName: account?.nickname ?? null,
  });
  return detail;
};
const paymentAccountView = ({ id, nickname, status, statusAt, connectedBy }: MockPaymentAccount) => ({ id, nickname, status, statusAt, connectedBy, pendingPayments: 0 });
// Só o Coordenador; conta que não existe é 404.
const paymentAccountAccess = (id?: string) => staffUsersRole() ?? (id && !paymentAccounts.some((a) => a.id === id) ? error(404, "NOT_FOUND", "Não encontrado.") : null);
const connectedNow = () => ({ status: "CONNECTED" as const, statusAt: new Date().toISOString(), connectedBy: session.account.name });
const unitSettingsRole = () => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  return role === "COORDINATOR" || role === "ADMINISTRATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
const staffUsersRole = () => {
  if (!loggedIn) return unauthenticated();
  return activeRole() === "COORDINATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
// Equipe da gestão (RF-ACE-06), em memória. Bruno é o único Administrador ativo da academia; Carla está pendente. Só o Coordenador usa /users (#611); o acesso do Professor passa por /teachers/{id}/access.
const initialStaff = () => [
  { linkId: "00000000-0000-0000-0000-000000000041", name: "Bruno", email: "bruno@alfa.test", role: "ADMINISTRATOR", unitIds: [ADMIN_UNIT], lastAccessAt: "2026-10-17T10:00:00Z" as string | null, status: "ACTIVE", self: false, resends: 0, permissions: ALL_KEYS as MockKeys },
  { linkId: "00000000-0000-0000-0000-000000000042", name: "Carla", email: "carla@alfa.test", role: "ADMINISTRATOR", unitIds: [ADMIN_UNIT], lastAccessAt: null as string | null, status: "PENDING", self: false, resends: 0, permissions: NO_KEYS as MockKeys },
];
type MockStaff = ReturnType<typeof initialStaff>[number];
let staff = initialStaff();
const reaches = (s: MockStaff) => s.role === "ADMINISTRATOR";
const staffRow = (s: MockStaff) => ({
  linkId: s.linkId,
  name: s.name,
  email: s.email,
  role: s.role,
  units: s.unitIds.map((id) => ({ id, name: units.find((u) => u.id === id)?.name ?? "" })),
  lastAccessAt: s.lastAccessAt,
  status: s.status,
  canManage: true,
  permissions: s.permissions,
});
// Issue 1268: a unidade da academia que quem chama alcança; o servidor a grava sozinho nos vínculos e no professor.
const academyUnit = () => units.filter((u) => u.active && (activeRole() !== "ADMINISTRATOR" || u.id === ADMIN_UNIT)).sort((a, b) => a.name.localeCompare(b.name))[0];
const newPhoto = (unitId: string) => ({ id: `unit-${unitId}-${crypto.randomUUID()}`, url: MOCK_PHOTO });
// Sem decodificar a imagem: só confere que veio um arquivo de até 5 MB (o servidor confere tipo e proporção).
const photoFileError = async (request: Request) => {
  const raw = await request.text();
  return !raw.includes('name="file"') || raw.length < 20 || raw.length > 5 * 1024 * 1024
    ? error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "file", message: "arquivo inválido" }])
    : null;
};
const unitSettingsAccess = (id: string) => {
  const denied = unitSettingsRole();
  if (denied) return denied;
  if (!units.some((u) => u.id === id)) return error(404, "NOT_FOUND", "Não encontrado.");
  return activeRole() === "ADMINISTRATOR" && id !== ADMIN_UNIT ? error(403, "FORBIDDEN", "Sem permissão.") : null;
};

// Convites simulados: "valido" (conta nova), "existente" (já tem senha), "duas-etapas" (já tem senha e as duas etapas), "vencido", "usado", "cancelado"; outro código é desconhecido.
const invites: Record<string, { email: string; name: string | null; existingAccount: boolean; organizationName: string; invitedByName: string | null; unitNames: string[] }> = {
  valido: { email: "novo@exemplo.com", name: "Nova Pessoa", existingAccount: false, organizationName: "Academia Alfa", invitedByName: "Ana", unitNames: [ACADEMY] },
  existente: { email: "ana@exemplo.com", name: null, existingAccount: true, organizationName: "Academia Alfa", invitedByName: "Ana", unitNames: [ACADEMY] },
  "duas-etapas": { email: "duas@exemplo.com", name: null, existingAccount: true, organizationName: "Academia Alfa", invitedByName: "Ana", unitNames: [ACADEMY] },
};
const reasons: Record<string, string> = { vencido: "EXPIRED", usado: "USED", cancelado: "CANCELED" };
const gone = (code: string) =>
  error(410, "INVITE_INVALID", "Convite inválido.", reasons[code] ? [{ field: "reason", message: reasons[code] }] : []);

// Cada item que declarar rota acrescenta aqui o handler dela; o teste msw.test.ts confere contra o OpenAPI.
// Professores (RF-PRO-01), fixos: telefone e e-mail nunca saem (RN-PRO-04).
type MockModality = { id: string; name: string; levelId: string | null; level: string | null; degree: number | null; levelColor: string | null; levelSecondaryColor: string | null };
export type MockTeacher = { id: string; name: string; photoUrl: string | null; modalities: MockModality[]; units: { id: string; name: string }[]; classCount: number; status: string; directoryConsent: boolean; access: string };
const initialTeachers = (): MockTeacher[] => [
  { id: "00000000-0000-0000-0000-000000000501", name: "Ana Souza", photoUrl: null as string | null, modalities: [{ id: modalityCatalog[3].id, name: "Jiu-Jitsu", levelId: null as string | null, level: "Roxa", degree: 2, levelColor: "#7E22CE", levelSecondaryColor: null }], units: [{ id: ADMIN_UNIT, name: ACADEMY }], classCount: 0, status: "ACTIVE", directoryConsent: true, access: "ACTIVE" },
  { id: "00000000-0000-0000-0000-000000000502", name: "João Pereira", photoUrl: null, modalities: [{ id: modalityCatalog[3].id, name: "Jiu-Jitsu", levelId: null as string | null, level: "Azul", degree: 0, levelColor: "#1E40AF", levelSecondaryColor: null }, { id: modalityCatalog[4].id, name: "Judô", levelId: null as string | null, level: null, degree: null, levelColor: null, levelSecondaryColor: null }], units: [{ id: ADMIN_UNIT, name: ACADEMY }], classCount: 0, status: "ACTIVE", directoryConsent: false, access: "NONE" },
  { id: "00000000-0000-0000-0000-000000000503", name: "Marcos Lima", photoUrl: null, modalities: [{ id: modalityCatalog[0].id, name: "Boxe", levelId: null as string | null, level: null, degree: null, levelColor: null, levelSecondaryColor: null }], units: [{ id: ADMIN_UNIT, name: ACADEMY }], classCount: 0, status: "INACTIVE", directoryConsent: false, access: "ENDED" },
];
let mockTeachers = initialTeachers();
// Contato e apresentação só saem no painel (RF-PRO-02, D2); a lista nunca os traz. João tem e-mail e ainda sem acesso; Marcos não tem e-mail.
// CPF e endereço (RN-PRO-04) também só saem no painel e nas respostas de POST e PUT; nulos quando não informados.
type TeacherContact = { bio: string | null; email: string | null; phone: string | null; consentDeclaredByManagement: boolean } & Partial<TeacherPersonal>;
const NO_PERSONAL = { cpf: null, postalCode: null, street: null, number: null, complement: null, district: null, city: null, state: null };
const initialTeacherContacts = (): Record<string, TeacherContact> => ({
  "00000000-0000-0000-0000-000000000501": { bio: "Faixa preta, 15 anos de tatame.", email: "ana.souza@alfa.test", phone: "+55 11 98888-0001", consentDeclaredByManagement: true },
  "00000000-0000-0000-0000-000000000502": { bio: null, email: "joao.pereira@alfa.test", phone: "+55 11 98888-0002", consentDeclaredByManagement: false },
  "00000000-0000-0000-0000-000000000503": { bio: null, email: null, phone: null, consentDeclaredByManagement: false },
});
let teacherContacts = initialTeacherContacts();
let teacherResends = 0;
const teacherDetail = (t: MockTeacher) => {
  const { id, name, photoUrl, directoryConsent, status, modalities, units, access } = t;
  // Turmas ativas como titular ou auxiliar (as do classCount); o simulado não gera aulas, então as próximas vêm vazias.
  const classes = mockClasses
    .filter((c) => c.status === "ACTIVE" && (c.head === id || c.assistants.includes(id)))
    .map((c) => ({ id: c.id, name: c.name, role: c.head === id ? "HEAD" : "ASSISTANT", modalityId: c.modalityId, unitName: units.find((u) => u.id === c.unitId)?.name ?? "", schedule: c.schedule.map(([weekday, startsAt, endsAt]) => ({ weekday, startsAt, endsAt })) }));
  // Último acesso fixo para quem tem conta ativa; o simulado não gera aulas, então substituições e próximas aulas vêm vazias.
  return { id, name, photoUrl, directoryConsent, status, modalities, units, access, lastChange: { at: "2026-01-10T12:00:00Z", by: "Ana Coordenadora" }, ...NO_PERSONAL, ...teacherContacts[id], classes, upcomingClasses: [], substitutions: [], lastAccessAt: access === "ACTIVE" ? "2026-11-10T10:10:00Z" : null, canChangeIdentity: true, management: teacherManagement(t), remuneration: activeRole() === "COORDINATOR" && !functionOff("payables") ? (teacherPays[id] ?? NO_PAY) : null };
};
// RN-ACE-27: o vínculo de Administrador da mesma conta é a linha de /users com o e-mail do cadastro (aberta: PENDING ou ACTIVE).
const adminRowOf = (t: MockTeacher) => {
  const email = teacherContacts[t.id]?.email;
  return email ? staff.find((s) => s.role === "ADMINISTRATOR" && s.email === email && s.status !== "ENDED") : undefined;
};
const teacherManagement = (t: MockTeacher) => {
  const row = adminRowOf(t);
  const on = !!row && row.unitIds.length > 0;
  return { canChange: activeRole() === "COORDINATOR", enabled: on, invitePending: on && row.status === "PENDING" };
};
// Quem chama: 401 sem sessão, 403 sem TEACHERS, 404 fora do alcance (Administrador sem a unidade dele) ou inexistente.
const teacherFor = (id: string) => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
  const found = mockTeachers.find((t) => t.id === id && (role === "COORDINATOR" || t.units.some((u) => u.id === ADMIN_UNIT)));
  return found ?? error(404, "NOT_FOUND", "Não encontrado.");
};
// RN-PRO-05: o que a inativação encerra na gestão e o que a impede. A administração que o Coordenador se deu (self) fica.
const teacherEnding = (t: MockTeacher) => {
  const row = adminRowOf(t);
  const admin = row && !row.self ? row : undefined;
  const blockedBy = t.status === "INACTIVE" ? "INACTIVE" : admin && activeRole() === "ADMINISTRATOR" ? "MANAGEMENT" : null;
  return { admin, blockedBy, coordinator: !!row?.self };
};
// RN-PRO-01: CPF ou e-mail de outro professor ativo; o nome só para quem o alcança. Na edição, só o campo que mudou.
const teacherTaken = (contact: { cpf: string | null; email: string | null }, current: MockTeacher | null) => {
  const old = current ? teacherContacts[current.id] : undefined;
  const same = (a?: string | null, b?: string | null) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();
  const fields = ([["cpf", "Este CPF"], ["email", "Este e-mail"]] as const).flatMap(([field, what]) => {
    const value = contact[field];
    if (!value || (current && same(value, old?.[field]))) return [];
    const other = mockTeachers.find((t) => t !== current && t.status === "ACTIVE" && same(teacherContacts[t.id]?.[field], value));
    if (!other) return [];
    const reached = activeRole() === "COORDINATOR" || other.units.some((u) => u.id === ADMIN_UNIT);
    return [{ field, message: reached ? `${what} já é de ${other.name}. Edite o cadastro que já existe.` : `${what} já é de outro professor da academia. Peça ao Dono para ajustar o cadastro dele.` }];
  });
  return fields.length ? error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.", fields) : undefined;
};
// RN-PRO-02: com uma unidade por academia, a remoção do acesso tira o vínculo inteiro.
const teacherRemovalPlan = (t: MockTeacher) =>
  t.access === "ACTIVE" || t.access === "PENDING" ? { removed: t.units, kept: [] } : error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
const teacherKey = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** RNF-51 (R2, R3): filtro com vários valores no mesmo parâmetro, separados por vírgula; ausente é "sem filtro". */
const multi = (p: URLSearchParams, key: string): string[] | null => {
  const v = p.get(key);
  return v === null || v === "" ? null : [...new Set(v.split(",").filter(Boolean))];
};
/** R4: período `from`/`to` válido (fim depois do início, até 366 dias), ou o campo que reprova. */
const periodBad = (p: URLSearchParams): { field: string; message: string }[] => {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const bad: { field: string; message: string }[] = [];
  for (const k of ["from", "to"]) if (p.get(k) !== null && (!day.test(p.get(k)!) || Number.isNaN(Date.parse(p.get(k)!)))) bad.push({ field: k, message: "data inválida" });
  const from = p.get("from"), to = p.get("to");
  if (bad.length === 0 && from && to) {
    if (from > to) bad.push({ field: "to", message: "antes de from" });
    else if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > 366) bad.push({ field: "to", message: "intervalo maior que 366 dias" });
  }
  return bad;
};
/** R3: no máximo 50 valores por filtro de lista. */
const multiBad = (p: URLSearchParams, keys: string[]): { field: string; message: string }[] =>
  keys.filter((key) => (multi(p, key) ?? []).length > 50).map((key) => ({ field: key, message: "no máximo 50 valores" }));
/** D3: ordem da lista. Sem `sort` vale a criação, a mais recente primeiro (no mock, a posição na fonte); `name` ordena pelo nome; o id desempata. */
const listOrder =
  <T extends { id: string }>(p: URLSearchParams, nameOf: (x: T) => string, posOf: (x: T) => number) =>
  (a: T, b: T): number => {
    const sort = p.get("sort");
    const asc = sort !== null && (sort === "name" || sort.endsWith(",asc"));
    const byName = sort !== null && (sort === "name" || sort.startsWith("name,"));
    const by = byName ? teacherKey(nameOf(a)).localeCompare(teacherKey(nameOf(b))) : posOf(a) - posOf(b);
    return (asc ? by : -by) || a.id.localeCompare(b.id);
  };
// Turmas (RF-TUR-01), fixas: a faixa etária é resolvida pelo nome na hora, porque as faixas do mock têm id novo a cada carga.
const TEACHER_ANA = "00000000-0000-0000-0000-000000000501";
const SIMPLE_BELTS = [
  { belt: "Branca", beltColor: "#FFFFFF", beltSecondaryColor: null, degree: 0 },
  { belt: "Azul", beltColor: "#1D4ED8", beltSecondaryColor: null, degree: 2 },
  { belt: "Roxa", beltColor: "#7E22CE", beltSecondaryColor: null, degree: 1 },
  { belt: "Marrom", beltColor: "#78350F", beltSecondaryColor: null, degree: 3 },
];
// RF-INI-03: alunos fixos do Início do Professor para a turma sem cenário (nomes fictícios).
const TEACHER_HOME_ROSTER = [
  { id: "00000000-0000-0000-0000-0000000009a1", name: "Ana Souza" },
  { id: "00000000-0000-0000-0000-0000000009a2", name: "Bruno Lima" },
  { id: "00000000-0000-0000-0000-0000000009a3", name: "Carla Dias" },
  { id: "00000000-0000-0000-0000-0000000009a4", name: "Diego Rocha" },
  { id: "00000000-0000-0000-0000-0000000009a5", name: "Elisa Nunes" },
];
const TEACHER_JOAO = "00000000-0000-0000-0000-000000000502";
const TEACHER_MARCOS = "00000000-0000-0000-0000-000000000503";
export type MockClass = { scenario?: { activeStudents: number; roster: { id: string; name: string; primary: boolean }[] }; id: string; name: string; unitId: string; modalityId: string; ageRange: string | null; variation?: string | null; schedule: [number, string, string][]; head: string; assistants: string[]; status: string; blocking?: number; blockers?: { id: string; name: string; modality: string }[]; lastChange?: MockLastChange };
// `blocking` (alunos com a turma como principal) é só do simulado: o servidor só o traz com a matrícula (Sprint 07).
const initialClasses = (): MockClass[] => [
  { id: "00000000-0000-0000-0000-000000000601", name: "Jiu-Jitsu Adulto", unitId: ADMIN_UNIT, modalityId: modalityCatalog[3].id, ageRange: "Adulto", schedule: [[1, "19:00", "20:00"], [3, "19:00", "20:00"]], head: TEACHER_ANA, assistants: [TEACHER_JOAO], status: "ACTIVE", lastChange: { at: "2026-09-20T13:05:00Z", by: "Carla Mendes" } },
  { id: "00000000-0000-0000-0000-000000000602", name: "Judô Infantil", unitId: ADMIN_UNIT, modalityId: modalityCatalog[4].id, ageRange: "Infantil", schedule: [[2, "18:00", "19:00"], [4, "18:00", "19:00"]], head: TEACHER_JOAO, assistants: [], status: "ACTIVE", blocking: 22, blockers: [{ id: "00000000-0000-0000-0000-0000000008a1", name: "Davi Nogueira", modality: "Judô" }, { id: "00000000-0000-0000-0000-0000000008a2", name: "Nicolas Pereira", modality: "Judô" }] },
  { id: "00000000-0000-0000-0000-000000000603", name: "Boxe Noturno", unitId: ADMIN_UNIT, modalityId: modalityCatalog[0].id, ageRange: null, schedule: [[5, "20:00", "21:30"]], head: TEACHER_MARCOS, assistants: [], status: "INACTIVE" },
];
let mockClasses = initialClasses();
// RN-PRO-05: turma ativa com o titular inativo; a mesma conta na lista, na ficha e nos Inícios.
const withoutActiveHead = (c: MockClass) => c.status === "ACTIVE" && mockTeachers.find((t) => t.id === c.head)?.status !== "ACTIVE";
const classesWithoutHeadCount = (unitId: string) => mockClasses.filter((c) => c.unitId === unitId && withoutActiveHead(c)).length;
const classRow = (c: MockClass) => {
  const unit = units.find((u) => u.id === c.unitId)!;
  const range = ageRanges.find((r) => r.name === c.ageRange);
  const person = (id: string) => ({ id, name: mockTeachers.find((t) => t.id === id)!.name });
  return {
    id: c.id,
    name: c.name,
    unit: { id: unit.id, name: unit.name },
    modality: { id: c.modalityId, name: modalityCatalog.find((m) => m.id === c.modalityId)!.name },
    ageRange: range ?? null,
    variation: c.variation ?? null,
    schedule: c.schedule.map(([weekday, startsAt, endsAt]) => ({ weekday, startsAt, endsAt })),
    head: person(c.head),
    assistants: c.assistants.map(person),
    activeStudents: c.scenario?.activeStudents ?? 0,
    status: c.status,
    withoutActiveHead: withoutActiveHead(c),
  };
};
// RF-TUR-02: painel; alunos e próxima aula vazios até a matrícula e a agenda (D1). Faixa e graus por aluno: o quinto de cada cinco não tem graduação.
const classBlockers = (c: MockClass) => (c.blockers ?? []).slice(0, 5).map(({ id, name, modality }) => ({ id, name, modality }));
// RN-PRO-05 (#1182): a aula que ainda não começou não fica com professor inativo (nulo: "Professor a Definir"); a passada mantém o nome.
type LessonTeacher = { id: string; name: string } | null;
const lessonTeacher = (id: string, ahead: boolean): LessonTeacher => {
  const teacher = mockTeachers.find((t) => t.id === id)!;
  return ahead && teacher.status === "INACTIVE" ? null : { id: teacher.id, name: teacher.name };
};
// Próxima aula pela grade da turma, a partir de agora (só turma ativa); o professor é o titular.
const nextClassOf = (c: MockClass) => {
  if (c.status !== "ACTIVE") return null;
  const now = new Date();
  const today = todayLocal();
  const clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  for (let i = 0; i < 8; i++) {
    const date = addDays(today, i);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
    const slot = c.schedule.find(([d, from]) => d === weekday && (i > 0 || from > clock));
    if (slot) return { date, startsAt: slot[1], endsAt: slot[2], teacher: lessonTeacher(c.head, true) };
  }
  return null;
};
const classDetail = (c: MockClass) => ({
  ...classRow(c),
  nextClass: nextClassOf(c),
  students: (c.scenario?.roster ?? []).map((s, i) => ({ ...s, ...(SIMPLE_BELTS[i % 5] ?? { belt: null, beltColor: null, beltSecondaryColor: null, degree: 0 }) })),
  deactivation: { allowed: c.status === "ACTIVE" && !c.blocking, blockingStudents: c.blocking ?? 0, blockingList: classBlockers(c) },
  lastChange: c.lastChange ?? null,
});
// Quem chama: 401 sem sessão, 403 sem CLASSES_MANAGE, 404 fora do alcance (Administrador) ou inexistente.
// RF-AGE-01: a aula de uma turma numa data (o id junta turma, data e início). 27/11/2026 é dia sem aula; a de quarta do Jiu-Jitsu é substituição.
// RF-AGE-03: o que a edição e o cancelamento mudaram, por id de aula (as aulas do mock nascem das turmas e não têm linha própria).
type LessonEdit = { date?: string; startsAt?: string; endsAt?: string; teacherId?: string; substitute?: boolean; cancelCode?: string; cancelText?: string | null };
const lessonEdits = new Map<string, LessonEdit>();
// RF-AGE-04: aulas avulsas criadas no simulado (têm linha própria, ao contrário das aulas de turma).
export type MockAdhoc = { id: string; unitId: string; title: string; modalityId: string; date: string; startsAt: string; endsAt: string; teacherId: string; visibilityClassId: string | null; createdBy?: { id: string; name: string } | null };
let mockAdhoc: MockAdhoc[] = [];
// RF-AGE-05: dias sem aula lançados no simulado. As aulas deles não têm linha própria: nascem canceladas pelo dia que as cobre (como o gerador do servidor).
type MockDay = { id: string; unitId: string; startsOn: string; endsOn: string; reason: string; reasonCode?: string; reasonText?: string | null; origin: "COORDINATOR" | "UNIT"; classIds: string[]; noticeMode: string; noticeAt: string | null; batchId?: string; sentAt?: string; createdBy?: { id: string; name: string } | null };
// RN-AGE-09 (issue 657): feriados nacionais automáticos em toda unidade, como o servidor: cancelam as aulas de turma dos próximos 56 dias
// e o aviso sai 7 dias antes, às 9h. Aqui ficam só as aulas dadas mesmo assim.
const mockTaughtAnyway = new Set<string>();
let mockNoClassDays: MockDay[] = [];
// RF-AGE-04 (issue 909): Evento do tipo Seminário, Reunião ou Outro; o Aula fica em mockAdhoc e o Recesso em mockNoClassDays, como no servidor.
export type MockEvent = { id: string; unitId: string; kind: "SEMINAR" | "MEETING" | "OTHER"; title: string; date: string; startsAt: string; endsAt: string; notes: string | null; createdBy: { id: string; name: string } | null };
let mockEvents: MockEvent[] = [];
const eventView = (e: MockEvent) => ({
  id: e.id,
  kind: e.kind,
  unit: { id: e.unitId, name: units.find((u) => u.id === e.unitId)!.name },
  title: e.title,
  date: e.date,
  startsAt: e.startsAt,
  endsAt: e.endsAt,
  notes: e.notes,
  canEdit: activeRole() === "COORDINATOR" || activeRole() === "ADMINISTRATOR",
  createdBy: e.createdBy,
});
// RF-AGE-01 (#688, #692): o dia sem aula do cenário é a sexta (sem Jiu-Jitsu Adulto) da semana, de segunda a domingo, do relógio do mock; com o relógio em 24/11/2026 é 27/11.
const fmtLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const syntheticHoliday = () => {
  const [y, m, d] = todayLocal().split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(d + 5 - (dt.getDay() || 7));
  return fmtLocal(dt);
};
const coveringDay = (unitId: string, date: string, classId: string | null, today: string) =>
  mockNoClassDays.find((d) => d.unitId === unitId && date >= today && date >= d.startsOn && date <= d.endsOn && (d.classIds.length === 0 || (classId !== null && d.classIds.includes(classId))));
const todayLocal = () => fmtLocal(new Date());
// Feriado da data que cancela aula de turma: entre hoje e o fim da janela do gerador (56 dias).
const holidayOn = (date: string, today: string) =>
  date < fmtLocal(new Date(Date.now() + 56 * 86_400_000)) ? nextHolidays(today).find((h) => h.date === date) : undefined;
const holidayCancels = (lessonId: string, date: string, today: string) => !!holidayOn(date, today) && !mockTaughtAnyway.has(lessonId) && !lessonEdits.get(lessonId)?.cancelCode;
// O id do feriado junta a unidade e a data no formato de UUID (8-4-4-4-12).
const holidayId = (unitId: string, date: string) => `00000000-0000-0000-${unitId.slice(-4)}-${date.replace(/-/g, "")}0000`;
const holidayById = (id: string) => {
  const m = /^00000000-0000-0000-([0-9a-f]{4})-(\d{4})(\d{2})(\d{2})0000$/.exec(id);
  const unit = m && dayReach().find((u) => u.id.endsWith(m[1]));
  const date = m ? `${m[2]}-${m[3]}-${m[4]}` : "";
  return unit && nextHolidays(todayLocal()).some((h) => h.date === date) ? { unitId: unit.id, date } : undefined;
};
// RF-AGE-04 (issue 655, D1): título da avulsa "<Modalidade> · dd/MM", como o servidor.
const adhocTitle = (modalityId: string, date: string) => `${modalityCatalog.find((m) => m.id === modalityId)?.name ?? ""} · ${date.slice(8, 10)}/${date.slice(5, 7)}`;
const adhocLesson = (a: MockAdhoc, today: string) => {
  const unit = units.find((u) => u.id === a.unitId)!;
  const future = a.date >= today;
  const day = coveringDay(a.unitId, a.date, null, today);
  return {
    id: a.id,
    date: a.date,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    status: day ? "CANCELLED" : future ? "SCHEDULED" : "COMPLETED",
    cancelReason: (day?.reason ?? null) as string | null,
    cancelReasonCode: (day ? "OTHER" : null) as string | null,
    class: null as { id: string; name: string } | null,
    title: a.title as string | null,
    unit: { id: unit.id, name: unit.name },
    modality: { id: a.modalityId, name: modalityCatalog.find((m) => m.id === a.modalityId)!.name },
    teacher: lessonTeacher(a.teacherId, future),
    substitute: false,
    canEdit: !day,
    canCancel: future && !day,
    activeStudents: 0,
    trialClasses: 0,
  };
};
const applyEdit = <T extends { id: string; date: string; startsAt: string; endsAt: string; teacher: LessonTeacher; substitute: boolean; status: string; cancelReason: string | null; cancelReasonCode: string | null; canEdit: boolean; canCancel: boolean }>(l: T): T => {
  const e = lessonEdits.get(l.id);
  if (!e) return l;
  return {
    ...l,
    date: e.date ?? l.date,
    startsAt: e.startsAt ?? l.startsAt,
    endsAt: e.endsAt ?? l.endsAt,
    teacher: e.teacherId ? lessonTeacher(e.teacherId, l.status === "SCHEDULED" || l.date > todayLocal()) : l.teacher,
    substitute: e.substitute ?? l.substitute,
    ...(e.cancelCode ? { status: "CANCELLED", cancelReason: e.cancelText ?? null, cancelReasonCode: e.cancelCode, canEdit: false, canCancel: false } : {}),
  };
};
const mockLesson = (c: MockClass, unit: { id: string; name: string }, date: string, wd: number, startsAt: string, endsAt: string, today: string) => {
  const row = classRow(c);
  const substitute = c.id.endsWith("601") && wd === 3;
  const id = `${c.id}-${date}-${startsAt}`;
  const holiday = holidayCancels(id, date, today) ? holidayOn(date, today) : undefined;
  const day = holiday ? undefined : coveringDay(unit.id, date, c.id, today);
  const cancelled = date === syntheticHoliday() || !!day || !!holiday;
  const future = date > today;
  return {
    id,
    date,
    startsAt,
    endsAt,
    status: cancelled ? "CANCELLED" : future ? "SCHEDULED" : "COMPLETED",
    cancelReason: cancelled ? (holiday ? HOLIDAY_NAMES[holiday.code] : (day?.reason ?? "Feriado sintético")) : null,
    cancelReasonCode: (holiday ? "HOLIDAY" : day ? "OTHER" : null) as string | null,
    class: { id: c.id, name: c.name } as { id: string; name: string } | null,
    title: null as string | null,
    unit: { id: unit.id, name: unit.name },
    modality: row.modality,
    teacher: lessonTeacher(substitute ? TEACHER_JOAO : c.head, future),
    substitute,
    canEdit: !cancelled,
    canCancel: !cancelled && future,
    activeStudents: c.scenario?.activeStudents ?? 0,
    trialClasses: 0,
  };
};
// RN-AGE-07: o Professor só alcança a aula em que é o professor, ou da turma da qual é titular ou auxiliar (o do mock é sempre o TEACHER_ANA).
const teachesLesson = (klass: MockClass | null, teacherId: string | undefined) =>
  teacherId === TEACHER_ANA || (!!klass && (klass.head === TEACHER_ANA || klass.assistants.includes(TEACHER_ANA)));
const classFor = (id: string) => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
  return mockClasses.find((c) => c.id === id && (role === "COORDINATOR" || c.unitId === ADMIN_UNIT)) ?? error(404, "NOT_FOUND", "Não encontrado.");
};
// RF-AGE-02/03: a aula pelo id (turma, data e início), com as edições aplicadas; 401, 403 e 404 como no servidor.
const lessonView = (id: string) => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  if (role !== "COORDINATOR" && role !== "ADMINISTRATOR" && role !== "TEACHER") return error(403, "FORBIDDEN", "Sem permissão.");
  const adhoc = mockAdhoc.find((a) => a.id === id && (role !== "ADMINISTRATOR" || a.unitId === ADMIN_UNIT));
  if (adhoc) {
    const today = todayLocal();
    const { canEdit, canCancel, ...lesson } = applyEdit(adhocLesson(adhoc, today));
    if (role === "TEACHER" && !teachesLesson(null, lesson.teacher?.id)) return error(404, "NOT_FOUND", "Não encontrado.");
    const visible = adhoc.visibilityClassId ? mockClasses.find((k) => k.id === adhoc.visibilityClassId) : undefined;
    const detail = {
      ...lesson,
      visibilityClass: visible ? { id: visible.id, name: visible.name } : null,
      head: null,
      trialClasses: 0,
      canEdit,
      canCancel,
      canViewClass: false,
      followingEdited: 0,
      followingCount: 0,
      followingUntil: null,
      createdBy: adhoc.createdBy ?? null,
      canTeachAnyway: false,
    };
    return { detail, klass: null, today };
  }
  const m = /^(.+)-(\d{4}-\d{2}-\d{2})-(\d{2}:\d{2})$/.exec(id);
  const c = m && mockClasses.find((k) => k.id === m[1] && k.status === "ACTIVE" && (role !== "ADMINISTRATOR" || k.unitId === ADMIN_UNIT));
  const unit = c && units.find((u) => u.id === c.unitId);
  const slot = c && m && c.schedule.find(([d, s]) => s === m[3] && d === ((new Date(`${m[2]}T12:00:00Z`).getUTCDay() + 6) % 7) + 1);
  if (!m || !c || !unit || !slot) return error(404, "NOT_FOUND", "Não encontrado.");
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const { canEdit, canCancel, ...lesson } = applyEdit(mockLesson(c, unit, m[2], slot[0], slot[1], slot[2], today));
  if (role === "TEACHER" && !teachesLesson(c, lesson.teacher?.id)) return error(404, "NOT_FOUND", "Não encontrado.");
  // RF-AGE-02: aulas da série nas próximas 12 semanas (a atual conta 1) e a data da última.
  const following: string[] = [];
  for (let i = 1; i <= 84; i++) {
    const day = new Date(`${m[2]}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + i);
    if (c.schedule.some(([d]) => d === ((day.getUTCDay() + 6) % 7) + 1)) following.push(day.toISOString().slice(0, 10));
  }
  const detail = {
    ...lesson,
    visibilityClass: null,
    head: lesson.substitute ? classRow(c).head : null,
    trialClasses: 0,
    canEdit,
    canCancel,
    canViewClass: role !== "TEACHER",
    // RN-AGE-04: edições à mão (ainda agendadas) das aulas seguintes da turma, que "esta e as seguintes" substituiria.
    followingEdited: [...lessonEdits.entries()].filter(([key, e]) => key.startsWith(`${c.id}-`) && !e.cancelCode && key.slice(c.id.length + 1, c.id.length + 11) > m[2]).length,
    followingCount: following.length + 1,
    followingUntil: following.length ? following[following.length - 1] : m[2],
    createdBy: null,
    // RN-AGE-09: aula cancelada pelo feriado que ainda não terminou, para quem lança feriados e recessos.
    canTeachAnyway: lesson.cancelReasonCode === "HOLIDAY" && role !== "TEACHER" && (lesson.date > today || (lesson.date === today && lesson.endsAt > `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`)),
  };
  return { detail, klass: c, today };
};
// RF-AGE-05: Coordenador e Administrador; Professor e portal 403. O Administrador só alcança a unidade dele (ADMIN_UNIT); fora do alcance, 404.
const dayAccess = () => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  return role === "COORDINATOR" || role === "ADMINISTRATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
const dayReach = () => units.filter((u) => u.active && (activeRole() === "COORDINATOR" || u.id === ADMIN_UNIT));
// Aulas da unidade no período que o dia cancelaria: de turma ativa (as escolhidas, ou todas) e, sem turma escolhida, as avulsas; sem cancelamento manual.
const dayLessons = (unitId: string, start: string, end: string, classIds: string[], today: string) => {
  const out: { id: string; date: string; startsAt: string; endsAt: string; class: { id: string; name: string } | null; title: string | null }[] = [];
  for (let t = Date.parse(`${start}T12:00:00Z`); t <= Date.parse(`${end}T12:00:00Z`); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    if (date <= today) continue;
    const weekday = ((new Date(t).getUTCDay() + 6) % 7) + 1;
    for (const c of mockClasses.filter((k) => k.status === "ACTIVE" && k.unitId === unitId && (classIds.length === 0 || classIds.includes(k.id)))) {
      for (const [, startsAt, endsAt] of c.schedule.filter(([d]) => d === weekday)) {
        const id = `${c.id}-${date}-${startsAt}`;
        if (!lessonEdits.get(id)?.cancelCode && !holidayCancels(id, date, today)) out.push({ id, date, startsAt, endsAt, class: { id: c.id, name: c.name }, title: null });
      }
    }
    if (classIds.length === 0) {
      for (const a of mockAdhoc.filter((x) => x.unitId === unitId && x.date === date && !lessonEdits.get(x.id)?.cancelCode)) {
        out.push({ id: a.id, date, startsAt: a.startsAt, endsAt: a.endsAt, class: null, title: a.title });
      }
    }
  }
  return out.sort((a, b) => `${a.date}${a.startsAt}`.localeCompare(`${b.date}${b.startsAt}`));
};
const dayItem = (d: MockDay, today: string) => ({
  id: d.id,
  unit: { id: d.unitId, name: units.find((u) => u.id === d.unitId)!.name },
  startsOn: d.startsOn,
  endsOn: d.endsOn,
  reason: d.reasonCode ?? null,
  reasonText: d.reasonCode ? (d.reasonCode === "OTHER" ? d.reasonText ?? null : null) : d.reason,
  origin: d.origin,
  allClasses: d.classIds.length === 0,
  classes: d.classIds.map((id) => mockClasses.find((c) => c.id === id)!).map((c) => ({ id: c.id, name: c.name })),
  notice: { mode: d.noticeMode, sendAt: d.noticeAt, status: d.sentAt ? "SENT" : "NOT_NOTIFIED", sentAt: d.sentAt ?? null },
  cancelledLessons: dayLessons(d.unitId, d.startsOn, d.endsOn, d.classIds, today).length,
  canEdit: d.startsOn > today,
  unitsInBatch: d.batchId ? mockNoClassDays.filter((x) => x.batchId === d.batchId).length : 1,
  createdBy: d.createdBy ?? null,
});
// Valida como o servidor (400, unidade da academia, 422/404 de turma) e devolve a unidade já resolvida ou a resposta de erro.
const dayPlan = (b: DayBody, fixedUnit: string | undefined, full: boolean) => {
  const today = todayLocal();
  const bad = validateDay(b, today, full);
  if (bad) return classBad(bad.field, bad.message);
  const unitId = fixedUnit ?? academyUnit()?.id;
  if (!unitId) return error(403, "FORBIDDEN", "Sem permissão.");
  if (!dayReach().some((u) => u.id === unitId)) return error(404, "NOT_FOUND", "Não encontrado.");
  const classIds = [...new Set(b.classIds ?? [])];
  for (const id of classIds) {
    const k = mockClasses.find((c) => c.id === id);
    if (!k) return error(404, "NOT_FOUND", "Não encontrado.");
    if (k.status !== "ACTIVE" || k.unitId !== unitId) return error(422, "UNPROCESSABLE", "Os dados estão corretos, mas a regra não permite esta operação.", [{ field: "classIds", message: "escolha turmas ativas da academia" }]);
  }
  return { today, unitId, classIds };
};
const dayClash = (unitId: string, start: string, end: string, self?: string) => mockNoClassDays.some((d) => d.unitId === unitId && d.id !== self && d.startsOn <= end && d.endsOn >= start);
// RF-AGE-04: validação do Evento como no servidor (400 com o campo): tipo, título de 1 a 80, data, horários e início fora do passado.
const eventBad = (b: Partial<MockEvent>) => {
  if (!b.kind || !["SEMINAR", "MEETING", "OTHER"].includes(b.kind)) return classBad("kind", "use SEMINAR, MEETING ou OTHER");
  if (!b.title?.trim() || b.title.trim().length > 80) return classBad("title", "informe o título, com até 80 caracteres");
  if (!b.date || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || Number.isNaN(Date.parse(`${b.date}T12:00:00Z`))) return classBad("date", "data inválida, use yyyy-MM-dd");
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!b.startsAt || !time.test(b.startsAt)) return classBad("startsAt", "horário HH:mm");
  if (!b.endsAt || !time.test(b.endsAt) || b.endsAt <= b.startsAt) return classBad("endsAt", "o término precisa ser depois do início");
  if (b.date < todayLocal()) return classBad("date", "o início não pode ficar no passado");
  if ((b.notes ?? "").length > 500) return classBad("notes", "até 500 caracteres");
  return null;
};
const dayConflict = () => error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.", [{ field: "startsOn", message: "já existe dia sem aula neste período" }]);
// Rótulos fixos do simulado (os da tela vêm do pt-BR).
const VARIATION_LABELS: Record<string, string> = { GI: "Gi", NO_GI: "No-Gi", BEGINNER: "Iniciante", INTERMEDIATE: "Intermediário", ADVANCED: "Avançado", COMPETITION: "Competição", WOMEN: "Feminino" };
const DAY_LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
// RF-TUR-03: validação como no servidor; devolve o erro 400/409 ou a turma já no formato interno.
type ClassInput = { unitId?: string; variation?: string | null; modalityId?: string; ageRangeId?: string | null; schedule?: { weekday?: number; startsAt?: string; endsAt?: string }[]; headTeacherId?: string; assistantIds?: string[]; notifyClass?: boolean };
const classBad = (field: string, message = "inválido") => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
const classFromInput = (b: ClassInput, unitId: string, self: MockClass | null): Omit<MockClass, "id" | "status"> | Response => {
  if (b.variation != null && !(b.variation in VARIATION_LABELS)) return classBad("variation", "valor inválido");
  if (!b.modalityId || !teacherOptions().some((m) => m.id === b.modalityId)) return classBad("modalityId");
  const range = b.ageRangeId ? ageRanges.find((r) => r.id === b.ageRangeId) : null;
  if (b.ageRangeId && !range) return classBad("ageRangeId");
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const slots = b.schedule ?? [];
  if (slots.length === 0 || new Set(slots.map((s) => s.weekday)).size !== slots.length || slots.some((s) => !Number.isInteger(s.weekday) || s.weekday! < 1 || s.weekday! > 7 || !time.test(s.startsAt ?? "") || !time.test(s.endsAt ?? "") || s.endsAt! <= s.startsAt!)) return classBad("schedule");
  // RN-TUR-05: ativo, da unidade e que ensina a modalidade da turma.
  const usable = (id: string) => mockTeachers.some((t) => t.id === id && t.status === "ACTIVE" && t.units.some((u) => u.id === unitId) && t.modalities.some((m) => m.id === b.modalityId));
  if (!b.headTeacherId || !usable(b.headTeacherId)) return classBad("headTeacherId");
  const assistants = b.assistantIds ?? [];
  if (new Set(assistants).size !== assistants.length || assistants.includes(b.headTeacherId) || !assistants.every(usable)) return classBad("assistantIds");
  const sorted = [...slots].sort((a, c) => a.weekday! - c.weekday!);
  // RN-TUR-01: nome gerado, como no servidor; repetido entre ativas da unidade dá 409 sem campo.
  const modality = modalityCatalog.find((m) => m.id === b.modalityId)!.name;
  const variation = b.variation ?? null;
  const name = className({ modality, ageRange: range?.name ?? null, variation: variation && VARIATION_LABELS[variation], schedule: sorted.map((s) => ({ weekday: s.weekday!, startsAt: s.startsAt! })) }, (d) => DAY_LABELS[d - 1]);
  if (mockClasses.some((c) => c !== self && c.unitId === unitId && c.status === "ACTIVE" && teacherKey(c.name) === teacherKey(name))) {
    return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
  }
  return { name, variation, unitId, modalityId: b.modalityId, ageRange: range?.name ?? null, schedule: sorted.map((s) => [s.weekday!, s.startsAt!, s.endsAt!]), head: b.headTeacherId, assistants };
};
// RF-PRO-03: opções do formulário (modalidades ativas; as dos professores fixos contam como ativas) e validação como no servidor.
const SEEDED_MODALITIES = [3, 4, 0].map((i) => modalityCatalog[i].id);
const teacherOptions = () =>
  modalityCatalog
    .filter((m) => activeModalities.has(m.id) || SEEDED_MODALITIES.includes(m.id))
    .map((m) => {
      const g = graduationOf(m.id);
      return { id: m.id, name: m.name, graduationEnabled: g.enabled, levels: g.enabled ? g.levels.map(({ id, name, maxDegree }) => ({ id, name, maxDegree })) : [] };
    });
type TeacherPersonal = { cpf: string | null; postalCode: string | null; street: string | null; number: string | null; complement: string | null; district: string | null; city: string | null; state: string | null };
type TeacherInput = Partial<TeacherPersonal> & { name?: string; email?: string | null; phone?: string | null; bio?: string | null; directoryConsent?: boolean; consentDeclaredByManagement?: boolean; modalities?: { modalityId?: string; levelId?: string | null; degree?: number | null }[]; remuneration?: MockPay };
type MockPay = { kind: string; amountCents: number | null; dueDay: number | null; unitId: string | null };
const NO_PAY: MockPay = { kind: "NONE", amountCents: null, dueDay: null, unitId: null };
// RN-PRO-10: remuneração por professor. A conta a pagar é lançada só pelo servidor.
let teacherPays: Record<string, MockPay> = {};
// Só o Coordenador envia; a unidade que paga é uma das do professor. Devolve a resposta de erro ou nada.
const payBad = (pay: MockPay | undefined, unitIds: string[], active: boolean) => {
  if (!pay) return;
  if (activeRole() !== "COORDINATOR") return error(403, "FORBIDDEN", "Sem permissão.");
  if (pay.kind === "NONE") return;
  if (pay.kind !== "FIXED" && pay.kind !== "VARIABLE") return teacherBad("remuneration.kind", "tipo inválido");
  if (!active) return teacherBad("remuneration.kind", "professor inativo não recebe");
  if (pay.kind === "FIXED" ? !(Number(pay.amountCents) >= 1 && Number(pay.amountCents) <= 100_000_000) : pay.amountCents != null) return teacherBad("remuneration.amountCents", "valor inválido");
  if (!(Number(pay.dueDay) >= 1 && Number(pay.dueDay) <= 31)) return teacherBad("remuneration.dueDay", "de 1 a 31");
  if (!unitIds.includes(pay.unitId ?? "")) return teacherBad("remuneration.unitId", "escolha uma unidade ativa do professor");
};
// Grava o que veio (ausente mantém) e encerra quando a unidade que paga deixa de ser do professor.
const savePay = (id: string, pay: MockPay | undefined, unitIds: string[]) => {
  const next = pay ? (pay.kind === "NONE" ? NO_PAY : pay) : (teacherPays[id] ?? NO_PAY);
  teacherPays[id] = next.unitId && !unitIds.includes(next.unitId) ? NO_PAY : next;
};
// Aluno e professor (RN-ALU-01, RF-PRO-03): endereço opcional, mas todo ou nada (só o complemento é opcional); o primeiro campo que falta dá o erro.
type AddressInput = Partial<Record<"postalCode" | "street" | "number" | "complement" | "district" | "city" | "state", unknown>>;
type CheckedAddress = { field: string; message: string } | { address: Record<keyof AddressInput, string | null> };
const optionalAddress = (b: AddressInput): CheckedAddress => {
  const text = (v: unknown) => (typeof v === "string" && v.trim()) || null;
  const postalCode = text(b.postalCode);
  const address = { postalCode: postalCode && onlyDigits(postalCode), street: text(b.street), number: text(b.number), complement: text(b.complement), district: text(b.district), city: text(b.city), state: text(b.state)?.toUpperCase() ?? null };
  if (Object.values(address).every((v) => v === null)) return { address };
  for (const [field, max] of [["postalCode", 8], ["street", 120], ["number", 20], ["district", 80], ["city", 80], ["state", 2]] as const) {
    const v = address[field];
    if (v === null) return { field, message: "obrigatório" };
    if (field === "postalCode" ? v.length !== 8 : v.length > max) return { field, message: field === "postalCode" ? "CEP inválido" : `no máximo ${max} caracteres` };
  }
  if (!STATES.includes(address.state!)) return { field: "state", message: "UF inválida" };
  if ((address.complement?.length ?? 0) > 60) return { field: "complement", message: "no máximo 60 caracteres" };
  return { address };
};
const teacherBad = (field: string, message: string) => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
// Devolve o cadastro validado ou a resposta de erro. `current` é o professor editado (null na criação); a unidade não muda na edição (issue 1268).
const teacherFromInput = (b: TeacherInput, current: MockTeacher | null) => {
  const name = (b.name ?? "").trim();
  if (name.length < 2 || name.length > 80) return teacherBad("name", "de 2 a 80 caracteres");
  const email = b.email?.trim() || null;
  if (email && (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return teacherBad("email", "e-mail inválido");
  let phone: string | null = null;
  if (b.phone?.trim()) {
    phone = b.phone.replace(/\D/g, "");
    if (phone.length > 11 && phone.startsWith("55")) phone = phone.slice(2);
    if (!/^[1-9][1-9](9\d{8}|\d{8})$/.test(phone)) return teacherBad("phone", "telefone inválido");
  }
  const bio = b.bio?.trim() || null;
  if (bio && bio.length > 300) return teacherBad("bio", "no máximo 300 caracteres");
  const consent = b.directoryConsent === true;
  const declared = b.consentDeclaredByManagement === true;
  if (consent && !declared) return teacherBad("consentDeclaredByManagement", "declare que o professor autorizou");
  const cpf = b.cpf?.trim() ? onlyDigits(b.cpf) : null;
  if (cpf !== null && (cpf.length !== 11 || !isValidCpf(cpf))) return teacherBad("cpf", "CPF inválido");
  const checked = optionalAddress(b);
  if ("field" in checked) return teacherBad(checked.field, checked.message);
  const address = checked.address;
  const options = teacherOptions();
  const seen = new Set<string>();
  // A modalidade desativada na organização que ele já tinha fica como estava.
  const keptModalities = (current?.modalities ?? []).filter((m) => !options.some((o) => o.id === m.id));
  const modalities: MockModality[] = [...keptModalities];
  for (const m of b.modalities ?? []) {
    if (keptModalities.some((x) => x.id === m.modalityId)) continue;
    const option = options.find((o) => o.id === m.modalityId);
    if (!option || seen.has(option.id)) return teacherBad("modalities", option ? "modalidade repetida" : "modalidade inativa ou inexistente");
    seen.add(option.id);
    if (!option.graduationEnabled) {
      if (m.levelId || (m.degree ?? 0) !== 0) return teacherBad("modalities", "a modalidade não tem graduação");
      modalities.push({ id: option.id, name: option.name, levelId: null, level: null, degree: null, levelColor: null, levelSecondaryColor: null });
      continue;
    }
    const level = option.levels.find((l) => l.id === m.levelId);
    if (!level) return teacherBad("modalities", m.levelId ? "nível inválido para a modalidade" : "escolha o nível");
    if (!Number.isInteger(m.degree) || m.degree! < 0 || m.degree! > level.maxDegree) return teacherBad("modalities", `grau de 0 a ${level.maxDegree}`);
    const full = graduationOf(option.id).levels.find((l) => l.id === level.id);
    modalities.push({ id: option.id, name: option.name, levelId: level.id, level: level.name, degree: m.degree!, levelColor: full?.color ?? null, levelSecondaryColor: full?.secondaryColor ?? null });
  }
  const own = academyUnit();
  if (!current && !own) return error(403, "FORBIDDEN", "Sem permissão.");
  const chosen = current ? current.units : [{ id: own!.id, name: own!.name }];
  return { name, directoryConsent: consent, modalities: modalities.sort((a, c) => a.name.localeCompare(c.name)), units: chosen, contact: { bio, email, phone, consentDeclaredByManagement: declared, cpf, ...address } };
};

// Alunos e responsáveis (RF-ALU-01), em memória: o Administrador (ADMIN_UNIT) só alcança os cadastrados na unidade dele (404 fora).
const STUDENT_ADULT = "00000000-0000-0000-0000-000000000701";
const STUDENT_MINOR = "00000000-0000-0000-0000-000000000702";
const initialStudents = (): StudentDetail[] => [
  { id: STUDENT_ADULT, registeredUnitId: ADMIN_UNIT, name: "Aluno Adulto Fictício", birthDate: "1990-03-10", minor: false, postalCode: "01001000", street: "Rua Fictícia", number: "1", complement: null, district: "Centro", city: "Rio de Janeiro", state: "RJ", cpf: "52998224725", email: null, phone: "21900000001", gender: null, referral: null, emergencyName: null, emergencyRelationship: null, emergencyPhone: null, photoUrl: null, emailProblem: false, guardians: [] },
  { id: STUDENT_MINOR, registeredUnitId: ADMIN_UNIT, name: "Aluno Menor Fictício", birthDate: "2014-05-02", minor: true, postalCode: "01001000", street: "Rua Fictícia", number: "2", complement: null, district: "Centro", city: "Rio de Janeiro", state: "RJ", cpf: null, email: null, phone: null, gender: null, referral: null, emergencyName: null, emergencyRelationship: null, emergencyPhone: null, photoUrl: null, emailProblem: false, guardians: [{ guardianId: "00000000-0000-0000-0000-000000000801", name: "Responsável Um Fictício", email: "responsavel1@alfa.test", phone: "21900000011", financial: true, access: "PENDING", emailProblem: false }] },
];
let mockStudents = initialStudents();
// RF-LGP-04 (issue 120): quando cada aluno foi anonimizado; o resto do cadastro é trocado na própria ficha em memória.
let studentAnonymizedAt: Record<string, string> = {};
let guardianResends = 0;
// RN-ACE-26 (issue 730): acesso próprio do aluno adulto com e-mail; Bruno (cenário) tem o convite pendente.
const initialPortalAccess = (): Record<string, "PENDING" | "ACTIVE" | "EXPIRED"> => ({ "00000000-0000-0000-0000-000000000721": "PENDING" });
let studentPortalAccess = initialPortalAccess();
// RN-ACE-29 (issue 1178): convites criados pela ficha, por e-mail; o quinto do dia dá 429.
let portalInvites: Record<string, number> = {};
// RN-MAT-01, 02, 03, 19 (#63): matrícula em memória, com as mesmas recusas do servidor (400, 403 fora do alcance, 404, 409 e 422).
type MockEnrollmentModality = { id: string; unitId: string; modalityId: string; primaryClassId: string; otherClassIds: string[]; planId: string; nextPlanId: string | null; status: "ACTIVE" | "BLOCKED_OVERDUE" | "BLOCKED_MANAGEMENT" | "PAUSED" | "ENDED"; startedAt: string; endedAt: string | null; blockedAt?: string | null; returnsOn?: string; pause?: { startsOn: string; mode: "NO_CHARGE" | "REDUCED"; amountCents: number | null; reason: string | null; reasonText: string | null } };
export type MockEnrollment = { id: string; enrolledAt: string; reopenedAt: string | null; dueDay?: number; alreadyTraining?: boolean; modalities: MockEnrollmentModality[] };
let mockEnrollments: Record<string, MockEnrollment> = {};
// RN-COB-01: o dia de vencimento é do aluno; as matrículas dos cenários, sem o campo, vencem no dia 10.
const dueDayOf = (studentId: string) => mockEnrollments[studentId]?.dueDay ?? 10;
const rule = (field: string, message: string) => error(422, "UNPROCESSABLE", "Regra de negócio recusa o pedido.", [{ field, message }]);
const enrollmentStatus = (studentId: string) => {
  const e = mockEnrollments[studentId];
  if (!e) return "NONE";
  // RN-INA-13: ativa, senão bloqueada, senão pausada.
  return e.modalities.some((m) => m.status === "ACTIVE") ? "ACTIVE" : e.modalities.some((m) => m.status.startsWith("BLOCKED")) ? "INACTIVE" : e.modalities.some((m) => m.status === "PAUSED") ? "PAUSED" : "FORMER";
};
const openRow = (m: { status: string }) => m.status !== "ENDED";
const blockedStudent = (studentId: string) => !!mockEnrollments[studentId]?.modalities.some((m) => m.status.startsWith("BLOCKED"));
// RN-INA-01: o mock usa os dias até o bloqueio da própria cobrança em atraso.
const blocksOn = (m: { id: string; status: string }) =>
  m.status !== "ACTIVE" || !mockFunctions()["overdue-block"] ? null : (mockCharges.filter((c) => c.modalityRowId === m.id && c.status === "OPEN" && c.daysToBlock !== undefined).map((c) => dayShift(c.daysToBlock!)).sort()[0] ?? null);
const enrollmentView = (studentId: string) => {
  const e = mockEnrollments[studentId];
  if (!e) return { id: null, status: "NONE", enrolledAt: null, reopenedAt: null, modalities: [] };
  const named = (id: string, name: string) => ({ id, name });
  const className = (id: string) => named(id, mockClasses.find((c) => c.id === id)?.name ?? "");
  const planName = (id: string) => named(id, mockPlans.find((p) => p.id === id)?.name ?? "");
  return {
    id: e.id, status: enrollmentStatus(studentId), enrolledAt: e.enrolledAt, reopenedAt: e.reopenedAt,
    modalities: e.modalities.map((m) => ({
      id: m.id, unit: named(m.unitId, units.find((u) => u.id === m.unitId)?.name ?? ""), modality: named(m.modalityId, modalityCatalog.find((c) => c.id === m.modalityId)?.name ?? ""),
      primaryClass: className(m.primaryClassId), otherClasses: m.otherClassIds.map(className), plan: planName(m.planId), nextPlan: m.nextPlanId ? planName(m.nextPlanId) : null,
      dueDay: dueDayOf(studentId), status: m.status, startedAt: m.startedAt, endedAt: m.endedAt, canEdit: activeRole() === "COORDINATOR" || m.unitId === ADMIN_UNIT, closureRequestedAt: closureOpenAt(m.id), blocksOn: blocksOn(m), blockedAt: m.blockedAt ?? null, returnsOn: m.returnsOn ?? null, pause: m.pause ?? null,
    })),
  };
};
// RN-INA-06: bloquear vale para a ativa; reativar, para a bloqueada ou pausada, a qualquer hora, com a conta da volta.
const SITUATION_MOVES = {
  BLOCK: { from: (m: MockEnrollmentModality) => m.status === "ACTIVE", to: (_: string, m: MockEnrollmentModality) => Object.assign(m, { status: "BLOCKED_MANAGEMENT", blockedAt: new Date().toISOString() }), action: "student.modality_inactivated" },
  REACTIVATE: { from: (m: MockEnrollmentModality) => m.status.startsWith("BLOCKED") || m.status === "PAUSED", to: (studentId: string, m: MockEnrollmentModality) => mockBringBack(studentId, m), action: "student.modality_reactivated" },
};
async function changeSituation(request: Request, studentId: string, context: keyof typeof SITUATION_MOVES) {
  const body = (await request.json().catch(() => ({}))) as { modalityRowIds?: string[]; reason?: string; reasonText?: string; totalCents?: number };
  const bad = reasonCheck(context, body.reason, body.reasonText);
  if (bad) return studentBad(bad.field, bad.message);
  const ids = body.modalityRowIds ?? [];
  if (!batchIds(ids)) return studentBad("modalityRowIds", "de 1 a 100, sem repetir");
  const rows = [];
  for (const id of ids) {
    const found = modalityRowFor(studentId, id, true);
    if (found instanceof Response) return found;
    rows.push(found.row);
  }
  const move = SITUATION_MOVES[context];
  if (rows.some((m) => !move.from(m))) return error(409, "CONFLICT", "Conflito.");
  if (context === "REACTIVATE") {
    if (!Number.isInteger(body.totalCents)) return studentBad("totalCents", "obrigatório");
    if (rows.reduce((sum, m) => sum + mockReturnLine(studentId, m).amountCents, 0) !== body.totalCents) return error(409, "CONFLICT", "Conflito.");
  }
  rows.forEach((m) => move.to(studentId, m));
  logStudent(studentId, move.action, null);
  return HttpResponse.json(enrollmentView(studentId));
}
// RNF-63: o mesmo para vários marcados, tudo ou nada; quem não tem modalidade na situação conta como sem mudança.
async function changeSituationBatch(request: Request, context: keyof typeof SITUATION_MOVES) {
  const denied = studentAccess();
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { studentIds?: string[]; reason?: string; reasonText?: string; totalCents?: number };
  const bad = reasonCheck(context, body.reason, body.reasonText);
  if (bad) return studentBad(bad.field, bad.message);
  const ids = body.studentIds ?? [];
  if (!batchIds(ids)) return studentBad("studentIds", "de 1 a 100, sem repetir");
  if (ids.some((id) => !mockStudents.some((s) => s.id === id))) return error(404, "NOT_FOUND", "Não encontrado.");
  if (context === "REACTIVATE") {
    if (typeof body.totalCents !== "number") return studentBad("totalCents", "obrigatório");
    if (body.totalCents !== reactivationLines(ids).reduce((sum, l) => sum + l.amountCents, 0)) return error(409, "CONFLICT", "Conflito.", [{ field: "totalCents", message: "a conta mudou; confira o total de novo" }]);
  }
  const move = SITUATION_MOVES[context];
  let changed = 0;
  for (const id of ids) {
    const rows = (mockEnrollments[id]?.modalities ?? []).filter((m) => move.from(m) && (activeRole() === "COORDINATOR" || m.unitId === ADMIN_UNIT));
    rows.forEach((m) => move.to(id, m));
    if (rows.length) {
      changed++;
      logStudent(id, move.action, null);
    }
  }
  return HttpResponse.json({ changed, unchanged: ids.length - changed });
}
const managed = (m: MockEnrollmentModality) => activeRole() === "COORDINATOR" || m.unitId === ADMIN_UNIT;
const reactivationLines = (ids: string[]) =>
  ids.flatMap((id) => (mockEnrollments[id]?.modalities ?? []).filter((m) => SITUATION_MOVES.REACTIVATE.from(m) && managed(m)).map((m) => mockReturnLine(id, m)));
async function reactivationPreview(request: Request) {
  const denied = studentAccess();
  if (denied) return denied;
  const ids = ((await request.json().catch(() => ({}))) as { studentIds?: string[] }).studentIds ?? [];
  if (!batchIds(ids)) return studentBad("studentIds", "de 1 a 100, sem repetir");
  if (ids.some((id) => !mockStudents.some((s) => s.id === id))) return error(404, "NOT_FOUND", "Não encontrado.");
  const lines = reactivationLines(ids);
  return HttpResponse.json({ lines, totalCents: lines.reduce((sum, l) => sum + l.amountCents, 0) });
}
// RN-INA-13: a pausa. As mensalidades em aberto que vencem de hoje até a véspera da volta pedem a decisão de manter ou cancelar.
type PauseBody = { studentIds?: string[]; modalityRowIds?: string[]; returnsOn?: string; mode?: "NO_CHARGE" | "REDUCED"; amountCents?: number; reason?: string; reasonText?: string; charges?: { chargeId: string; action: "KEEP" | "CANCEL" }[] };
const pauseRange = (date: string | undefined) => !!date && date > isoDay(new Date()) && date <= onDay(isoDay(new Date()), Number(isoDay(new Date()).slice(8)), 6);
const windowCharges = (rows: MockEnrollmentModality[], from: string, until: string) =>
  mockCharges
    .filter((c) => c.type === "MONTHLY" && c.status === "OPEN" && c.dueOn >= from && c.dueOn < until && rows.some((m) => m.id === c.modalityRowId))
    .map((c) => {
      const row = rows.find((m) => m.id === c.modalityRowId)!;
      return { chargeId: c.id, modalityRowId: row.id, modality: modalityCatalog.find((x) => x.id === row.modalityId)?.name ?? "", periodStart: c.periodStart ?? c.dueOn, dueOn: c.dueOn, amountCents: c.amountCents };
    });
const pauseRows = (studentId: string, body: PauseBody) =>
  (mockEnrollments[studentId]?.modalities ?? []).filter((m) => m.status === "ACTIVE" && managed(m) && (!body.modalityRowIds || body.modalityRowIds.includes(m.id)));
const pauseBlocker = (rows: MockEnrollmentModality[], body: PauseBody) =>
  rows.length === 0 ? "NOT_ACTIVE" : rows.some((m) => closureOpenAt(m.id)) ? "CLOSURE_REQUEST"
    : body.mode === "REDUCED" && rows.some((m) => (body.amountCents ?? 0) >= (mockPlans.find((p) => p.id === m.planId)?.valueCents ?? 0)) ? "AMOUNT_NOT_LOWER" : null;
async function pauseRequest(request: Request) {
  const denied = functionOff("pause") ?? studentAccess();
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as PauseBody;
  const ids = body.studentIds ?? [];
  if (!batchIds(ids)) return studentBad("studentIds", "de 1 a 100, sem repetir");
  if (ids.some((id) => !mockStudents.some((s) => s.id === id))) return error(404, "NOT_FOUND", "Não encontrado.");
  if (!pauseRange(body.returnsOn)) return studentBad("returnsOn", "de amanhã até 6 meses");
  if (body.mode !== "NO_CHARGE" && body.mode !== "REDUCED") return studentBad("mode", "NO_CHARGE ou REDUCED");
  return { body, ids };
}
async function pausePreview(request: Request) {
  const found = await pauseRequest(request);
  if (found instanceof Response) return found;
  const { body, ids } = found;
  return HttpResponse.json({
    canCancel: !lacks("cancelCharge"),
    students: ids.map((id) => {
      const rows = pauseRows(id, body);
      return {
        studentId: id, name: mockStudents.find((s) => s.id === id)!.name, blocker: pauseBlocker(rows, body),
        modalities: rows.map((m) => ({ modalityRowId: m.id, modality: modalityCatalog.find((c) => c.id === m.modalityId)?.name ?? "", monthlyCents: mockPlans.find((p) => p.id === m.planId)?.valueCents ?? 0 })),
        charges: windowCharges(rows, isoDay(new Date()), body.returnsOn!),
        // as que a pausa cancela não cobrem a volta, como no servidor
        returns: rows.map((m) => mockReturnLine(id, m, body.returnsOn!, windowCharges(rows, isoDay(new Date()), body.returnsOn!).map((c) => c.chargeId))),
      };
    }),
  });
}
async function pauseStudentsMock(request: Request) {
  const found = await pauseRequest(request);
  if (found instanceof Response) return found;
  const { body, ids } = found;
  const bad = reasonCheck("PAUSE", body.reason, body.reasonText);
  if (bad) return studentBad(bad.field, bad.message);
  if (body.mode === "REDUCED" && !((body.amountCents ?? 0) > 0)) return studentBad("amountCents", "informe um valor maior que zero");
  const picked = ids.map((id) => ({ id, rows: pauseRows(id, body) }));
  const n = picked.findIndex((p) => ["CLOSURE_REQUEST", "AMOUNT_NOT_LOWER"].includes(pauseBlocker(p.rows, body) ?? ""));
  if (n >= 0) return rule(`studentIds[${n}]`, "esta pausa não é aceita");
  const due = windowCharges(picked.flatMap((p) => p.rows), isoDay(new Date()), body.returnsOn!);
  const decided = body.charges ?? [];
  if (decided.length !== due.length || due.some((c) => !decided.some((d) => d.chargeId === c.chargeId))) return error(409, "CONFLICT", "Conflito.", [{ field: "charges", message: "as cobranças mudaram; confira a lista de novo" }]);
  if (decided.some((d) => d.action === "CANCEL") && lacks("cancelCharge")) return notReleased();
  decided.filter((d) => d.action === "CANCEL").forEach((d) => cancelMock(mockCharges.find((c) => c.id === d.chargeId)!, { reason: "STUDENT_PAUSED" }));
  let changed = 0;
  for (const { id, rows } of picked) {
    if (rows.length === 0) continue;
    changed++;
    rows.forEach((m) => Object.assign(m, { status: "PAUSED", returnsOn: body.returnsOn, pause: { startsOn: isoDay(new Date()), mode: body.mode, amountCents: body.amountCents ?? null, reason: body.reason ?? null, reasonText: body.reasonText ?? null } }));
    logStudent(id, "student.modality_paused", null);
  }
  return HttpResponse.json({ changed, unchanged: ids.length - changed });
}
const pausedRow = (studentId: string, rowId: string) => {
  const denied = functionOff("pause") ?? studentAccess();
  if (denied) return denied;
  const found = modalityRowFor(studentId, rowId, true);
  if (found instanceof Response) return found;
  return found.row.status === "PAUSED" ? found.row : error(409, "CONFLICT", "Conflito.");
};
/** As que passam a vencer na pausa com a data nova: as de antes da volta atual já foram decididas. */
const entering = (row: MockEnrollmentModality, returnsOn: string) => windowCharges([row], row.returnsOn ?? isoDay(new Date()), returnsOn);
function pauseChangePreview(request: Request, studentId: string, rowId: string) {
  const row = pausedRow(studentId, rowId);
  if (row instanceof Response) return row;
  const returnsOn = new URL(request.url).searchParams.get("returnsOn") ?? "";
  if (!pauseRange(returnsOn)) return studentBad("returnsOn", "de amanhã até 6 meses");
  const charges = entering(row, returnsOn);
  return HttpResponse.json({ charges, canCancel: !lacks("cancelCharge"), back: mockReturnLine(studentId, row, returnsOn, charges.map((c) => c.chargeId)) });
}
async function changePause(request: Request, studentId: string, rowId: string) {
  const row = pausedRow(studentId, rowId);
  if (row instanceof Response) return row;
  const body = (await request.json().catch(() => ({}))) as PauseBody;
  if (!pauseRange(body.returnsOn)) return studentBad("returnsOn", "de amanhã até 6 meses");
  if (body.returnsOn === row.returnsOn) return rule("returnsOn", "a volta já é nesse dia");
  const due = entering(row, body.returnsOn!);
  const decided = body.charges ?? [];
  if (decided.length !== due.length) return error(409, "CONFLICT", "Conflito.", [{ field: "charges", message: "as cobranças mudaram; confira a lista de novo" }]);
  decided.filter((d) => d.action === "CANCEL").forEach((d) => cancelMock(mockCharges.find((c) => c.id === d.chargeId)!, { reason: "STUDENT_PAUSED" }));
  row.returnsOn = body.returnsOn;
  logStudent(studentId, "student.modality_pause_changed", null);
  return HttpResponse.json(enrollmentView(studentId));
}
// RN-INA-06: as vencidas em aberto dos marcados, de qualquer tipo, nas unidades de quem chama.
const accumulatedOf = (ids: string[]) =>
  mockCharges.filter((c) => ids.includes(c.studentId) && c.status === "OPEN" && chargeSituation(c, isoDay(new Date())) === "OVERDUE" && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT));
async function accumulatedRequest(request: Request) {
  const denied = studentAccess();
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { studentIds?: string[]; totalCents?: number; reason?: string; reasonText?: string };
  const ids = body.studentIds ?? [];
  if (!batchIds(ids)) return studentBad("studentIds", "de 1 a 100, sem repetir");
  if (ids.some((id) => !mockStudents.some((s) => s.id === id))) return error(404, "NOT_FOUND", "Não encontrado.");
  return { body, charges: accumulatedOf(ids) };
}
type ModalityBody = { unitId?: string; modalityId?: string; primaryClassId?: string; otherClassIds?: string[] | null; planId?: string; reason?: string | null; reasonText?: string | null; ageConfirmations?: AgeConfirmation[] };
// RF-MAT-01 (#67): nova matrícula em etapas. Prévia sem gravar, conclusão que só grava depois de validar tudo, e o comprovante da graduação de origem.
type ConclusionBody = {
  portalRequestId?: string | null;
  modalities?: (ModalityBody & { benefit?: { type?: string; value?: number; reason?: string; reasonText?: string; validUntil?: string | null } | null; origin?: { levelId?: string; degree?: number; achievedOn?: string | null; proofKey?: string | null } | null })[];
  units?: { unitId?: string; feeExempt?: boolean | null; feeExemptReason?: string | null; feeExemptReasonText?: string | null; secondDueOn?: string | null }[];
  // RN-MAT-26 (#1270): "Já treina aqui" e a confirmação do que vai nascer.
  alreadyTraining?: boolean | null;
  nextDueOn?: string | null;
  confirmedCharges?: { count?: number; totalCents?: number } | null;
};
type MockForecastItem = { type: "MONTHLY" | "ENROLLMENT_FEE"; unitId: string; modalityId: string | null; dueOn: string; bornOn: string | null; proratedDays: number; amountCents: number };
const forecastOf = (items: MockForecastItem[]) => {
  const charges = items.filter((i) => i.amountCents > 0);
  return { count: charges.length, totalCents: charges.reduce((n, i) => n + i.amountCents, 0), charges };
};
const notConfirmed = () => error(409, "CHARGES_NOT_CONFIRMED", "As cobranças que vão nascer mudaram ou não foram confirmadas. Confira de novo. Nada foi salvo.", [{ field: "confirmedCharges", message: "confira de novo" }]);
const confirmedAs = (seen: ConclusionBody["confirmedCharges"], f: { count: number; totalCents: number }) => seen?.count === f.count && seen?.totalCents === f.totalCents;
const mockProofs = new Map<string, string>();
const mockStartedUnits: { studentId: string; unitId: string; feeCents: number; feeExemptReason: string | null; secondDueOn: string }[] = [];
// RN-COB-12, RN-MAT-05 (#71): cobranças, pagamentos e recibos em memória (o simulado paga só no balcão, uma cobrança por vez).
// RF-COB-02 (#73): cancelar e renegociar acrescentam as situações CANCELED e RENEGOTIATED, a parcela (INSTALLMENT) e os campos do painel.
export type MockCharge = { id: string; type: "MONTHLY" | "ENROLLMENT_FEE" | "INSTALLMENT" | "ONE_OFF"; studentId: string; unitId: string; modalityRowId: string | null; referenceMonth: string | null; dueOn: string; toleranceDays: number; amountCents: number; status: "OPEN" | "IN_REVIEW" | "PAID" | "CANCELED" | "RENEGOTIATED" | "REFUNDED"; description: string; reason?: string; reasonText?: string; canceledAt?: string; periodStart?: string; periodEnd?: string; proratedDays?: number; originId?: string; renegotiationId?: string; daysToBlock?: number; blocked?: boolean; modalityName?: string; createdBy?: { id: string; name: string } | null; renegotiatedBy?: { id: string; name: string }; renegotiatedAt?: string };
let mockCharges: MockCharge[] = [];
// RF-PAG-08 (issue 104): um MockReceipt por pagamento; `code`, `suffix` e `note` são do recibo vigente e `canceled` guarda os recibos que os estornos parciais cancelaram.
export type MockRefund = { key: string; kind: "TOTAL" | "PARTIAL"; amountCents: number; reason: string | null; reasonText: string | null; refundedAt: string; by: { id: string; name: string } | null; /** Feito no provedor, sem pessoa nem motivo (RN-PAG-14). */ origin?: "PROVIDER" };
export type MockReceipt = { code: string; unitId: string; number: number; chargeId: string; amountCents: number; paidAt: string; studentName: string; method?: string; observation?: string | null; by?: { id: string; name: string }; suffix?: string; note?: string; refunds?: MockRefund[]; canceled?: { code: string; suffix: string; amountCents: number; note?: string; canceledAt: string }[] };
let mockReceipts: MockReceipt[] = [];
// Issue 1279: pedidos em lote já atendidos; o mesmo requestId com os mesmos dados repete a resposta (200), com outros é 409.
const mockBatches = new Map<string, { hash: string; body: Record<string, unknown> }>();
const batchRepeat = (requestId: string, hash: string) => {
  const done = mockBatches.get(requestId);
  if (!done) return null;
  return done.hash === hash ? HttpResponse.json(done.body) : conflict();
};
const refundedOf = (r: MockReceipt) => (r.refunds ?? []).reduce((t, f) => t + f.amountCents, 0);
const totalRefund = (r: MockReceipt) => r.refunds?.find((f) => f.kind === "TOTAL");
// Recibo pelo código: o vigente ou um que o estorno cancelou (continua abrindo, com "cancelado").
const receiptByCode = (code: string) => {
  const r = mockReceipts.find((x) => x.code === code || x.canceled?.some((o) => o.code === code));
  if (!r) return null;
  const old = r.canceled?.find((o) => o.code === code);
  if (old) return { r, suffix: old.suffix, amountCents: old.amountCents, note: old.note ?? null, canceledAt: old.canceledAt as string | null };
  return { r, suffix: r.suffix ?? "", amountCents: r.amountCents - refundedOf(r) + (totalRefund(r)?.amountCents ?? 0), note: r.note ?? null, canceledAt: totalRefund(r)?.refundedAt ?? null };
};
// RF-COB-06 (#79): histórico de lembretes por cobrança, em memória; o simulado envia só o manual; o aviso de cobrança nova vem do cenário.
export type MockReminder = { chargeId: string; kind: "MANUAL" | "CHARGE_CREATED"; channel: "EMAIL" | "PORTAL"; status: "SENT" | "SKIPPED"; reason: "NO_ADDRESS" | "EMAIL_PROBLEM" | null; createdAt: string; sentBy: { id: string; name: string | null } | null };
let mockReminders: MockReminder[] = [];
const remindersOf = (id: string) => mockReminders.filter((r) => r.chargeId === id).map((r) => ({ kind: r.kind, channel: r.channel, status: r.status, reason: r.reason, createdAt: r.createdAt, sentBy: r.sentBy })).reverse();
// Pagador: responsável financeiro do menor, senão o próprio aluno.
const payerOf = (studentId: string) => {
  const s = mockStudents.find((x) => x.id === studentId)!;
  const g = s.minor ? s.guardians.find((x) => x.financial) : undefined;
  return g ? { name: g.name, email: g.email as string | null, phone: g.phone as string | null, problem: g.emailProblem } : { name: s.name, email: s.email, phone: s.phone, problem: s.emailProblem };
};
const chargeRowView = (c: MockCharge, today: string) => {
  const student = mockStudents.find((s) => s.id === c.studentId)!;
  const row = mockEnrollments[c.studentId]?.modalities.find((m) => m.id === c.modalityRowId);
  const receipt = mockReceipts.find((r) => r.chargeId === c.id);
  return {
    id: c.id, student: { id: student.id, name: student.name, photoUrl: student.photoUrl }, unit: { id: c.unitId, name: units.find((u) => u.id === c.unitId)?.name ?? "" }, type: c.type,
    modality: row ? { id: row.modalityId, name: modalityCatalog.find((m) => m.id === row.modalityId)?.name ?? "" } : null,
    referenceMonth: c.referenceMonth, description: c.description, amountCents: c.amountCents, dueOn: c.dueOn, status: chargeSituation(c, today),
    payment: receipt ? { method: receipt.method ?? "CASH", paidAt: receipt.paidAt, amountCents: receipt.amountCents } : null,
    daysLate: chargeSituation(c, today) === "OVERDUE" ? Math.round((Date.parse(today) - Date.parse(c.dueOn)) / 86_400_000) : null,
    createdBy: c.createdBy ?? null,
  };
};
const conflict = () => error(409, "CONFLICT", "A cobrança mudou. Atualize e confira a situação.");
// Cobrança ao alcance de quem chama: 401/403 pelo perfil, 404 fora da unidade do Administrador.
const chargeFor = (id: string) => {
  const denied = studentAccess();
  if (denied) return denied;
  return mockCharges.find((c) => c.id === id && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT)) ?? error(404, "NOT_FOUND", "Não encontrado.");
};
// RN-COB-02: o período que a mensalidade cobre; proratedCents só quando a cobrança é só de dias.
const periodOf = (c?: MockCharge) => ({ periodStart: c?.periodStart ?? null, periodEnd: c?.periodEnd ?? null, proratedDays: c?.proratedDays ?? 0, proratedCents: c?.proratedDays ? c.amountCents : 0 });
const chargeDetail = (c: MockCharge) => {
  const refOf = (x: MockCharge) => ({ id: x.id, type: x.type, referenceMonth: x.referenceMonth, dueOn: x.dueOn, amountCents: x.amountCents, status: x.status });
  const student = mockStudents.find((st) => st.id === c.studentId)!;
  const row = mockEnrollments[c.studentId]?.modalities.find((m) => m.id === c.modalityRowId);
  const plan = mockPlans.find((p) => p.id === row?.planId);
  const receipt = mockReceipts.find((r) => r.chargeId === c.id);
  const origin = c.originId ? mockCharges.find((x) => x.id === c.originId) : undefined;
  const open = c.status === "OPEN";
  return {
    charge: chargeRowView(c, isoDay(new Date())), createdOn: addDays(c.dueOn, -30), toleranceDays: c.toleranceDays,
    composition: { plan: plan ? { id: plan.id, name: plan.name } : null, planCents: plan?.valueCents ?? c.amountCents, benefitType: null, benefitCents: 0, amountCents: c.amountCents, ...periodOf(c) },
    payer: { id: student.id, name: student.name, kind: "STUDENT", email: student.email ?? null },
    origin: origin ? refOf(origin) : null,
    replacedBy: c.status === "RENEGOTIATED" ? mockCharges.filter((x) => x.renegotiationId === c.renegotiationId && x.originId).map(refOf) : [],
    reason: c.reason ?? null, reasonText: c.reasonText ?? null, canceledAt: c.canceledAt ?? null, canceledBy: c.canceledAt ? { id: session.account.id, name: session.account.name } : null,
    renegotiatedBy: c.renegotiatedBy ?? null, renegotiatedAt: c.renegotiatedAt ?? null,
    payments: receipt
      ? [{
          id: receipt.canceled?.[0]?.code ?? receipt.code, amountCents: receipt.amountCents, method: receipt.method ?? "CASH", origin: "MANAGEMENT", paidAt: receipt.paidAt, registeredBy: { id: session.account.id, name: session.account.name },
          observation: receipt.observation ?? null, status: c.status === "REFUNDED" ? "REFUNDED" : "CONFIRMED", receipt: { number: receipt.number, code: receipt.code, suffix: receipt.suffix ?? "", canceled: !!totalRefund(receipt) }, refundedCents: refundedOf(receipt),
        }]
      : [],
    refunds: (receipt?.refunds ?? []).map((f) => ({ amountCents: f.amountCents, kind: f.kind, origin: f.origin ?? "MANAGEMENT", reason: f.reason, reasonText: f.reasonText, refundedAt: f.refundedAt, refundedBy: f.by })),
    reminders: remindersOf(c.id), actions: { cancel: open && !lacks("cancelCharge"), renegotiate: open, registerPayment: open, refund: c.status === "PAID" && !lacks("refund") },
  };
};
const cancelMock = (c: MockCharge, body: { reason?: unknown; reasonText?: unknown }) => {
  c.status = "CANCELED";
  const why = reasonStored(body.reason, body.reasonText);
  c.reason = why.reason ?? undefined;
  c.reasonText = why.reasonText ?? undefined;
  c.canceledAt = new Date().toISOString();
};
const chargeView = (c: MockCharge) => ({ id: c.id, type: c.type, unitId: c.unitId, referenceMonth: c.referenceMonth, dueOn: c.dueOn, toleranceDays: c.toleranceDays, amountCents: c.amountCents });
const initials = (name: string) => name.split(" ").filter(Boolean).map((p) => `${p[0].toUpperCase()}.`).filter((_, i, a) => i === 0 || i === a.length - 1).join(" ");
const firstOfMonth = (iso: string) => `${iso.slice(0, 7)}-01`;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => isoDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000));
// RF-COB-01 (R2, D1, D2): situação calculada na leitura; o simulado só grava aberta e paga, então as demais situações não aparecem aqui.
const chargeSituation = (c: MockCharge, today: string) => {
  const limit = addDays(c.dueOn, c.toleranceDays);
  if (c.status === "CANCELED" || c.status === "RENEGOTIATED" || c.status === "IN_REVIEW" || c.status === "REFUNDED") return c.status;
  if (c.status === "PAID") {
    const paidAt = mockReceipts.find((r) => r.chargeId === c.id)?.paidAt ?? `${today}T00:00:00Z`;
    return paidAt.slice(0, 10) > limit ? "PAID_LATE" : "PAID";
  }
  return today > limit ? "OVERDUE" : c.dueOn === today ? "DUE_TODAY" : "PENDING";
};
const studentOverdue = (studentId: string) => mockCharges.some((c) => c.studentId === studentId && c.status === "OPEN" && chargeSituation(c, isoDay(new Date())) === "OVERDUE");
// RF-COB-03, RN-COB-02 (#1269): o simulado não guarda ponteiro nem roda a tarefa diária. A próxima mensalidade de uma modalidade é a primeira data com o
// dia do aluno a partir de hoje e depois do mês da última cobrança dela.
const onDay = (iso: string, day: number, months = 0) => isoDay(new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1 + months, day, 12)));
const firstOnOrAfter = (iso: string, day: number) => (onDay(iso, day) < iso ? onDay(iso, day, 1) : onDay(iso, day));
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
// RN-COB-02: cada dia avulso vale 1/30 do mês, arredondado para baixo uma vez, sem passar de um mês.
const proRata = (netCents: number, days: number) => Math.min(netCents, Math.floor((netCents * days) / 30));
// Fim do que a mensalidade cobre; as dos cenários, sem o campo, cobrem até o vencimento do mês seguinte.
const periodEndOf = (c: MockCharge, day: number) => c.periodEnd ?? onDay(c.dueOn, day, 1);
const nextDueOf = (studentId: string, row: MockEnrollmentModality) => {
  const today = isoDay(new Date());
  const day = dueDayOf(studentId);
  const end = mockCharges.filter((c) => c.modalityRowId === row.id && c.type === "MONTHLY").map((c) => periodEndOf(c, day)).sort().pop() ?? "";
  return firstOnOrAfter(end > today ? end : today, day);
};
// O período já pago à frente numa modalidade que o aluno já teve (cobrança nem cancelada nem devolvida).
const coveredUntil = (studentId: string, modalityId: string, gone: string[] = []) => {
  const rows = mockEnrollments[studentId]?.modalities.filter((m) => m.modalityId === modalityId).map((m) => m.id) ?? [];
  const paid = mockCharges.filter((c) => c.type === "MONTHLY" && rows.includes(c.modalityRowId ?? "") && c.status !== "CANCELED" && c.status !== "REFUNDED" && !gone.includes(c.id));
  return paid.map((c) => periodEndOf(c, dueDayOf(studentId))).sort().pop() ?? "";
};
const rowMonthly = (row: MockEnrollmentModality) => {
  const plan = mockPlans.find((p) => p.id === row.planId);
  const b = benefitRows.find((x) => x.rowId === row.id && x.status === "ACTIVE");
  const discount = plan && b ? benefitDiscount(b.type, b.value, plan.valueCents) : 0;
  return { plan, discount, amount: plan ? Math.max(0, plan.valueCents - discount) : 0 };
};
// RN-INA-05, RN-PLA-10 (#1276): a volta cobra os dias de hoje até o próximo vencimento; o que já está cobrado adiante não é cobrado de novo.
const mockReturnLine = (studentId: string, row: MockEnrollmentModality, today = isoDay(new Date()), gone: string[] = []) => {
  const day = dueDayOf(studentId);
  const who = { modalityRowId: row.id, studentName: mockStudents.find((s) => s.id === studentId)?.name ?? "", modality: modalityCatalog.find((c) => c.id === row.modalityId)?.name ?? "" };
  const covered = coveredUntil(studentId, row.modalityId, gone);
  if (covered > today) return { ...who, outcome: "COVERED", fullMonth: false, days: 0, until: covered, amountCents: 0, dueOn: null, nextDueOn: firstOnOrAfter(covered, day) };
  const until = firstOnOrAfter(addDays(today, 1), day);
  const fullMonth = firstOnOrAfter(today, day) === today;
  const days = fullMonth ? 0 : daysBetween(today, until);
  const amountCents = fullMonth ? rowMonthly(row).amount : proRata(rowMonthly(row).amount, days);
  if (amountCents === 0) return { ...who, outcome: "FREE", fullMonth: false, days: 0, until, amountCents: 0, dueOn: null, nextDueOn: until };
  return { ...who, outcome: "CHARGED", fullMonth, days, until, amountCents, dueOn: today, nextDueOn: until };
};
const mockBringBack = (studentId: string, row: MockEnrollmentModality) => {
  const back = mockReturnLine(studentId, row);
  Object.assign(row, { status: "ACTIVE", blockedAt: null, returnsOn: undefined, pause: undefined });
  if (back.dueOn) mockCharges.push({ id: crypto.randomUUID(), type: "MONTHLY", studentId, unitId: row.unitId, modalityRowId: row.id, referenceMonth: `${back.dueOn.slice(0, 7)}-01`, dueOn: back.dueOn, toleranceDays: 5, amountCents: back.amountCents, status: "OPEN", description: "", periodStart: back.dueOn, periodEnd: back.until, proratedDays: back.days, modalityName: back.modality });
};
// 404 fora do alcance, 422 modalidade encerrada ou de valor zero; devolve a linha e o vencimento da próxima mensalidade.
const nextChargeFor = (studentId: string, rowId: string) => {
  const found = studentFor(studentId);
  if (found instanceof Response) return found;
  const row = mockEnrollments[found.id]?.modalities.find((m) => m.id === rowId);
  if (!row || (activeRole() !== "COORDINATOR" && row.unitId !== ADMIN_UNIT)) return error(404, "NOT_FOUND", "Não encontrado.");
  if (row.status !== "ACTIVE" || rowMonthly(row).amount === 0) return rule("modalityRowId", "modalidade encerrada ou de valor zero");
  return { row, dueOn: nextDueOf(found.id, row) };
};
// RN-COB-01 (#1269): cada modalidade ativa passa a vencer no primeiro dia novo depois de hoje e leva os dias da diferença.
function dueDayPreview(studentId: string, day: number) {
  if (studentAnonymizedAt[studentId]) return error(409, "STUDENT_ANONYMIZED", "Este aluno foi anonimizado.");
  const e = mockEnrollments[studentId];
  if (!e) return rule("dueDay", "o aluno não tem matrícula");
  if (!e.modalities.some(openRow)) return rule("dueDay", "o aluno não tem modalidade em aberto");
  if (!Number.isInteger(day) || day < 1 || day > 28) return rule("dueDay", "use um dia de 1 a 28");
  const currentDueDay = dueDayOf(studentId);
  if (day === currentDueDay) return rule("dueDay", "o aluno já vence neste dia");
  const tomorrow = addDays(isoDay(new Date()), 1);
  const lines = e.modalities.filter((m) => m.status === "ACTIVE").map((row) => {
    const currentDueOn = nextDueOf(studentId, row);
    const start = currentDueOn > tomorrow ? currentDueOn : tomorrow;
    const newDueOn = firstOnOrAfter(start, day);
    const proratedDays = daysBetween(currentDueOn, newDueOn);
    const monthly = rowMonthly(row);
    const proratedCents = proRata(monthly.amount, proratedDays);
    return { modalityRowId: row.id, modality: modalityCatalog.find((c) => c.id === row.modalityId)?.name ?? "", plan: monthly.plan?.name ?? "", currentDueOn, newDueOn, proratedDays, proratedCents, amountCents: monthly.amount + proratedCents };
  });
  return { currentDueDay, dueDay: day, lines, totalCents: lines.reduce((n, l) => n + l.amountCents, 0) };
}
// RN-ALU-06 (#1179): na matrícula o alcance é o da unidade do pedido, não o do aluno; aqui só precisa ser da organização.
const enrollingStudent = (id: string) => studentAccess() ?? mockStudents.find((s) => s.id === id) ?? error(404, "NOT_FOUND", "Não encontrado.");
const unitDenied = (unitId: string | undefined) => (activeRole() !== "COORDINATOR" && unitId !== ADMIN_UNIT ? error(403, "FORBIDDEN", "Sem permissão.") : null);
// RN-MAT-26: próximo vencimento de quem já treina, de hoje a 31 dias à frente.
function nextDueProblem(marked: boolean, informed: string) {
  if (!marked) return informed ? 'só vale com a marca "Já treina aqui"' : null;
  const today = isoDay(new Date());
  if (!informed) return "informe o próximo vencimento";
  if (informed < today) return "use uma data de hoje em diante; se já venceu e não foi pago, informe o vencimento do mês seguinte e lance o atrasado em Nova cobrança";
  return informed > addDays(today, 31) ? `use uma data até ${addDays(today, 31).split("-").reverse().join("/")}` : null;
}
function mockPreview(found: StudentDetail, body: ConclusionBody) {
  const asked = body.modalities;
  if (!Array.isArray(asked) || asked.length === 0) return studentBad("modalities", "obrigatório");
  for (const m of asked) for (const k of ["unitId", "modalityId", "primaryClassId", "planId"] as const) if (!m?.[k]) return studentBad(k, "obrigatório");
  for (const m of asked) {
    if (!units.some((u) => u.id === m.unitId)) return error(404, "NOT_FOUND", "Não encontrado.");
    const denied = unitDenied(m.unitId);
    if (denied) return denied;
  }
  const current = mockEnrollments[found.id];
  const activeRows = current?.modalities.filter((m) => m.status === "ACTIVE") ?? [];
  const returning = Boolean(current) && activeRows.length === 0;
  const modalities: { unitId: string; modalityId: string; planId: string; planName: string; planCents: number; discountCents: number; monthlyCents: number; firstCents: number; proratedDays: number; nextDueOn: string }[] = [];
  const firstByUnit = new Map<string, number>();
  const froms: string[] = []; // desde quando a próxima mensalidade de cada modalidade cobra
  const today = isoDay(new Date());
  const marked = body.alreadyTraining === true;
  const informed = body.nextDueOn ?? "";
  const problem = nextDueProblem(marked, informed);
  if (problem) return rule("nextDueOn", problem);
  const forecast: MockForecastItem[] = [];
  // RN-COB-01: quem começa (ou volta) passa a vencer no dia de hoje, ou no dia informado; a modalidade a mais segue o dia que o aluno já tem.
  const fresh = activeRows.length === 0;
  const day = fresh ? Math.min(28, Number((marked ? informed : today).slice(8))) : dueDayOf(found.id);
  for (const m of asked) {
    const plan = mockPlans.find((p) => p.id === m.planId);
    if (!plan) return error(404, "NOT_FOUND", "Não encontrado.");
    if (plan.unitId !== m.unitId || modalityCatalog[plan.modalityIndex].id !== m.modalityId || plan.status !== "ACTIVE") return rule("planId", "plano inativo ou de outra modalidade");
    let monthly = plan.valueCents;
    if (m.benefit) {
      const { type, value } = m.benefit;
      if (type !== "PERCENT" && type !== "AMOUNT") return studentBad("type", "PERCENT ou AMOUNT");
      if (!Number.isInteger(value) || value! < 1 || (type === "PERCENT" && value! > 100)) return studentBad("value", "valor inválido");
      if (type === "AMOUNT" && value! > plan.valueCents) return studentBad("value", "até o valor do plano");
      monthly = Math.max(0, plan.valueCents - benefitDiscount(type, value!, plan.valueCents));
    }
    // RN-COB-02 e RN-MAT-22: o mês inteiro na matrícula (ou no próprio dia), só os dias até o vencimento na modalidade a mais, nada no que já está pago.
    const paidUntil = coveredUntil(found.id, m.modalityId!);
    const deferred = !marked && paidUntil > today;
    const fullMonth = !marked && !deferred && (fresh || firstOnOrAfter(today, day) === today);
    // RN-MAT-26: nada é cobrado agora; a próxima cobre desde a data informada, ou desde o que já está cobrado.
    const start = paidUntil > informed ? paidUntil : informed;
    const later = fresh && start === informed ? informed : firstOnOrAfter(start, day);
    const nextDueOn = marked ? later : deferred ? firstOnOrAfter(paidUntil, day) : fullMonth ? onDay(today, day, 1) : firstOnOrAfter(today, day);
    const proratedDays = marked || deferred || fullMonth ? 0 : daysBetween(today, nextDueOn);
    const firstCents = marked || deferred ? 0 : fullMonth ? monthly : proRata(monthly, proratedDays);
    froms.push(marked ? start : deferred ? paidUntil : nextDueOn);
    if (marked) {
      const days = daysBetween(start, later);
      const born = addDays(later, -10) > today ? addDays(later, -10) : addDays(today, 1);
      forecast.push({ type: "MONTHLY", unitId: m.unitId!, modalityId: m.modalityId!, dueOn: later, bornOn: born, proratedDays: days, amountCents: monthly + proRata(monthly, days) });
    } else if (firstCents > 0) {
      forecast.push({ type: "MONTHLY", unitId: m.unitId!, modalityId: m.modalityId!, dueOn: today, bornOn: null, proratedDays, amountCents: firstCents });
    }
    modalities.push({ unitId: m.unitId!, modalityId: m.modalityId!, planId: plan.id, planName: plan.name, planCents: plan.valueCents, discountCents: plan.valueCents - monthly, monthlyCents: monthly, firstCents, proratedDays, nextDueOn });
    firstByUnit.set(m.unitId!, (firstByUnit.get(m.unitId!) ?? 0) + firstCents);
  }
  const summaries = [];
  for (const unitId of firstByUnit.keys()) {
    const settings = unitDetail(unitId).settings;
    // R21: a taxa já está tratada quando há cobrança de taxa do aluno na unidade ou isenção registrada; ex-aluno em retorno paga de novo.
    const handled = Boolean(current?.alreadyTraining) || mockCharges.some((c) => c.type === "ENROLLMENT_FEE" && c.studentId === found.id && c.unitId === unitId) || mockStartedUnits.some((x) => x.studentId === found.id && x.unitId === unitId && x.feeExemptReason !== null);
    const standard = !marked && settings.enrollmentFeeEnabled && (returning || !handled) ? settings.enrollmentFeeCents : 0;
    const ask = body.units?.find((u) => u.unitId === unitId);
    let fee = standard;
    let reason: { reason: string | null; reasonText: string | null } | null = null;
    if (ask?.feeExempt) {
      if (marked) return rule("feeExemptReason", "quem já treina aqui não paga taxa de matrícula");
      const bad = reasonCheck("FEE_EXEMPT", ask.feeExemptReason, ask.feeExemptReasonText, { codeField: "feeExemptReason", textField: "feeExemptReasonText" });
      if (bad) return rule(bad.field, bad.message);
      if (!settings.enrollmentFeeEnabled) return rule("feeExemptReason", "a academia não cobra taxa de matrícula");
      if (standard > 0) {
        fee = 0;
        reason = reasonStored(ask.feeExemptReason, ask.feeExemptReasonText);
      }
    }
    const second = modalities.filter((x) => x.unitId === unitId).map((x) => x.nextDueOn).sort()[0]!;
    // RN-COB-03: a mensalidade nasce 10 dias antes; o benefício vencido até lá já não vale.
    const bornOn = addDays(second, -10) > today ? addDays(second, -10) : today;
    const secondCents = asked.reduce((n, m, k) => {
      const row = modalities[k]!;
      if (row.unitId !== unitId || row.nextDueOn !== second) return n;
      const net = m.benefit?.validUntil && m.benefit.validUntil < bornOn ? row.planCents : row.monthlyCents;
      return n + net + proRata(net, daysBetween(froms[k]!, second));
    }, 0);
    if (fee > 0) forecast.push({ type: "ENROLLMENT_FEE", unitId, modalityId: null, dueOn: today, bornOn: null, proratedDays: 0, amountCents: fee });
    summaries.push({
      unitId, unitName: units.find((u) => u.id === unitId)?.name ?? "", dueDay: day, firstDueOn: today, toleranceDays: 5, feeCents: fee, feeExempt: reason !== null, feeExemptReason: reason?.reason ?? null, feeExemptReasonText: reason?.reasonText ?? null,
      firstChargeCents: (firstByUnit.get(unitId) ?? 0) + fee, secondDueOn: second, secondChargeCents: secondCents,
    });
  }
  const asking = new Set(asked.map((m) => m.unitId));
  const debt = mockCharges.filter((c) => c.status === "OPEN" && c.studentId === found.id && asking.has(c.unitId));
  // RN-MAT-23: a prévia não recusa; devolve as turmas fora da faixa etária para a tela pedir a confirmação.
  const ageWarnings = mockAgeWarnings(found.birthDate, asked.flatMap((m) => [m.primaryClassId, ...(m.otherClassIds ?? [])]));
  return { modalities, units: summaries, openDebt: { count: debt.length, totalCents: debt.reduce((n, c) => n + c.amountCents, 0) }, ageWarnings, forecast: forecastOf(forecast) };
}
// RN-GRA-09: graduação de origem só em modalidade com graduação ligada; com a exigência ligada, o comprovante é obrigatório.
function checkOrigin(studentId: string, m: NonNullable<ConclusionBody["modalities"]>[number]) {
  const o = m.origin;
  if (!o) return null;
  const graduation = graduationOf(m.modalityId!);
  if (!graduation.enabled) return rule("origin", "a modalidade não tem graduação ligada");
  const level = graduation.levels.find((l) => l.id === o.levelId);
  if (!level) return error(404, "NOT_FOUND", "Não encontrado.");
  if (!Number.isInteger(o.degree) || o.degree! < 0 || o.degree! > level.maxDegree) return rule("origin.degree", `de 0 a ${level.maxDegree}`);
  if (o.achievedOn && o.achievedOn > isoDay(new Date())) return rule("origin.achievedOn", "não pode ser no futuro");
  if (!o.proofKey && graduation.requireOriginProof) return rule("origin.proofKey", "a modalidade exige o comprovante da graduação de origem");
  if (o.proofKey && mockProofs.get(o.proofKey) !== studentId) return rule("origin.proofKey", "comprovante inválido");
  return null;
}
// RN-MAT-01, 02, 03, 04, 19: valida e grava as modalidades do pedido (tudo ou nada); devolve a resposta de recusa ou as linhas criadas.
function addMockModalities(found: StudentDetail, asked: ModalityBody[], paidUntil?: string, confirmed = true): Response | MockEnrollmentModality[] {
  for (const m of asked) for (const k of ["unitId", "modalityId", "primaryClassId", "planId"] as const) if (!m?.[k]) return studentBad(k, "obrigatório");
  for (const m of asked) {
    if (!units.some((u) => u.id === m.unitId)) return error(404, "NOT_FOUND", "Não encontrado.");
    const denied = unitDenied(m.unitId);
    if (denied) return denied;
  }
  const current = mockEnrollments[found.id];
  const active = current?.modalities.filter((m) => m.status === "ACTIVE") ?? [];
  const kinds = new Set(active.map((m) => m.modalityId));
  for (const m of asked) {
    if (kinds.has(m.modalityId!)) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.", [{ field: "modalityId", message: "o aluno já tem esta modalidade ativa" }]);
    kinds.add(m.modalityId!);
  }
  if (active.length + asked.length > 10) return rule("modalities", "no máximo 10 modalidades ativas");
  const rows: MockEnrollmentModality[] = [];
  const unconfirmed: { field: string; message: string }[] = [];
  for (const m of asked) {
    const unit = units.find((u) => u.id === m.unitId);
    const klass = mockClasses.find((c) => c.id === m.primaryClassId);
    const plan = mockPlans.find((p) => p.id === m.planId);
    if (!unit || !klass || !plan) return error(404, "NOT_FOUND", "Não encontrado.");
    if (klass.unitId !== m.unitId || klass.modalityId !== m.modalityId || klass.status !== "ACTIVE") return rule("primaryClassId", "turma inativa ou de outra modalidade");
    for (const other of m.otherClassIds ?? []) {
      const c = mockClasses.find((x) => x.id === other);
      if (!c) return error(404, "NOT_FOUND", "Não encontrado.");
      if (other === m.primaryClassId || c.unitId !== m.unitId || c.modalityId !== m.modalityId || c.status !== "ACTIVE") return rule("otherClassIds", "turma inativa, de outra modalidade, ou igual à principal");
    }
    unconfirmed.push(...unconfirmedAge(found.birthDate, m.primaryClassId, m.otherClassIds ?? [], m.ageConfirmations));
    if (plan.unitId !== m.unitId || modalityCatalog[plan.modalityIndex].id !== m.modalityId || plan.status !== "ACTIVE") return rule("planId", "plano inativo ou de outra modalidade");
    rows.push({ id: crypto.randomUUID(), unitId: m.unitId!, modalityId: m.modalityId!, primaryClassId: m.primaryClassId!, otherClassIds: [...new Set(m.otherClassIds ?? [])], planId: m.planId!, nextPlanId: null, status: "ACTIVE", startedAt: new Date().toISOString(), endedAt: null });
  }
  if (unconfirmed.length) return ageRefusal(unconfirmed);
  // RN-MAT-26: só depois de validar tudo, e antes de gravar.
  if (!confirmed) return notConfirmed();
  const now = new Date().toISOString();
  const today = Math.min(28, Number((paidUntil || now).slice(8, 10)));
  const alreadyTraining = Boolean(paidUntil);
  if (!current) {
    mockEnrollments[found.id] = { id: crypto.randomUUID(), enrolledAt: now, reopenedAt: null, dueDay: today, alreadyTraining, modalities: rows };
    logStudent(found.id, "student.enrolled", null);
  } else {
    if (active.length === 0) {
      current.reopenedAt = now;
      current.dueDay = today;
      current.alreadyTraining = alreadyTraining;
      logStudent(found.id, "student.enrollment_reopened", null);
    }
    current.modalities.push(...rows);
  }
  for (let i = 0; i < rows.length; i++) logStudent(found.id, "student.modality_added", null);
  return rows;
}
// Histórico do aluno (RF-ALU-03), em memória: o servidor lê a auditoria; aqui as rotas de responsável acrescentam a linha.
let studentLog: Record<string, { action: string; at: string; actor: string | null; actorProfile: string | null; reason: string | null; reasonText: string | null }[]> = {};
const logStudent = (id: string, action: string, reason: string | null, reasonText: string | null = null) => {
  (studentLog[id] ??= []).push({ action, at: new Date().toISOString(), actor: "Ana Coordenadora", actorProfile: activeRole() ?? null, reason, reasonText });
};
const guardianCpfs: Record<string, string> = { "00000000-0000-0000-0000-000000000801": "98765432100" };
const studentError = (status: number, code: string, existing?: StudentDetail) =>
  error(status, code, "Dados inválidos.", existing ? [{ field: "id", message: existing.id }, { field: "name", message: existing.name }, { field: "photoUrl", message: existing.photoUrl ?? "" }] : []);
// RN-PAG-19 (issue 922): um caso de cada tipo; o código no provedor e as cobranças são fictícios.
const initialPaymentCases = () =>
  (["DUPLICATE", "UNMATCHED"] as const).map((kind, i) => ({
    id: `00000000-0000-0000-0000-0000000000f${i + 1}`,
    kind,
    student: { id: "00000000-0000-0000-0000-000000000501", name: i ? "Bruno Lima" : "Ana Souza" },
    chargeId: `00000000-0000-0000-0000-0000000000c${i + 1}`,
    reference: i ? "Judô · nov/2026" : "Jiu-Jitsu · dez/2026",
    unit: { id: ADMIN_UNIT, name: ACADEMY },
    amountCents: i ? 15000 : 20000,
    method: "PIX",
    detectedAt: i ? "2026-11-20T13:00:00Z" : "2026-11-19T13:00:00Z",
    providerId: `sim-${1001 + i}`,
    canResolve: true,
  }));
let mockPaymentCases = initialPaymentCases();
const studentBad = (field: string, message: string) => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
// RN-COB-11: descrição, valor e formato do vencimento da avulsa, de um aluno ou em grupo.
const oneOffFields = (b: { description?: unknown; amountCents?: unknown; dueOn?: unknown }) => {
  const description = typeof b.description === "string" ? b.description.trim() : "";
  const amountCents = b.amountCents as number;
  const dueOn = typeof b.dueOn === "string" ? b.dueOn : "";
  if (description.length < 1 || description.length > 80) return studentBad("description", "de 1 a 80 caracteres");
  if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > 10_000_000) return studentBad("amountCents", "de 1 a 10000000");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueOn) || Number.isNaN(Date.parse(`${dueOn}T00:00:00Z`)) || isoDay(new Date(`${dueOn}T00:00:00Z`)) !== dueOn) return studentBad("dueOn", "use AAAA-MM-DD");
  return { description, amountCents, dueOn };
};
const batchIds = (ids: string[], max = 100) => ids.length >= 1 && ids.length <= max && new Set(ids).size === ids.length;
// 401 sem sessão, 403 sem STUDENT_MANAGE (só Coordenador e Administrador).
const studentAccess = () => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  return role === "COORDINATOR" || role === "ADMINISTRATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
// RF-LGP-04: o que a janela de anonimização mostra; o pedido do portal vale para os alunos da conta de teste.
const anonymizationCheck = (s: StudentDetail) => {
  const rows = mockEnrollments[s.id]?.modalities ?? [];
  const activeModalities = rows.filter(openRow).length;
  const openDebtCents = mockCharges.filter((c) => c.studentId === s.id && (c.status === "OPEN" || c.status === "IN_REVIEW")).reduce((sum, c) => sum + c.amountCents, 0);
  const anonymized = !!studentAnonymizedAt[s.id];
  return {
    name: s.name, status: enrollmentStatus(s.id), formerSince: rows.length && activeModalities === 0 ? (rows.map((m) => m.endedAt).sort().at(-1) ?? null) : null,
    activeModalities, openDebtCents, deletionRequest: s.id === STUDENT_ADULT || s.id === STUDENT_MINOR ? deletionRequest : null, anonymized,
    canAnonymize: !anonymized && activeModalities === 0 && openDebtCents === 0,
  };
};
const inviteLinkResponse = (studentId: string, guardianId: string | null) => {
  if (guardianResends >= 3) return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
  guardianResends += 1;
  logStudent(studentId, guardianId ? "student.guardian_invite_resent" : "student.invite_resent", null);
  return HttpResponse.json({ link: `https://app.exemplo.test/convite/mock${guardianResends}`, expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() }, { headers: { "Cache-Control": "no-store" } });
};
const studentFor = (id: string) => {
  const denied = studentAccess();
  if (denied) return denied;
  const found = mockStudents.find((s) => s.id === id && studentInReach(s));
  return found ?? error(404, "NOT_FOUND", "Não encontrado.");
};
// RN-ALU-07 (D11, #63): o Administrador alcança o aluno com modalidade (ativa ou encerrada) na sua unidade; sem nenhuma, vale a unidade de cadastro.
const studentInUnit = (s: StudentDetail, unitId: string) => {
  const rows = mockEnrollments[s.id]?.modalities ?? [];
  return rows.length > 0 ? rows.some((m) => m.unitId === unitId) : s.registeredUnitId === unitId;
};
const studentInReach = (s: StudentDetail) => activeRole() === "COORDINATOR" || studentInUnit(s, ADMIN_UNIT);
// R16 (#63): o Professor do simulado é o TEACHER_ANA; alcança o aluno com modalidade ativa em turma ativa dele (titular ou auxiliar, principal ou outro horário).
// As chaves valem na unidade da turma.
const teacherUnitsOf = (studentId: string) => {
  const mine = new Map(mockClasses.filter((c) => c.status === "ACTIVE" && (c.head === TEACHER_ANA || c.assistants.includes(TEACHER_ANA))).map((c) => [c.id, c.unitId]));
  const units = new Set<string>();
  for (const m of mockEnrollments[studentId]?.modalities ?? []) {
    if (m.status !== "ACTIVE") continue;
    for (const id of [m.primaryClassId, ...m.otherClassIds]) if (mine.has(id)) units.add(mine.get(id)!);
  }
  return units;
};
const teacherKeyIn = (unitId: string, key: "studentRecord" | "studentContacts") => unitDetail(unitId).settings.teacherPermissions[key];
const hasActiveModality = (studentId: string) => enrollmentStatus(studentId) === "ACTIVE";
// Modalidade ativa do aluno que quem chama pode alterar: Administrador só a da sua unidade (403), modalidade inexistente ou encerrada, 404.
const modalityRowFor = (studentId: string, rowId: string, ending = false) => {
  const found = studentFor(studentId);
  if (found instanceof Response) return found;
  const row = mockEnrollments[found.id]?.modalities.find((m) => m.id === rowId && (ending ? openRow(m) : m.status === "ACTIVE"));
  if (!row) return error(404, "NOT_FOUND", "Não encontrado.");
  if (activeRole() !== "COORDINATOR" && row.unitId !== ADMIN_UNIT) return error(403, "FORBIDDEN", "Sem permissão.");
  return { student: found, row };
};
// Turma principal e outros horários ativos da unidade e da modalidade, diferentes entre si (422); turma inexistente, 404.
const checkClasses = (unitId: string, modalityId: string, primaryId: string, otherIds: string[]) => {
  const klass = mockClasses.find((c) => c.id === primaryId);
  if (!klass) return error(404, "NOT_FOUND", "Não encontrado.");
  if (klass.unitId !== unitId || klass.modalityId !== modalityId || klass.status !== "ACTIVE") return rule("primaryClassId", "turma inativa ou de outra modalidade");
  for (const other of otherIds) {
    const c = mockClasses.find((x) => x.id === other);
    if (!c) return error(404, "NOT_FOUND", "Não encontrado.");
    if (other === primaryId || c.unitId !== unitId || c.modalityId !== modalityId || c.status !== "ACTIVE") return rule("otherClassIds", "turma inativa, de outra modalidade, ou igual à principal");
  }
  return null;
};
// RN-MAT-23: turma fora da faixa etária do aluno (idade de hoje) só avisa; a gravação recusa com 409 o que chega sem a confirmação do que se vê.
const mockAgeWarning = (birthDate: string, classId: string | undefined): AgeConfirmation | null => {
  const klass = mockClasses.find((c) => c.id === classId);
  const range = klass ? ageRanges.find((r) => r.name === klass.ageRange) : undefined;
  const studentAge = ageOf(birthDate);
  return !range || covers(range, studentAge) ? null : { classId: klass!.id, studentAge, minAge: range.minAge, maxAge: range.maxAge };
};
const mockAgeWarnings = (birthDate: string, classIds: (string | undefined)[]) => [...new Set(classIds)].flatMap((id) => mockAgeWarning(birthDate, id) ?? []);
const mockAgeText = (w: AgeConfirmation) => `Fora da faixa etária da turma: ${w.studentAge} ${w.studentAge === 1 ? "ano" : "anos"}, faixa ${w.maxAge === null ? `${w.minAge} ou mais` : `${w.minAge} a ${w.maxAge}`}`;
const ageRefusal = (fields: { field: string; message: string }[]) => error(409, "AGE_RANGE_NOT_CONFIRMED", "O aluno está fora da faixa etária da turma. Confirme para continuar. Nada foi salvo.", fields);
/** Os avisos sem confirmação, com o campo do pedido; `already` são as turmas em que o aluno já está. */
const unconfirmedAge = (birthDate: string, primaryId: string | undefined, otherIds: string[], sent: AgeConfirmation[] = [], already: string[] = []) =>
  [["primaryClassId", primaryId] as const, ...[...new Set(otherIds)].map((id) => ["otherClassIds", id] as const)].flatMap(([field, id]) => {
    if (!id || already.includes(id)) return [];
    const warning = mockAgeWarning(birthDate, id);
    return warning && !isConfirmed(warning, sent) ? [{ field, message: mockAgeText(warning) }] : [];
  });
// RN-MAT-24 (#659): matrícula em andamento por aluno, em memória; a conclusão apaga.
type MockDraft = { step: "STUDENT" | "MODALITIES" | "SUMMARY"; data: Record<string, unknown>; updatedAt: string };
const mockDrafts: Record<string, MockDraft> = {};
// Acesso ao rascunho pelo CPF: o de quem já é aluno exige o aluno no alcance (404).
const draftCpf = (raw: unknown): Response | { cpf: string; student: StudentDetail | undefined } => {
  const denied = studentAccess();
  if (denied) return denied;
  const cpf = onlyDigits(typeof raw === "string" ? raw : "");
  if (!isValidCpf(cpf)) return studentBad("cpf", "CPF inválido");
  const student = mockStudents.find((s) => s.cpf === cpf);
  return student && !studentInReach(student) ? error(404, "NOT_FOUND", "Não encontrado.") : { cpf, student };
};

// Valida o cadastro e devolve a ficha sem gravar (POST /students e a conclusão do aluno novo).
const buildStudent = (b: Partial<StudentInput>): Response | StudentDetail => {
  const name = b.name?.trim() ?? "";
  if (name.length < 2 || name.length > 80) return studentBad("name", "de 2 a 80 caracteres");
  if (!b.birthDate || new Date(b.birthDate).getTime() >= Date.now()) return studentBad("birthDate", "informe uma data no passado");
  const unit = units.find((u) => u.id === b.registeredUnitId);
  if (!unit?.active) return studentBad("registeredUnitId", "unidade inválida");
  if (activeRole() === "ADMINISTRATOR" && b.registeredUnitId !== ADMIN_UNIT) return error(403, "FORBIDDEN", "Sem permissão.");
  const cpf = b.cpf ? onlyDigits(b.cpf) : null;
  if (cpf && !isValidCpf(cpf)) return studentBad("cpf", "CPF inválido");
  const phone = b.phone ? onlyDigits(b.phone) : null;
  if (phone && !/^\d{10,11}$/.test(phone)) return studentBad("phone", "celular com DDD");
  const checked = optionalAddress(b);
  if ("field" in checked) return studentBad(checked.field, checked.message);
  const minor = isMinor(b.birthDate);
  if (!minor) {
    if (!cpf) return studentBad("cpf", "obrigatório");
    if (!b.email) return studentBad("email", "obrigatório");
    if (!phone) return studentBad("phone", "obrigatório");
  }
  const asked = b.guardians ?? [];
  if (asked.length > 2 || (minor && asked.length === 0)) return studentBad("guardians", "aluno menor precisa de um ou dois responsáveis");
  if (asked.length === 2 && asked.filter((g) => g.financial).length !== 1) return studentBad("guardians", "informe exatamente um responsável financeiro");
  if (cpf) {
    const same = mockStudents.find((s) => s.cpf === cpf);
    if (same) return studentError(409, "STUDENT_CPF_EXISTS", same);
  } else if (!b.confirmDuplicate) {
    const key = teacherKey(name);
    const same = mockStudents.find((s) => teacherKey(s.name) === key && s.birthDate === b.birthDate);
    if (same) return studentError(409, "STUDENT_POSSIBLE_DUPLICATE", same);
  }
  const rows: StudentGuardianRow[] = [];
  for (const g of asked) {
    const row = guardianRow(g, asked.length === 1 || g.financial === true);
    if (row instanceof Response) return row;
    rows.push(row);
  }
  const created: StudentDetail = {
    id: crypto.randomUUID(), registeredUnitId: b.registeredUnitId!, name, birthDate: b.birthDate, minor, ...checked.address, cpf, email: b.email ?? null, phone, gender: b.gender ?? null,
    referral: b.referral ?? null, emergencyName: b.emergencyName ?? null, emergencyRelationship: b.emergencyRelationship ?? null, emergencyPhone: b.emergencyPhone ? onlyDigits(b.emergencyPhone) : null,
    photoUrl: null, emailProblem: false, guardians: sortedGuardians(rows),
  };
  return created;
};

// Conclui para um aluno (o novo já entrou na lista); `proofOwner` é quem enviou o comprovante.
function concludeMock(found: StudentDetail, body: ConclusionBody, proofOwner: string) {
  const summary = mockPreview(found, body);
  if (summary instanceof Response) return summary;
  const linked = applyingRequest(body.portalRequestId, found.id, "NEW_MODALITY", null, body.modalities);
  if (linked instanceof Response) return linked;
  for (const m of body.modalities!) {
    const bad = checkOrigin(proofOwner, m);
    if (bad) return bad;
  }
  const added = addMockModalities(found, body.modalities!, body.alreadyTraining ? body.nextDueOn! : undefined, confirmedAs(body.confirmedCharges, summary.forecast));
  if (added instanceof Response) return added;
  approveApplied(linked);
  body.modalities!.forEach((m, i) => {
    if (m.benefit) {
      const plan = mockPlans.find((p) => p.id === m.planId)!;
      const type = m.benefit.type as "PERCENT" | "AMOUNT";
      const value = m.benefit.value!;
      benefitRows.push({
        id: crypto.randomUUID(), rowId: added[i].id, student: { id: found.id, name: found.name }, unit: { id: m.unitId!, name: units.find((u) => u.id === m.unitId)?.name ?? "" },
        modality: modalityCatalog.find((c) => c.id === m.modalityId) ?? modalityCatalog[0], plan: { id: plan.id, name: plan.name }, type, value, reason: m.benefit.reason ?? null,
        reasonText: reasonStored(m.benefit.reason, m.benefit.reasonText).reasonText, grantedBy: session.account.name, validUntil: m.benefit.validUntil ?? null, status: "ACTIVE",
        monthlyValueCents: Math.max(0, plan.valueCents - benefitDiscount(type, value, plan.valueCents)), planValueCents: plan.valueCents,
      });
    }
  });
  for (const u of summary.units) {
    mockStartedUnits.push({ studentId: found.id, unitId: u.unitId, feeCents: u.feeCents, feeExemptReason: u.feeExemptReason, secondDueOn: u.secondDueOn });
    if (u.feeExempt) logStudent(found.id, "enrollment.fee_exempted", u.feeExemptReason, u.feeExemptReasonText);
  }
  const inviteStatus = found.minor ? "MINOR" : found.email ? "SENT" : "NO_EMAIL";
  // R18, R19: mensalidade por modalidade (nada a cobrar agora não gera) e taxa quando a unidade cobra; vencimento hoje, 5 dias de tolerância.
  const today = isoDay(new Date());
  const created: MockCharge[] = [];
  body.modalities!.forEach((m, i) => {
    const { firstCents, proratedDays, nextDueOn } = summary.modalities[i]!;
    if (firstCents > 0) created.push({ id: crypto.randomUUID(), type: "MONTHLY", studentId: found.id, unitId: m.unitId!, modalityRowId: added[i].id, referenceMonth: firstOfMonth(today), dueOn: today, periodStart: today, periodEnd: nextDueOn, proratedDays, toleranceDays: 5, amountCents: firstCents, status: "OPEN", description: "" });
  });
  for (const u of summary.units) if (u.feeCents > 0) created.push({ id: crypto.randomUUID(), type: "ENROLLMENT_FEE", studentId: found.id, unitId: u.unitId, modalityRowId: null, referenceMonth: null, dueOn: today, toleranceDays: 5, amountCents: u.feeCents, status: "OPEN", description: "Taxa de matrícula" });
  mockCharges.push(...created);
  if (found.cpf) delete mockDrafts[found.cpf]; // RN-MAT-24: a matrícula concluída não tem mais rascunho
  return HttpResponse.json({ studentId: found.id, enrollment: enrollmentView(found.id), summary, termPending: true, inviteStatus, charges: created.map(chargeView) }, { status: 201 });
}

async function storeProof(request: Request, owner: string) {
  // FormData e File do jsdom não passam pelo fetch do Node: o corpo é lido como texto, como na foto do aluno.
  const raw = await request.text();
  if (!raw.includes('name="file"')) return studentBad("file", "obrigatório");
  const type = /Content-Type:\s*([^\r\n]+)/i.exec(raw.slice(raw.indexOf('name="file"')))?.[1]?.trim() ?? "";
  const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" } as Record<string, string>)[type];
  if (!ext || raw.length > 5 * 1024 * 1024) return error(422, "UNPROCESSABLE", "Regra de negócio recusa o pedido.", [{ field: "file", message: "use JPG, PNG, WebP ou PDF de até 5 MB" }]);
  const proofKey = `origin-proof-${owner}-${crypto.randomUUID()}.${ext}`;
  mockProofs.set(proofKey, owner);
  return HttpResponse.json({ proofKey }, { status: 201 });
}
// Pedidos do portal (#86), em memória. Pedido nunca muda a matrícula; só o de encerramento marca a modalidade ("Encerramento solicitado") até encerrar ou recusar.
export type MockPortalRequest = {
  id: string; kind: string; status: string; studentId: string; unitId: string; modalityRowId: string | null; targetClassId: string | null; targetPlanId: string | null;
  targetModalityId: string | null; targetUnitId: string | null; reason: string | null; reasonText?: string | null; note: string | null; response: string | null; responseCode?: string | null; createdAt: string; decidedAt: string | null;
};
let mockPortalRequests: MockPortalRequest[] = [];
const REQUEST_KINDS = ["CLASS_CHANGE", "NEW_MODALITY", "PLAN_CHANGE", "CLOSURE"];
const REQUEST_STATUSES = ["OPEN", "APPROVED", "REFUSED", "EXPIRED", "CLOSED"];
const openClosure = (rowId: string) => mockPortalRequests.find((r) => r.kind === "CLOSURE" && r.status === "OPEN" && r.modalityRowId === rowId);
const closureOpenAt = (rowId: string) => openClosure(rowId)?.createdAt ?? null;
// RN-MAT-16 (#1181): turma ou plano fora da faixa etária do aluno (idade de hoje); sem faixa, cabe.
const outOfAge = (student: StudentDetail, range: MockAgeRange | undefined) => !!range && !covers(range, ageOf(student.birthDate));
const classOutOfAge = (student: StudentDetail, c: MockClass) => outOfAge(student, ageRanges.find((r) => r.name === c.ageRange));
const planOutOfAge = (student: StudentDetail, p: MockPlan) => outOfAge(student, ageRanges.find((r) => r.id === p.ageRangeId));
const availability = (out: boolean) => ({ available: !out, unavailableReason: out ? "AGE" : null });
const afterClosure = (rowId: string, dueOn: string) => {
  const at = closureOpenAt(rowId);
  return at !== null && dueOn > at.slice(0, 10);
};
const requestView = (r: MockPortalRequest) => {
  const row = r.modalityRowId ? (mockEnrollments[r.studentId]?.modalities ?? []).find((m) => m.id === r.modalityRowId) : undefined;
  const modalityId = r.targetModalityId ?? row?.modalityId;
  return {
    id: r.id, kind: r.kind, status: r.status, studentId: r.studentId, studentName: mockStudents.find((s) => s.id === r.studentId)?.name ?? "", unitId: r.unitId,
    unit: units.find((u) => u.id === r.unitId)?.name ?? "", modalityRowId: r.modalityRowId, modality: modalityCatalog.find((m) => m.id === modalityId)?.name ?? null,
    targetClassId: r.targetClassId, targetClass: mockClasses.find((c) => c.id === r.targetClassId)?.name ?? null, targetPlanId: r.targetPlanId,
    targetPlan: mockPlans.find((p) => p.id === r.targetPlanId)?.name ?? null, targetModalityId: r.targetModalityId, targetUnitId: r.targetUnitId,
    targetUnit: units.find((u) => u.id === r.targetUnitId)?.name ?? null, reason: r.reason, reasonText: r.reasonText ?? null, note: r.note, response: r.response, responseCode: r.responseCode ?? null, createdAt: r.createdAt, decidedAt: r.decidedAt,
    expiresAt: requestExpiry(r), currentClass: mockClasses.find((c) => c.id === row?.primaryClassId)?.name ?? null, currentPlan: mockPlans.find((p) => p.id === row?.planId)?.name ?? null,
  };
};
// Prazo (RN-MAT-16, RN-MAT-18): criação + 30 dias, ou + 8 dias no encerramento (o dia em que a modalidade se encerra sozinha), na data da unidade.
const requestExpiry = (r: MockPortalRequest) => {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(r.createdAt));
  return new Date(Date.parse(`${day}T00:00:00Z`) + (r.kind === "CLOSURE" ? 8 : 30) * 86_400_000).toISOString().slice(0, 10);
};
// Rotas do portal: termo em dia e aluno ligado à conta (404 fora).
const portalRequestStudent = (id: string) => {
  const denied = portalAccess();
  if (denied) return denied;
  const mine = portalMine();
  if (mine.some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
  return mine.find((s) => s.id === id) ?? error(404, "NOT_FOUND", "Não encontrado.");
};
// Gestão: Coordenador e Administrador; o Administrador só alcança a unidade dele (404 fora).
const requestAdminAccess = () => {
  if (!loggedIn) return unauthenticated();
  return activeRole() === "COORDINATOR" || activeRole() === "ADMINISTRATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
const requestFor = (id: string) => {
  const denied = requestAdminAccess();
  if (denied) return denied;
  return mockPortalRequests.find((r) => r.id === id && (activeRole() === "COORDINATOR" || r.unitId === ADMIN_UNIT)) ?? error(404, "NOT_FOUND", "Não encontrado.");
};
// RN-MAT-16 (#903): o pedido ligado a uma troca ou matrícula; confere antes de gravar e só vira Aprovado depois que a mudança foi aplicada.
const applyingRequest = (id: string | null | undefined, studentId: string, kind: string, rowId: string | null, concluded?: { unitId?: string; modalityId?: string }[]) => {
  if (!id) return null;
  const found = requestFor(id);
  if (found instanceof Response) return found;
  if (found.status !== "OPEN") return error(409, "REQUEST_NOT_OPEN", "O pedido já foi decidido.");
  const same = found.studentId === studentId && found.kind === kind && (rowId === null || found.modalityRowId === rowId) && (!concluded || concluded.some((m) => m.unitId === found.targetUnitId && m.modalityId === found.targetModalityId));
  return same ? found : rule("portalRequestId", "pedido de outro aluno, tipo ou modalidade");
};
const approveApplied = (found: MockPortalRequest | Response | null) => {
  if (found && !(found instanceof Response)) Object.assign(found, { status: "APPROVED", decidedAt: new Date().toISOString() });
};
// Comprovantes de Pix na chave (#87), em memória. Enviar põe a cobrança em conferência; recusar a devolve a aberta; confirmar paga no meio PIX_KEY.
export type MockPaymentProof = { id: string; chargeId: string; studentId: string; unitId: string; sentAt: string; status: "PENDING" | "CONFIRMED" | "REFUSED"; contentType: string; refusalReason: string | null; refusalReasonText?: string | null; decidedAt: string | null };
let mockProofsSent: MockPaymentProof[] = [];
const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const chargeReference = (c: MockCharge) => {
  const row = mockEnrollments[c.studentId]?.modalities.find((x) => x.id === c.modalityRowId);
  return c.type === "MONTHLY" ? `${modalityCatalog.find((m) => m.id === row?.modalityId)?.name ?? ""} · ${c.referenceMonth!.slice(5, 7)}/${c.referenceMonth!.slice(0, 4)}` : c.description;
};
const proofView = (p: MockPaymentProof) => {
  const c = mockCharges.find((x) => x.id === p.chargeId)!;
  const student = mockStudents.find((s) => s.id === p.studentId)!;
  return {
    id: p.id, chargeId: p.chargeId, studentId: p.studentId, studentName: student.name, studentPhotoUrl: student.photoUrl, unitId: p.unitId, unit: units.find((u) => u.id === p.unitId)?.name ?? "",
    reference: chargeReference(c), amountCents: c.amountCents, dueOn: c.dueOn, sentAt: p.sentAt, status: p.status, contentType: p.contentType, imageUrl: MOCK_LOGO, refusalReason: p.refusalReason, refusalReasonText: p.refusalReasonText ?? null, decidedAt: p.decidedAt, unitPixKey: unitPixKey(p.unitId) ?? null,
  };
};
// Portal: só Aluno e Responsável, termo em dia; cobrança de aluno fora da conta é 404.
const portalCharge = (id: string) => {
  const denied = portalAccess();
  if (denied) return denied;
  const mine = portalMine();
  if (mine.some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
  return mockCharges.find((x) => x.id === id && mine.some((s) => s.id === x.studentId)) ?? error(404, "NOT_FOUND", "Não encontrado.");
};
const unitPixKey = (unitId: string) => unitDetail(unitId).settings.pixKey;
// Gestão: Coordenador e Administrador; o Administrador só alcança a unidade dele (404 fora).
const proofFor = (id: string) => {
  const denied = studentAccess();
  if (denied) return denied;
  return mockProofsSent.find((p) => p.id === id && (activeRole() === "COORDINATOR" || p.unitId === ADMIN_UNIT)) ?? error(404, "NOT_FOUND", "Não encontrado.");
};
// Aceite do termo no portal (#85), em memória. Pendente = aluno com matrícula (ou o adulto da conta "termo@exemplo.com") sem aceite.
const portalAccepted = new Map<string, string>();
const portalImage = new Map<string, boolean>();
const portalConfirmed = new Set<string>();
const TERM_ACCOUNT = "termo@exemplo.com";
const REDUCED_ACCOUNT = "reduzido@exemplo.com";
// RN-INA-08, RN-INA-13: o portal reduzido vale para quem acabou e para quem está com tudo pausado.
const PAUSED_ACCOUNT = "pausado@exemplo.com";
const reducedPortal = () => current.account.email === REDUCED_ACCOUNT || current.account.email === PAUSED_ACCOUNT;
const pausedBack = () => (current.account.email === PAUSED_ACCOUNT ? dayShift(40) : null);
const termEnrolled = (id: string) => !reducedPortal() && ((enrollmentStatus(id) !== "NONE" && !(scenariosOn && id === STUDENT_ADULT && current.account.email !== TERM_ACCOUNT)) || (id === STUDENT_ADULT && current.account.email === TERM_ACCOUNT));
const termPending = (id: string) => termEnrolled(id) && !portalAccepted.has(id);
// Rotas do portal: só Aluno e Responsável. O Aluno aceita o adulto; o Responsável, o menor (financeiro).
const portalAccess = () => (!loggedIn ? unauthenticated() : isPortal() ? null : error(403, "FORBIDDEN", "Sem permissão."));
const portalMine = () => mockStudents.filter((s) => (activeRole() === "STUDENT" ? s.id === STUDENT_ADULT : s.id === STUDENT_MINOR || s.id === CHILD_TWO)); // CHILD_TWO só está em `mockStudents` no cenário (#449)
// Início do portal (#89): cartões, cobranças do simulado e conteúdo fixo por aluno. Hoje e prazos pelo relógio do navegador.
const CHILD_TWO = "00000000-0000-0000-0000-000000000703";
const REDUCED_CHARGE = "00000000-0000-0000-0000-0000000007c2";
const SECOND_CHARGE = "00000000-0000-0000-0000-0000000007c1";
const dayShift = (days: number) => isoDay(new Date(Date.now() + days * 86_400_000));
const homeRef = (name: string) => ({ id: modalityCatalog.find((m) => m.name === name)!.id, name });
const homeUnit = (id: string) => ({ id, name: units.find((u) => u.id === id)?.name ?? "" });
const homeCards = () =>
  activeRole() === "STUDENT"
    ? mockStudents.filter((s) => s.id === STUDENT_ADULT).map((s) => ({ id: s.id, name: s.name, photoUrl: null, self: true }))
    : [...mockStudents.filter((s) => s.id === STUDENT_MINOR).map((s) => ({ id: s.id, name: s.name, photoUrl: null, self: false })), { id: CHILD_TWO, name: "Filho Fictício Dois", photoUrl: null, self: false }];
// Meus dados do portal (#94): dados pessoais editáveis em memória (`portalInfoEdits`), o resto é conteúdo fixo por aluno, como no Início.
const PHOTO_URL = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='%23dbeafe'/></svg>";
const CONTACT_FIELDS = ["phone", "postalCode", "street", "number", "complement", "district", "city", "state", "emergencyName", "emergencyRelationship", "emergencyPhone"];
const portalInfoEdits = new Map<string, Record<string, string | null>>();
const infoPersonal = (id: string) => {
  const base = mockStudents.find((s) => s.id === id);
  const s: Record<string, string | null> = base
    ? { name: base.name, birthDate: base.birthDate, cpf: base.cpf, email: base.email, phone: base.phone, postalCode: base.postalCode, street: base.street, number: base.number, complement: base.complement, district: base.district, city: base.city, state: base.state, emergencyName: base.emergencyName, emergencyRelationship: base.emergencyRelationship, emergencyPhone: base.emergencyPhone, photoUrl: base.photoUrl }
    : { name: "Filho Fictício Dois", birthDate: "2016-08-20", cpf: null, email: null, phone: "21900000003", postalCode: "01001000", street: "Rua Fictícia", number: "3", complement: null, district: "Centro", city: "Rio de Janeiro", state: "RJ", emergencyName: null, emergencyRelationship: null, emergencyPhone: null, photoUrl: null };
  const v = { ...s, ...portalInfoEdits.get(id) };
  return {
    name: v.name, birthDate: v.birthDate, maskedCpf: v.cpf ? `***.***.***-${v.cpf.slice(-2)}` : null, photoUrl: v.photoUrl, phone: v.phone, email: v.email,
    address: { postalCode: v.postalCode, street: v.street, number: v.number, complement: v.complement, district: v.district, city: v.city, state: v.state },
    emergency: { name: v.emergencyName, relationship: v.emergencyRelationship, phone: v.emergencyPhone },
    canEdit: true, editableFields: [...CONTACT_FIELDS, "photo"],
  };
};
const infoGate = (id: string) => {
  const denied = portalAccess();
  if (denied) return denied;
  if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
  return homeCards().some((c) => c.id === id) ? null : error(404, "NOT_FOUND", "Não encontrado.");
};
const infoUnit = (id: string) => ({ ...homeUnit(id), phone: "2133334444", email: "contato@exemplo.com" });
const infoClass = (id: string, name: string, schedule: [number, string, string][]) => ({
  clazz: { id: `00000000-0000-0000-0000-0000000007b${id}`, name }, teacherName: "Professor Fictício", schedule: schedule.map(([weekday, startsAt, endsAt]) => ({ weekday, startsAt, endsAt })),
});
const infoLevel = (id: string, levelName: string, color: string, degree: number, achievedOn: string | null, origin = false) => ({ id: `00000000-0000-0000-0000-0000000007a${id}`, levelName, color, secondaryColor: null, degree, achievedOn, origin });
const portalInfo = (studentId: string | null) => {
  const cards = homeCards();
  const selected = studentId ?? cards[0].id;
  const gate = infoGate(selected);
  if (gate) return gate;
  const reduced = reducedPortal();
  const jiu = homeRef("Jiu-Jitsu");
  const judo = homeRef("Judô");
  const granted = portalImage.get(selected) ?? false;
  const head = {
    reduced, students: cards, selectedStudentId: selected, personal: infoPersonal(selected), emailAnnouncements: announcementEmail,
    terms: {
      enrollment: reduced ? null : { version: termText("ENROLLMENT").version, acceptedAt: portalAccepted.get(selected) ?? "2026-01-10T12:00:00.000Z" },
      imageUse: { granted, version: granted ? termText("IMAGE_USE").version : null, at: granted ? "2026-01-10T12:00:00.000Z" : null },
    },
  };
  if (reduced) return HttpResponse.json({ ...head, unitContacts: [infoUnit(ADMIN_UNIT)], trainings: [], plans: [], graduation: [] });
  const second = selected === CHILD_TWO;
  const trainings = second
    ? [{ modality: judo, unit: infoUnit(ADMIN_UNIT), mainClass: infoClass("1", "Judô Infantil", [[1, "17:00", "18:00"]]), otherClasses: [] }]
    : [
        { modality: jiu, unit: infoUnit(ADMIN_UNIT), mainClass: infoClass("2", "Jiu-Jitsu Adulto", [[1, "19:00", "20:00"], [3, "19:00", "20:00"]]), otherClasses: [infoClass("3", "Jiu-Jitsu Livre", [[5, "20:00", "21:00"]])] },
        { modality: judo, unit: infoUnit(ADMIN_UNIT), mainClass: infoClass("4", "Judô Adulto", [[2, "19:00", "20:00"]]), otherClasses: [] },
      ];
  const plans = second
    ? [{ modality: judo, plan: { id: "00000000-0000-0000-0000-0000000007b9", name: "Judô Mensal" }, planCents: 5000, benefit: null, benefitCents: 0, monthlyCents: 5000, dueDay: 10, nextPlan: null }]
    : [{ modality: jiu, plan: { id: "00000000-0000-0000-0000-0000000007b8", name: "Jiu-Jitsu Mensal" }, planCents: 20000, benefit: { type: "PERCENT", value: 10, validUntil: null }, benefitCents: 2000, monthlyCents: 18000, dueDay: 5, nextPlan: { id: "00000000-0000-0000-0000-0000000007b7", name: "Jiu-Jitsu Trimestral", valueCents: 54000 } }];
  const graduation = second
    ? [{ modality: judo, belt: infoLevel("1", "Branca", "#FFFFFF", 0, null, true), history: [infoLevel("1", "Branca", "#FFFFFF", 0, null, true)] }]
    : [
        { modality: jiu, belt: infoLevel("4", "Azul", "#1E40AF", 2, dayShift(-3)), history: [infoLevel("4", "Azul", "#1E40AF", 2, dayShift(-3)), infoLevel("3", "Azul", "#1E40AF", 1, dayShift(-200)), infoLevel("2", "Azul", "#1E40AF", 0, null, true)] },
        { modality: judo, belt: null, history: [] },
      ];
  return HttpResponse.json({ ...head, unitContacts: [infoUnit(ADMIN_UNIT)], trainings, plans, graduation }, { headers: { "Cache-Control": "private, no-store" } });
};
// RN-ALU-11, RN-ALU-03: lista fechada de campos (o resto, 422) e as validações do cadastro; nada muda quando recusa.
const portalContact = (id: string, body: Record<string, unknown>) => {
  const gate = infoGate(id);
  if (gate) return gate;
  const bad = (field: string, message: string) => error(422, "UNPROCESSABLE", "Regra de negócio recusa o pedido.", [{ field, message }]);
  const unknown = Object.keys(body).find((k) => !CONTACT_FIELDS.includes(k));
  if (unknown) return bad(unknown, "campo não editável");
  const text = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");
  const phone = text("phone");
  if (phone && !/^\d{10,11}$/.test(phone)) return bad("phone", "celular com DDD");
  const checked = optionalAddress(body);
  if ("field" in checked) return bad(checked.field, checked.message);
  const em = ["emergencyName", "emergencyRelationship", "emergencyPhone"].map(text);
  if (em.some(Boolean) && !em.every(Boolean)) return bad("emergencyName", "nome, parentesco e telefone, ou nenhum");
  if (em[2] && !/^\d{10,11}$/.test(em[2])) return bad("emergencyPhone", "celular com DDD");
  portalInfoEdits.set(id, { ...portalInfoEdits.get(id), ...Object.fromEntries(CONTACT_FIELDS.map((k) => [k, text(k) || null])), ...checked.address });
  return HttpResponse.json(infoPersonal(id), { headers: { "Cache-Control": "private, no-store" } });
};
const homeCharges = (studentId: string) => {
  if (studentId === CHILD_TWO) {
    return [{ id: SECOND_CHARGE, studentId, description: "Mensalidade de Judô", referenceMonth: null, dueOn: dayShift(2), amountCents: 5000, status: "OPEN", unitId: ADMIN_UNIT, modality: homeRef("Judô") }];
  }
  if (current.account.email === PAUSED_ACCOUNT) {
    return [{ id: REDUCED_CHARGE, studentId, description: "Mensalidade na pausa", referenceMonth: null, dueOn: dayShift(2), amountCents: 5000, status: "OPEN", unitId: ADMIN_UNIT, modality: null }];
  }
  if (current.account.email === REDUCED_ACCOUNT) {
    return [{ id: REDUCED_CHARGE, studentId, description: "Mensalidade em atraso", referenceMonth: null, dueOn: dayShift(-5), amountCents: 12000, status: "OPEN", unitId: ADMIN_UNIT, modality: null }];
  }
  return mockCharges
    .filter((c) => c.studentId === studentId && (c.status === "OPEN" || c.status === "IN_REVIEW"))
    .map((c) => ({ id: c.id, studentId, description: c.description || null, referenceMonth: c.referenceMonth, dueOn: c.dueOn, amountCents: c.amountCents, status: c.status as string, unitId: c.unitId, modality: c.modalityName ? homeRef(c.modalityName) : (null as { id: string; name: string } | null) }));
};
const portalHome = (studentId: string | null) => {
  const cards = homeCards();
  const selected = studentId ?? cards[0].id;
  if (!cards.some((c) => c.id === selected)) return error(404, "NOT_FOUND", "Não encontrado.");
  const reduced = reducedPortal();
  const today = isoDay(new Date());
  const soon = dayShift(3);
  const all = homeCharges(selected);
  const sit = (c: { status: string; dueOn: string }) => (c.status === "IN_REVIEW" ? "IN_REVIEW" : c.dueOn < today ? "OVERDUE" : c.dueOn === today ? "DUE_TODAY" : c.dueOn <= soon ? "DUE_SOON" : "PENDING");
  const items = all
    .filter((c) => sit(c) !== "PENDING")
    .sort((a, b) => Number(sit(b) === "OVERDUE") - Number(sit(a) === "OVERDUE") || a.dueOn.localeCompare(b.dueOn))
    .map((c) => ({ id: c.id, studentId: c.studentId, description: c.description, referenceMonth: c.referenceMonth, dueOn: c.dueOn, amountCents: c.amountCents, situation: sit(c), canPay: c.status === "OPEN", modality: c.modality, unit: homeUnit(c.unitId) }));
  const nextDueOn = all.filter((c) => sit(c) === "PENDING").map((c) => c.dueOn).sort()[0] ?? null;
  const open = (id: string) => homeCharges(id).reduce((sum, c) => sum + c.amountCents, 0);
  const base = { reduced, students: cards.map((c) => ({ ...c, openCents: open(c.id) })), familyOpenCents: cards.reduce((sum, c) => sum + open(c.id), 0), selectedStudentId: selected, charges: { items, nextDueOn, payer: true } };
  if (reduced) return HttpResponse.json({ ...base, lessons: [], announcements: { unreadCount: 0, items: [] }, belts: [] });
  const jiu = homeRef("Jiu-Jitsu");
  const judo = homeRef("Judô");
  const lessons =
    selected === CHILD_TWO
      ? [{ id: "00000000-0000-0000-0000-0000000007d1", date: dayShift(1), startsAt: "17:00", endsAt: "18:00", title: "Judô Infantil", status: "SCHEDULED", cancelReason: null, changed: false, adhoc: false, modality: judo, unit: homeUnit(ADMIN_UNIT) }]
      : [
          { id: "00000000-0000-0000-0000-0000000007d2", date: dayShift(1), startsAt: "19:00", endsAt: "20:00", title: "Jiu-Jitsu Adulto", status: "SCHEDULED", cancelReason: null, changed: true, adhoc: false, modality: jiu, unit: homeUnit(ADMIN_UNIT) },
          { id: "00000000-0000-0000-0000-0000000007d3", date: dayShift(2), startsAt: "19:00", endsAt: "20:00", title: "Judô Adulto", status: "CANCELLED", cancelReason: "Feriado", changed: false, adhoc: false, modality: judo, unit: homeUnit(ADMIN_UNIT) },
          { id: "00000000-0000-0000-0000-0000000007d4", date: dayShift(4), startsAt: "10:00", endsAt: "11:00", title: "Seminário de guarda", status: "SCHEDULED", cancelReason: null, changed: false, adhoc: true, modality: jiu, unit: homeUnit(ADMIN_UNIT) },
        ];
  const belts =
    selected === CHILD_TWO
      ? [{ modality: judo, levelName: "Branca", color: "#FFFFFF", secondaryColor: null, degree: 0, achievedOn: null, isNew: false }]
      : [
          { modality: jiu, levelName: "Azul", color: "#1E40AF", secondaryColor: null, degree: 2, achievedOn: dayShift(-3), isNew: true },
          { modality: judo, levelName: "Amarela", color: "#FACC15", secondaryColor: null, degree: 0, achievedOn: null, isNew: false },
        ];
  const announcements = noticeSummary(selected);
  // RN-GRA-10: o registro feito no simulado passa a ser a faixa atual; "Nova" só com o aviso marcado.
  const updated = belts.map((b) => {
    const own = mockGraduationRecords.find((r) => r.studentId === selected && r.modalityId === b.modality.id && !r.corrected);
    return own ? { ...b, levelName: own.row.current.name, color: own.row.current.color, degree: own.degree, achievedOn: own.achievedOn, isNew: own.notify } : b;
  });
  return HttpResponse.json({ ...base, lessons: lessons.map((l) => ({ ...l, teacherName: "Professor Fictício" })), announcements, belts: updated });
};
// Avisos do portal (#93), em memória. `reach` são os alunos que o aviso alcança; "lido" é por aluno e "limpo" (Marcar todos como lidos) por conta, sem virar leitura.
// Sem `modality`, o aviso alcança o aluno por qualquer modalidade dele. O sino (`/portal/shell`), o Início e a lista saem do mesmo estado.
const portalNotices = [
  { id: "00000000-0000-0000-0000-0000000007e1", title: "Mudança de horário no sábado", body: "A aula de sábado será às 10h.\nTexto fictício <b>sem HTML</b>.", type: "SCHEDULE_CHANGE", daysAgo: 1, pinned: true, kind: "UNIT", names: [ACADEMY], modality: null as string | null, reach: [STUDENT_ADULT, STUDENT_MINOR, CHILD_TWO], unit: ACADEMY as string | null },
  { id: "00000000-0000-0000-0000-0000000007e2", title: "Exame de faixa em dezembro", body: "O exame de faixa de **Jiu-Jitsu** será em dezembro (texto fictício).", type: "GENERAL", daysAgo: 2, pinned: false, kind: "MODALITY", names: ["Jiu-Jitsu"], modality: "Jiu-Jitsu", reach: [STUDENT_ADULT, STUDENT_MINOR], unit: null },
  { id: "00000000-0000-0000-0000-0000000007e3", title: "Recesso de fim de ano", body: "A academia fecha de 24 a 31 de dezembro (texto fictício).", type: "GENERAL", daysAgo: 3, pinned: false, kind: "ORGANIZATION", names: [] as string[], modality: null, reach: [STUDENT_ADULT, STUDENT_MINOR, CHILD_TWO], unit: null },
  { id: "00000000-0000-0000-0000-0000000007e4", title: "Judô Infantil sem aula na quarta", body: "Sem aula na quarta (texto fictício).", type: "CANCELED_CLASS", daysAgo: 4, pinned: false, kind: "CLASS", names: ["Judô Infantil"], modality: "Judô", reach: [CHILD_TWO], unit: ACADEMY },
];
// Avisos automáticos do portal (#1288): sem autor, com categoria e botão. Só do segundo filho e nascem lidos, para o número da aba, o Início e as contagens do
// primeiro cartão não mudarem; não lido em teste vem por troca de resposta.
const automaticNotices = [
  { id: "00000000-0000-0000-0000-0000000007a1", title: "Cobrança perto do vencimento", body: "Mensalidade de Judô, de R$ 50,00, vence em breve (texto fictício).", type: "REMINDER_BEFORE", daysAgo: 2, category: "FINANCIAL", modality: "Judô", action: "PAY", chargeId: SECOND_CHARGE as string | null },
  { id: "00000000-0000-0000-0000-0000000007a2", title: "Aula cancelada", body: "A aula de Judô Infantil foi cancelada (texto fictício).", type: "LESSON_CANCELED", daysAgo: 5, category: "CLASS", modality: "Judô", action: "LESSON", chargeId: null as string | null },
].map((n) => ({ ...n, pinned: false, kind: "STUDENTS", names: [] as string[], reach: [CHILD_TWO], unit: ACADEMY as string | null }));
const mockNotices = [...portalNotices.map((n) => ({ ...n, category: null as string | null, action: null as string | null, chargeId: null as string | null })), ...automaticNotices];
type MockNotice = (typeof mockNotices)[number];
const noticeRead = new Set<string>();
const noticeDismissed = new Set<string>();
const NOTICE_AUTHOR = "Coordenação Fictícia";
const studentModalities = (studentId: string) => (studentId === CHILD_TWO ? ["Judô"] : ["Jiu-Jitsu", "Judô"]);
const noticeUnread = (studentId: string, id: string) => !automaticNotices.some((n) => n.id === id) && !noticeRead.has(`${studentId}:${id}`) && !noticeDismissed.has(id);
const noticesFor = (studentId: string, modality: string | null = null) =>
  mockNotices
    // Comunicado sem modalidade vale em todas; o automático só na dele.
    .filter((n) => n.reach.includes(studentId) && (modality === null || (n.category ? n.modality : (n.modality ?? modality)) === modality))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.daysAgo - b.daysAgo || a.id.localeCompare(b.id));
const noticeItem = (n: MockNotice, studentId: string) => ({
  id: n.id, title: n.title, type: n.type, sentAt: `${dayShift(-n.daysAgo)}T12:00:00Z`, pinned: n.pinned, unread: noticeUnread(studentId, n.id),
  destination: { kind: n.kind, names: n.names }, author: n.category ? null : NOTICE_AUTHOR, origin: n.category ? "AUTOMATIC" : "ANNOUNCEMENT", category: n.category,
  pinnedUntil: n.pinned ? dayShift(10) : null, summary: plainAnnouncement(n.body).replace(/\s+/g, " ").trim().slice(0, 100), modality: n.modality, unit: n.unit,
});
const unreadIds = (studentId: string) => noticesFor(studentId).filter((n) => noticeUnread(studentId, n.id)).map((n) => n.id);
const bellCount = () => new Set(homeCards().flatMap((c) => unreadIds(c.id))).size;
const noticeSummary = (studentId: string) => ({
  unreadCount: unreadIds(studentId).length,
  items: noticesFor(studentId)
    .filter((n) => n.pinned || noticeUnread(studentId, n.id))
    .slice(0, 5)
    .map((n) => ({ id: n.id, title: n.title, sentAt: `${dayShift(-n.daysAgo)}T12:00:00Z`, pinned: n.pinned, unread: noticeUnread(studentId, n.id), authorName: n.category ? null : NOTICE_AUTHOR })),
});
const portalNoticeGate = () => {
  const denied = portalAccess();
  if (denied) return denied;
  if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
  return null;
};
const portalAnnouncements = (url: URL) => {
  const q = url.searchParams;
  const cards = homeCards();
  const selected = q.get("studentId") ?? cards[0].id;
  if (!cards.some((c) => c.id === selected)) return error(404, "NOT_FOUND", "Não encontrado.");
  const filter = q.get("filter") ?? "ALL";
  const mine = studentModalities(selected).map(homeRef);
  const modalityId = filter === "MODALITY" ? q.get("modalityId") : null;
  if (!["ALL", "UNREAD", "MODALITY", "ACADEMY", "FINANCIAL"].includes(filter) || (filter === "MODALITY" && !mine.some((m) => m.id === modalityId))) return error(400, "VALIDATION_ERROR", "Dados inválidos.");
  const size = Math.min(Math.max(Number(q.get("size") ?? 20) || 20, 1), 50);
  const page = Math.max(Number(q.get("page") ?? 1) || 1, 1);
  const reduced = reducedPortal();
  const head = { students: cards.map((c) => ({ id: c.id, name: c.name, self: c.self, unreadCount: reduced ? 0 : unreadIds(c.id).length })), studentId: selected, filter };
  if (reduced) return HttpResponse.json({ ...head, reduced, modalityId: null, modalities: [], unreadCount: 0, allCount: 0, academyCount: 0, financialCount: 0, items: [], page, size, total: 0 });
  const kept = (n: MockNotice) => (filter === "UNREAD" ? noticeUnread(selected, n.id) : filter === "ACADEMY" ? !n.category : filter === "FINANCIAL" ? n.category === "FINANCIAL" : true);
  const all = noticesFor(selected, mine.find((m) => m.id === modalityId)?.name ?? null).filter(kept);
  const every = noticesFor(selected);
  return HttpResponse.json({
    ...head, reduced: false, modalityId, modalities: mine.map((m) => ({ ...m, count: noticesFor(selected, m.name).length })), unreadCount: unreadIds(selected).length, allCount: every.length, academyCount: every.filter((n) => !n.category).length, financialCount: every.filter((n) => n.category === "FINANCIAL").length, items: all.slice((page - 1) * size, page * size).map((n) => noticeItem(n, selected)), page, size, total: all.length,
  });
};
const portalOpenNotice = (id: string, studentId: string | null) => {
  const cards = homeCards();
  const selected = studentId ?? cards[0].id;
  const found = noticesFor(selected).find((n) => n.id === id);
  if (!cards.some((c) => c.id === selected) || !found || reducedPortal()) return error(404, "NOT_FOUND", "Não encontrado.");
  noticeRead.add(`${selected}:${id}`);
  return HttpResponse.json({ ...noticeItem(found, selected), body: plainAnnouncement(found.body), authorRole: found.category ? null : "COORDINATOR", timeZone: "America/Sao_Paulo", ...noticeOutcome(found, selected) });
};
// O botão vale pela situação de agora da cobrança.
const noticeOutcome = (n: MockNotice, studentId: string) => {
  if (!n.action) return { situation: null, action: null };
  const button = (kind: string) => ({ kind, chargeId: n.chargeId, date: kind === "LESSON" ? dayShift(1) : null, studentId });
  if (!n.chargeId) return { situation: null, action: button(n.action) };
  const situation = financeOpen().find((c) => c.id === n.chargeId)?.status ?? (financePaid.has(n.chargeId) ? "PAID" : "CLOSED");
  const kind = { OPEN: "PAY", IN_REVIEW: "CHARGE", PAID: "RECEIPT" }[situation];
  return { situation, action: kind ? button(kind) : null };
};
const portalReadAll = () => {
  if (reducedPortal()) return HttpResponse.json({ dismissed: 0 });
  const pending = new Set(homeCards().flatMap((c) => unreadIds(c.id)));
  pending.forEach((id) => noticeDismissed.add(id));
  return HttpResponse.json({ dismissed: pending.size });
};
// Financeiro do portal (#92): as abertas saem das mesmas cobranças do Início (mais um "Kimono" longe do segundo filho); o histórico é fixo.
// Cobrança que não está em `mockCharges` vai para "Em conferência" por este conjunto.
const THIRD_CHARGE = "00000000-0000-0000-0000-0000000007c3";
const financeReview = new Set<string>();
// Cobrança fixa (fora de `mockCharges`) paga pela página simulada sai das abertas.
const financePaid = new Set<string>();
const financeRaw = (studentId: string) =>
  [
    ...homeCharges(studentId),
    ...(studentId === CHILD_TWO ? [{ id: THIRD_CHARGE, studentId, description: "Kimono", referenceMonth: null, dueOn: dayShift(20), amountCents: 3000, status: "OPEN", unitId: ADMIN_UNIT, modality: null as { id: string; name: string } | null }] : []),
  ].filter((c) => !financePaid.has(c.id)).map((c) => (financeReview.has(c.id) ? { ...c, status: "IN_REVIEW" } : c));
// RN-PAG-07: boleto gerado na página simulada, por cobrança.
type BilledCharge = { id: string; amountCents: number };
const mockBoletos = new Map<string, { dueOn: string; url: string; charges: BilledCharge[] }>();
// RN-PAG-19: cobranças com pagamento aprovado que não deu baixa.
const mockUnderReview = new Set<string>();
// RN-PAG-07: a cobrança mudou de valor ou deixou de estar em aberto (em conferência de comprovante ainda pode voltar), então o link e o boleto dela não valem mais.
const chargeChanged = (c: BilledCharge) => !homeCards().some((card) => financeRaw(card.id).some((x) => x.id === c.id && x.amountCents === c.amountCents));
const boletoView = (b?: { dueOn: string; url: string; charges: BilledCharge[] }) => {
  if (!b) return null;
  const outdated = b.charges.some(chargeChanged);
  return { dueOn: b.dueOn, url: outdated ? null : b.url, outdated };
};
const financeOpen = () => homeCards().flatMap((card) => financeRaw(card.id).map((c) => ({ ...c, studentName: card.name, boleto: boletoView(mockBoletos.get(c.id)), paymentUnderReview: mockUnderReview.has(c.id) })));
const financeHistory = (studentId: string, year: number) => {
  if (studentId === STUDENT_MINOR) return [];
  const cy = new Date().getFullYear();
  const row = (n: number, y: number, status: string, amountCents: number) => ({
    id: `00000000-0000-0000-0000-0000${String(y).slice(-2)}00000${n}${studentId.slice(-1)}`,
    referenceLabel: `Mensalidade · 0${n}/${y}`, dueOn: `${y}-0${n}-05`, amountCents, status,
    paidAt: status === "PAID" ? `${y}-0${n}-04T15:00:00Z` : null, method: status === "PAID" ? "PIX_KEY" : null,
    receipt: status === "PAID" ? { number: 100 * (y % 100) + n, code: `RC-MOCK-${y}-${n}`, suffix: "" } : null,
  });
  const all = [row(3, cy, "PAID", 12000), row(2, cy, "PAID", 12000), row(1, cy - 1, "PAID", 11000), row(2, cy - 1, "CANCELED", 11000)];
  return all.filter((r) => r.dueOn.startsWith(String(year)));
};
const portalFinance = (url: URL) => {
  const cards = homeCards();
  const selected = url.searchParams.get("studentId") ?? cards[0].id;
  if (!cards.some((c) => c.id === selected)) return error(404, "NOT_FOUND", "Não encontrado.");
  const cy = new Date().getFullYear();
  const yearParam = url.searchParams.get("year");
  const year = yearParam === null ? cy : Number(yearParam);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return studentBad("year", "ano inválido");
  const family = url.searchParams.get("scope") === "FAMILY";
  const today = isoDay(new Date());
  const soon = dayShift(3);
  const sit = (c: { status: string; dueOn: string }) => (c.status === "IN_REVIEW" ? "IN_REVIEW" : c.dueOn < today ? "OVERDUE" : c.dueOn === today ? "DUE_TODAY" : c.dueOn <= soon ? "DUE_SOON" : "PENDING");
  const sum = (id: string) => financeRaw(id).reduce((n, c) => n + c.amountCents, 0);
  const open = financeOpen()
    .filter((c) => family || c.studentId === selected)
    .sort((a, b) => Number(sit(b) === "OVERDUE") - Number(sit(a) === "OVERDUE") || a.dueOn.localeCompare(b.dueOn))
    .map((c) => {
      const benefitCents = c.id === SECOND_CHARGE ? 1000 : 0;
      const period = periodOf(mockCharges.find((x) => x.id === c.id));
      const daysOnly = period.proratedDays ? ` · ${period.proratedDays} ${period.proratedDays === 1 ? "dia" : "dias"}` : "";
      return {
        id: c.id, studentId: c.studentId, studentName: c.studentName, type: c.referenceMonth ? "MONTHLY" : "ONE_OFF", description: c.description, referenceLabel: `${c.description || "Cobrança"}${daysOnly}`, referenceMonth: c.referenceMonth, dueOn: c.dueOn,
        situation: sit(c), amountCents: c.amountCents, planCents: c.amountCents + benefitCents, benefitCents, canPay: c.status === "OPEN", modality: c.modality, unit: homeUnit(c.unitId), boleto: c.boleto, paymentUnderReview: c.paymentUnderReview, ...period,
      };
    });
  return HttpResponse.json({
    reduced: reducedPortal(),
    students: cards.map((c) => ({ ...c, openCents: sum(c.id) })),
    selectedStudentId: selected,
    scope: family ? "FAMILY" : "STUDENT",
    year,
    years: selected === STUDENT_MINOR ? [] : [cy, cy - 1],
    familyOpenCents: cards.reduce((n, c) => n + sum(c.id), 0),
    open,
    history: family ? [] : financeHistory(selected, year),
  });
};
// Várias cobranças abertas de alunos da conta. `field`: o campo da seleção; `pix`: exige a chave Pix (o pagamento online não exige).
const financeBatch = (ids: string[], field = "ids", pix = true) => {
  const denied = portalAccess();
  if (denied) return denied;
  if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
  if (ids.length === 0 || ids.length > 20 || new Set(ids).size !== ids.length) return rule(field, "de 1 a 20 cobranças, sem repetir");
  const all = financeOpen();
  const found = ids.map((id) => all.find((c) => c.id === id));
  // Paga, cancelada ou renegociada sai das abertas, mas ainda é da conta: 409 como no servidor.
  if (ids.some((id) => financePaid.has(id)) || found.some((c, i) => !c && mockCharges.some((x) => x.id === ids[i] && portalMine().some((s) => s.id === x.studentId)))) return error(409, "CHARGE_NOT_PAYABLE", "Esta cobrança não pode receber pagamento.");
  if (found.some((c) => !c)) return error(404, "NOT_FOUND", "Não encontrado.");
  const charges = found as NonNullable<(typeof found)[number]>[];
  if (charges.some((c) => c.status !== "OPEN")) return error(409, "CHARGE_NOT_PAYABLE", "Esta cobrança não pode receber pagamento.");
  if (pix && !financeKey(charges[0])) return error(422, "PIX_KEY_MISSING", "A academia não tem chave Pix.");
  return charges;
};
// RN-PAG-17 (issue 98): online só com a unidade conectada e algum meio ligado (senão o portal cai no Pix na chave); o saldo vai sempre junto (RN-PAG-04).
const portalMethods = (unitId: string) => {
  const s = unitDetail(unitId).settings;
  const on = ([["PIX", "pix"], ["CREDIT_CARD", "creditCard"], ["DEBIT_CARD", "debitCard"], ["BOLETO", "bankSlip"]] as const).filter(([, k]) => s.onlineMethods[k]).map(([m]) => m);
  return s.paymentAccount === "CONNECTED" && on.length > 0 ? [...on, "MP_BALANCE" as const] : [];
};
// Tentativas criadas pelo portal, pela chave de idempotência.
// RF-PAG-06 (issue 102): `paidAt`, `timezone` e `receipts` só com baixa; nulos e lista vazia nas demais.
type PortalAttempt = {
  id: string; status: "CREATED" | "APPROVED" | "REFUNDED" | "DISPUTED" | "CHARGED_BACK"; result: "PAID" | "WAITING" | "NOT_COMPLETED" | "UNDER_REVIEW" | "REFUNDED"; method: string | null; amountCents: number; checkoutUrl: string | null; expiresAt: string;
  boleto: { dueOn: string; url: string | null; outdated: boolean } | null; paidAt: string | null; timezone: string | null; receipts: { chargeId: string; reference: string; number: number; code: string; suffix: string }[];
};
const portalAttempts = new Map<string, PortalAttempt>();
const attemptCharges = new Map<string, BilledCharge[]>();
// Issue 1187: link em aberto de cobrança que mudou não é reaberto, e o boleto dele não é oferecido.
const attemptView = (a: PortalAttempt): PortalAttempt => {
  const charges = attemptCharges.get(a.id) ?? [];
  if (a.status !== "CREATED" || !charges.some(chargeChanged)) return a;
  return { ...a, checkoutUrl: null, boleto: a.boleto && { ...a.boleto, url: null, outdated: true } };
};
// RN-PAG-06: o link vale 15 minutos.
const LINK_VALIDITY_MS = 15 * 60_000;
// RN-INA-05 (issue 111): o pagamento aprovado dá a baixa; sem outra cobrança vencida (avulsas não contam), a modalidade bloqueada por atraso volta a Ativa.
const overdueCharge = (c: MockCharge) => c.status === "OPEN" && c.type !== "ONE_OFF" && c.dueOn < isoDay(new Date());
const blockable = (c: MockCharge) => c.type === "MONTHLY" || c.type === "INSTALLMENT";
// RN-INA-05: as modalidades bloqueadas que o pagamento destas cobranças traz de volta.
const returningRows = (ids: string[]) => {
  const today = isoDay(new Date());
  const back = new Map<string, { studentId: string; row: MockEnrollmentModality }>();
  for (const c of mockCharges.filter((x) => ids.includes(x.id) && blockable(x))) {
    const row = mockEnrollments[c.studentId]?.modalities.find((m) => m.id === c.modalityRowId);
    const settles = c.type === "INSTALLMENT" || c.dueOn < today;
    if (!row || !(row.status === "BLOCKED_OVERDUE" || (row.status === "BLOCKED_MANAGEMENT" && settles))) continue;
    if (mockCharges.some((x) => !ids.includes(x.id) && x.modalityRowId === row.id && blockable(x) && (x.status === "OPEN" || x.status === "IN_REVIEW") && x.dueOn < today)) continue;
    back.set(row.id, { studentId: c.studentId, row });
  }
  return [...back.values()];
};
const returnsFor = (ids: string[]) => returningRows(ids).map((b) => mockReturnLine(b.studentId, b.row));
const settleMock = (ids: string[]) => {
  const back = returningRows(ids);
  for (const c of mockCharges.filter((x) => ids.includes(x.id))) c.status = "PAID";
  back.forEach((b) => mockBringBack(b.studentId, b.row));
};
// RN-PAG-14, RN-PAG-16: o dinheiro voltou. Na devolução a cobrança fica estornada, com a linha do provedor no painel da gestão; na contestação perdida, volta a ficar em aberto.
const giveBackMock = (r: { chargeId: string; number: number; code: string }, refunded: boolean) => {
  const c = mockCharges.find((x) => x.id === r.chargeId);
  if (!refunded) financePaid.delete(r.chargeId);
  if (!c) return;
  c.status = refunded ? "REFUNDED" : "OPEN";
  if (!refunded) return;
  const now = new Date().toISOString();
  mockReceipts.push({ code: r.code, unitId: c.unitId, number: r.number, chargeId: c.id, amountCents: c.amountCents, paidAt: now, studentName: mockStudents.find((s) => s.id === c.studentId)?.name ?? "", method: "PIX_MP", refunds: [{ key: r.code, kind: "TOTAL", amountCents: c.amountCents, reason: null, reasonText: null, refundedAt: now, by: null, origin: "PROVIDER" }] });
};
// Gancho do e2e (issue 111): faz o papel da tarefa diária sobre as mensalidades em atraso; o prazo é provado no servidor.
export const blockMockOverdue = () => {
  for (const c of mockCharges.filter((x) => x.type === "MONTHLY" && overdueCharge(x))) {
    const m = mockEnrollments[c.studentId]?.modalities.find((x) => x.id === c.modalityRowId && x.status === "ACTIVE");
    if (m) m.status = "BLOCKED_OVERDUE";
  }
};
const portalPay = (b: { id?: unknown; chargeIds?: unknown }) => {
  const denied = portalAccess();
  if (denied) return denied;
  if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
  if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/i.test(b.id)) return studentBad("id", "obrigatório");
  const known = portalAttempts.get(b.id);
  if (known) return HttpResponse.json(attemptView(known), { status: 201 });
  const charges = financeBatch(Array.isArray(b.chargeIds) ? b.chargeIds.map(String) : [], "chargeIds", false);
  if (charges instanceof Response) return charges;
  const unitId = charges[0].unitId;
  if (unitDetail(unitId).settings.paymentAccount !== "CONNECTED") return error(422, "PAYMENT_ACCOUNT_NOT_CONNECTED", "A academia não está conectada para pagamentos online.");
  const methods = portalMethods(unitId);
  if (methods.length === 0) return error(422, "PAYMENT_METHOD_DISABLED", "Nenhum meio de pagamento está ligado na academia.");
  const attempt: PortalAttempt = {
    id: b.id,
    status: "CREATED",
    result: "WAITING",
    method: null,
    amountCents: charges.reduce((n, c) => n + c.amountCents, 0),
    checkoutUrl: "/simulador/pagamento/demo",
    expiresAt: new Date(Date.now() + LINK_VALIDITY_MS).toISOString(),
    boleto: null,
    paidAt: null,
    timezone: null,
    receipts: [],
  };
  portalAttempts.set(b.id, attempt);
  attemptCharges.set(b.id, charges.map((c) => ({ id: c.id, amountCents: c.amountCents })));
  let settledBy: string | undefined;
  openSimulatedCheckout({ amountCents: attempt.amountCents, methods, returnUrl: `/portal/financeiro?pagamento=${attempt.id}&resultado=` }, (payment) => {
    if (payment.id === settledBy) {
      // O pagamento que já deu baixa: contestação ganha, contestação aberta ou dinheiro devolvido (RN-PAG-14, RN-PAG-16). O parcial não muda a volta no mock.
      if (payment.status === "APPROVED" || payment.status === "DISPUTED") attempt.status = payment.status;
      if (payment.status !== "REFUNDED" && payment.status !== "CHARGED_BACK") return;
      const paid = attempt.receipts;
      Object.assign(attempt, { status: payment.status, result: attempt.result === "UNDER_REVIEW" ? "UNDER_REVIEW" : "REFUNDED", paidAt: null, timezone: null, receipts: [] });
      for (const r of paid) giveBackMock(r, payment.status === "REFUNDED");
    } else if (payment.status === "APPROVED") {
      // RN-PAG-19: só dá baixa na cobrança ainda aberta e com o mesmo valor; o resto fica com a academia para conferir.
      const open = financeOpen();
      const settled = charges.filter((c) => open.some((x) => x.id === c.id && x.status === "OPEN" && x.amountCents === c.amountCents));
      for (const c of charges) if (!settled.includes(c) && !financePaid.has(c.id)) mockUnderReview.add(c.id);
      settleMock(settled.map((c) => c.id));
      if (payment.boletoDueOn) for (const c of charges) mockBoletos.delete(c.id);
      for (const c of settled) {
        financePaid.add(c.id);
        mockBoletos.delete(c.id);
      }
      if (settled.length === 0) {
        Object.assign(attempt, { status: "APPROVED", result: "UNDER_REVIEW", method: attempt.method ?? payment.method, boleto: null });
        return;
      }
      settledBy = payment.id;
      // Recibo simulado de cada cobrança, na ordem da seleção; o código RC-MOCK- abre o PDF do portal.
      Object.assign(attempt, {
        status: "APPROVED", result: settled.length < charges.length ? "UNDER_REVIEW" : "PAID", method: payment.method, boleto: null, paidAt: new Date().toISOString(), timezone: unitDetail(unitId).timezone,
        receipts: settled.map((c, i) => ({ chargeId: c.id, reference: c.description || "Cobrança", number: 100 + i, code: `RC-MOCK-${attempt.id}-${i + 1}`, suffix: "" })),
      });
    } else if (payment.status === "REFUSED") attempt.result = "NOT_COMPLETED";
    else if (payment.status === "PENDING" && payment.boletoDueOn) {
      const boleto = { dueOn: payment.boletoDueOn, url: "/simulador/pagamento/demo" };
      Object.assign(attempt, { result: "WAITING", boleto: { ...boleto, outdated: false } });
      for (const c of charges) mockBoletos.set(c.id, { ...boleto, charges });
    }
  });
  return HttpResponse.json(attempt, { status: 201 });
};
// RF-PAG-03 (issue 99): situação da tentativa criada pelo portal, com as recusas de perfil e termo das outras rotas do portal; 404 para id desconhecido.
// A aprovação vem do provedor: no e2e e no visual, pelo __mswOverride desta rota.
const portalAttempt = (id: string) => {
  const denied = portalAccess();
  if (denied) return denied;
  if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
  const known = portalAttempts.get(id);
  return known ? HttpResponse.json(attemptView(known)) : error(404, "NOT_FOUND", "Não encontrado.");
};
// RN-COB-21 (issue 98): situação da cobrança do link do e-mail; o histórico fixo vale como paga, com o recibo dele.
const portalChargeLink = (id: string) => {
  const denied = portalNoticeGate();
  if (denied) return denied;
  const open = financeOpen().find((c) => c.id === id);
  if (open) return HttpResponse.json({ id, studentId: open.studentId, status: open.status, canPay: open.status === "OPEN", receipt: null });
  const cy = new Date().getFullYear();
  for (const card of homeCards()) {
    const paid = [cy, cy - 1].flatMap((y) => financeHistory(card.id, y)).find((h) => h.id === id);
    if (paid) return HttpResponse.json({ id, studentId: card.id, status: paid.status === "PAID" ? "PAID" : "CLOSED", canPay: false, receipt: paid.receipt });
  }
  const c = mockCharges.find((x) => x.id === id && portalMine().some((s) => s.id === x.studentId));
  if (!c) return error(404, "NOT_FOUND", "Não encontrado.");
  const r = mockReceipts.find((x) => x.chargeId === id);
  return HttpResponse.json({ id, studentId: c.studentId, status: c.status === "PAID" ? "PAID" : "CLOSED", canPay: false, receipt: c.status === "PAID" && r ? { number: r.number, code: r.code, suffix: r.suffix ?? "" } : null });
};
// RN-PAG-17a: sem conexão e com a chave 17a desligada o portal recebe o contato da unidade, nunca a chave, e o envio de comprovante é recusado.
const pixAvailable = (unitId: string) => ["CONNECTED", "NOT_USED"].includes(unitDetail(unitId).settings.paymentAccount) || unitDetail(unitId).settings.pixKeyFallbackEnabled;
const pixDelivery = (unitId: string, key: string | null) => {
  const onlineUsed = unitDetail(unitId).settings.paymentChoice !== "NONE";
  if (pixAvailable(unitId)) return { pixKey: key, contact: null, onlineUsed };
  const u = unitDetail(unitId);
  return { pixKey: null, contact: { phone: u.phone, email: u.email }, onlineUsed };
};
const pixUnavailable = () => error(422, "PIX_KEY_UNAVAILABLE", "O pagamento por Pix está indisponível no momento.");
// As cobranças fixas do simulado (fora de `mockCharges`) trazem a chave delas, para a tela poder ser provada sem a gestão cadastrar uma.
const fixedId = (id: string) => !mockCharges.some((x) => x.id === id) && financeOpen().some((c) => c.id === id);
const financeKey = (c: { id: string; unitId: string }) => unitPixKey(c.unitId) ?? (fixedId(c.id) ? "pix@alfa.example" : null);
// Um arquivo (`file`) para uma ou várias cobranças: todas vão para "Em conferência" ou nenhuma. Multipart lido como texto (o parser do Node não aceita o File do jsdom).
const financeSend = (ids: string[], text: string) => {
  const charges = financeBatch(ids);
  if (charges instanceof Response) return charges;
  if (charges.some((c) => !pixAvailable(c.unitId))) return pixUnavailable();
  const part = /Content-Type:\s*(\S+)\r?\n\r?\n([\s\S]*?)\r?\n--/i.exec(text);
  if (!part || part[2].length === 0) return rule("file", "envie o comprovante");
  if (part[2].length > 5 * 1024 * 1024) return rule("file", "até 5 MB");
  if (!PROOF_TYPES.includes(part[1])) return rule("file", "use JPG, PNG, WebP ou PDF");
  const sentAt = new Date().toISOString();
  return charges.map((c) => {
    const real = mockCharges.find((x) => x.id === c.id);
    const proof: MockPaymentProof = { id: crypto.randomUUID(), chargeId: c.id, studentId: c.studentId, unitId: c.unitId, sentAt, status: "PENDING", contentType: part[1], refusalReason: null, decidedAt: null };
    if (real) {
      real.status = "IN_REVIEW";
      mockProofsSent.push(proof); // a gestão só vê comprovante de cobrança do simulado
    } else financeReview.add(c.id);
    return { id: proof.id, chargeId: c.id, status: "PENDING", sentAt };
  });
};
const termText = (kind: "ENROLLMENT" | "IMAGE_USE") => {
  const { version, body } = termsCurrent(kind);
  return { version, body };
};
// O termo pendente vem preenchido com a unidade da matrícula (modalidade ativa mais antiga ou a de cadastro), com um hash do texto.
const pendingTerm = (s: StudentDetail) => {
  const oldest = (mockEnrollments[s.id]?.modalities ?? []).filter((m) => m.status === "ACTIVE").sort((a, b) => a.startedAt.localeCompare(b.startedAt))[0];
  const { version, body } = termText("ENROLLMENT");
  const unit = termUnit(oldest?.unitId ?? s.registeredUnitId);
  const filled = `${unit.header}\n\n${fillTerm(body, unit.values)}`;
  const hash = String([...filled].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0));
  return { version, body: filled, hash };
};
const confirmable = (s: StudentDetail) => {
  const since = portalAccepted.get(s.id);
  return (mockEnrollments[s.id]?.modalities ?? [])
    .filter((m) => since && m.status === "ACTIVE" && m.startedAt > since.slice(0, 10) && !portalConfirmed.has(m.id))
    .map((m) => {
      const plan = mockPlans.find((p) => p.id === m.planId);
      return {
        modalityRowId: m.id, studentId: s.id, studentName: s.name, modality: modalityCatalog.find((c) => c.id === m.modalityId)?.name ?? "",
        unit: units.find((u) => u.id === m.unitId)?.name ?? "", planId: m.planId, plan: plan?.name ?? "", planValueCents: plan?.valueCents ?? 0,
      };
    });
};
// RF-MAT-06: responsável informado no cadastro rápido (ainda sem conta), por aluno.
const mockPendingGuardians: Record<string, { name: string; phone: string }> = {};
// Conferência de cada linha do cadastro rápido, como o servidor: formato, turma e plano, duplicidade na base e no lote.
const quickChecks = (rows: QuickRegistrationRow[], unitId: string): QuickRowCheck[] => {
  const seen = new Map<string, number>();
  return rows.map((r, index) => {
    const errors: { field: string; message: string }[] = [];
    const bad = (field: string, message: string) => errors.push({ field, message });
    const name = r.name?.trim() ?? "";
    if (name.length < 2 || name.length > 80) bad("name", "de 2 a 80 caracteres");
    const past = Boolean(r.birthDate) && new Date(r.birthDate!).getTime() < Date.now();
    if (!r.birthDate) bad("birthDate", "obrigatório");
    else if (!past) bad("birthDate", "informe uma data no passado");
    if (r.phone && !/^\d{10,11}$/.test(onlyDigits(r.phone))) bad("phone", "celular com DDD");
    if (r.email && !/^\S+@\S+\.\S+$/.test(r.email)) bad("email", "e-mail inválido");
    if (past) {
      const minor = isMinor(r.birthDate!);
      for (const k of ["guardianName", "guardianPhone"] as const) {
        if (minor && !r[k]?.trim()) bad(k, "obrigatório para menor de 18 anos");
        if (!minor && r[k]?.trim()) bad(k, "só vale para aluno menor de 18 anos");
      }
    }
    const given = [r.modalityId, r.classId, r.planId].filter(Boolean).length;
    if (given > 0 && given < 3) for (const k of ["modalityId", "classId", "planId"] as const) if (!r[k]) bad(k, "informe modalidade, turma e plano, ou nenhum");
    if (given === 0 && (r.alreadyTraining || r.nextDueOn)) bad("alreadyTraining", '"Já treina aqui" só vale com modalidade, turma e plano');
    else {
      const problem = nextDueProblem(r.alreadyTraining === true, r.nextDueOn ?? "");
      if (problem) bad("nextDueOn", problem);
    }
    const check: QuickRowCheck = { index, errors };
    const outOfRange = given === 3 && past ? mockAgeWarning(r.birthDate!, r.classId) : null;
    if (outOfRange) check.ageWarning = outOfRange;
    if (name.length >= 2 && past) {
      const key = `${teacherKey(name)}|${r.birthDate}`;
      const same = mockStudents.find((s) => `${teacherKey(s.name)}|${s.birthDate}` === key);
      if (same) check.duplicate = { id: same.id, name: same.name, photoUrl: same.photoUrl };
      if (seen.has(key)) check.duplicateOfRow = seen.get(key);
      else seen.set(key, index);
    }
    // RN-MAT-26: o que a linha criaria, com a mesma conta da prévia da matrícula.
    if (given === 3 && !errors.length) {
      const preview = mockPreview({ id: `quick-${index}`, birthDate: r.birthDate! } as StudentDetail, {
        modalities: [{ unitId, modalityId: r.modalityId, primaryClassId: r.classId, planId: r.planId }],
        alreadyTraining: r.alreadyTraining,
        nextDueOn: r.nextDueOn,
      });
      if (!(preview instanceof Response)) check.forecast = preview.forecast;
    }
    return check;
  });
};
// RF-ALU-02: selos pelos mesmos critérios do servidor; paga o próprio adulto ou o responsável financeiro do menor (RN-ALU-09, RN-ALU-10).
const SEALS: StudentSeal[] = ["INCOMPLETE_REGISTRATION", "EMAIL_PROBLEM", "BIRTHDAY_TODAY", "NEW", "SCHOLARSHIP", "TERM_PENDING"];
const sealsOf = (s: StudentDetail): StudentSeal[] => {
  const guardian = s.minor ? s.guardians.find((g) => g.financial) : undefined;
  const hasCpf = s.minor ? Boolean(guardian && guardianCpfs[guardian.guardianId]) : Boolean(s.cpf);
  const email = s.minor ? guardian?.email : s.email;
  const problem = s.minor ? Boolean(guardian?.emailProblem) : s.emailProblem;
  const now = new Date();
  const birth = new Date(s.birthDate);
  const leapDay = birth.getUTCMonth() === 1 && birth.getUTCDate() === 29 && now.getMonth() === 1 && now.getDate() === 28 && now.getFullYear() % 4 !== 0;
  const birthday = (birth.getUTCMonth() === now.getMonth() && birth.getUTCDate() === now.getDate()) || leapDay;
  // RF-ALU-02, D8: Novo até 30 dias da matrícula mais recente (matrícula ou reabertura).
  const enrollment = mockEnrollments[s.id];
  const latest = enrollment ? Math.max(Date.parse(enrollment.enrolledAt), enrollment.reopenedAt ? Date.parse(enrollment.reopenedAt) : 0) : null;
  const isNew = latest !== null && Math.floor((now.getTime() - latest) / 86_400_000) <= 30;
  // RF-BEN-02, D10: Bolsista = bolsa percentual ativa (não vencida) numa modalidade ativa.
  const scholarship = benefitRows.some((b) => b.student.id === s.id && b.type === "PERCENT" && b.status === "ACTIVE" && (mockEnrollments[s.id]?.modalities ?? []).some((m) => m.id === b.rowId && m.status === "ACTIVE"));
  return SEALS.filter((seal) => (seal === "INCOMPLETE_REGISTRATION" ? !hasCpf || !email : seal === "EMAIL_PROBLEM" ? problem : seal === "BIRTHDAY_TODAY" ? birthday : seal === "SCHOLARSHIP" ? scholarship : seal === "TERM_PENDING" ? termPending(s.id) : isNew));
};
// RF-BEN-02: validação e alvo da concessão (mesma ordem do servidor: 401/403, 400, 404, 403 fora do alcance, 400 de validade).
type BenefitBody = { studentId?: string; modalityRowId?: string; type?: string; value?: unknown; reason?: string; reasonText?: string; validUntil?: string | null };
const benefitDiscount = (type: string, value: number, planCents: number) => (type === "PERCENT" ? Math.floor((planCents * value + 50) / 100) : value);
// #1269: o benefício vale a partir da próxima mensalidade da modalidade; sem matrícula no simulado, o próximo dia 10.
function benefitNextDueOn(rowId: string | null) {
  for (const [studentId, e] of Object.entries(mockEnrollments)) {
    const row = e.modalities.find((m) => m.id === rowId);
    if (row) return nextDueOf(studentId, row);
  }
  return firstOnOrAfter(addDays(isoDay(new Date()), 1), 10);
}
const benefitTarget = async (body: BenefitBody, full: boolean) => {
  const denied = planAccess();
  if (denied) return denied;
  const type = String(body.type ?? "").toUpperCase();
  if (type !== "PERCENT" && type !== "AMOUNT") return planBad("type", "PERCENT ou AMOUNT");
  const value = body.value;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > (type === "PERCENT" ? 100 : 99_999_999)) return planBad("value", type === "PERCENT" ? "inteiro de 1 a 100" : "inteiro de 1 a 99999999 centavos");
  const why = reasonStored(body.reason, body.reasonText);
  const badReason = full ? reasonCheck("GRANT_BENEFIT", body.reason, body.reasonText) : null;
  if (badReason) return planBad(badReason.field, badReason.message);
  // Benefício fictício inicial: a modalidade da matrícula não existe no mock; aluno, unidade, modalidade e plano vêm dele.
  const seeded = benefitRows.find((b) => b.rowId === body.modalityRowId && b.student.id === body.studentId && !mockEnrollments[b.student.id]);
  if (seeded && activeRole() !== "COORDINATOR" && seeded.unit.id !== ADMIN_UNIT) return error(403, "FORBIDDEN", "Sem permissão.");
  const found = seeded
    ? { student: { id: seeded.student.id, name: seeded.student.name }, row: { id: seeded.rowId!, unitId: seeded.unit.id, modalityId: seeded.modality.id, planId: seeded.plan.id } }
    : modalityRowFor(body.studentId ?? "", body.modalityRowId ?? "");
  if (found instanceof Response) return found;
  const plan = mockPlans.find((p) => p.id === found.row.planId);
  if (!plan) return error(404, "NOT_FOUND", "Não encontrado.");
  if (type === "AMOUNT" && value > plan.valueCents) return planBad("value", "até o valor do plano");
  if (full && body.validUntil && body.validUntil < new Date().toISOString().slice(0, 10)) return planBad("validUntil", "de hoje em diante");
  return { student: found.student, row: found.row, plan, type, value, why };
};
const ageOf = (birth: string) => {
  const b = new Date(birth);
  const now = new Date();
  return now.getFullYear() - b.getFullYear() - (now < new Date(now.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
};
const covers = (r: MockAgeRange, age: number) => age >= r.minAge && (r.maxAge === null || age <= r.maxAge);
// Faixa atual na linha da lista (RF-ALU-01, issue 899): nula sem graduação ou com a graduação desligada na modalidade, como o servidor.
const scenarioBelts = new Map<string, { level: string; degree: number }>();
const rowBelt = (studentId: string, modalityId: string) => {
  if (graduations.get(modalityId)?.enabled === false) return null;
  const levels = registrationLevels(modalityId);
  const extra = scenarioBelts.get(`${studentId}:${modalityId}`);
  const now = currentGraduation(studentId, modalityId) ?? (extra && { levelId: levels.find((l) => l.name === extra.level)?.id ?? "", degree: extra.degree });
  const level = now && levels.find((l) => l.id === now.levelId);
  return now && level ? { id: level.id, name: level.name, color: level.color, secondaryColor: level.secondaryColor, degree: now.degree } : null;
};
// RF-ALU-01: a busca da lista, como no servidor: nome e e-mail por trecho; CPF (pelo início) e telefone só com termo de 3 dígitos ou mais e pontuação.
const studentMatches = (s: StudentDetail, q: string) => {
  const digits = /^[\d\s().+/-]+$/.test(q) ? q.replace(/\D/g, "").replace(/^55(?=\d{10,})/, "") : "";
  return teacherKey(s.name).includes(q) || (s.email ?? "").toLowerCase().includes(q) || (digits.length >= 3 && ((s.cpf ?? "").startsWith(digits) || (s.phone ?? "").includes(digits)));
};
const studentRowOf = (s: StudentDetail): StudentRow => {
  const age = ageOf(s.birthDate);
  const own = [...ageRanges].filter((r) => covers(r, age)).sort((a, b) => b.minAge - a.minAge)[0];
  return {
    id: s.id, name: s.name, photoUrl: s.photoUrl, birthDate: s.birthDate, age, minor: s.minor,
    ageRange: own ? { id: own.id, name: own.name } : null,
    registeredUnit: { id: s.registeredUnitId, name: units.find((u) => u.id === s.registeredUnitId)?.name ?? "" },
    createdAt: "2026-01-10T12:00:00Z", seals: sealsOf(s), status: enrollmentStatus(s.id), financialStatus: studentOverdue(s.id) ? "OVERDUE" : "CURRENT",
    modalities: (mockEnrollments[s.id]?.modalities ?? []).filter(openRow).map((m) => ({
      blocked: m.status.startsWith("BLOCKED"), paused: m.status === "PAUSED", id: m.id, unit: { id: m.unitId, name: units.find((u) => u.id === m.unitId)?.name ?? "" }, modality: { id: m.modalityId, name: modalityCatalog.find((c) => c.id === m.modalityId)?.name ?? "" },
      primaryClass: { id: m.primaryClassId, name: mockClasses.find((c) => c.id === m.primaryClassId)?.name ?? "" }, level: rowBelt(s.id, m.modalityId),
    })),
  };
};
const isMinor = (birthDate: string) => {
  const limit = new Date(birthDate);
  limit.setFullYear(limit.getFullYear() + 18);
  return limit.getTime() > Date.now();
};
const studentReason = (context: ReasonContext, body: { reason?: unknown; reasonText?: unknown }) => {
  const bad = reasonCheck(context, body.reason, body.reasonText);
  return bad ? studentBad(bad.field, bad.message) : null;
};
// A conta (pelo e-mail) é de um aluno com outro CPF: seria juntar duas pessoas (RN-RSP-08).
const ofAnotherStudent = (email: string, cpf: string) =>
  mockStudents.some((s) => studentPortalAccess[s.id] && s.email?.toLowerCase() === email.toLowerCase() && !!s.cpf && s.cpf !== cpf);
const guardianBad = (g: Partial<StudentGuardianInput> | undefined) => {
  const name = g?.name?.trim() ?? "";
  if (name.length < 2 || name.length > 80) return studentBad("guardians.name", "de 2 a 80 caracteres");
  if (!isValidCpf(g?.cpf ?? "")) return studentBad("guardians.cpf", "CPF inválido");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g?.email?.trim() ?? "")) return studentBad("guardians.email", "e-mail inválido");
  if (!/^\d{10,11}$/.test(onlyDigits(g?.phone ?? ""))) return studentBad("guardians.phone", "celular com DDD");
  return null;
};
// Valida o responsável e o devolve como linha; CPF ou e-mail de outra pessoa dão 409 GUARDIAN_CONFLICT.
const guardianRow = (g: Partial<StudentGuardianInput> | undefined, financial: boolean): StudentGuardianRow | Response => {
  const bad = guardianBad(g);
  if (bad) return bad;
  const name = g!.name!.trim();
  const email = g!.email!.trim();
  const known = mockStudents.flatMap((s) => s.guardians).find((x) => x.email.toLowerCase() === email.toLowerCase());
  const cpf = onlyDigits(g!.cpf!);
  const cpfOwner = Object.entries(guardianCpfs).find(([, c]) => c === cpf)?.[0];
  // RN-RSP-08: o cadastro sem nenhum aluno volta com o mesmo CPF e outro e-mail.
  const reused = !known && cpfOwner && !mockStudents.some((s) => s.guardians.some((x) => x.guardianId === cpfOwner)) ? cpfOwner : undefined;
  if ((known && guardianCpfs[known.guardianId] !== cpf) || (cpfOwner && !reused && cpfOwner !== known?.guardianId) || (!known && ofAnotherStudent(email, cpf))) {
    return error(409, "GUARDIAN_CONFLICT", "Este e-mail ou CPF já é de outra pessoa da academia.");
  }
  const guardianId = known?.guardianId ?? reused ?? crypto.randomUUID();
  guardianCpfs[guardianId] = cpf;
  return { guardianId, name: known?.name ?? name, email: known?.email ?? email, phone: known?.phone ?? onlyDigits(g!.phone!), financial, access: known?.access ?? "PENDING", emailProblem: false };
};
// RN-RSP-08 (issue 1178): o responsável na ficha, com o que quem chama pode mudar. O Administrador precisa alcançar todos os alunos dele.
const guardianOf = (params: { id?: unknown; guardianId?: unknown }) => {
  const student = studentFor(params.id as string);
  if (student instanceof Response) return student;
  const row = student.guardians.find((g) => g.guardianId === params.guardianId);
  if (!row) return error(404, "NOT_FOUND", "Não encontrado.");
  const students = mockStudents.filter((s) => s.guardians.some((g) => g.guardianId === row.guardianId));
  const own = mockStudents.find((s) => studentPortalAccess[s.id] && s.email?.toLowerCase() === row.email.toLowerCase());
  const canChangeIdentity = students.every(studentInReach);
  const data: StudentGuardianData = {
    name: row.name, cpf: guardianCpfs[row.guardianId] ?? "", email: row.email, phone: row.phone, access: row.access, otherStudents: students.length - 1, canChangeIdentity,
    canChangeEmail: canChangeIdentity && (row.access === "PENDING" || row.access === "ENDED") && !(own && studentPortalAccess[own.id] === "ACTIVE"),
    canRemoveAccess: canChangeIdentity && row.access === "ACTIVE" && !own,
  };
  // O cadastro é um só: a mudança aparece em todos os alunos dele.
  const save = (change: Partial<StudentGuardianRow>, action: string) => {
    for (const s of students) {
      s.guardians = sortedGuardians(s.guardians.map((g) => (g.guardianId === row.guardianId ? { ...g, ...change } : g)));
      logStudent(s.id, action, null);
    }
    return HttpResponse.json(student);
  };
  return { student, row, data, save };
};
const tooManyInvites = (email: string) => {
  const key = email.toLowerCase();
  if ((portalInvites[key] ?? 0) >= 4) return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
  portalInvites[key] = (portalInvites[key] ?? 0) + 1;
  return null;
};
const sortedGuardians = (list: StudentGuardianRow[]) => [...list].sort((a, b) => Number(b.financial) - Number(a.financial) || a.name.localeCompare(b.name));

// RF-COM-01 (#81): comunicados simulados. Autor "Vera" é a conta de `many` (a única que o simulado põe como Professor); `reads` e `recipients` já vêm contados.
export type MockAnnouncement = {
  id: string;
  date: string;
  kind: "CLASS" | "MODALITY" | "UNIT" | "ORGANIZATION" | "STUDENTS";
  classId: string | null;
  modalityId?: string | null;
  unitId: string | null;
  type: string;
  title: string;
  author: string;
  authorId: string;
  scheduled: boolean;
  recipients: number;
  reads: number;
  pinnedUntil?: string | null;
  body?: string;
  channels?: string[];
  studentIds?: string[];
  noClassDayId?: string;
};
// Pessoas que um agendado receberia hoje (o simulado não tem alunos por turma): o mesmo número fixo da prévia de cada tipo de destino.
const ANNOUNCEMENT_ESTIMATE = { CLASS: 8, MODALITY: 15, UNIT: 25, ORGANIZATION: 40, STUDENTS: 2 } as const;
const ANNOUNCEMENT_LIMIT = 20;
const ANNOUNCEMENT_TYPES = ["CANCELED_CLASS", "EXTRA_CLASS", "TEACHER_CHANGE", "SCHEDULE_CHANGE", "NO_CLASS_DAY", "GENERAL", "OTHER"];
const initialAnnouncements = (): MockAnnouncement[] => [
  { id: "00000000-0000-0000-0000-000000000a01", date: "2026-10-20T13:00:00Z", kind: "CLASS", classId: "00000000-0000-0000-0000-000000000601", unitId: ADMIN_UNIT, type: "CANCELED_CLASS", title: "Aula de sexta cancelada", author: "Ana", authorId: session.account.id, scheduled: false, recipients: 12, reads: 5, body: "**Atenção:** não haverá aula na sexta.\n- O treino volta na segunda\n- Veja o [calendário](https://exemplo.test/calendario)" },
  { id: "00000000-0000-0000-0000-000000000a02", date: "2026-10-22T12:00:00Z", kind: "ORGANIZATION", classId: null, unitId: null, type: "GENERAL", title: "Recesso de fim de ano", author: "Ana", authorId: session.account.id, scheduled: false, recipients: 40, reads: 18 },
  { id: "00000000-0000-0000-0000-000000000a03", date: "2099-01-01T12:00:00Z", kind: "UNIT", classId: null, unitId: ADMIN_UNIT, type: "SCHEDULE_CHANGE", title: "Novo horário a partir de novembro", author: "Ana", authorId: session.account.id, scheduled: true, recipients: 0, reads: 0, body: "O treino da noite passa para as 20h.", channels: ["PORTAL", "EMAIL"] },
  { id: "00000000-0000-0000-0000-000000000a04", date: "2099-02-01T12:00:00Z", kind: "CLASS", classId: "00000000-0000-0000-0000-000000000601", unitId: ADMIN_UNIT, type: "TEACHER_CHANGE", title: "Professor substituto", author: "Vera", authorId: many.account.id, scheduled: true, recipients: 0, reads: 0 },
];
let mockAnnouncements = initialAnnouncements();
// 401 sem sessão; 403 no portal. Issue 904 (RN-COM-01): o Professor só lê a lista (`readOnly`), o que enviou antes e o das turmas dele (TEACHER_ANA), já enviado e com o texto (issue 1188); as demais rotas dão 403 a ele. O Administrador vê as da unidade dele.
const announcementAccess = (readOnly = false) => {
  if (!loggedIn) return unauthenticated();
  return isPortal() || (!readOnly && activeRole() === "TEACHER") ? error(403, "FORBIDDEN", "Sem permissão.") : null;
};
const announcementInReach = (a: MockAnnouncement) => {
  const role = activeRole();
  if (role === "COORDINATOR") return true;
  if (role === "ADMINISTRATOR") return a.unitId === ADMIN_UNIT || a.unitId === null;
  return !a.scheduled && (a.authorId === current.account.id || mockClasses.some((c) => c.id === a.classId && (c.head === TEACHER_ANA || c.assistants.includes(TEACHER_ANA))));
};
// Issue 658 (D4): a modalidade do destino ou da turma do destino.
const announcementModality = (a: MockAnnouncement) => a.modalityId ?? mockClasses.find((c) => c.id === a.classId)?.modalityId ?? null;
// Data na unidade: o fuso do simulado é o de São Paulo (-03:00).
const announcementDay = (a: MockAnnouncement) => isoDay(new Date(Date.parse(a.date) - 3 * 3_600_000));
const ANNOUNCEMENT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ANNOUNCEMENT_DAY = /^\d{4}-\d{2}-\d{2}$/;
// RF-COM-02 (#82): entrada de `preview` e `POST /announcements`, o destino conferido pelo perfil (RN-COM-01) e os canais.
type AnnouncementBody = { targetKind?: string; classId?: string; modalityId?: string; unitId?: string; studentIds?: string[]; type?: string; title?: string; body?: string; channels?: unknown; imageName?: string; pinnedUntil?: string; sendAt?: string; noClassDayId?: string; aboutDate?: string; aboutTime?: string };
const announcementChannels = (b: AnnouncementBody) => ["PORTAL", ...((b.channels as string[] | undefined) ?? [])].filter((c, i, all) => all.indexOf(c) === i);
const announcementChannelsBad = (b: AnnouncementBody) => {
  const list = b.channels === undefined ? [] : b.channels;
  if (!Array.isArray(list) || list.some((c) => !["PORTAL", "EMAIL"].includes(c as string))) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "channels", message: "canal inválido" }]);
  return null;
};
const announcementPreview = (recipients: number, b: AnnouncementBody) => {
  const guardians = Math.floor(recipients / 4);
  return { recipients, students: recipients, adults: recipients - guardians, guardians, portal: recipients, email: Math.max(recipients - 2, 0), channels: announcementChannels(b) };
};
const announcementTarget = (b: AnnouncementBody) => {
  const role = activeRole();
  const manager = role === "COORDINATOR" || role === "ADMINISTRATOR";
  const forbidden = () => error(403, "FORBIDDEN", "Sem permissão.");
  const unitOk = (id: string | undefined) => (role === "COORDINATOR" ? true : id === ADMIN_UNIT);
  const missing = () => error(404, "NOT_FOUND", "Não encontrado.");
  const bad = (field: string, message: string) => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
  switch (b.targetKind) {
    case "CLASS": {
      const c = b.classId ? mockClasses.find((x) => x.id === b.classId) : undefined;
      if (!c) return b.classId ? missing() : bad("classId", "obrigatório");
      const own = role === "TEACHER" && (c.head === TEACHER_ANA || c.assistants.includes(TEACHER_ANA));
      if (!own && !(manager && unitOk(c.unitId))) return forbidden();
      if (c.status !== "ACTIVE") return bad("classId", "turma desativada");
      return { kind: "CLASS" as const, classId: c.id, modalityId: null, unitId: c.unitId, recipients: 8 };
    }
    case "MODALITY": {
      if (!b.modalityId || !b.unitId) return bad(b.modalityId ? "unitId" : "modalityId", "obrigatório");
      if (!manager || !unitOk(b.unitId)) return forbidden();
      if (!modalityCatalog.some((m) => m.id === b.modalityId) || !units.some((u) => u.id === b.unitId)) return missing();
      return { kind: "MODALITY" as const, classId: null, modalityId: b.modalityId, unitId: b.unitId, recipients: 15 };
    }
    case "UNIT": {
      if (!b.unitId) return bad("unitId", "obrigatório");
      if (!manager || !unitOk(b.unitId)) return forbidden();
      if (!units.some((u) => u.id === b.unitId)) return missing();
      return { kind: "UNIT" as const, classId: null, modalityId: null, unitId: b.unitId, recipients: 25 };
    }
    case "STUDENTS": {
      const ids = b.studentIds ?? [];
      if (!b.unitId) return bad("unitId", "obrigatório");
      if (!batchIds(ids)) return bad("studentIds", "de 1 a 100, sem repetir");
      if (!units.some((u) => u.id === b.unitId)) return missing();
      if (!manager || !unitOk(b.unitId)) return forbidden();
      const found = ids.map((id) => mockStudents.find((s) => s.id === id));
      if (found.some((s) => !s)) return missing();
      const n = found.findIndex((s) => !(mockEnrollments[s!.id]?.modalities ?? []).some((m) => m.status === "ACTIVE" && m.unitId === b.unitId));
      if (n >= 0) return bad(`studentIds[${n}]`, `${found[n]!.name}: sem modalidade ativa na unidade`);
      return { kind: "STUDENTS" as const, classId: null, modalityId: null, unitId: b.unitId, recipients: ids.length };
    }
    case "ORGANIZATION":
      return manager ? { kind: "ORGANIZATION" as const, classId: null, modalityId: null, unitId: null, recipients: 40 } : forbidden();
    default:
      return bad("targetKind", "destino inválido");
  }
};
// Validações comuns ao POST e ao PUT do comunicado; devolve a resposta de erro ou os valores prontos.
const announcementCheck = (body: AnnouncementBody) => {
  const fieldBad = (field: string, message: string) => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
  const channelsBad = announcementChannelsBad(body);
  if (channelsBad) return channelsBad;
  if (typeof body.type !== "string" || !ANNOUNCEMENT_TYPES.includes(body.type)) return fieldBad("type", "tipo de comunicado inválido");
  const title = (body.title ?? "").trim();
  if (title.length < 1 || title.length > 120) return fieldBad("title", "de 1 a 120 caracteres");
  const text = body.body ?? "";
  if (text.trim().length < 1 || text.length > 2000) return fieldBad("body", "de 1 a 2000 caracteres");
  if (/\]\((?!https?:\/\/)[^)]*\)/i.test(text)) return fieldBad("body", "só links http ou https");
  if (body.pinnedUntil && (!ANNOUNCEMENT_DAY.test(body.pinnedUntil) || body.pinnedUntil < isoDay(new Date()))) return fieldBad("pinnedUntil", "hoje ou depois");
  let when = new Date();
  if (body.sendAt) {
    when = new Date(body.sendAt);
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) return fieldBad("sendAt", "precisa ser no futuro");
  }
  // RNF-53 (issue 658, D2): o agendado sai até o início do fato (a aula ou o primeiro dia sem aula), no fuso de São Paulo.
  if (body.aboutDate && !ANNOUNCEMENT_DAY.test(body.aboutDate)) return fieldBad("aboutDate", "use AAAA-MM-DD");
  if (body.aboutTime && (!/^\d{2}:\d{2}$/.test(body.aboutTime) || !body.aboutDate)) return fieldBad("aboutTime", "use HH:MM, com aboutDate");
  if (body.sendAt) {
    const day = body.noClassDayId ? mockNoClassDays.find((d) => d.id === body.noClassDayId)?.startsOn : undefined;
    const starts = [body.aboutDate && `${body.aboutDate}T${body.aboutTime ?? "00:00"}:00-03:00`, day && `${day}T00:00:00-03:00`].filter(Boolean).map((s) => Date.parse(s as string));
    if (starts.some((s) => when.getTime() > s)) return fieldBad("sendAt", "precisa ser antes do início do fato");
  }
  if (body.imageName?.trim()) return fieldBad("imageName", "comunicado não tem imagem");
  const target = announcementTarget(body);
  if (target instanceof Response) return target;
  return { when, title, target };
};
// Notificações (RF-NOT-01, #84), em memória: uma lista do vínculo ativo. Professor recebe lista vazia; Aluno e Responsável, 403; só o Coordenador muda "receber tudo".
type MockNotification = { id: string; unitId: string | null; type: string; createdAt: string; readAt: string | null; refType: string; refId: string | null; params: Record<string, unknown> };
const notificationAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const initialNotifications = (): MockNotification[] => [
  { id: "00000000-0000-0000-0000-000000000a01", unitId: ADMIN_UNIT, type: "PAYMENT_RECEIVED", createdAt: notificationAgo(1), readAt: null, refType: "charge", refId: "00000000-0000-0000-0000-000000000b01", params: { studentName: "Maria Souza", amountCents: 15000 } },
  { id: "00000000-0000-0000-0000-000000000a02", unitId: ADMIN_UNIT, type: "PAYMENT_PROOF", createdAt: notificationAgo(2), readAt: null, refType: "payment_proof", refId: "00000000-0000-0000-0000-000000000b02", params: { studentName: "João Lima", amountCents: 15000 } },
  { id: "00000000-0000-0000-0000-000000000a03", unitId: ADMIN_UNIT, type: "EMAIL_PROBLEM", createdAt: notificationAgo(3 * 1440), readAt: new Date().toISOString(), refType: "student", refId: "00000000-0000-0000-0000-000000000b03", params: {} },
  { id: "00000000-0000-0000-0000-000000000a04", unitId: null, type: "INVITE_PENDING", createdAt: notificationAgo(4 * 1440), readAt: null, refType: "invite", refId: "00000000-0000-0000-0000-000000000b04", params: { personName: "Carla", role: "ADMINISTRATOR", recordId: "00000000-0000-0000-0000-000000000042" } },
  { id: "00000000-0000-0000-0000-000000000a05", unitId: ADMIN_UNIT, type: "STUDENT_MAJORITY", createdAt: notificationAgo(9 * 1440), readAt: null, refType: "student", refId: "00000000-0000-0000-0000-000000000b06", params: { studentName: "Ana Prado" } },
];
let mockNotifications = initialNotifications();
let notificationReceiveAll = false;
const notificationAccess = () => {
  if (!loggedIn) return unauthenticated();
  return isPortal() ? error(403, "FORBIDDEN", "Sem permissão.") : null;
};
const notificationDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const notificationGroup = (iso: string) => {
  const days = Math.round((Date.parse(notificationDay(new Date().toISOString())) - Date.parse(notificationDay(iso))) / 86_400_000);
  return days <= 0 ? "TODAY" : days <= 6 ? "WEEK" : days < 30 ? "OLDER" : null;
};
const visibleNotifications = () => (activeRole() === "TEACHER" ? [] : mockNotifications.filter((n) => notificationGroup(n.createdAt) !== null));
const unreadNotifications = () => visibleNotifications().filter((n) => n.readAt === null).length;
// Assinatura da plataforma (issue 127): em memória, valores fictícios em centavos. O Coordenador vê tudo; o Administrador só a situação e o aviso (RN-ASS-09).
const initialSubscriptionInvoices = () => [
  { id: "00000000-0000-0000-0000-000000000a02", cycleStart: "2026-12-01", cycleEnd: "2027-01-01", dueDate: "2026-12-20", baseCents: 15000, discountCents: 0, totalCents: 15000, status: "OPEN", paidAt: null as string | null, paymentMethod: null as string | null },
  { id: "00000000-0000-0000-0000-000000000a01", cycleStart: "2026-11-01", cycleEnd: "2026-12-01", dueDate: "2026-11-11", baseCents: 25000, discountCents: 0, totalCents: 25000, status: "PAID", paidAt: "2026-11-05T12:00:00Z" as string | null, paymentMethod: "PIX" as string | null },
];
let subscriptionInvoices = initialSubscriptionInvoices();
let subscriptionStatus = "ACTIVE";
/** Só para teste: põe a assinatura do mock numa situação (a volta ao ACTIVE é o reset do mock). */
export const setMockSubscriptionStatus = (status: string) => void (subscriptionStatus = status);
// Dados de cobrança (RF-ASS-01, issue 128): titular, documento e e-mail das faturas moram na assinatura, não na organização.
const initialSubscriptionBilling = { holderName: null as string | null, holderDocument: null as string | null, billingEmail: null as string | null };
let subscriptionBilling = { ...initialSubscriptionBilling };
// Tentativas de fatura pela página do provedor, pelo id; a fatura fica paga pelo simulador.
const invoiceAttempts = new Map<string, { id: string; invoiceId: string; status: "CREATED" | "APPROVED"; result: "PAID" | "WAITING" | "NOT_COMPLETED"; amountCents: number; checkoutUrl: string; expiresAt: string; boleto: { dueOn: string; url: string } | null; method: string | null; paidAt: string | null }>();
const subscriptionAccess = (full: boolean) => {
  if (!loggedIn) return unauthenticated();
  const role = activeRole();
  return role === "COORDINATOR" || (!full && role === "ADMINISTRATOR") ? null : error(403, "FORBIDDEN", "Sem permissão.");
};
const subscriptionNotice = () => (["OVERDUE", "READ_ONLY", "SUSPENDED", "CANCELED", "CLOSED"].includes(subscriptionStatus) ? subscriptionStatus : null);
export const routes: Route[] = [
  // RNF-61: registro da tela que quebrou; o código mostrado é o começo deste traceId.
  { method: "post", path: "/client-errors", resolver: () => (loggedIn ? new HttpResponse(null, { status: 204, headers: { "X-Trace-Id": "5f0c2a9e-0000-4000-8000-000000000000" } }) : unauthenticated()) },
  // RF-COM-04 (issue 925): histórico de e-mails, da organização e de um aluno; Coordenador e Administrador.
  { method: "get", path: "/emails", resolver: ({ request }) => emailHistory(request.url) },
  { method: "get", path: "/audit", resolver: ({ request }) => auditList(request.url) },
  { method: "get", path: "/audit/filters", resolver: () => auditFilters() },
  { method: "get", path: "/audit/export", resolver: ({ request }) => auditExport(request.url) },
  { method: "get", path: "/audit/{id}", resolver: ({ params }) => auditDetail(String(params.id)) },
  {
    method: "get",
    path: "/students/{id}/emails",
    resolver: ({ request, params }) => {
      const s = studentFor(params.id as string);
      if (s instanceof Response) return s;
      const addresses = [s.email, ...(s.minor ? s.guardians.map((g) => g.email) : [])].filter((e): e is string => !!e);
      return emailHistory(request.url, addresses);
    },
  },
  {
    method: "get",
    path: "/notifications",
    resolver: ({ request }) => {
      const denied = notificationAccess();
      if (denied) return denied;
      const p = new URL(request.url).searchParams;
      const filter = p.get("filter") ?? "all";
      if (filter !== "all" && filter !== "unread") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "filter", message: "all ou unread" }]);
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      if (!Number.isInteger(page) || page < 1) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "page", message: "deve ser 1 ou maior" }]);
      if (![25, 50, 100].includes(size)) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "size", message: "deve ser 25, 50 ou 100" }]);
      const items = visibleNotifications()
        .filter((n) => filter === "all" || n.readAt === null)
        .map((n) => ({ ...n, group: notificationGroup(n.createdAt), unitName: units.find((u) => u.id === n.unitId)?.name ?? null }))
        .filter((n) => n.group !== null)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return HttpResponse.json({ items: items.slice((page - 1) * size, page * size), unreadCount: unreadNotifications(), page, size, total: items.length });
    },
  },
  {
    method: "get",
    path: "/notifications/unread-count",
    resolver: () => notificationAccess() ?? HttpResponse.json({ count: unreadNotifications() }),
  },
  {
    method: "post",
    path: "/notifications/read-all",
    resolver: () => {
      const denied = notificationAccess();
      if (denied) return denied;
      const changed = unreadNotifications();
      const now = new Date().toISOString();
      mockNotifications = mockNotifications.map((n) => (n.readAt === null ? { ...n, readAt: now } : n));
      return HttpResponse.json({ changed });
    },
  },
  {
    method: "post",
    path: "/notifications/{id}/read",
    resolver: ({ params }) => {
      const denied = notificationAccess();
      if (denied) return denied;
      const found = visibleNotifications().find((n) => n.id === params.id);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      if (found.readAt === null) mockNotifications = mockNotifications.map((n) => (n.id === found.id ? { ...n, readAt: new Date().toISOString() } : n));
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    method: "get",
    path: "/notifications/preferences",
    resolver: () => {
      const denied = notificationAccess();
      if (denied) return denied;
      const coordinator = activeRole() === "COORDINATOR";
      return HttpResponse.json({ receiveAll: coordinator && notificationReceiveAll, canReceiveAll: coordinator });
    },
  },
  {
    method: "put",
    path: "/notifications/preferences",
    resolver: async ({ request }) => {
      const denied = notificationAccess();
      if (denied) return denied;
      if (activeRole() !== "COORDINATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const input = (await request.json()) as { receiveAll?: unknown };
      if (typeof input.receiveAll !== "boolean") return error(422, "UNPROCESSABLE", "Não foi possível processar.", [{ field: "receiveAll", message: "deve ser verdadeiro ou falso" }]);
      notificationReceiveAll = input.receiveAll;
      return HttpResponse.json({ receiveAll: notificationReceiveAll, canReceiveAll: true });
    },
  },
  {
    method: "post",
    path: "/auth/login",
    resolver: async ({ request }) => {
      const { email, password } = (await request.json()) as { email?: string; password?: string };
      // "limite@exemplo.com": trava com horário de liberação (#445); senha "limite" em outro e-mail: 429 sem horário.
      if (email === "limite@exemplo.com") return locked();
      if (password === "limite") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      if (password === "errada") return error(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
      const account = accounts[email ?? ""];
      if (account?.twoFactor.enabled) return secondStep(account.account.email);
      loggedIn = true;
      newOnboardingSession();
      current = account ?? (email === many.account.email ? { ...many } : session);
      if (email !== many.account.email) rememberLogin(email);
      return HttpResponse.json(sessionView(current));
    },
  },
  // RN-ACE-30: a resposta do pedido é a mesma para qualquer e-mail; "limite@exemplo.com" está travado e "pedidos@exemplo.com" passou do limite de pedidos.
  {
    method: "post",
    path: "/auth/login/code/request",
    resolver: async ({ request }) => {
      const { email } = (await request.json()) as { email?: string };
      if (email === "limite@exemplo.com") return locked();
      if (email === "pedidos@exemplo.com") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      return HttpResponse.json({ message: "Se este e-mail for de aluno ou responsável, o código chega em instantes. Ele vale 10 minutos." });
    },
  },
  // Código válido: 123456. Com as duas etapas, o autenticador é sempre pedido, também em computador confiável.
  {
    method: "post",
    path: "/auth/login/code",
    resolver: async ({ request }) => {
      const { email, code } = (await request.json()) as { email?: string; code?: string };
      if (email === "limite@exemplo.com") return locked();
      if (code !== "123456") return error(401, "INVALID_LOGIN_CODE", "Código inválido ou vencido.");
      const account = accounts[email ?? ""];
      if (account?.twoFactor.enabled) return askCode(account.account.email);
      loggedIn = true;
      newOnboardingSession();
      current = account ?? session;
      rememberLogin(email);
      return HttpResponse.json(sessionView(current));
    },
  },
  {
    method: "post",
    path: "/auth/login/two-factor",
    resolver: async ({ request }) => {
      const { ticket, code, trustComputer } = (await request.json()) as { ticket?: string; code?: string; trustComputer?: boolean };
      if (!ticketAccount || ticket !== "bilhete") return error(401, "TWO_FACTOR_TICKET_INVALID", "Verificação vencida.");
      if (code === "limite") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      if (!code || !VALID_CODES.includes(code)) return error(401, "INVALID_TWO_FACTOR_CODE", "Código inválido.");
      loggedIn = true;
      current = accounts[ticketAccount] ?? session;
      if (trustComputer && canTrust(ticketAccount)) trustThisComputer(ticketAccount);
      ticketAccount = null;
      backupRemaining = 8;
      replacePending = false;
      return HttpResponse.json(sessionView(current));
    },
  },
  {
    method: "post",
    path: "/auth/logout",
    resolver: () => {
      loggedIn = false;
      rememberLogin();
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    method: "post",
    path: "/auth/two-factor/setup",
    resolver: () =>
      !loggedIn
        ? unauthenticated()
        : current.twoFactor.enabled
          ? error(409, "CONFLICT", "As duas etapas já estão ligadas.")
          : HttpResponse.json({ secret: "JBSWY3DPEHPK3PXP", otpauthUri: "otpauth://totp/ctcore:ana%40exemplo.com?secret=JBSWY3DPEHPK3PXP&issuer=ctcore" }),
  },
  {
    method: "post",
    path: "/auth/two-factor/enable",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const { code } = (await request.json()) as { code?: string };
      if (code !== "123456") return error(401, "INVALID_TWO_FACTOR_CODE", "Código inválido.");
      current = { ...current, twoFactor: { ...current.twoFactor, enabled: true, enabledAt: new Date().toISOString() } };
      backupRemaining = 10;
      return HttpResponse.json(backupCodes());
    },
  },
  {
    method: "delete",
    path: "/auth/two-factor",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const { password, code } = (await request.json()) as { password?: string; code?: string };
      if (password === "limite") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      if (password === "errada") return error(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
      if (!code || !VALID_CODES.includes(code)) return error(401, "INVALID_TWO_FACTOR_CODE", "Código inválido.");
      if (sessionView(current).twoFactor.required) return error(403, "FORBIDDEN", "Sem permissão.");
      current = { ...current, twoFactor: { ...current.twoFactor, enabled: false, enabledAt: null } };
      forgetComputers(current.account.email);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    method: "post",
    path: "/auth/two-factor/backup-codes",
    resolver: async () => {
      if (!loggedIn) return unauthenticated();
      if (!current.twoFactor.enabled) return error(409, "CONFLICT", "Duas etapas desligadas.");
      backupRemaining = 10;
      return HttpResponse.json(backupCodes());
    },
  },
  // Troca de aparelho (RF-ACE-04): senha e código atual abrem o pedido; o código do app novo (123456) conclui.
  {
    method: "post",
    path: "/auth/two-factor/replace",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      if (!current.twoFactor.enabled) return error(409, "CONFLICT", "Duas etapas desligadas.");
      const { password, code } = (await request.json()) as { password?: string; code?: string };
      if (password === "limite") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      if (password === "errada") return error(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
      if (!code || !VALID_CODES.includes(code)) return error(401, "INVALID_TWO_FACTOR_CODE", "Código inválido.");
      if (code !== "123456") backupRemaining -= 1; // o código de reserva usado é gasto
      replacePending = true;
      return HttpResponse.json({ secret: "NOVOAPARELHOFAKE", otpauthUri: "otpauth://totp/ctcore:ana%40exemplo.com?secret=NOVOAPARELHOFAKE&issuer=ctcore" });
    },
  },
  {
    method: "post",
    path: "/auth/two-factor/replace/confirm",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      if (!current.twoFactor.enabled || !replacePending) return error(409, "CONFLICT", "Não há troca pendente.");
      const { code } = (await request.json()) as { code?: string };
      if (code !== "123456") return error(401, "INVALID_TWO_FACTOR_CODE", "Código inválido.");
      replacePending = false;
      forgetComputers(current.account.email);
      return new HttpResponse(null, { status: 204 });
    },
  },
  // Baixar meus dados (RF-LGP-01): só com vínculo de gestão ativo; dados fictícios.
  {
    method: "get",
    path: "/auth/data-export",
    resolver: () => {
      const denied = profileAccess();
      if (denied) return denied;
      const organization = current.links[0].organizationName;
      return HttpResponse.json(
        {
          generatedAt: new Date().toISOString(),
          account: { name: current.account.name, email: current.account.email, phone: current.account.phone ?? null, photo: null },
          links: current.links.map((l) => ({ organization: l.organizationName, role: l.role, status: "ACTIVE", startsOn: l.startsOn, endsOn: null, units: l.unitNames })),
          consents: {
            termAcceptances: [
              { organization, kind: "ENROLLMENT", event: "ACCEPTED", version: 1, at: "2026-01-10T12:00:00Z" },
              { organization, kind: "TERMS", event: "ACCEPTED", version: 2, at: "2026-10-05T12:00:00Z" },
            ],
            modalityConfirmations: [],
            emailPreferences: [],
            teacherDirectory: [],
          },
          access: {
            attempts: [{ at: "2026-11-20T12:00:00Z", result: "SUCCESS", ip: "203.0.113" }],
            sessions: [{ device: "Chrome em Windows", createdAt: "2026-11-20T12:00:00Z", lastUsedAt: "2026-11-20T13:00:00Z", endedAt: null, ip: "203.0.113" }],
            trustedComputers: trustedOf(current.account.email).map(({ device, createdAt, expiresAt, lastUsedAt }) => ({ device, createdAt, expiresAt, lastUsedAt })),
          },
        },
        { headers: { "Content-Disposition": 'attachment; filename="meus-dados-ctcore.json"' } },
      );
    },
  },
  {
    method: "post",
    path: "/auth/reauth",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const { action, password, code } = (await request.json()) as { action?: string; password?: string; code?: string };
      if (!action) return error(400, "VALIDATION_ERROR", "Dados inválidos.");
      if (password === "limite") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      if (password === "errada") return error(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
      if (current.twoFactor.enabled && (!code || !VALID_CODES.includes(code))) return error(401, "INVALID_TWO_FACTOR_CODE", "Código inválido.");
      return HttpResponse.json({ reauthToken: "token-de-confirmacao", expiresAt: new Date(Date.now() + 5 * 60_000).toISOString() });
    },
  },
  {
    method: "post",
    path: "/auth/password",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const { currentPassword, newPassword } = (await request.json()) as { currentPassword?: string; newPassword?: string };
      if (currentPassword === "limite") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      if (currentPassword === "errada") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "currentPassword", message: "A senha atual está incorreta." }]);
      if (newPassword === "Password1") return error(400, "PASSWORD_LEAKED", "Senha conhecida demais.");
      if (!newPassword || !isStrongPassword(newPassword)) return error(400, "PASSWORD_WEAK", "Senha fraca.");
      sessions = sessions.filter((s) => s.current);
      forgetComputers(current.account.email);
      return new HttpResponse(null, { status: 204 });
    },
  },
  // Troca de e-mail (RN-ACE-15): senha "errada" 401, "limite" 429; com as duas etapas, código válido 123456; o link "valido" confirma, outro é 410.
  {
    method: "post",
    path: "/auth/email-change",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const { newEmail, password, code } = (await request.json()) as { newEmail?: string; password?: string; code?: string };
      if (!newEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail) || newEmail.toLowerCase() === current.account.email) {
        return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "newEmail", message: "Informe outro e-mail válido." }]);
      }
      if (password === "limite") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      if (password === "errada") return error(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
      if (current.twoFactor.enabled && (!code || !VALID_CODES.includes(code))) return error(401, "INVALID_TWO_FACTOR_CODE", "Código inválido.");
      return new HttpResponse(null, { status: 202 });
    },
  },
  {
    method: "post",
    path: "/auth/email-change/{code}/confirm",
    resolver: ({ params }) => {
      if (!loggedIn) return unauthenticated();
      if (params.code !== "valido") return error(410, "EMAIL_CHANGE_INVALID", "Link inválido.");
      current = { ...current, account: { ...current.account, email: "novo@exemplo.com" } };
      return new HttpResponse(null, { status: 204 });
    },
  },
  // Preferência de e-mail (RN-COM-13): só vínculo de portal; gestão 403; valor não booleano 422.
  {
    method: "get",
    path: "/auth/email-preferences",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      return isPortal() ? HttpResponse.json({ announcements: announcementEmail }) : error(403, "FORBIDDEN", "Sem permissão.");
    },
  },
  {
    method: "put",
    path: "/auth/email-preferences",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      if (!isPortal()) return error(403, "FORBIDDEN", "Sem permissão.");
      const body = (await request.json()) as { announcements?: unknown };
      if (typeof body.announcements !== "boolean") return error(422, "UNPROCESSABLE", "Informe verdadeiro ou falso.");
      announcementEmail = body.announcements;
      return HttpResponse.json({ announcements: announcementEmail });
    },
  },
  // Sessões da conta (RF-ACE-04): a atual e mais uma, em outro aparelho.
  {
    method: "get",
    path: "/auth/sessions",
    resolver: () => (loggedIn ? HttpResponse.json(sessions) : unauthenticated()),
  },
  {
    method: "get",
    path: "/auth/activity",
    resolver: () => (loggedIn ? HttpResponse.json(accountActivity) : unauthenticated()),
  },
  {
    method: "delete",
    path: "/auth/sessions",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      sessions = sessions.filter((s) => s.current);
      forgetComputers(current.account.email);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    method: "delete",
    path: "/auth/sessions/{id}",
    resolver: ({ params }) => {
      if (!loggedIn) return unauthenticated();
      const found = sessions.find((s) => s.id === params.id);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      if (found.current) return error(409, "SESSION_CURRENT", "Esta é a sessão em uso.");
      sessions = sessions.filter((s) => s.id !== params.id);
      forgetComputers(current.account.email);
      return new HttpResponse(null, { status: 204 });
    },
  },
  // Computadores confiáveis (RN-ACE-31): listar e deixar de confiar.
  {
    method: "get",
    path: "/auth/trusted-computers",
    resolver: () =>
      loggedIn
        ? HttpResponse.json(trustedOf(current.account.email).map(({ here, ...computer }) => ({ ...computer, current: here })))
        : unauthenticated(),
  },
  {
    method: "delete",
    path: "/auth/trusted-computers/{id}",
    resolver: ({ params }) => {
      if (!loggedIn) return unauthenticated();
      const list = trustedOf(current.account.email);
      if (!list.some((c) => c.id === params.id)) return error(404, "NOT_FOUND", "Não encontrado.");
      trustedComputers[current.account.email] = list.filter((c) => c.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    method: "get",
    path: "/auth/invitations/{code}",
    resolver: ({ params }) => {
      const invite = invites[String(params.code)];
      if (!invite) return gone(String(params.code));
      return HttpResponse.json({ ...invite, role: "ADMINISTRATOR", organizationId: "00000000-0000-0000-0000-000000000003", expiresAt: "2026-12-31T15:30:00Z" });
    },
  },
  {
    method: "post",
    path: "/auth/invitations/{code}/accept",
    resolver: async ({ params, request }) => {
      const code = String(params.code);
      const invite = invites[code];
      if (!invite) return gone(code);
      const { password } = (await request.json()) as { password?: string };
      if (invite.existingAccount) {
        if (password === "limite") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
        if (password === "errada") return error(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
        if (accounts[invite.email]?.twoFactor.enabled) return secondStep(invite.email);
      } else {
        if (password === "Password1") return error(400, "PASSWORD_LEAKED", "Senha conhecida demais.");
        if (!password || !isStrongPassword(password)) return error(400, "PASSWORD_WEAK", "Senha fraca.");
      }
      loggedIn = true;
      current = session;
      return HttpResponse.json(sessionView(session));
    },
  },
  {
    method: "post",
    path: "/auth/password-reset",
    resolver: async ({ request }) => {
      const { email } = (await request.json()) as { email?: string };
      if (email === "limite@exemplo.com") return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      return HttpResponse.json({ message: "Se esse e-mail tiver uma conta, você vai receber um link em instantes." });
    },
  },
  // Links de recuperação: "valido" aceita senha forte; "duas-etapas" também, e pede o código; "fraca" e "vazada" sempre dão 400; outro código (ex.: "vencido") é 410.
  {
    method: "post",
    path: "/auth/password-reset/{code}",
    resolver: async ({ params, request }) => {
      const code = String(params.code);
      if (!["valido", "duas-etapas", "fraca", "vazada"].includes(code)) return error(410, "RESET_LINK_INVALID", "Link inválido.");
      const { password } = (await request.json()) as { password?: string };
      if (code === "vazada" || password === "Password1") return error(400, "PASSWORD_LEAKED", "Senha conhecida demais.");
      if (code === "fraca" || !password || !isStrongPassword(password)) return error(400, "PASSWORD_WEAK", "Senha fraca.");
      if (code === "duas-etapas") {
        loggedIn = false; // a senha nova encerra todas as sessões; a próxima só depois do código
        forgetComputers("duas@exemplo.com");
        return askCode("duas@exemplo.com");
      }
      loggedIn = true;
      current = session;
      return HttpResponse.json(sessionView(session));
    },
  },
  {
    method: "get",
    path: "/auth/session",
    resolver: () => (loggedIn ? HttpResponse.json(sessionView(current)) : error(401, "UNAUTHENTICATED", "Sem sessão.")),
  },
  // RF-PNL-01: Início da plataforma; só a equipe (sessão com `platform`) lê, os demais recebem 403.
  {
    method: "get",
    path: "/platform/overview",
    resolver: () => (loggedIn && (current as { platform?: unknown }).platform ? HttpResponse.json(platformOverview) : error(403, "FORBIDDEN", "Sem permissão.")),
  },
  // RF-PNL-02: lista de organizações da plataforma; só a equipe lê, os demais recebem 403.
  {
    method: "get",
    path: "/platform/organizations",
    resolver: ({ request }) => {
      if (!loggedIn || !(current as { platform?: unknown }).platform) return error(403, "FORBIDDEN", "Sem permissão.");
      const { status, body } = platformOrganizationList(new URL(request.url).searchParams);
      return HttpResponse.json(body, { status });
    },
  },
  // RF-PNL-03: ficha de uma organização; só a equipe lê (403 aos demais), id desconhecido é 404.
  {
    method: "get",
    path: "/platform/organizations/{id}",
    resolver: ({ params }) => {
      if (!loggedIn || !(current as { platform?: unknown }).platform) return error(403, "FORBIDDEN", "Sem permissão.");
      const { status, body } = platformOrganizationDetail(String(params.id));
      return HttpResponse.json(body, { status });
    },
  },
  // RF-AJU-04: marca de novidades vistas da conta da sessão; só avança; data inválida 400.
  {
    method: "put",
    path: "/auth/news-seen",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const { until } = (await request.json().catch(() => ({}))) as { until?: unknown };
      if (!isCalendarDate(until) || Number.isNaN(Date.parse(until))) return error(400, "VALIDATION_ERROR", "Data inválida.", [{ field: "until", message: "data inválida" }]);
      const seen = current.account.newsSeenUntil;
      if (!seen || seen < until) current = { ...current, account: { ...current.account, newsSeenUntil: until } };
      return new HttpResponse(null, { status: 204 });
    },
  },
  // RF-PNL-04: ações da equipe sobre a organização (as regras estão em platformAction).
  ...(
    [
      ["post", "courtesy"],
      ["post", "discount"],
      ["put", "discount"],
      ["delete", "discount"],
      ["post", "suspension"],
      ["delete", "suspension"],
      ["post", "cancellation"],
      ["post", "refund"],
      ["post", "coordinator-invite/resend"],
      ["post", "coordination-transfer"],
      ["put", "features/{key}"],
    ] as const
  ).map(([method, tail]) => ({
    method,
    path: `/platform/organizations/{id}/${tail}`,
    resolver: async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      const role = (current as { platform?: { role: "OWNER" | "SUPPORT" } | null }).platform?.role;
      if (!loggedIn || !role) return error(403, "FORBIDDEN", "Sem permissão.");
      const body = method === "delete" ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
      const real = tail.startsWith("features") ? `features/${String(params.key)}` : method === "delete" && tail === "discount" ? "end-discount" : tail;
      const r = platformAction(role, method.toUpperCase(), String(params.id), real, body, new URL(request.url).searchParams.get("discountId"));
      return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
    },
  })),
  // RF-PNL-08: avisos e notas de versão do painel (só o Dono; as regras estão em platformNotices.ts) e a leitura da gestão.
  ...(
    [
      ["get", "/platform/notices", "notices"],
      ["post", "/platform/notices", "notices"],
      ["put", "/platform/notices/{id}", "notices"],
      ["post", "/platform/notices/{id}/end", "end"],
      ["get", "/platform/release-notes", "notes"],
      ["post", "/platform/release-notes", "notes"],
      ["put", "/platform/release-notes/{id}", "notes"],
      ["delete", "/platform/release-notes/{id}", "notes"],
    ] as const
  ).map(([method, path, kind]) => ({
    method,
    path,
    resolver: async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      const role = loggedIn ? (current as { platform?: { role: string } | null }).platform?.role : undefined;
      const body = method === "get" || method === "delete" ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
      const id = params.id ? String(params.id) : null;
      const r = kind === "notes" ? platformReleaseNotes(role, method.toUpperCase(), id, body) : platformNotices(role, method.toUpperCase(), id, kind === "end", body);
      return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
    },
  })),
  // RF-PNL-05: catálogo de modalidades do painel (só o Dono; as regras estão em platformCatalog.ts).
  ...(
    [
      ["get", "/platform/modalities"],
      ["post", "/platform/modalities"],
      ["put", "/platform/modalities/{id}/default-levels"],
      ["post", "/platform/modality-requests/{id}/dismissal"],
    ] as const
  ).map(([method, path]) => ({
    method,
    path,
    resolver: async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      const role = loggedIn ? (current as { platform?: { role: string } | null }).platform?.role : undefined;
      const body = method === "get" ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
      const r = platformCatalog(role, method.toUpperCase(), path, params.id ? String(params.id) : null, body);
      return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
    },
  })),
  // RF-PNL-11: equipe da plataforma (só o Dono; as regras estão em platformTeam.ts).
  ...(
    [
      ["get", "/platform/staff"],
      ["post", "/platform/staff"],
      ["post", "/platform/staff/{id}/deactivation"],
    ] as const
  ).map(([method, path]) => ({
    method,
    path,
    resolver: async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      const role = loggedIn ? (current as { platform?: { role: string } | null }).platform?.role : undefined;
      const body = method === "get" ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
      const r = platformTeam(role, method.toUpperCase(), params.id ? String(params.id) : null, body);
      return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
    },
  })),
  // RF-PNL-14: recuperar o acesso de uma conta (só o Dono; as regras estão em platformAccounts.ts).
  ...(["/platform/accounts/lookup", "/platform/accounts/{id}/two-factor/reset"] as const).map((path) => ({
    method: "post" as const,
    path,
    resolver: async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      if (!loggedIn) return unauthenticated();
      const role = (current as { platform?: { role: string } | null }).platform?.role;
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const r = platformAccounts(role, params.id ? String(params.id) : null, body, request.headers.get("X-Reauth-Token"));
      return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
    },
  })),
  // RF-PNL-07: modelos no painel, leitura pública e novo aceite do Coordenador (as regras estão em platformDocuments.ts).
  ...(
    [
      ["get", "/platform/documents"],
      ["get", "/platform/documents/{kind}"],
      ["post", "/platform/documents/{kind}/versions"],
    ] as const
  ).map(([method, path]) => ({
    method,
    path,
    resolver: async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      const role = loggedIn ? (current as { platform?: { role: string } | null }).platform?.role : undefined;
      const body = method === "post" ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {};
      const r = platformDocuments(role, method.toUpperCase(), params.kind ? String(params.kind) : null, body);
      return HttpResponse.json(r.body as object, { status: r.status });
    },
  })),
  {
    method: "get",
    path: "/public/documents/{kind}",
    resolver: ({ params }: { params: Record<string, unknown> }) => {
      const r = publicDocument(String(params.kind));
      return HttpResponse.json(r.body as object, { status: r.status });
    },
  },
  ...(["get", "post"] as const).map((method) => ({
    method,
    path: "/organization/platform-terms",
    resolver: async ({ request }: { request: Request }) => {
      const body = method === "post" ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {};
      const r = platformTerms(loggedIn ? activeRole() : undefined, current.account.email, method.toUpperCase(), body);
      return HttpResponse.json(r.body as object, { status: r.status });
    },
  })),
  { method: "get", path: "/public/prices", resolver: () => HttpResponse.json(publicPrices()) },
  // RF-PNL-06: preços da assinatura no painel (só o Dono; as regras estão em platformPrices.ts).
  ...(
    [
      ["get", "/platform/prices"],
      ["post", "/platform/prices"],
      ["delete", "/platform/prices/{id}"],
    ] as const
  ).map(([method, path]) => ({
    method,
    path,
    resolver: async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      const role = loggedIn ? (current as { platform?: { role: string } | null }).platform?.role : undefined;
      const body = method === "post" ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {};
      const r = platformPrices(role, method.toUpperCase(), params.id ? String(params.id) : null, body);
      return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
    },
  })),
  // RF-PNL-12: cupons do painel (só o Dono; as regras estão em platformCoupons.ts).
  ...(
    [
      ["get", "/platform/coupons"],
      ["post", "/platform/coupons"],
      ["put", "/platform/coupons/{id}"],
      ["post", "/platform/coupons/{id}/deactivation"],
    ] as const
  ).map(([method, path]) => ({
    method,
    path,
    resolver: async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
      const role = loggedIn ? (current as { platform?: { role: string } | null }).platform?.role : undefined;
      const body = method === "get" ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
      const r = platformCoupons(role, method.toUpperCase(), params.id ? String(params.id) : null, path.endsWith("deactivation"), body);
      return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
    },
  })),
  {
    method: "get",
    path: "/notices/active",
    resolver: () => (loggedIn && ["COORDINATOR", "ADMINISTRATOR", "TEACHER"].includes(activeRole() ?? "") ? HttpResponse.json(platformActiveNotices()) : loggedIn ? error(403, "FORBIDDEN", "Sem permissão.") : unauthenticated()),
  },
  {
    method: "get",
    path: "/release-notes",
    resolver: () => (loggedIn && ["COORDINATOR", "ADMINISTRATOR", "TEACHER"].includes(activeRole() ?? "") ? HttpResponse.json(platformPublishedNotes()) : loggedIn ? error(403, "FORBIDDEN", "Sem permissão.") : unauthenticated()),
  },
  // Perfil da própria conta (RF-ACE-04): só com vínculo de gestão ativo.
  {
    method: "put",
    path: "/auth/profile",
    resolver: async ({ request }) => {
      const denied = profileAccess();
      if (denied) return denied;
      const body = (await request.json()) as { name?: string | null; phone?: string | null };
      const name = body.name?.trim() ?? "";
      if (!name || [...name].length > 120) return profileInvalid("name", "de 1 a 120 caracteres");
      const phone = body.phone?.trim() ?? "";
      if (phone && !isValidPhone(phone)) return profileInvalid("phone", "telefone inválido");
      return saveAccount({ name, phone: phone ? normalizePhone(phone) : null });
    },
  },
  {
    // O corpo multipart é lido como texto (como na foto do professor); o mock só guarda que existe uma foto.
    method: "put",
    path: "/auth/profile/photo",
    resolver: async ({ request }) => {
      const denied = profileAccess();
      if (denied) return denied;
      const raw = await request.text();
      if (!raw.includes('name="file"') || raw.length > 5 * 1024 * 1024) return profileInvalid("file", "arquivo inválido");
      return saveAccount({ photoUrl: MOCK_LOGO });
    },
  },
  {
    method: "delete",
    path: "/auth/profile/photo",
    resolver: () => profileAccess() ?? saveAccount({ photoUrl: null }),
  },
  {
    method: "put",
    path: "/auth/session/link",
    resolver: async ({ request }) => {
      if (!loggedIn) return error(401, "UNAUTHENTICATED", "Sem sessão.");
      const { linkId } = (await request.json()) as { linkId?: string };
      if (!current.links.some((l) => l.id === linkId)) return error(404, "LINK_NOT_FOUND", "Vínculo não encontrado.");
      current = { ...current, activeLinkId: linkId ?? null };
      return HttpResponse.json(sessionView(current));
    },
  },
  {
    method: "get",
    path: "/permissions",
    resolver: () =>
      loggedIn
        ? HttpResponse.json({ permissions: mockPermissions(activeRole(), sessionKeys()), functions: MANAGEMENT_ROLES.includes(activeRole() ?? "") ? mockFunctions() : {} })
        : unauthenticated(),
  },
  {
    method: "get",
    path: "/organization",
    resolver: () => organizationAccess(false) ?? HttpResponse.json(organization),
  },
  {
    method: "patch",
    path: "/organization",
    resolver: async ({ request }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      const missing = precondition(request);
      if (missing) return missing;
      const body = (await request.json()) as { name?: string; rules?: Record<string, unknown> } & Partial<
        Record<(typeof LINK_KEYS)[number], string | null>
      >;
      const name = (body.name ?? "").trim();
      const fields: { field: string; message: string }[] = [];
      if (!name || name.length > 120) fields.push({ field: "name", message: "entre 1 e 120 caracteres" });
      for (const key of LINK_KEYS) if (!isWebLink(body[key])) fields.push({ field: key, message: "URL inválida (use http:// ou https://)" });
      if (body.rules) {
        for (const [key, min, max] of ruleRanges) {
          const value = body.rules[key];
          if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) fields.push({ field: `rules.${key}`, message: `use um valor de ${min} a ${max}` });
        }
        const retention = body.rules.formerStudentRetentionMonths;
        if (![3, 6, 12, organization.rules.formerStudentRetentionMonths].includes(retention as number)) fields.push({ field: "rules.formerStudentRetentionMonths", message: "use 3, 6 ou 12 meses" });
        if (typeof body.rules.notifyGraduation !== "boolean") fields.push({ field: "rules.notifyGraduation", message: "obrigatório" });
      }
      if (fields.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", fields);
      const stale = precondition(request, organization.version);
      if (stale) return stale;
      const rules = body.rules ? (body.rules as typeof organization.rules) : organization.rules;
      const links = Object.fromEntries(LINK_KEYS.map((key) => [key, (body[key] ?? "").trim() || null])) as Record<(typeof LINK_KEYS)[number], string | null>;
      const next = { ...organization, name, rules, ...links };
      const changed =
        next.name !== organization.name ||
        JSON.stringify(rules) !== JSON.stringify(organization.rules) ||
        LINK_KEYS.some((key) => next[key] !== organization[key]);
      // Issue 1268: a academia tem um nome só; a unidade muda junto.
      const unit = academyUnit();
      const renamed = name !== organization.name;
      organization = changed ? { ...next, version: organization.version + 1, lastChange: changedNow() } : organization;
      if (unit && renamed) {
        unit.name = name;
        if (unitDetails[unit.id]) unitDetails[unit.id].name = name;
      }
      return HttpResponse.json(organization);
    },
  },
  {
    method: "put",
    path: "/organization/logo",
    resolver: async ({ request }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      // O corpo multipart é lido como texto: o parser do Node não aceita o File do jsdom nos testes.
      const raw = await request.text();
      if (!raw.includes('name="file"') || raw.length < 20 || raw.length > 5 * 1024 * 1024) {
        return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "file", message: "arquivo inválido" }]);
      }
      organization = { ...organization, logoUrl: MOCK_LOGO, lastChange: changedNow() };
      return HttpResponse.json(organization);
    },
  },
  {
    method: "delete",
    path: "/organization/logo",
    resolver: () => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      organization = { ...organization, logoUrl: null, lastChange: changedNow() };
      return HttpResponse.json(organization);
    },
  },
  {
    // RF-ORG-06 / RN-ORG-06: só o Coordenador; "admin@alfa.test" é um Administrador elegível. Sem keepAsAdministrator o antigo Coordenador sai
    // da gestão e a sessão acaba; com ele o vínculo ativo vira Administrador.
    method: "post",
    path: "/organization/coordination-transfer",
    resolver: async ({ request }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      if (!request.headers.get("X-Reauth-Token")) return error(403, "REAUTH_REQUIRED", "Confirme sua senha para continuar.");
      const { email, confirmation, keepAsAdministrator = false } = (await request.json()) as { email?: string; confirmation?: string; keepAsAdministrator?: boolean };
      if ((confirmation ?? "").trim().toUpperCase() !== "TRANSFERIR") {
        return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "confirmation", message: "digite TRANSFERIR" }]);
      }
      const target = (email ?? "").trim().toLowerCase();
      if (target !== TRANSFER_TARGET && !staff.some((x) => x.role === "ADMINISTRATOR" && x.status === "ACTIVE" && x.email === target)) {
        return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "email", message: "informe um Auxiliar ativo da academia" }]);
      }
      if (!keepAsAdministrator) {
        loggedIn = false;
        rememberLogin();
      } else {
        current = {
          ...current,
          links: current.links.map((l) => (l.id === current.activeLinkId ? { ...l, role: "ADMINISTRATOR" as const, unitIds: [academyUnit()!.id] as never[] } : l)),
        };
      }
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    method: "get",
    path: "/organization/admin-two-factor",
    resolver: () => organizationAccess(true) ?? HttpResponse.json(adminTwoFactor),
  },
  {
    method: "put",
    path: "/organization/admin-two-factor",
    resolver: async ({ request }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      const { required } = (await request.json()) as { required?: unknown };
      if (typeof required !== "boolean") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "required", message: "obrigatório (verdadeiro ou falso)" }]);
      if (required !== adminTwoFactor.required) adminTwoFactor = { required, lastChange: changedNow() };
      return HttpResponse.json(adminTwoFactor);
    },
  },
  {
    method: "get",
    path: "/modalities",
    resolver: () => {
      const denied = organizationAccess(false);
      if (denied) return denied;
      const canManage = activeRole() === "COORDINATOR";
      return HttpResponse.json(modalityCatalog.map((m) => modalityView(m, canManage)));
    },
  },
  {
    // "Boxe" simula modalidade em uso (2 turmas, 3 alunos): desativar responde 409 MODALITY_IN_USE.
    method: "put",
    path: "/modalities/{id}/activation",
    resolver: async ({ request, params }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      const found = modalityCatalog.find((m) => m.id === params.id);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      const { active } = (await request.json()) as { active?: boolean };
      if (typeof active !== "boolean") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "active", message: "obrigatório" }]);
      if (!active && found.name === "Boxe" && activeModalities.has(found.id)) {
        return error(409, "MODALITY_IN_USE", "Em uso.", [
          { field: "activeClasses", message: "2" },
          { field: "activeStudents", message: "3" },
          { field: "class", message: "Boxe Noite" },
          { field: "class", message: "Boxe Noturno" },
        ]);
      }
      // Ativar oferece na unidade da academia; desativar retira.
      const unitId = academyUnit()!.id;
      const offered = unitModalities.get(unitId) ?? new Set<string>();
      if (active) offered.add(found.id);
      else offered.delete(found.id);
      unitModalities.set(unitId, offered);
      if (active) {
        activeModalities.add(found.id);
        turnedOff.delete(found.id);
        if (!graduations.has(found.id)) graduations.set(found.id, { enabled: false, requireOriginProof: false, levels: found.name === "Jiu-Jitsu" ? jiuJitsuDefault() : [] });
      } else {
        activeModalities.delete(found.id);
        turnedOff.add(found.id);
      }
      return HttpResponse.json(modalityView(found, true));
    },
  },
  {
    // RF-MOD-03: só as modalidades ativas da organização; a marcação fica guardada se a organização desativar e voltar.
    method: "get",
    path: "/units/{unitId}/modalities",
    resolver: ({ params }) => {
      const denied = unitSettingsAccess(String(params.unitId));
      if (denied) return denied;
      const offered = unitModalities.get(String(params.unitId)) ?? new Set<string>();
      const unit = String(params.unitId);
      const items = modalityCatalog
        .filter((m) => activeModalities.has(m.id))
        .map((m) => ({
          ...m,
          offered: offered.has(m.id),
          graduationEnabled: graduationOf(m.id).enabled,
          classCount: mockClasses.filter((c) => c.unitId === unit && c.modalityId === m.id && c.status === "ACTIVE").length,
          planCount: mockPlans.filter((p) => p.unitId === unit && modalityCatalog[p.modalityIndex].id === m.id && p.status === "ACTIVE").length,
        }));
      return HttpResponse.json({ canManage: true, items });
    },
  },
  {
    method: "put",
    path: "/units/{unitId}/modalities/{modalityId}",
    resolver: async ({ request, params }) => {
      const unitId = String(params.unitId);
      const denied = unitSettingsAccess(unitId);
      if (denied) return denied;
      const found = modalityCatalog.find((m) => m.id === params.modalityId && activeModalities.has(m.id));
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      const { offered } = (await request.json()) as { offered?: boolean };
      if (typeof offered !== "boolean") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "offered", message: "obrigatório" }]);
      // RN-MOD-06: desmarcar com turma ativa da modalidade na unidade é recusado e lista as turmas.
      const blocking = mockClasses.filter((c) => c.unitId === unitId && c.modalityId === found.id && c.status === "ACTIVE").sort((a, b) => a.name.localeCompare(b.name));
      if (!offered && unitModalities.get(unitId)?.has(found.id) && blocking.length > 0) return error(409, "UNIT_MODALITY_IN_USE", "Há turmas ativas.", blocking.flatMap((c) => [{ field: "class", message: c.name }, { field: "classStudents", message: String(c.scenario?.activeStudents ?? c.blocking ?? 0) }]));
      const set = unitModalities.get(unitId) ?? new Set<string>();
      if (offered) set.add(found.id);
      else set.delete(found.id);
      unitModalities.set(unitId, set);
      return HttpResponse.json({
        ...found,
        offered,
        graduationEnabled: graduationOf(found.id).enabled,
        classCount: mockClasses.filter((c) => c.unitId === unitId && c.modalityId === found.id && c.status === "ACTIVE").length,
        planCount: mockPlans.filter((p) => p.unitId === unitId && modalityCatalog[p.modalityIndex].id === found.id && p.status === "ACTIVE").length,
      });
    },
  },
  {
    method: "get",
    path: "/modalities/{id}/graduation",
    resolver: ({ params }) => {
      const denied = organizationAccess(false);
      if (denied) return denied;
      if (!modalityCatalog.some((m) => m.id === params.id)) return error(404, "NOT_FOUND", "Não encontrado.");
      if (!activeModalities.has(params.id as string)) return error(409, "MODALITY_NOT_ACTIVE", "A modalidade não está ativa.");
      return HttpResponse.json({ ...graduationOf(params.id as string), canManage: activeRole() === "COORDINATOR", catalogLevels: catalogLevelsOf(params.id as string) });
    },
  },
  {
    method: "put",
    path: "/modalities/{id}/graduation",
    resolver: async ({ request, params }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      const id = params.id as string;
      if (!modalityCatalog.some((m) => m.id === id)) return error(404, "NOT_FOUND", "Não encontrado.");
      if (!activeModalities.has(id)) return error(409, "MODALITY_NOT_ACTIVE", "A modalidade não está ativa.");
      const body = (await request.json()) as { enabled?: boolean; requireOriginProof?: boolean; levels?: Partial<MockLevel>[] };
      const bad = (field: string, message: string) => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
      if (typeof body.enabled !== "boolean") return bad("enabled", "obrigatório");
      if (!Array.isArray(body.levels) || body.levels.length > 30) return bad("levels", "no máximo 30 níveis");
      if (body.enabled && body.levels.length === 0) return bad("levels", "inclua ao menos um nível para ligar a graduação");
      const key = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      const seen = new Set<string>();
      for (const [i, l] of body.levels.entries()) {
        const name = l.name?.trim() ?? "";
        if (name.length < 2 || name.length > 40) return bad(`levels[${i}].name`, "de 2 a 40 caracteres");
        if (seen.has(key(name))) return bad(`levels[${i}].name`, "nome repetido");
        seen.add(key(name));
        if (!/^#[0-9A-Fa-f]{6}$/.test(l.color ?? "")) return bad(`levels[${i}].color`, "use o formato #RRGGBB");
      }
      const saved: MockGraduation = {
        enabled: body.enabled,
        requireOriginProof: body.requireOriginProof === true,
        levels: body.levels.map((l) => ({ id: l.id ?? crypto.randomUUID(), name: l.name!.trim(), color: l.color!, secondaryColor: l.secondaryColor ?? null, maxDegree: l.maxDegree ?? 0, minAge: l.minAge ?? null, maxAge: l.maxAge ?? null, kids: l.kids === true })),
      };
      graduations.set(id, saved);
      return HttpResponse.json({ ...saved, canManage: true, catalogLevels: catalogLevelsOf(id) });
    },
  },
  {
    method: "get",
    path: "/modalities/requests",
    resolver: () => organizationAccess(false) ?? HttpResponse.json(modalityRequests),
  },
  {
    method: "post",
    path: "/modalities/requests",
    resolver: async ({ request }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      const body = (await request.json()) as { name?: string; note?: string | null };
      const name = body.name?.trim() ?? "";
      const note = body.note?.trim() || null;
      if (name.length < 2 || name.length > 60) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "name", message: "de 2 a 60 caracteres" }]);
      if (note && note.length > 300) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "note", message: "no máximo 300 caracteres" }]);
      const key = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      if (modalityCatalog.some((m) => key(m.name) === key(name))) return error(409, "ALREADY_IN_CATALOG", "Esta modalidade já existe no catálogo. Ative-a na lista.");
      if (modalityRequests.some((r) => r.status === "OPEN" && key(r.name) === key(name))) {
        return error(409, "REQUEST_ALREADY_OPEN", "Você já pediu esta modalidade e o pedido ainda está aberto.");
      }
      const created = { id: crypto.randomUUID(), name, note, status: "OPEN", createdAt: new Date().toISOString() };
      modalityRequests = [created, ...modalityRequests];
      return HttpResponse.json(created, { status: 201 });
    },
  },
  {
    method: "get",
    path: "/organization/terms/{kind}",
    resolver: ({ params }) => {
      const denied = organizationAccess(false);
      if (denied) return denied;
      const kind = params.kind as string;
      if (!(kind in TERMS_TEMPLATES)) return error(404, "NOT_FOUND", "Não encontrado.");
      const reachable = kind !== "ENROLLMENT" ? [] : units.filter((u) => u.active && (activeRole() !== "ADMINISTRATOR" || u.id === ADMIN_UNIT));
      const preview = reachable.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((u) => termUnit(u.id)).map(({ id, name, header, missing }) => ({ id, name, header, missing }));
      const stored = termsCurrent(kind);
      return HttpResponse.json({ canManage: activeRole() === "COORDINATOR", current: { ...stored, body: fillTerm(stored.body, TERM_NOUNS) }, versions: termsVersions[kind], units: preview });
    },
  },
  {
    method: "post",
    path: "/organization/terms/{kind}/versions",
    resolver: async ({ request, params }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      const kind = params.kind as string;
      if (!(kind in TERMS_TEMPLATES)) return error(404, "NOT_FOUND", "Não encontrado.");
      const input = (await request.json()) as { body?: string; reaccept?: boolean };
      const text = input.body?.trim() ?? "";
      if (text.length < 20 || text.length > 20000) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "body", message: "de 20 a 20000 caracteres" }]);
      if (/[{}]/.test(text)) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "body", message: "não use chaves { }" }]);
      if (typeof input.reaccept !== "boolean") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "reaccept", message: "obrigatório" }]);
      if (text === fillTerm(termsCurrent(kind).body, TERM_NOUNS).trim()) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "body", message: "igual ao texto atual" }]);
      const created = { version: termsCurrent(kind).version + 1, body: text, reaccept: input.reaccept, publishedAt: new Date().toISOString(), publishedBy: current.account.name, acceptances: 0 };
      termsVersions[kind] = [created, ...termsVersions[kind]];
      return HttpResponse.json(created, { status: 201 });
    },
  },
  {
    method: "get",
    path: "/age-ranges",
    resolver: () => organizationAccess(false) ?? HttpResponse.json({ canManage: activeRole() === "COORDINATOR", items: sortedAgeRanges(), lastChange: AGE_RANGE_LAST_CHANGE }),
  },
  {
    method: "post",
    path: "/age-ranges",
    resolver: async ({ request }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      const checked = checkAgeRange((await request.json()) as AgeRangeInput, null);
      if (checked instanceof Response) return checked;
      ageRanges = [...ageRanges, checked];
      return HttpResponse.json(withUsage(checked), { status: 201 });
    },
  },
  {
    method: "put",
    path: "/age-ranges/{id}",
    resolver: async ({ request, params }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      if (!ageRanges.some((r) => r.id === params.id)) return error(404, "NOT_FOUND", "Não encontrado.");
      const checked = checkAgeRange((await request.json()) as AgeRangeInput, params.id as string);
      if (checked instanceof Response) return checked;
      ageRanges = ageRanges.map((r) => (r.id === params.id ? checked : r));
      // RNF-54 (item 653): o nome gerado dos planos acompanha o nome novo da faixa.
      mockPlans = mockPlans.map((p) => (p.ageRangeId === params.id ? { ...p, name: planName(p.modalityIndex, p.weeklyFrequency, p.ageRangeId) } : p));
      return HttpResponse.json(withUsage(checked));
    },
  },
  {
    method: "delete",
    path: "/age-ranges/{id}",
    resolver: ({ params }) => {
      const denied = organizationAccess(true);
      if (denied) return denied;
      if (!ageRanges.some((r) => r.id === params.id)) return error(404, "NOT_FOUND", "Não encontrado.");
      ageRanges = ageRanges.filter((r) => r.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RF-PAG-01: a conta de recebimento em uso (simulador); a referência da conta não existe aqui.
    method: "get",
    path: "/payment-accounts",
    resolver: () => paymentAccountAccess() ?? HttpResponse.json(paymentAccounts.filter((a) => a.isDefault).map(paymentAccountView)),
  },
  {
    // Conectar ou trocar: a conta nova passa a ser a em uso; o apelido é do servidor.
    method: "post",
    path: "/payment-accounts",
    resolver: () => {
      const denied = paymentAccountAccess();
      if (denied) return denied;
      let nickname = "Mercado Pago";
      for (let n = 2; paymentAccounts.some((x) => x.nickname === nickname); n++) nickname = `Mercado Pago ${n}`;
      for (const x of paymentAccounts) x.isDefault = false;
      const account = { id: crypto.randomUUID(), nickname, ...connectedNow(), isDefault: true };
      paymentAccounts = [...paymentAccounts, account];
      return HttpResponse.json(paymentAccountView(account), { status: 201 });
    },
  },
  {
    method: "post",
    path: "/payment-accounts/{id}/connection",
    resolver: ({ params }) => {
      const denied = paymentAccountAccess(String(params.id));
      if (denied) return denied;
      const account = paymentAccounts.find((x) => x.id === params.id)!;
      Object.assign(account, connectedNow());
      return HttpResponse.json(paymentAccountView(account));
    },
  },
  {
    // Com a reautenticação (RN-ACE-21); conta já caída, 409.
    method: "delete",
    path: "/payment-accounts/{id}/connection",
    resolver: ({ request, params }) => {
      const denied = paymentAccountAccess(String(params.id));
      if (denied) return denied;
      const account = paymentAccounts.find((x) => x.id === params.id)!;
      if (account.status !== "CONNECTED") return error(409, "CONFLICT", "Conflito.");
      if (!request.headers.get("X-Reauth-Token")) return error(403, "REAUTH_REQUIRED", "Confirme sua senha para continuar.");
      Object.assign(account, { status: "DISCONNECTED", statusAt: new Date().toISOString(), connectedBy: null });
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    method: "get",
    path: "/payment-accounts/online-payment",
    resolver: () => paymentAccountAccess() ?? HttpResponse.json({ enabled: onlinePayment }),
  },
  {
    method: "put",
    path: "/payment-accounts/online-payment",
    resolver: async ({ request }) => {
      const denied = paymentAccountAccess();
      if (denied) return denied;
      const { enabled } = (await request.json()) as { enabled?: unknown };
      if (typeof enabled !== "boolean") return error(422, "UNPROCESSABLE", "Não foi possível processar.", [{ field: "enabled", message: "informe se usa o pagamento online" }]);
      onlinePayment = enabled;
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RF-ASS-01 (RN-ASS-09): o Coordenador vê a assinatura inteira; o Administrador, só a situação e o aviso.
    method: "get",
    path: "/subscription",
    resolver: () => {
      const denied = subscriptionAccess(false);
      if (denied) return denied;
      if (activeRole() !== "COORDINATOR") return HttpResponse.json({ status: subscriptionStatus, notice: subscriptionNotice() });
      return HttpResponse.json({
        status: subscriptionStatus, notice: subscriptionNotice(), cycleStart: "2026-12-01", cycleEnd: "2027-01-01", discount: null, exportDays: 30, billing: subscriptionBilling,
        nextInvoice: { baseCents: 15000, discountCents: 0, totalCents: 15000, dueDate: "2027-01-11" },
        courtesyUntil: null, exportUntil: subscriptionStatus === "CANCEL_SCHEDULED" || subscriptionStatus === "CANCELED" ? "2027-01-31" : null,
      });
    },
  },
  {
    // RF-ASS-02: faturas, só o Coordenador.
    method: "get",
    path: "/subscription/invoices",
    resolver: () => subscriptionAccess(true) ?? HttpResponse.json(subscriptionInvoices),
  },
  {
    // RF-ASS-02 (RN-ASS-06, issue 1005): abre a página do provedor para a fatura em aberto; exige Idempotency-Key.
    method: "post",
    path: "/subscription/invoices/{id}/payments",
    resolver: async ({ request, params }) => {
      const denied = subscriptionAccess(true);
      if (denied) return denied;
      const key = request.headers.get("Idempotency-Key");
      if (!key) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "Idempotency-Key", message: "obrigatório" }]);
      const invoice = subscriptionInvoices.find((i) => i.id === String(params.id));
      if (!invoice) return error(404, "NOT_FOUND", "Não encontrado.");
      if (invoice.status !== "OPEN") return error(409, "CHARGE_NOT_PAYABLE", "Esta fatura não pode ser paga.");
      const attempt = {
        id: key, invoiceId: invoice.id, status: "CREATED" as const, result: "WAITING" as const, amountCents: invoice.totalCents, checkoutUrl: "/simulador/pagamento/demo",
        expiresAt: new Date(Date.now() + LINK_VALIDITY_MS).toISOString(), boleto: null, method: null, paidAt: null,
      };
      const state = invoiceAttempts.get(key) ?? invoiceAttempts.set(key, attempt).get(key)!;
      openSimulatedCheckout({ amountCents: invoice.totalCents, methods: ["PIX", "CREDIT_CARD", "DEBIT_CARD", "BOLETO", "MP_BALANCE"], returnUrl: `/configuracoes/assinatura?aba=faturas&pagamento=${key}&resultado=` }, (payment) => {
        if (payment.status === "APPROVED") {
          const paidAt = new Date().toISOString();
          Object.assign(invoice, { status: "PAID", paidAt, paymentMethod: payment.method, boleto: null });
          subscriptionStatus = "ACTIVE";
          Object.assign(state, { status: "APPROVED", result: "PAID", method: payment.method, paidAt, boleto: null });
        } else if (payment.status === "REFUSED") state.result = "NOT_COMPLETED";
        else if (payment.status === "PENDING" && payment.boletoDueOn) {
          const boleto = { dueOn: payment.boletoDueOn, url: "/simulador/pagamento/demo", outdated: false };
          Object.assign(invoice, { boleto });
          Object.assign(state, { result: "WAITING", boleto });
        }
      });
      return HttpResponse.json({ attemptId: key, checkoutUrl: state.checkoutUrl });
    },
  },
  {
    method: "get",
    path: "/subscription/payments/{attemptId}",
    resolver: ({ params }) => subscriptionAccess(true) ?? (invoiceAttempts.has(String(params.attemptId)) ? HttpResponse.json(invoiceAttempts.get(String(params.attemptId))) : error(404, "NOT_FOUND", "Não encontrado.")),
  },
  {
    // RF-ASS-01 (issue 128): dados de cobrança; documento só com dígitos, campos vazios limpam.
    method: "put",
    path: "/subscription/billing",
    resolver: async ({ request }) => {
      const denied = subscriptionAccess(true);
      if (denied) return denied;
      const body = (await request.json()) as { holderName?: string | null; holderDocument?: string | null; billingEmail?: string | null };
      const holderName = (body.holderName ?? "").trim() || null;
      const document = (body.holderDocument ?? "").trim() || null;
      const billingEmail = (body.billingEmail ?? "").trim() || null;
      const fields: { field: string; message: string }[] = [];
      if (holderName !== null && holderName.length > 160) fields.push({ field: "holderName", message: "no máximo 160 caracteres" });
      if (document !== null && !isValidCpfOrCnpj(document)) fields.push({ field: "holderDocument", message: "CPF ou CNPJ inválido" });
      if (billingEmail !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail)) fields.push({ field: "billingEmail", message: "e-mail inválido" });
      if (fields.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", fields);
      subscriptionBilling = { holderName, holderDocument: document ? onlyDigits(document) : null, billingEmail };
      return HttpResponse.json(subscriptionBilling);
    },
  },
  {
    // RF-ASS-03 (RN-ASS-10): cancela com a reautenticação e a palavra CANCELAR; vale até o fim do ciclo, com 30 dias para exportar.
    method: "post",
    path: "/subscription/cancel",
    resolver: async ({ request }) => {
      const denied = subscriptionAccess(true);
      if (denied) return denied;
      if (!request.headers.get("X-Reauth-Token")) return error(403, "REAUTH_REQUIRED", "Confirme sua senha para continuar.");
      const body = (await request.json()) as { confirmation?: string };
      if (String(body.confirmation ?? "").trim().toUpperCase() !== "CANCELAR") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "confirmation", message: "digite CANCELAR" }]);
      if (subscriptionStatus === "CANCEL_SCHEDULED") return error(409, "CONFLICT", "Conflito.");
      subscriptionStatus = "CANCEL_SCHEDULED";
      return HttpResponse.json({ accessUntil: "2027-01-01", exportUntil: "2027-01-31" });
    },
  },
  {
    // RF-INI-01: Início do Coordenador. Números fictícios fixos da unidade da academia.
    method: "get",
    path: "/home/coordinator",
    resolver: () => {
      const denied = unitsAccess();
      if (denied) return denied;
      const chosen = units.filter((u) => u.active).sort((a, b) => a.name.localeCompare(b.name));
      const zero = { activeStudents: 0, receivedCents: 0, receivedPreviousCents: 0, overdueCents: 0, overdueCount: 0, dueTodayCount: 0, pendingProofs: 0, blockingSoonCount: 0, unpaidStudentsCount: 0, openRequests: 0, termPendingCount: 0, incompleteCount: 0, emailProblemCount: 0 };
      const fixed: Record<string, typeof zero> = {
        "00000000-0000-0000-0000-000000000021": { activeStudents: 128, receivedCents: 1845000, receivedPreviousCents: 1710000, overdueCents: 287500, overdueCount: 17, dueTodayCount: 4, pendingProofs: 3, ...blockCounts(), openRequests: 2, termPendingCount: 5, incompleteCount: 7, emailProblemCount: 1 },
      };
      const rows = chosen.map((u) => ({ id: u.id, name: u.name, ...(fixed[u.id] ?? zero), classesWithoutHeadCount: classesWithoutHeadCount(u.id) }));
      const sum = (k: keyof typeof zero) => rows.reduce((total, r) => total + r[k], 0);
      return HttpResponse.json({
        activeStudents: sum("activeStudents"),
        receivedCents: sum("receivedCents"),
        receivedPreviousCents: sum("receivedPreviousCents"),
        refundedCents: 0,
        monthDueCents: rows.length ? 3200000 : 0,
        studentsIn: rows.length ? 9 : 0,
        studentsOut: rows.length ? 3 : 0,
        overdueCents: sum("overdueCents"),
        overdueCount: sum("overdueCount"),
        termPendingCount: sum("termPendingCount"),
        incompleteCount: sum("incompleteCount"),
        emailProblemCount: sum("emailProblemCount"),
        units: rows,
        deletionRequests: [{ id: "00000000-0000-0000-0000-0000000000d1", requestedAt: new Date(Date.now() - 5 * 86_400_000).toISOString(), dueAt: new Date(Date.now() + 10 * 86_400_000).toISOString(), students: [{ id: "00000000-0000-0000-0000-0000000000e1", name: "Bruno Lima" }] }],
      });
    },
  },
  {
    // RF-CAD-05: Primeiros passos; só Coordenador e Administrador.
    method: "get",
    path: "/home/getting-started",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const reach = units.filter((u) => u.active && (role === "COORDINATOR" || u.id === ADMIN_UNIT));
      return HttpResponse.json({ steps: reach.length ? gettingStartedSteps(role, reach[0].id) : [] });
    },
  },
  {
    // RF-INI-02: Início do Administrador. Números fixos para a unidade do Administrador; aulas de hoje das turmas e avulsas do simulado (data local, como /agenda);
    // os demais perfis: 403.
    method: "get",
    path: "/home/administrator",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      if (activeRole() !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const chosen = units.filter((u) => u.active && u.id === ADMIN_UNIT);
      const today = todayLocal();
      const weekday = ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
      const lessons = chosen.flatMap((unit) => [
        ...mockClasses
          .filter((k) => k.status === "ACTIVE" && k.unitId === unit.id)
          .flatMap((c) => c.schedule.filter(([d]) => d === weekday).map(([wd, from, to]) => ({ lesson: applyEdit(mockLesson(c, unit, today, wd, from, to, today)) }))),
        ...mockAdhoc.filter((a) => a.unitId === unit.id && a.date === today).map((a) => ({ lesson: applyEdit(adhocLesson(a, today)) })),
      ]);
      const n = (value: number) => (chosen.length ? value : 0);
      const pendings = {
        overdueCount: 17, pendingProofs: 3, ...blockCounts(), openRequests: 2, termPendingCount: 5, incompleteCount: 7, emailProblemCount: 1,
      };
      return HttpResponse.json({
        receivedTodayCents: n(54000),
        refundedTodayCents: 0,
        receivedTodayCount: n(3),
        dueTodayCents: n(80000),
        dueTodayCount: n(4),
        termPendingCount: n(pendings.termPendingCount),
        incompleteCount: n(pendings.incompleteCount),
        emailProblemCount: n(pendings.emailProblemCount),
        units: chosen.map(({ id, name }) => ({ id, name, ...pendings, classesWithoutHeadCount: classesWithoutHeadCount(id) })),
        lessonsToday: lessons
          .sort((a, b) => a.lesson.startsAt.localeCompare(b.lesson.startsAt))
          .map(({ lesson: l }) => ({
            id: l.id, date: l.date, startsAt: l.startsAt, endsAt: l.endsAt, cancelled: l.status === "CANCELLED", status: l.status, class: l.class, title: l.title,
            unit: l.unit, modality: l.modality, teacher: l.teacher, activeStudents: l.activeStudents,
          })),
      });
    },
  },
  {
    // RF-INI-03: próxima aula e demais dos próximos 7 dias do Professor do simulado (TEACHER_ANA): titular ou auxiliar, avulsas dele e uma substituição
    // amanhã (sem atalho para abrir: o substituto só abre no dia). Só o Professor; os demais perfis 403.
    method: "get",
    path: "/home/teacher",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      if (activeRole() !== "TEACHER") return error(403, "FORBIDDEN", "Sem permissão.");
      const today = todayLocal();
      // 56 dias, a janela do gerador de aulas.
      const days = Array.from({ length: 56 }, (_, i) => addDays(today, i));
      const unit = units.find((u) => u.id === ADMIN_UNIT)!;
      const roster = (c: MockClass) =>
        (c.scenario?.roster ?? TEACHER_HOME_ROSTER).map((s, i) => ({ id: s.id, name: s.name, photoUrl: null, ...(SIMPLE_BELTS[i % 5] ?? { belt: null, beltColor: null, beltSecondaryColor: null, degree: 0 }) }));
      const shape = (l: ReturnType<typeof mockLesson> | ReturnType<typeof adhocLesson>, c: MockClass | undefined, substitute: boolean, canOpen: boolean) => {
        const students = c && l.status !== "CANCELLED" ? roster(c) : [];
        return {
          id: l.id, date: l.date, startsAt: l.startsAt, endsAt: l.endsAt, cancelled: l.status === "CANCELLED", class: l.class, title: l.title,
          unit: l.unit, modality: l.modality, substitute, replaces: substitute && c ? classRow(c).head : null, canOpen,
          activeStudents: c ? (c.scenario?.roster ?? TEACHER_HOME_ROSTER).length : 0, students: canOpen ? students : [], // RN-PRO-06
        };
      };
      const lessons = days.flatMap((date, i) => {
        const weekday = ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
        const own = mockClasses
          .filter((c) => c.status === "ACTIVE" && c.unitId === unit.id && (c.head === TEACHER_ANA || c.assistants.includes(TEACHER_ANA)))
          .flatMap((c) => c.schedule.filter(([d]) => d === weekday).map(([wd, from, to]) => shape(applyEdit(mockLesson(c, unit, date, wd, from, to, today)), c, false, true)));
        const adhoc = mockAdhoc.filter((a) => a.unitId === unit.id && a.date === date && a.teacherId === TEACHER_ANA).map((a) => shape(applyEdit(adhocLesson(a, today)), undefined, false, true));
        const sub = i === 1 ? mockClasses.filter((c) => c.status === "ACTIVE" && c.unitId === unit.id && c.head !== TEACHER_ANA && !c.assistants.includes(TEACHER_ANA)).slice(0, 1) : [];
        const subs = sub.map((c) => shape({ ...mockLesson(c, unit, date, weekday, "18:00", "19:00", today), status: "SCHEDULED" }, c, true, false));
        return [...own, ...adhoc, ...subs];
      });
      lessons.sort((a, b) => a.date.localeCompare(b.date) || a.startsAt.localeCompare(b.startsAt));
      const time = new Date().toTimeString().slice(0, 5);
      const next = lessons.find((l) => !l.cancelled && (l.date > today || l.endsAt > time)) ?? null;
      const week = lessons.filter((l) => l !== next && l.date <= addDays(today, 6)).map((l) => ({ ...l, activeStudents: undefined, students: undefined })); // o JSON omite undefined
      return HttpResponse.json({ next, week, unitCount: new Set([...(next ? [next] : []), ...week].map((l) => l.unit.id)).size });
    },
  },
  {
    // Issue 1268: a unidade da academia, com o nome da organização; a conta só vai a quem configura a unidade.
    method: "get",
    path: "/units/current",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR" && role !== "TEACHER") return error(403, "FORBIDDEN", "Sem permissão.");
      const unit = units.find((u) => u.active && (role === "COORDINATOR" || u.id === ADMIN_UNIT));
      if (!unit) return error(404, "NOT_FOUND", "Não encontrado.");
      const coverUrl = unitDetails[unit.id] ? (unitDetails[unit.id].coverPhoto?.url ?? null) : unit.id === ADMIN_UNIT ? MOCK_PHOTO : null;
      return HttpResponse.json({ id: unit.id, name: organization.name, coverUrl, paymentAccount: role === "TEACHER" ? null : unitDetail(unit.id).settings.paymentAccount });
    },
  },
  {
    method: "get",
    path: "/units/{id}",
    resolver: ({ params }) => {
      const denied = unitSettingsAccess(String(params.id));
      return denied ?? HttpResponse.json(unitDetail(String(params.id)));
    },
  },
  {
    // Substituição completa (D10). Valida o essencial como o servidor; a conexão do Mercado Pago não muda; o fuso vem do CEP.
    method: "put",
    path: "/units/{id}",
    resolver: async ({ request, params }) => {
      const id = String(params.id);
      const denied = unitSettingsAccess(id);
      if (denied) return denied;
      const missing = precondition(request);
      if (missing) return missing;
      const b = (await request.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      const s = (b.settings ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      const bad: { field: string; message: string }[] = [];
      if (b.cnpj && !isValidCpfOrCnpj(String(b.cnpj))) bad.push({ field: "cnpj", message: "CNPJ inválido" });
      const legalName = String(b.legalName ?? "").trim() || null;
      if (legalName && legalName.length > 160) bad.push({ field: "legalName", message: "no máximo 160 caracteres" });
      const about = String(b.about ?? "").trim() || null;
      if (about && about.length > ABOUT_MAX) bad.push({ field: "about", message: `no máximo ${ABOUT_MAX} caracteres` });
      const hours = (Array.isArray(b.openingHours) ? b.openingHours : []) as OpeningPeriod[];
      const hourProblem = openingHoursProblems(hours)[0];
      if (hourProblem) bad.push({ field: `openingHours[${hourProblem.index}]`, message: hourProblem.problem });
      if (s.pixKey && !/^([^@\s]+@[^@\s]+\.[^@\s]+|\+55\d{10,11}|\d{11}|\d{14}|[0-9a-f-]{36})$/i.test(String(s.pixKey))) bad.push({ field: "settings.pixKey", message: "chave Pix inválida" });
      if (typeof s.remindersEnabled !== "boolean") bad.push({ field: "settings.remindersEnabled", message: "obrigatório" });
      if (!Number.isInteger(s.remindersHour) || s.remindersHour < 0 || s.remindersHour > 23) bad.push({ field: "settings.remindersHour", message: "valor entre 0 e 23" });
      const reminderError = unitReminderError(s.reminders);
      if (reminderError) bad.push(reminderError);
      if (!Number.isInteger(s.trialLimit) || s.trialLimit < 1 || s.trialLimit > 3) bad.push({ field: "settings.trialLimit", message: "use um valor de 1 a 3" });
      const switchError = portalSwitchError(s.portalRequests);
      if (switchError) bad.push(switchError);
      const onlineError = onlineMethodsError(s.onlineMethods);
      if (onlineError) bad.push(onlineError);
      if (typeof s.pixKeyFallbackEnabled !== "boolean") bad.push({ field: "settings.pixKeyFallbackEnabled", message: s.pixKeyFallbackEnabled == null ? "obrigatório" : "use verdadeiro ou falso" });
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const stale = precondition(request, unitDetail(id).version);
      if (stale) return stale;
      const current = unitDetail(id);
      const next = {
        ...current,
        postalCode: b.postalCode ? String(b.postalCode).replace(/\D/g, "") : null,
        timezone: unitTimezone(b.postalCode ? String(b.postalCode).replace(/\D/g, "") : null),
        address: b.address || null,
        city: b.city || null,
        // CEP novo sem coordenadas: o simulador da porta devolve um ponto fixo.
        latitude: b.latitude ?? (b.postalCode && b.postalCode !== current.postalCode ? -23.5505 : null),
        longitude: b.longitude ?? (b.postalCode && b.postalCode !== current.postalCode ? -46.6333 : null),
        phone: b.phone || null,
        email: b.email || null,
        cnpj: b.cnpj ? String(b.cnpj).replace(/\D/g, "") : null,
        legalName,
        about,
        openingHours: [...hours].sort((x, y) => x.weekday - y.weekday || x.start.localeCompare(y.start)).map(({ weekday, start, end }) => ({ weekday, start, end })),
        settings: {
          ...current.settings,
          ...s,
          enrollmentFeeCents: s.enrollmentFeeEnabled ? s.enrollmentFeeCents : 0,
          pixKey: s.pixKey || null,
          paymentAccount: current.settings.paymentAccount,
          paymentAccountAt: current.settings.paymentAccountAt,
          paymentAccountBy: current.settings.paymentAccountBy,
          paymentChoice: current.settings.paymentChoice,
          paymentAccountId: current.settings.paymentAccountId,
          paymentAccountName: current.settings.paymentAccountName,
        },
      };
      const { version, lastChange, ...rest } = next;
      const { version: oldVersion, lastChange: oldLast, ...old } = current;
      void oldVersion;
      void oldLast;
      void lastChange;
      const saved = JSON.stringify(rest) !== JSON.stringify(old) ? { ...next, version: version + 1, lastChange: changedNow() } : current;
      unitDetails[id] = saved;
      Object.assign(units.find((u) => u.id === id)!, { city: saved.city });
      return HttpResponse.json(saved);
    },
  },
  // Fotos da unidade (issue 627): gravam na hora, sem subir a versão (D8); o corpo multipart é lido como texto, como na logo.
  {
    method: "put",
    path: "/units/{id}/photos/cover",
    resolver: async ({ request, params }) => {
      const id = String(params.id);
      const denied = unitSettingsAccess(id) ?? (await photoFileError(request));
      if (denied) return denied;
      return HttpResponse.json((unitDetails[id] = { ...unitDetail(id), coverPhoto: newPhoto(id), lastChange: changedNow() }));
    },
  },
  {
    method: "delete",
    path: "/units/{id}/photos/cover",
    resolver: ({ params }) => {
      const id = String(params.id);
      const denied = unitSettingsAccess(id);
      if (denied) return denied;
      const current = unitDetail(id);
      return HttpResponse.json(current.coverPhoto ? (unitDetails[id] = { ...current, coverPhoto: null, lastChange: changedNow() }) : current);
    },
  },
  {
    method: "post",
    path: "/units/{id}/photos",
    resolver: async ({ request, params }) => {
      const id = String(params.id);
      const denied = unitSettingsAccess(id) ?? (await photoFileError(request));
      if (denied) return denied;
      const current = unitDetail(id);
      if (current.photos.length >= 6) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "file", message: "no máximo 6 fotos da estrutura" }]);
      return HttpResponse.json((unitDetails[id] = { ...current, photos: [...current.photos, newPhoto(id)], lastChange: changedNow() }), { status: 201 });
    },
  },
  {
    method: "delete",
    path: "/units/{id}/photos/{photoId}",
    resolver: ({ params }) => {
      const id = String(params.id);
      const denied = unitSettingsAccess(id);
      if (denied) return denied;
      const current = unitDetail(id);
      if (!current.photos.some((p) => p.id === params.photoId)) return error(404, "NOT_FOUND", "Não encontrado.");
      return HttpResponse.json((unitDetails[id] = { ...current, photos: current.photos.filter((p) => p.id !== params.photoId), lastChange: changedNow() }));
    },
  },
  {
    // RN-MAT-25 (#894): endereço pelo CEP; a mesma tabela da versão simulada do servidor. Só Coordenador e Administrador; CEP sem 8 dígitos 400; não achado 404.
    method: "get",
    path: "/postal-codes/{cep}",
    resolver: ({ params }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const cep = String(params.cep).replace("-", "");
      if (!/^\d{8}$/.test(cep)) return error(400, "INVALID_POSTAL_CODE", "CEP inválido.");
      const found = POSTAL_CODES[cep];
      return found ? HttpResponse.json(found) : error(404, "POSTAL_CODE_NOT_FOUND", "Não achamos o CEP.");
    },
  },
  {
    // RF-PRO-01: Coordenador e Administrador; Professor e portal 403. Sem `status`, Ativos e Inativos; filtros combinam; size 25/50/100.
    method: "get",
    path: "/teachers",
    resolver: ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const p = new URL(request.url).searchParams;
      const bad: { field: string; message: string }[] = [];
      const status = p.get("status");
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      if (status !== null && !["ACTIVE", "INACTIVE"].includes(status)) bad.push({ field: "status", message: "valor inválido" });
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      bad.push(...multiBad(p, ["modalityId"]));
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const q = teacherKey((p.get("q") ?? "").trim());
      const modalityId = multi(p, "modalityId");
      const found = mockTeachers
        .filter((t) => role === "COORDINATOR" || t.units.some((u) => u.id === ADMIN_UNIT))
        .filter((t) => teacherKey(t.name).includes(q) && (!status || t.status === status))
        .filter((t) => !modalityId || t.modalities.some((m) => modalityId.includes(m.id)))
        .sort(listOrder(p, (t) => t.name, (t) => mockTeachers.indexOf(t)));
      // counts: ativos e ativos com acesso, no alcance, sem os filtros.
      const scope = mockTeachers
        .filter((t) => role === "COORDINATOR" || t.units.some((u) => u.id === ADMIN_UNIT))
        .filter((t) => t.status === "ACTIVE");
      const counts = { active: scope.length, withAccess: scope.filter((t) => t.access === "ACTIVE").length };
      return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length, counts });
    },
  },
  {
    // RF-TUR-01: Coordenador e Administrador (só as turmas da unidade dele); Professor e portal 403. Sem `status`, Ativas e Desativadas; filtros combinam.
    method: "get",
    path: "/classes",
    resolver: ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const p = new URL(request.url).searchParams;
      const bad: { field: string; message: string }[] = [];
      const status = p.get("status");
      const weekday = multi(p, "weekday");
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      if (status !== null && !["ACTIVE", "INACTIVE"].includes(status)) bad.push({ field: "status", message: "valor inválido" });
      if (weekday?.some((d) => !(Number.isInteger(Number(d)) && Number(d) >= 1 && Number(d) <= 7))) bad.push({ field: "weekday", message: "deve ser de 1 a 7" });
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      bad.push(...multiBad(p, ["modalityId", "teacherId", "ageRangeId", "weekday"]));
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const q = teacherKey((p.get("q") ?? "").trim());
      const modalityId = multi(p, "modalityId");
      const teacherId = multi(p, "teacherId");
      const ageRangeId = multi(p, "ageRangeId");
      const inReach = mockClasses.filter((c) => role === "COORDINATOR" || c.unitId === ADMIN_UNIT);
      // Contagem do subtítulo: o alcance, sem os filtros.
      const counts = { active: inReach.filter((c) => c.status === "ACTIVE").length, inactive: inReach.filter((c) => c.status === "INACTIVE").length };
      const found = inReach
        .map((c) => classRow(c))
        .filter((c) => teacherKey(c.name).includes(q) && (!status || c.status === status))
        .filter((c) => !modalityId || modalityId.includes(c.modality.id))
        .filter((c) => !teacherId || teacherId.includes(c.head.id) || c.assistants.some((a) => teacherId.includes(a.id)))
        .filter((c) => !ageRangeId || (c.ageRange && ageRangeId.includes(c.ageRange.id)))
        .filter((c) => !weekday || c.schedule.some((s) => weekday.includes(String(s.weekday))))
        .filter((c) => p.get("withoutActiveHead") !== "true" || c.withoutActiveHead)
        .sort(listOrder(p, (c) => c.name, (c) => mockClasses.findIndex((x) => x.id === c.id)));
      return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length, counts });
    },
  },
  {
    // RF-GRA-01: lista de graduações, resumo do filtro inteiro; Coordenador (todas as unidades) e Administrador (só a dele); demais 403.
    method: "get",
    path: "/graduations",
    resolver: ({ request }) => {
      const denied = graduationAccess();
      if (denied) return denied;
      const p = new URL(request.url).searchParams;
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const bad = [...multiBad(p, ["modalityId", "classId", "levelId"]), ...periodBad(p)];
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const q = teacherKey((p.get("q") ?? "").trim());
      const modalityId = multi(p, "modalityId"), classId = multi(p, "classId"), levelId = multi(p, "levelId");
      const from = p.get("from"), to = p.get("to");
      const found = graduationRows(activeRole()!)
        .filter((g) => teacherKey(g.student.name).includes(q))
        .filter((g) => !modalityId || modalityId.includes(g.modality.id))
        .filter((g) => !classId || classId.includes(g.trainingClass.id))
        .filter((g) => !levelId || levelId.includes(GRAD_LEVELS.find((l) => l.name === g.current.name)!.id))
        .filter((g) => (!from || g.achievedOn >= from) && (!to || g.achievedOn <= to));
      const summary = {
        graduations: found.length,
        degrees: found.filter((g) => g.previous?.name === g.current.name && g.current.degree > g.previous.degree).length,
        beltChanges: found.filter((g) => g.previous && g.previous.name !== g.current.name).length,
      };
      return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length, summary });
    },
  },
  {
    // RF-GRA-02: dados da janela de registro, por modalidade elegível.
    method: "get",
    path: "/graduations/context",
    resolver: ({ request }) => {
      const denied = graduationAccess();
      if (denied) return denied;
      const student = studentFor(new URL(request.url).searchParams.get("studentId") ?? "");
      if (student instanceof Response) return student;
      const modalities = registrationModalities(student.id)
        .filter((m) => activeRole() === "COORDINATOR" || m.unitId === ADMIN_UNIT)
        .map((m) => ({
          id: m.modalityId,
          name: modalityCatalog.find((c) => c.id === m.modalityId)!.name,
          today: isoDay(new Date()),
          current: currentGraduation(student.id, m.modalityId),
          levels: registrationLevels(m.modalityId),
          teachers: mockTeachers.filter((t) => t.status === "ACTIVE" && t.modalities.some((x) => x.id === m.modalityId)).map(({ id, name }) => ({ id, name })),
        }));
      return HttpResponse.json({ studentId: student.id, name: student.name, birthDate: student.birthDate, notifyDefault: organization.rules.notifyGraduation, modalities });
    },
  },
  {
    method: "post",
    path: "/graduations",
    resolver: async ({ request }) => graduationAccess() ?? registerGraduation(((await request.json().catch(() => ({}))) as Record<string, unknown>) ?? {}),
  },
  {
    // RF-GRA-03: dados da tela de lote, por turma.
    method: "get",
    path: "/graduations/batch-context",
    resolver: ({ request }) => {
      const denied = graduationAccess();
      if (denied) return denied;
      const klass = batchClass(new URL(request.url).searchParams.get("classId") ?? "");
      if (klass instanceof Response) return klass;
      return HttpResponse.json({
        class: { id: klass.id, name: klass.name, unitId: klass.unitId },
        modality: { id: klass.modalityId, name: modalityCatalog.find((c) => c.id === klass.modalityId)!.name },
        today: isoDay(new Date()),
        notifyDefault: organization.rules.notifyGraduation,
        levels: registrationLevels(klass.modalityId),
        teachers: batchTeachers(klass.modalityId),
        students: batchStudents(klass),
      });
    },
  },
  {
    // RN-GRA-12 (issue 108): corrige um registro com um registro novo; só Coordenador e Administrador.
    method: "post",
    path: "/graduations/{id}/correction",
    resolver: async ({ request, params }) =>
      graduationAccess() ?? correctGraduation(params.id as string, ((await request.json().catch(() => ({}))) as Record<string, unknown>) ?? {}),
  },
  {
    method: "post",
    path: "/graduations/batch",
    resolver: async ({ request }) => graduationAccess() ?? registerBatch(((await request.json().catch(() => ({}))) as Record<string, unknown>) ?? {}),
  },
  {
    // RF-GRA-01: opções dos filtros (modalidades com graduação, níveis e turmas no alcance).
    method: "get",
    path: "/graduations/options",
    resolver: () => {
      const denied = graduationAccess();
      if (denied) return denied;
      const rows = graduationRows("COORDINATOR");
      const modalities = [...new Map(rows.map((g) => [g.modality.id, { ...g.modality, levels: GRAD_LEVELS }])).values()];
      const classes = initialClasses()
        .filter((c) => (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT) && modalities.some((m) => m.id === c.modalityId))
        .map((c) => ({ id: c.id, name: c.name, modalityId: c.modalityId }));
      return HttpResponse.json({ modalities, classes });
    },
  },
  {
    // RF-BEN-01: tabela de benefícios paginada; Coordenador (todas as unidades) e Administrador (só a dele); demais 403.
    method: "get",
    path: "/benefits",
    resolver: ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const p = new URL(request.url).searchParams;
      const type = multi(p, "type");
      const status = p.get("status");
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const bad: { field: string; message: string }[] = [];
      if (type?.some((v) => !["PERCENT", "AMOUNT"].includes(v))) bad.push({ field: "type", message: "valor inválido" });
      if (status !== null && !["ACTIVE", "EXPIRED", "ENDED", "CLOSED"].includes(status)) bad.push({ field: "status", message: "valor inválido" });
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      const studentId = p.get("studentId");
      if (studentId !== null && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(studentId)) bad.push({ field: "studentId", message: "valor inválido" });
      bad.push(...multiBad(p, ["type", "modalityId"]), ...periodBad(p));
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const q = teacherKey((p.get("q") ?? "").trim());
      const modalityId = multi(p, "modalityId");
      const from = p.get("from"), to = p.get("to");
      // RF-BEN-01: as contagens das abas usam busca, tipo e modalidade, sem a situação.
      const scoped = visibleBenefits(role, studentId)
        .filter((b) => teacherKey(b.student.name).includes(q) && (!type || type.includes(b.type)))
        .filter((b) => !modalityId || modalityId.includes(b.modality.id));
      const counts = { active: scoped.filter((b) => b.status === "ACTIVE").length, closed: scoped.filter((b) => b.status !== "ACTIVE").length };
      const found = scoped
        .filter((b) => !status || (status === "CLOSED" ? b.status !== "ACTIVE" : b.status === status))
        // D9: o período do benefício é o início (a concessão); D3: sem ordem, o último concedido primeiro (no mock, a posição na lista).
        .filter(() => (!from || benefitStart() >= from) && (!to || benefitStart() <= to))
        .sort(listOrder(p, (b) => b.student.name, (b) => benefitRows.findIndex((r) => r.id === b.id)));
      return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length, counts });
    },
  },
  {
    // RF-BEN-02: resumo antes de conceder; não grava.
    method: "post",
    path: "/benefits/preview",
    resolver: async ({ request }) => {
      const t = await benefitTarget((await request.json()) as BenefitBody, false);
      if (t instanceof Response) return t;
      const current = benefitRows.find((b) => b.rowId === t.row.id && b.status !== "ENDED");
      return HttpResponse.json({
        plan: { id: t.plan.id, name: t.plan.name, valueCents: t.plan.valueCents },
        current: current ? publicBenefit(current) : null,
        newMonthlyValueCents: Math.max(0, t.plan.valueCents - benefitDiscount(t.type, t.value, t.plan.valueCents)),
        nextDueOn: benefitNextDueOn(t.row.id),
      });
    },
  },
  {
    // RF-BEN-02 (RN-BEN-01): concede; havendo benefício não encerrado na modalidade, 409 e nada muda (edita-se o atual).
    method: "post",
    path: "/benefits",
    resolver: async ({ request }) => {
      const body = (await request.json()) as BenefitBody;
      const t = await benefitTarget(body, true);
      if (t instanceof Response) return t;
      if (benefitRows.some((b) => b.rowId === t.row.id && b.status !== "ENDED")) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      const unit = units.find((u) => u.id === t.row.unitId);
      const row: MockBenefit = {
        id: crypto.randomUUID(), rowId: t.row.id, student: { id: t.student.id, name: t.student.name }, unit: { id: t.row.unitId, name: unit?.name ?? "" },
        modality: modalityCatalog.find((c) => c.id === t.row.modalityId) ?? modalityCatalog[0], plan: { id: t.plan.id, name: t.plan.name }, type: t.type, value: t.value,
        reason: t.why.reason, reasonText: t.why.reasonText, grantedBy: session.account.name, validUntil: body.validUntil ?? null, status: "ACTIVE", planValueCents: t.plan.valueCents,
        monthlyValueCents: Math.max(0, t.plan.valueCents - benefitDiscount(t.type, t.value, t.plan.valueCents)),
      };
      benefitRows.push(row);
      return HttpResponse.json(publicBenefit(row), { status: 201 });
    },
  },
  {
    // RF-BEN-03 (RN-BEN-03): edita tipo, valor, validade e motivo de um benefício não encerrado; encerrado 409; mesmas regras da concessão.
    method: "put",
    path: "/benefits/{id}",
    resolver: async ({ params, request }) => {
      const denied = planAccess();
      if (denied) return denied;
      const found = benefitRows.find((b) => b.id === params.id);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      const body = (await request.json().catch(() => ({}))) as BenefitBody;
      const t = await benefitTarget({ ...body, studentId: found.student.id, modalityRowId: found.rowId ?? "" }, true);
      if (t instanceof Response) return t;
      if (found.status === "ENDED") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      Object.assign(found, {
        type: t.type, value: t.value, reason: t.why.reason, reasonText: t.why.reasonText, validUntil: body.validUntil ?? null,
        status: body.validUntil && body.validUntil < new Date().toISOString().slice(0, 10) ? "EXPIRED" : "ACTIVE",
        monthlyValueCents: Math.max(0, t.plan.valueCents - benefitDiscount(t.type, t.value, t.plan.valueCents)),
      });
      return HttpResponse.json(publicBenefit(found));
    },
  },
  {
    // RF-BEN-03: encerra (vencido também); já encerrado 409; Administrador só na unidade dele (403); motivo de 2 a 200 caracteres.
    method: "post",
    path: "/benefits/{id}/end",
    resolver: async ({ params, request }) => {
      const denied = planAccess();
      if (denied) return denied;
      const endBody = ((await request.json().catch(() => ({}))) as { reason?: string; reasonText?: string }) ?? {};
      const badEnd = reasonCheck("END_BENEFIT", endBody.reason, endBody.reasonText);
      if (badEnd) return planBad(badEnd.field, badEnd.message);
      const found = benefitRows.find((b) => b.id === params.id);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      if (activeRole() !== "COORDINATOR" && found.unit.id !== ADMIN_UNIT) return error(403, "FORBIDDEN", "Sem permissão.");
      if (found.status === "ENDED") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      found.status = "ENDED";
      return HttpResponse.json(publicBenefit(found));
    },
  },
  {
    // RF-PLA-02: tabela de planos paginada; Coordenador (todas as unidades) e Administrador (só a dele); demais 403.
    method: "get",
    path: "/plans",
    resolver: ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const p = new URL(request.url).searchParams;
      const status = p.get("status");
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const bad: { field: string; message: string }[] = [];
      if (status !== null && !["ACTIVE", "INACTIVE"].includes(status)) bad.push({ field: "status", message: "valor inválido" });
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      bad.push(...multiBad(p, ["modalityId"]));
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const q = teacherKey((p.get("q") ?? "").trim());
      const modalityId = multi(p, "modalityId");
      const found = mockPlans
        .filter(planListed)
        .filter((x) => role === "COORDINATOR" || x.unitId === ADMIN_UNIT)
        .map(planRow)
        .filter((x) => teacherKey(x.name).includes(q) && (!status || x.status === status))
        .filter((x) => !modalityId || modalityId.includes(x.modality.id))
        .sort(listOrder(p, (x) => x.name, (x) => mockPlans.findIndex((m) => m.id === x.id)));
      return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length });
    },
  },
  {
    // RF-PLA-01: resumo de planos e benefícios; Coordenador (todos) e Administrador (só os da unidade dele); demais 403.
    method: "get",
    path: "/plans/summary",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const active = mockPlans
        .filter(planListed)
        .filter((p) => role === "COORDINATOR" || p.unitId === ADMIN_UNIT);
      const values = active.filter((p) => p.status === "ACTIVE").map((p) => p.valueCents);
      return HttpResponse.json({
        plans: {
          active: values.length,
          inactive: active.length - values.length,
          studentsUsing: active.reduce((n, p) => n + (planExtras[p.id]?.students ?? 0), 0),
          minValueCents: values.length ? Math.min(...values) : null,
          maxValueCents: values.length ? Math.max(...values) : null,
        },
        benefits: (() => {
          const live = visibleBenefits(role).filter((b) => b.status === "ACTIVE");
          return { active: live.length };
        })(),
      });
    },
  },
  {
    // RF-PLA-03: opções da janela; unidades ativas do alcance com as modalidades ativas de cada uma.
    method: "get",
    path: "/plans/options",
    resolver: () => {
      const denied = planAccess();
      if (denied) return denied;
      const role = activeRole();
      return HttpResponse.json({
        units: units
          .filter((u) => u.active && (role === "COORDINATOR" || u.id === ADMIN_UNIT))
          .map((u) => ({ id: u.id, name: u.name, modalities: modalityCatalog.slice(0, 5).map((m) => ({ ...m, classDays: planClassDays(u.id, m.id) })) })),
        ageRanges: [...ageRanges].sort((x, y) => x.minAge - y.minAge || x.name.localeCompare(y.name)).map(({ id, name }) => ({ id, name })),
      });
    },
  },
  {
    // RN-PLA-06: consulta do plano com última alteração, desativação e histórico (mais novo primeiro); só leitura.
    method: "get",
    path: "/plans/{id}",
    resolver: ({ params }) => {
      const denied = planAccess();
      if (denied) return denied;
      const found = planFor(params.id as string);
      if (found instanceof Response) return found;
      const x = planExtras[found.id] ?? {};
      return HttpResponse.json({
        ...planRow(found),
        lastChange: x.lastChange ?? null,
        deactivation: found.status === "INACTIVE" ? (x.deactivation ?? null) : null,
        valueHistory: x.history ?? [{ startsOn: "2026-01-01", valueCents: found.valueCents, changedBy: null }],
      });
    },
  },
  {
    // RF-PLA-03: cria plano ACTIVE com nome gerado; o Administrador só na unidade dele (403); mesma combinação ativa 409 (RN-PLA-07).
    method: "post",
    path: "/plans",
    resolver: async ({ request }) => {
      const denied = planAccess();
      if (denied) return denied;
      const b = (await request.json().catch(() => ({}))) as PlanBody;
      const fields = planFields(b);
      if (fields instanceof Response) return fields;
      if (!b.unitId) return planBad("unitId", "obrigatório");
      if (activeRole() === "ADMINISTRATOR" && b.unitId !== ADMIN_UNIT) return error(403, "FORBIDDEN", "Sem permissão.");
      const unit = units.find((u) => u.id === b.unitId && u.active);
      if (!unit) return planBad("unitId", "escolha uma unidade ativa da organização");
      const modalityIndex = modalityCatalog.findIndex((m) => m.id === b.modalityId);
      if (modalityIndex < 0 || modalityIndex > 4) return planBad("modalityId", "escolha uma modalidade ativa oferecida pela unidade");
      const over = planOverLimit(unit.id, modalityIndex, fields.weeklyFrequency);
      if (over) return over;
      if (planTaken(unit.id, modalityIndex, fields.weeklyFrequency, fields.ageRangeId)) return planConflict();
      const created: MockPlan = { id: crypto.randomUUID(), unitId: unit.id, unitName: unit.name, modalityIndex, status: "ACTIVE", name: planName(modalityIndex, fields.weeklyFrequency, fields.ageRangeId), ...fields };
      mockPlans = [...mockPlans, created];
      return HttpResponse.json(planRow(created), { status: 201 });
    },
  },
  {
    // RF-PLA-03: troca faixa etária, valor e frequência e gera o nome de novo; unidade e modalidade não mudam (400); desativado 409.
    method: "put",
    path: "/plans/{id}",
    resolver: async ({ request, params }) => {
      const denied = planAccess();
      if (denied) return denied;
      const found = planFor(params.id as string);
      if (found instanceof Response) return found;
      const b = (await request.json().catch(() => ({}))) as PlanBody;
      const fields = planFields(b);
      if (fields instanceof Response) return fields;
      if (b.unitId && b.unitId !== found.unitId) return planBad("unitId", "a unidade não muda");
      if (b.modalityId && b.modalityId !== modalityCatalog[found.modalityIndex].id) return planBad("modalityId", "a modalidade não muda");
      if (found.status === "INACTIVE") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      const over = fields.weeklyFrequency !== found.weeklyFrequency ? planOverLimit(found.unitId, found.modalityIndex, fields.weeklyFrequency) : null;
      if (over) return over;
      if (planTaken(found.unitId, found.modalityIndex, fields.weeklyFrequency, fields.ageRangeId, found.id)) return planConflict();
      const before = found.valueCents;
      const changed = fields.valueCents !== before;
      Object.assign(found, fields, { name: planName(found.modalityIndex, fields.weeklyFrequency, fields.ageRangeId) });
      const x = (planExtras[found.id] ??= {});
      if (changed) x.history = [{ startsOn: new Date().toISOString().slice(0, 10), valueCents: fields.valueCents, changedBy: session.account.name }, ...(x.history ?? [{ startsOn: "2026-01-01", valueCents: before, changedBy: null }])];
      x.lastChange = { at: new Date().toISOString(), by: session.account.name };
      return HttpResponse.json(planRow(found));
    },
  },
  {
    // RN-PLA-04: impacto de mudar o valor; sem aluno nem cobrança ainda, 0 alunos e a partir da próxima cobrança gerada.
    method: "get",
    path: "/plans/{id}/value-impact",
    resolver: ({ request, params }) => {
      const denied = planAccess();
      if (denied) return denied;
      const found = planFor(params.id as string);
      if (found instanceof Response) return found;
      const raw = new URL(request.url).searchParams.get("valueCents");
      if (!raw || !validCents(Number(raw))) return planBad("valueCents", "inteiro de 1 a 99999999 centavos");
      const x = planExtras[found.id] ?? {};
      return HttpResponse.json({ studentsAffected: x.students ?? 0, effectiveFrom: "NEXT_CHARGE", unpaidCharges: x.unpaid ?? 0 });
    },
  },
  {
    // RN-PLA-06: desativar e ativar são idempotentes; reativar com a mesma combinação ativa 409 (RN-PLA-07); nada é apagado.
    method: "post",
    path: "/plans/{id}/deactivate",
    resolver: ({ params }) => {
      const denied = planAccess();
      if (denied) return denied;
      const found = planFor(params.id as string);
      if (found instanceof Response) return found;
      found.status = "INACTIVE";
      const now = { at: new Date().toISOString(), by: session.account.name };
      Object.assign((planExtras[found.id] ??= {}), { lastChange: now, deactivation: now });
      return HttpResponse.json(planRow(found));
    },
  },
  {
    method: "post",
    path: "/plans/{id}/activate",
    resolver: ({ params }) => {
      const denied = planAccess();
      if (denied) return denied;
      const found = planFor(params.id as string);
      if (found instanceof Response) return found;
      if (found.status === "INACTIVE" && planTaken(found.unitId, found.modalityIndex, found.weeklyFrequency, found.ageRangeId, found.id)) return planConflict();
      found.status = "ACTIVE";
      Object.assign((planExtras[found.id] ??= {}), { lastChange: { at: new Date().toISOString(), by: session.account.name }, deactivation: null });
      return HttpResponse.json(planRow(found));
    },
  },
  {
    // RF-TUR-03 (D8): opções do formulário; unidades ativas do alcance, com modalidades e professores ativos de cada uma.
    method: "get",
    path: "/classes/options",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      return HttpResponse.json({
        units: units
          .filter((u) => u.active && (role === "COORDINATOR" || u.id === ADMIN_UNIT))
          .map((u) => ({
            id: u.id,
            name: u.name,
            modalities: teacherOptions().map(({ id, name }) => ({ id, name })),
            teachers: mockTeachers.filter((t) => t.status === "ACTIVE" && t.units.some((x) => x.id === u.id)).map(({ id, name, modalities }) => ({ id, name, modalityIds: modalities.map((m) => m.id) })),
            // RF-TUR-03 (D5): feriados nacionais de hoje até 56 dias depois.
            holidays: nextHolidays(todayLocal()).filter((h) => h.date < fmtLocal(new Date(Date.now() + 56 * 86_400_000))),
          })),
        ageRanges: ageRanges.map(({ id, name, minAge, maxAge }) => ({ id, name, minAge, maxAge })),
      });
    },
  },
  {
    // RF-TUR-03: cria turma ACTIVE; o Administrador só na unidade dele (403).
    method: "post",
    path: "/classes",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const body = (await request.json().catch(() => ({}))) as ClassInput;
      if (!body.unitId) return classBad("unitId", "obrigatório");
      if (role === "ADMINISTRATOR" && body.unitId !== ADMIN_UNIT) return error(403, "FORBIDDEN", "Sem permissão.");
      if (!units.some((u) => u.id === body.unitId && u.active)) return classBad("unitId");
      const made = classFromInput(body, body.unitId, null);
      if (made instanceof Response) return made;
      const created: MockClass = { id: crypto.randomUUID(), status: "ACTIVE", ...made };
      mockClasses = [...mockClasses, created];
      return HttpResponse.json(classDetail(created), { status: 201 });
    },
  },
  {
    // RF-TUR-03: troca os campos; a unidade não muda; desativada 409; scheduleChanged quando o conjunto de horários muda.
    method: "put",
    path: "/classes/{id}",
    resolver: async ({ request, params }) => {
      const found = classFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      const body = (await request.json().catch(() => ({}))) as ClassInput;
      if (found.status === "INACTIVE") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      const made = classFromInput(body, found.unitId, found);
      if (made instanceof Response) return made;
      // RN-TUR-01 (#1182): turma com aluno não troca de modalidade.
      if (made.modalityId !== found.modalityId && (found.blocking || found.scenario?.activeStudents)) {
        return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.", [{ field: "modalityId", message: "a turma tem alunos; a modalidade não muda" }]);
      }
      const changed = JSON.stringify(found.schedule) !== JSON.stringify(made.schedule);
      Object.assign(found, made, { lastChange: changedNow() });
      return HttpResponse.json({ ...classDetail(found), scheduleChanged: changed });
    },
  },
  {
    method: "get",
    path: "/classes/{id}",
    resolver: ({ params }) => {
      const found = classFor(params.id as string);
      return found instanceof HttpResponse ? found : HttpResponse.json(classDetail(found));
    },
  },
  {
    // RF-AGE-01: Coordenador (todas as unidades), Administrador e Professor (a unidade dele); portal 403. As aulas saem das turmas ativas pelos
    // horários semanais, como a tarefa diária do servidor; 27/11/2026 é dia sem aula (as aulas dessa data nascem canceladas) e a de quarta do Jiu-Jitsu é substituição.
    method: "get",
    path: "/agenda",
    resolver: ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR" && role !== "TEACHER") return error(403, "FORBIDDEN", "Sem permissão.");
      const p = new URL(request.url).searchParams;
      const from = p.get("from");
      const to = p.get("to");
      const isDate = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
      if (!isDate(from)) return classBad("from", "data inválida, use yyyy-MM-dd");
      if (!isDate(to)) return classBad("to", "data inválida, use yyyy-MM-dd");
      const day = 86400000;
      const span = (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / day;
      if (span < 0) return classBad("to", "não pode ser anterior a from");
      if (span + 1 > 31) return classBad("to", "período de no máximo 31 dias");
      const reach = units.filter((u) => u.active && (role === "COORDINATOR" || u.id === ADMIN_UNIT));
      const sorted = [...reach].sort((a, b) => a.name.localeCompare(b.name));
      const unit = sorted[0];
      if (!unit) return error(404, "NOT_FOUND", "Não encontrado.");
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const bad = multiBad(p, ["teacherId", "modalityId"]);
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const teacherId = multi(p, "teacherId");
      const modalityId = multi(p, "modalityId");
      const lessons: unknown[] = [];
      for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += day) {
        const date = new Date(t).toISOString().slice(0, 10);
        const weekday = ((new Date(t).getUTCDay() + 6) % 7) + 1;
        for (const c of mockClasses.filter((k) => k.status === "ACTIVE" && k.unitId === unit.id)) {
          for (const [wd, startsAt, endsAt] of c.schedule.filter(([d]) => d === weekday)) {
            const lesson = applyEdit(mockLesson(c, unit, date, wd, startsAt, endsAt, today));
            if ((teacherId && !teacherId.includes(lesson.teacher?.id ?? "")) || (modalityId && !modalityId.includes(lesson.modality.id))) continue;
            if (role === "TEACHER" && !teachesLesson(c, lesson.teacher?.id)) continue;
            lessons.push(lesson);
          }
        }
      }
      for (const a of mockAdhoc.filter((x) => x.unitId === unit.id && x.date >= from && x.date <= to)) {
        const lesson = applyEdit(adhocLesson(a, today));
        if ((teacherId && !teacherId.includes(lesson.teacher?.id ?? "")) || (modalityId && !modalityId.includes(lesson.modality.id))) continue;
        if (role === "TEACHER" && !teachesLesson(null, lesson.teacher?.id)) continue;
        lessons.push(lesson);
      }
      const holiday = syntheticHoliday();
      const noClassDays = [
        ...(from <= holiday && holiday <= to ? [{ id: holidayId(unit.id, holiday), origin: "HOLIDAY", startsOn: holiday, endsOn: holiday, reason: "Feriado sintético" }] : []),
        ...nextHolidays(today).filter((h) => h.date >= from && h.date <= to).map((h) => ({ id: holidayId(unit.id, h.date), origin: "HOLIDAY", startsOn: h.date, endsOn: h.date, reason: HOLIDAY_NAMES[h.code] })),
        ...mockNoClassDays.filter((d) => d.unitId === unit.id && d.classIds.length === 0 && d.startsOn <= to && d.endsOn >= from).map((d) => ({ id: d.id, origin: d.origin, startsOn: d.startsOn, endsOn: d.endsOn, reason: d.reason })),
      ];
      return HttpResponse.json({
        units: sorted.map(({ id, name }) => ({ id, name })),
        unit: { id: unit.id, name: unit.name },
        teachers: mockTeachers.filter((t) => t.status === "ACTIVE" && t.units.some((x) => x.id === unit.id)).map(({ id, name }) => ({ id, name })),
        // issue 655 (RF-AGE-01): só as modalidades que a unidade oferece (as ligadas a ela em Modalidades ou com turma ativa nela).
        modalities: teacherOptions()
          .filter((m) => unitModalities.get(unit.id)?.has(m.id) || mockClasses.some((c) => c.status === "ACTIVE" && c.unitId === unit.id && c.modalityId === m.id))
          .map(({ id, name }) => ({ id, name })),
        lessons: lessons.sort((a, b) => `${(a as { date: string; startsAt: string }).date}${(a as { startsAt: string }).startsAt}`.localeCompare(`${(b as { date: string }).date}${(b as { startsAt: string }).startsAt}`)),
        noClassDays,
        // Issue 909: Seminário, Reunião e Outro da unidade no período; a Reunião só vai para quem é da equipe (aqui, todo perfil da gestão).
        events: mockEvents.filter((e) => e.unitId === unit.id && e.date >= from && e.date <= to).sort((a, b) => `${a.date}${a.startsAt}`.localeCompare(`${b.date}${b.startsAt}`)).map(eventView),
      });
    },
  },
  {
    // RF-AGE-02: painel da aula; o id é o da lista (turma, data e início). Administrador só da unidade dele (404); Professor sem acesso a turmas.
    method: "get",
    path: "/agenda/lessons/{id}",
    resolver: ({ params }) => {
      const found = lessonView(params.id as string);
      return found instanceof Response ? found : HttpResponse.json(found.detail);
    },
  },
  {
    // RN-AGE-09: "Dar Aula Mesmo Assim" na aula de turma cancelada pelo feriado; 403 antes de carregar, 409 se não dá mais.
    method: "post",
    path: "/agenda/lessons/{id}/teach-anyway",
    resolver: ({ params }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const found = lessonView(params.id as string);
      if (found instanceof Response) return found;
      if (!found.detail.canTeachAnyway) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      mockTaughtAnyway.add(found.detail.id);
      const after = lessonView(params.id as string);
      return after instanceof Response ? after : HttpResponse.json(after.detail);
    },
  },
  {
    // RF-AGE-04: cria aula avulsa (sem turma); validação como no servidor. Só Coordenador e Administrador (o Professor do mock não edita a agenda).
    method: "post",
    path: "/agenda/lessons",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const b = (await request.json().catch(() => ({}))) as { unitId?: string; modalityId?: string; date?: string; startsAt?: string; endsAt?: string; teacherId?: string; visibilityClassId?: string | null };
      const unit = units.find((u) => u.id === b.unitId && u.active && (role === "COORDINATOR" || u.id === ADMIN_UNIT));
      if (!unit) return error(404, "NOT_FOUND", "Não encontrado.");
      if (!b.modalityId) return classBad("modalityId", "obrigatório");
      if (!b.teacherId) return classBad("teacherId", "obrigatório");
      if (!b.date || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || Number.isNaN(Date.parse(`${b.date}T12:00:00Z`))) return classBad("date", "data inválida, use yyyy-MM-dd");
      const time = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (!b.startsAt || !time.test(b.startsAt)) return classBad("startsAt", "horário HH:mm");
      if (!b.endsAt || !time.test(b.endsAt) || b.endsAt <= b.startsAt) return classBad("endsAt", "o término precisa ser depois do início");
      if (b.date < todayLocal()) return classBad("date", "o início não pode ficar no passado");
      const unprocessable = (field: string, message: string) => error(422, "UNPROCESSABLE", "Os dados estão corretos, mas a regra não permite esta operação.", [{ field, message }]);
      if (!teacherOptions().some((m) => m.id === b.modalityId)) return unprocessable("modalityId", "escolha uma modalidade ativa oferecida pela unidade");
      const teacher = mockTeachers.find((t) => t.id === b.teacherId && t.status === "ACTIVE" && t.modalities.some((m) => m.id === b.modalityId));
      if (!teacher) return unprocessable("teacherId", "escolha um professor ativo que ensine a modalidade da aula");
      if (b.visibilityClassId) {
        const k = mockClasses.find((c) => c.id === b.visibilityClassId);
        if (!k) return error(404, "NOT_FOUND", "Não encontrado.");
        if (k.status !== "ACTIVE" || k.unitId !== unit.id || k.modalityId !== b.modalityId) return unprocessable("visibilityClassId", "escolha uma turma ativa da unidade e da modalidade");
      }
      // issue 655 (D1): o título é gerado, como no servidor; um `title` enviado é ignorado.
      const title = adhocTitle(b.modalityId, b.date);
      const made: MockAdhoc = { id: crypto.randomUUID(), unitId: unit.id, title, modalityId: b.modalityId, date: b.date, startsAt: b.startsAt, endsAt: b.endsAt, teacherId: teacher.id, visibilityClassId: b.visibilityClassId ?? null, createdBy: { id: session.account.id, name: session.account.name } };
      mockAdhoc = [...mockAdhoc, made];
      return HttpResponse.json((lessonView(made.id) as { detail: object }).detail, { status: 201 });
    },
  },
  {
    // RF-AGE-03: edita a aula (as seguintes de FOLLOWING são geradas pelo mock e não mudam). Concluída: só o professor, com motivo.
    method: "put",
    path: "/agenda/lessons/{id}",
    resolver: async ({ request, params }) => {
      const found = lessonView(params.id as string);
      if (found instanceof Response) return found;
      const { detail } = found;
      if (!detail.canEdit) return detail.status === "CANCELLED" || detail.status === "COMPLETED" ? error(409, "CONFLICT", "Não é possível editar a aula.") : error(403, "FORBIDDEN", "Sem permissão.");
      const b = (await request.json().catch(() => ({}))) as { scope?: string; date?: string; startsAt?: string; endsAt?: string; teacherId?: string; reason?: string; reasonText?: string };
      if (!found.klass && b.scope === "FOLLOWING") return classBad("scope", "aula avulsa: use THIS");
      const time = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (b.scope !== "THIS" && b.scope !== "FOLLOWING") return classBad("scope", "use THIS ou FOLLOWING");
      if (!b.date || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return classBad("date", "data inválida, use yyyy-MM-dd");
      if (!b.startsAt || !time.test(b.startsAt)) return classBad("startsAt", "horário HH:mm");
      if (!b.endsAt || !time.test(b.endsAt) || b.endsAt <= b.startsAt) return classBad("endsAt", "o término precisa ser depois do início");
      if (!b.teacherId) return classBad("teacherId", "obrigatório");
      if (detail.status === "COMPLETED") {
        if (b.date !== detail.date || b.startsAt !== detail.startsAt || b.endsAt !== detail.endsAt) return classBad("date", "aula concluída: só o professor pode ser corrigido");
        if (!b.reason?.trim()) return classBad("reason", "obrigatório para aula concluída");
      } else if (b.date < found.today) return classBad("date", "o novo início não pode ficar no passado");
      const badCorrection = reasonCheck("CORRECT_TEACHER", b.reason, b.reasonText, { optional: true });
      if (badCorrection) return classBad(badCorrection.field, badCorrection.message);
      const teacher = mockTeachers.find((x) => x.id === b.teacherId && x.status === "ACTIVE");
      if (!teacher) return error(422, "UNPROCESSABLE", "Os dados estão corretos, mas a regra não permite esta operação.", [{ field: "teacherId", message: "escolha um professor ativo que ensine a modalidade da turma" }]);
      // issue 655 (RNF-54): a avulsa que muda de dia ganha o título da nova data.
      if (!found.klass && detail.status !== "COMPLETED") mockAdhoc = mockAdhoc.map((a) => (a.id === detail.id ? { ...a, title: adhocTitle(a.modalityId, b.date!) } : a));
      lessonEdits.set(detail.id, { ...lessonEdits.get(detail.id), date: b.date, startsAt: b.startsAt, endsAt: b.endsAt, teacherId: teacher.id, substitute: found.klass ? teacher.id !== classRow(found.klass).head.id : false });
      return HttpResponse.json((lessonView(detail.id) as { detail: object }).detail);
    },
  },
  {
    // RF-AGE-03: cancela a aula; o e-mail aos alunos sai no servidor (o mock não tem experimentais, então não pede a decisão).
    method: "post",
    path: "/agenda/lessons/{id}/cancel",
    resolver: async ({ request, params }) => {
      const found = lessonView(params.id as string);
      if (found instanceof Response) return found;
      const { detail } = found;
      if (!detail.canCancel) return detail.status === "SCHEDULED" || detail.status === "IN_PROGRESS" ? error(403, "FORBIDDEN", "Sem permissão.") : error(409, "CONFLICT", "Não é possível cancelar a aula.");
      const b = (await request.json().catch(() => ({}))) as { reason?: string; reasonText?: string; trialDecision?: string };
      const badCancel = reasonCheck("CANCEL_LESSON", b.reason, b.reasonText);
      if (badCancel) return classBad(badCancel.field, badCancel.message);
      const text = reasonStored(b.reason, b.reasonText).reasonText;
      lessonEdits.set(detail.id, { ...lessonEdits.get(detail.id), cancelCode: b.reason, cancelText: text });
      return HttpResponse.json((lessonView(detail.id) as { detail: object }).detail);
    },
  },
  {
    // RF-AGE-05 (issue 909): painel do Recesso; o feriado automático não tem painel (404), nem o dia de outra unidade fora do alcance.
    method: "get",
    path: "/no-class-days/{id}",
    resolver: ({ params }) => {
      if (params.id === "preview") return undefined; // segue para a rota da prévia
      const denied = dayAccess();
      if (denied) return denied;
      const found = mockNoClassDays.find((d) => d.id === params.id && dayReach().some((u) => u.id === d.unitId));
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      return HttpResponse.json(dayItem(found, todayLocal()));
    },
  },
  {
    // RF-AGE-04 (issue 909): Evento do tipo Seminário, Reunião ou Outro. Só Coordenador e Administrador gravam; validação como no servidor.
    method: "post",
    path: "/agenda/events",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const b = (await request.json().catch(() => ({}))) as Partial<MockEvent> & { unitId?: string };
      const unit = units.find((u) => u.id === b.unitId && u.active && (role === "COORDINATOR" || u.id === ADMIN_UNIT));
      if (!unit) return error(404, "NOT_FOUND", "Não encontrado.");
      const bad = eventBad(b);
      if (bad) return bad;
      const made: MockEvent = { id: crypto.randomUUID(), unitId: unit.id, kind: b.kind!, title: b.title!.trim(), date: b.date!, startsAt: b.startsAt!, endsAt: b.endsAt!, notes: b.notes?.trim() || null, createdBy: { id: session.account.id, name: session.account.name } };
      mockEvents = [...mockEvents, made];
      return HttpResponse.json(eventView(made), { status: 201 });
    },
  },
  {
    method: "get",
    path: "/agenda/events/{id}",
    resolver: ({ params }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR" && role !== "TEACHER") return error(403, "FORBIDDEN", "Sem permissão.");
      const found = mockEvents.find((e) => e.id === params.id && (role === "COORDINATOR" || e.unitId === ADMIN_UNIT));
      return found ? HttpResponse.json(eventView(found)) : error(404, "NOT_FOUND", "Não encontrado.");
    },
  },
  {
    method: "put",
    path: "/agenda/events/{id}",
    resolver: async ({ request, params }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const found = mockEvents.find((e) => e.id === params.id && (role === "COORDINATOR" || e.unitId === ADMIN_UNIT));
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      const b = (await request.json().catch(() => ({}))) as Partial<MockEvent>;
      const bad = eventBad(b);
      if (bad) return bad;
      Object.assign(found, { kind: b.kind!, title: b.title!.trim(), date: b.date!, startsAt: b.startsAt!, endsAt: b.endsAt!, notes: b.notes?.trim() || null });
      return HttpResponse.json(eventView(found));
    },
  },
  {
    method: "delete",
    path: "/agenda/events/{id}",
    resolver: ({ params }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const found = mockEvents.find((e) => e.id === params.id && (role === "COORDINATOR" || e.unitId === ADMIN_UNIT));
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      mockEvents = mockEvents.filter((e) => e.id !== found.id);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RF-AGE-05: prévia das aulas que seriam canceladas; mesmas validações do lançamento, menos o conflito.
    method: "get",
    path: "/no-class-days/preview",
    resolver: ({ request }) => {
      const denied = dayAccess();
      if (denied) return denied;
      const p = new URL(request.url).searchParams;
      const body: DayBody = { startsOn: p.get("startsOn") ?? undefined, endsOn: p.get("endsOn") ?? undefined, classIds: p.getAll("classIds") };
      const plan = dayPlan(body, undefined, false);
      if (plan instanceof Response) return plan;
      return HttpResponse.json({
        units: [{ unit: { id: plan.unitId, name: units.find((u) => u.id === plan.unitId)!.name }, lessons: dayLessons(plan.unitId, body.startsOn!, body.endsOn!, plan.classIds, plan.today) }],
      });
    },
  },
  {
    // RF-AGE-05: o recesso é um dia na unidade da academia; 409 se sobrepõe outro. Origem: Coordenador ou unidade.
    method: "post",
    path: "/no-class-days",
    resolver: async ({ request }) => {
      const denied = dayAccess();
      if (denied) return denied;
      const b = (await request.json().catch(() => ({}))) as DayBody;
      const plan = dayPlan(b, undefined, true);
      if (plan instanceof Response) return plan;
      if (dayClash(plan.unitId, b.startsOn!, b.endsOn!)) return dayConflict();
      const made: MockDay = {
        batchId: crypto.randomUUID(),
        id: crypto.randomUUID(),
        unitId: plan.unitId,
        startsOn: b.startsOn!,
        endsOn: b.endsOn!,
        reason: reasonDisplay(b.reason, b.reasonText),
        reasonCode: b.reason,
        reasonText: reasonStored(b.reason, b.reasonText).reasonText,
        origin: activeRole() === "COORDINATOR" ? "COORDINATOR" : "UNIT",
        classIds: plan.classIds,
        // RN-AGE-10 (issue 909): o aviso da hora sai na criação; o da véspera fica no servidor.
        noticeMode: "NOW",
        noticeAt: null,
        sentAt: new Date().toISOString(),
        createdBy: { id: session.account.id, name: session.account.name },
      };
      mockNoClassDays = [...mockNoClassDays, made];
      return HttpResponse.json([dayItem(made, plan.today)], { status: 201 });
    },
  },
  {
    // RF-AGE-05: só dia futuro (início depois de hoje, senão 409); troca período, motivo e turmas; a unidade e a origem não mudam.
    method: "put",
    path: "/no-class-days/{id}",
    resolver: async ({ request, params }) => {
      const denied = dayAccess();
      if (denied) return denied;
      if (holidayById(params.id as string)) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      const found = mockNoClassDays.find((d) => d.id === params.id && dayReach().some((u) => u.id === d.unitId));
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      if (found.startsOn <= todayLocal()) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      const b = (await request.json().catch(() => ({}))) as DayBody;
      const plan = dayPlan(b, found.unitId, true);
      if (plan instanceof Response) return plan;
      if (dayClash(found.unitId, b.startsOn!, b.endsOn!, found.id)) return dayConflict();
      Object.assign(found, {
        startsOn: b.startsOn!,
        endsOn: b.endsOn!,
        reason: reasonDisplay(b.reason, b.reasonText),
        reasonCode: b.reason,
        reasonText: reasonStored(b.reason, b.reasonText).reasonText,
        classIds: plan.classIds,
      });
      return HttpResponse.json(dayItem(found, plan.today));
    },
  },
  {
    // RF-AGE-05: desfaz um dia futuro; `notify` (padrão verdadeiro) manda o aviso de aulas de volta no servidor. As aulas voltam porque o simulado as deriva do dia.
    method: "delete",
    path: "/no-class-days/{id}",
    resolver: ({ params }) => {
      const denied = dayAccess();
      if (denied) return denied;
      if (holidayById(params.id as string)) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      const found = mockNoClassDays.find((d) => d.id === params.id && dayReach().some((u) => u.id === d.unitId));
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      if (found.startsOn <= todayLocal()) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      mockNoClassDays = mockNoClassDays.filter((d) => d.id !== found.id);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RN-TUR-03: com aluno principal 409 HAS_PRIMARY_STUDENTS (contagem em fields); desativada 409; nada é apagado.
    method: "post",
    path: "/classes/{id}/deactivate",
    resolver: ({ params }) => {
      const found = classFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      if (found.status === "INACTIVE") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      if (found.blocking) {
        return error(409, "HAS_PRIMARY_STUDENTS", "A turma não pode ser desativada enquanto houver alunos com ela como turma principal.", [
          { field: "primaryStudents", message: String(found.blocking) },
          ...classBlockers(found).map((b) => ({ field: "student", message: `${b.name} · ${b.modality}` })),
        ]);
      }
      found.status = "INACTIVE";
      found.lastChange = changedNow();
      return HttpResponse.json(classDetail(found));
    },
  },
  {
    // RF-PRO-03 (D7): opções do formulário; só Coordenador e Administrador.
    method: "get",
    path: "/teachers/options",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      return HttpResponse.json({ modalities: teacherOptions() });
    },
  },
  {
    // RF-PRO-03: cadastro; nasce ACTIVE, sem conta.
    method: "post",
    path: "/teachers",
    resolver: async ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const body = (await request.json().catch(() => ({}))) as TeacherInput;
      const made = teacherFromInput(body, null);
      if (made instanceof Response) return made;
      const refused = (body.remuneration ? functionOff("payables") : null) ?? payBad(body.remuneration, made.units.map((u) => u.id), true) ?? teacherTaken(made.contact, null);
      if (refused) return refused;
      const { contact, ...fields } = made;
      const created: MockTeacher = { id: crypto.randomUUID(), photoUrl: null, classCount: 0, status: "ACTIVE", access: "NONE", ...fields };
      mockTeachers = [...mockTeachers, created];
      teacherContacts[created.id] = contact;
      savePay(created.id, body.remuneration, created.units.map((u) => u.id));
      return HttpResponse.json(teacherDetail(created), { status: 201 });
    },
  },
  {
    // RF-PRO-03: troca o cadastro inteiro; situação e acesso não mudam.
    method: "put",
    path: "/teachers/{id}",
    resolver: async ({ request, params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      const body = (await request.json().catch(() => ({}))) as TeacherInput;
      const made = teacherFromInput(body, found);
      if (made instanceof Response) return made;
      const refused = (body.remuneration ? functionOff("payables") : null) ?? payBad(body.remuneration, made.units.map((u) => u.id), found.status === "ACTIVE");
      if (refused) return refused;
      const old = teacherContacts[found.id];
      const newEmail = (made.contact.email ?? "").toLowerCase() !== (old?.email ?? "").toLowerCase();
      if (found.status === "ACTIVE") {
        const taken = teacherTaken(made.contact, found);
        if (taken) return taken;
      }
      // RN-PRO-09: tirar uma modalidade em que é titular ou auxiliar de turma ativa é recusado, listando as turmas.
      const kept = new Set(made.modalities.map((m) => m.id));
      const blocking = mockClasses
        .filter((c) => c.status === "ACTIVE" && (c.head === found.id || c.assistants.includes(found.id)) && !kept.has(c.modalityId))
        .map((c) => c.name)
        .sort((a, b) => a.localeCompare(b));
      if (blocking.length > 0) return error(409, "TEACHER_MODALITY_IN_USE", "Há turmas ativas.", blocking.map((name) => ({ field: "class", message: name })));
      const { contact, ...fields } = made;
      if (found.status === "ACTIVE") {
        // E-mail novo: o convite que ainda não foi aceito deixa de valer, com o de gestão.
        if (newEmail && found.access !== "ACTIVE") {
          const row = adminRowOf(found);
          if (found.access === "PENDING" && row?.status === "PENDING") row.status = "ENDED";
          found.access = "NONE";
        }
      }
      Object.assign(found, fields);
      savePay(found.id, body.remuneration, found.units.map((u) => u.id));
      teacherContacts[found.id] = contact;
      return HttpResponse.json(teacherDetail(found));
    },
  },
  {
    // O corpo multipart é lido como texto (como na logo); o mock só guarda que existe uma foto.
    method: "put",
    path: "/teachers/{id}/photo",
    resolver: async ({ request, params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      const raw = await request.text();
      if (!raw.includes('name="file"') || raw.length < 20 || raw.length > 5 * 1024 * 1024) return teacherBad("file", "arquivo inválido");
      found.photoUrl = MOCK_LOGO;
      return HttpResponse.json(teacherDetail(found));
    },
  },
  {
    method: "delete",
    path: "/teachers/{id}/photo",
    resolver: ({ params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      found.photoUrl = null;
      return HttpResponse.json(teacherDetail(found));
    },
  },
  {
    // RF-PRO-02: painel; Administrador só abre professor com a unidade dele (senão 404); contato só aqui.
    method: "get",
    path: "/teachers/{id}",
    resolver: ({ params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      return HttpResponse.json(teacherDetail(found));
    },
  },
  {
    // RN-PRO-02: dá acesso (convite + vínculo pendente) na unidade do professor ao alcance de quem chama; sem corpo.
    method: "post",
    path: "/teachers/{id}/access",
    resolver: ({ params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      if (!teacherContacts[found.id].email) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "email", message: "o professor não tem e-mail cadastrado" }]);
      if (found.status === "INACTIVE" || found.access === "PENDING" || found.access === "ACTIVE") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      found.access = "PENDING";
      return HttpResponse.json(teacherDetail(found));
    },
  },
  {
    // RN-PRO-02: só com acesso PENDING (senão 409); no máximo 3 reenvios por dia (429).
    method: "post",
    path: "/teachers/{id}/access/resend",
    resolver: ({ params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      if (found.access !== "PENDING") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      if (teacherResends >= 3) return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      teacherResends += 1;
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RN-PRO-02: resumo da remoção do acesso.
    method: "get",
    path: "/teachers/{id}/access-removal",
    resolver: ({ params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      const plan = teacherRemovalPlan(found);
      return plan instanceof HttpResponse ? plan : HttpResponse.json({ ...plan, endsAccess: true });
    },
  },
  {
    // RN-PRO-02: remove o acesso sem inativar o cadastro.
    method: "delete",
    path: "/teachers/{id}/access",
    resolver: ({ params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      const plan = teacherRemovalPlan(found);
      if (plan instanceof HttpResponse) return plan;
      found.access = "ENDED";
      return HttpResponse.json(teacherDetail(found));
    },
  },
  {
    // RN-ACE-27: só o Coordenador liga e desliga "Também faz gestão"; as mesmas recusas do servidor.
    method: "put",
    path: "/teachers/{id}/management",
    resolver: async ({ request, params }) => {
      if (!loggedIn) return unauthenticated();
      if (activeRole() !== "COORDINATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      const body = (await request.json().catch(() => ({}))) as { enabled?: boolean };
      if (typeof body.enabled !== "boolean") return teacherBad("enabled", "obrigatório");
      const row = adminRowOf(found);
      const on = !!row && row.unitIds.length > 0;
      if (on === body.enabled) return HttpResponse.json(teacherDetail(found));
      if (body.enabled) {
        const own = academyUnit();
        if ((found.access !== "ACTIVE" && found.access !== "PENDING") || found.status === "INACTIVE" || !own) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
        if (row) row.unitIds = [own.id];
        else {
          const email = teacherContacts[found.id].email!;
          const ended = staff.find((s) => s.role === "ADMINISTRATOR" && s.email === email);
          const status = found.access === "ACTIVE" ? "ACTIVE" : "PENDING";
          if (ended) Object.assign(ended, { status, unitIds: [own.id], permissions: NO_KEYS });
          else staff = [...staff, { linkId: crypto.randomUUID(), name: found.name, email, role: "ADMINISTRATOR", unitIds: [own.id], lastAccessAt: null as string | null, status, self: false, resends: 0, permissions: NO_KEYS }];
        }
      } else {
        Object.assign(row!, { unitIds: [], status: "ENDED" });
      }
      return HttpResponse.json(teacherDetail(found));
    },
  },
  {
    // RF-PRO-04: pré-visualização (turmas sem titular: vazia até a Sprint 05). O Administrador não inativa quem faz gestão.
    method: "get",
    path: "/teachers/{id}/deactivation",
    resolver: ({ params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      const mine = mockClasses.filter((c) => c.status === "ACTIVE" && (c.head === found.id || c.assistants.includes(found.id)));
      const unitName = (c: MockClass) => units.find((u) => u.id === c.unitId)?.name ?? "";
      const candidates = (c: MockClass) =>
        mockTeachers.filter((t) => t.id !== found.id && t.status === "ACTIVE" && t.units.some((u) => u.id === c.unitId) && t.modalities.some((m) => m.id === c.modalityId)).map(({ id, name }) => ({ id, name }));
      const ending = teacherEnding(found);
      const shows = activeRole() === "COORDINATOR" && found.status === "ACTIVE";
      return HttpResponse.json({
        headClasses: mine.filter((c) => c.head === found.id).map((c) => ({ id: c.id, name: c.name, role: "HEAD", unitName: unitName(c), candidates: candidates(c) })),
        assistantClasses: mine.filter((c) => c.head !== found.id).map((c) => ({ id: c.id, name: c.name, role: "ASSISTANT", unitName: unitName(c) })),
        canDeactivate: ending.blockedBy === null,
        blockedBy: ending.blockedBy,
        endsManagement: shows && !!ending.admin,
        managementName: shows && found.access === "NONE" ? (ending.admin?.name ?? null) : null,
        coordinator: ending.coordinator,
      });
    },
  },
  {
    // RN-PRO-05: inativa e encerra o vínculo (access ENDED se havia conta); já inativo 409; quem faz gestão, 403 para o Administrador.
    method: "post",
    path: "/teachers/{id}/deactivate",
    resolver: async ({ request, params }) => {
      const found = teacherFor(params.id as string);
      if (found instanceof HttpResponse) return found;
      const ending = teacherEnding(found);
      if (ending.blockedBy === "MANAGEMENT") return error(403, "FORBIDDEN", "Sem permissão.");
      if (ending.blockedBy === "INACTIVE") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      // Corpo validado antes de gravar: motivo de 3 a 200 e, por troca, turma ativa dele como titular e novo titular ativo da unidade que ensina a modalidade.
      const body = (await request.json().catch(() => ({}))) as { reason?: string; reasonText?: string; replacements?: { classId?: string; teacherId?: string }[] };
      const badDeactivation = reasonCheck("DEACTIVATE_TEACHER", body.reason, body.reasonText);
      if (badDeactivation) return teacherBad(badDeactivation.field, badDeactivation.message);
      const swaps: [MockClass, string][] = [];
      for (const r of body.replacements ?? []) {
        const klass = mockClasses.find((c) => c.id === r.classId && c.status === "ACTIVE" && c.head === found.id);
        const next = mockTeachers.find((t) => t.id === r.teacherId && t.id !== found.id && t.status === "ACTIVE");
        if (!klass || !next || !next.units.some((u) => u.id === klass.unitId) || !next.modalities.some((m) => m.id === klass.modalityId)) return teacherBad("replacements", "escolha uma turma dele e um professor ativo da academia que ensine a modalidade");
        swaps.push([klass, next.id]);
      }
      swaps.forEach(([klass, next]) => (klass.head = next));
      mockClasses.filter((c) => c.status === "ACTIVE").forEach((c) => (c.assistants = c.assistants.filter((a) => a !== found.id)));
      found.status = "INACTIVE";
      delete teacherPays[found.id];
      if (found.access === "PENDING" || found.access === "ACTIVE") found.access = "ENDED";
      if (ending.admin) ending.admin.status = "ENDED";
      // Uma notificação por turma que ficou sem titular (RN-NOT-04).
      const orphans = mockClasses.filter((c) => c.head === found.id && withoutActiveHead(c));
      mockNotifications.unshift(...orphans.map((c) => ({ id: crypto.randomUUID(), unitId: c.unitId, type: "CLASS_WITHOUT_TEACHER", createdAt: new Date().toISOString(), readAt: null, refType: "training_class", refId: null, params: { classId: c.id, className: c.name, teacherName: found.name } })));
      return HttpResponse.json(teacherDetail(found));
    },
  },
  {
    // RF-ACE-06 (#611): só o Coordenador, que vê os Administradores (Administrador, 403). Sem filtro, PENDING e ACTIVE.
    method: "get",
    path: "/users",
    resolver: ({ request }) => {
      const denied = staffUsersRole();
      if (denied) return denied;
      const status = multi(new URL(request.url).searchParams, "status");
      if (status !== null && (status.length > 50 || status.some((x) => !["PENDING", "ACTIVE", "ENDED"].includes(x)))) {
        return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "status", message: "valor inválido" }]);
      }
      return HttpResponse.json(staff.filter((s) => reaches(s) && (status ? status.includes(s.status) : s.status !== "ENDED")).map(staffRow));
    },
  },
  {
    // Perfil implícito (Administrador); e-mail "existente@exemplo.com" já está ligado (409 ALREADY_LINKED); 200 vínculos é o limite (STAFF_LIMIT_REACHED).
    method: "post",
    path: "/users",
    resolver: async ({ request }) => {
      const denied = staffUsersRole();
      if (denied) return denied;
      const body = (await request.json()) as { email?: string; name?: string };
      const bad: { field: string; message: string }[] = [];
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email?.trim() ?? "")) bad.push({ field: "email", message: "informe um e-mail válido" });
      if (!body.name?.trim()) bad.push({ field: "name", message: "informe o nome" });
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const email = body.email!.trim();
      if (email === "existente@exemplo.com" || staff.some((s) => s.email === email && s.role === "ADMINISTRATOR" && s.status !== "ENDED")) {
        return error(409, "ALREADY_LINKED", "Esta pessoa já está ligada a esta academia neste perfil.");
      }
      const row = { linkId: crypto.randomUUID(), name: body.name!.trim(), email, role: "ADMINISTRATOR", unitIds: [academyUnit()!.id], lastAccessAt: null as string | null, status: "PENDING", self: false, resends: 0, permissions: NO_KEYS };
      staff = [...staff, row];
      return HttpResponse.json(staffRow(row), { status: 201 });
    },
  },
  {
    // No máximo 3 reenvios por dia (429); só vínculo PENDING que a pessoa gere, senão 404.
    method: "post",
    path: "/users/{linkId}/resend",
    resolver: ({ params }) => {
      const denied = staffUsersRole();
      if (denied) return denied;
      const row = staff.find((s) => s.linkId === params.linkId);
      if (!row || row.status !== "PENDING" || !reaches(row)) return error(404, "NOT_FOUND", "Não encontrado.");
      if (row.resends >= 3) return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      row.resends += 1;
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RN-ACE-32 (issue 1287): só o Coordenador; as três vêm juntas e valem no vínculo aberto.
    method: "put",
    path: "/users/{linkId}/permissions",
    resolver: async ({ request, params }) => {
      const denied = staffUsersRole();
      if (denied) return denied;
      const row = staff.find((s) => s.linkId === params.linkId);
      if (!row || row.status === "ENDED" || !reaches(row)) return error(404, "NOT_FOUND", "Não encontrado.");
      const body = (await request.json()) as Partial<MockKeys>;
      const { refund, cancelCharge, revenue } = body;
      if (typeof refund !== "boolean" || typeof cancelCharge !== "boolean" || typeof revenue !== "boolean") {
        const missing = (["refund", "cancelCharge", "revenue"] as const).filter((k) => typeof body[k] !== "boolean");
        return error(400, "VALIDATION_ERROR", "Dados inválidos.", missing.map((field) => ({ field, message: "informe se está liberado" })));
      }
      row.permissions = { refund, cancelCharge, revenue };
      return HttpResponse.json(staffRow(row));
    },
  },
  {
    method: "delete",
    path: "/users/{linkId}",
    resolver: ({ params }) => {
      const denied = staffUsersRole();
      if (denied) return denied;
      const row = staff.find((s) => s.linkId === params.linkId);
      if (!row || row.status === "ENDED" || !reaches(row)) return error(404, "NOT_FOUND", "Não encontrado.");
      if (row.self) return error(409, "CONFLICT", "Ninguém desativa a si mesmo.");
      row.status = "ENDED";
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RF-INA-02 (issues 110 e 1277): bloqueio de vários pela gestão.
    method: "post",
    path: "/students/block",
    resolver: ({ request }) => changeSituationBatch(request, "BLOCK"),
  },
  {
    // RN-INA-06: bloqueia modalidades ativas do aluno.
    method: "post",
    path: "/students/{id}/block",
    resolver: ({ request, params }) => changeSituation(request, params.id as string, "BLOCK"),
  },
  {
    // RN-INA-06: reativa modalidades bloqueadas, a qualquer hora.
    method: "post",
    path: "/students/{id}/reactivation",
    resolver: ({ request, params }) => changeSituation(request, params.id as string, "REACTIVATE"),
  },
  {
    method: "post",
    path: "/students/reactivation",
    resolver: ({ request }) => changeSituationBatch(request, "REACTIVATE"),
  },
  {
    method: "post",
    path: "/students/reactivation/preview",
    resolver: ({ request }) => reactivationPreview(request),
  },
  {
    // RN-INA-13 (issue 1277): pausar, com a prévia antes.
    method: "post",
    path: "/students/pause/preview",
    resolver: ({ request }) => pausePreview(request),
  },
  {
    method: "post",
    path: "/students/pause",
    resolver: ({ request }) => pauseStudentsMock(request),
  },
  {
    method: "get",
    path: "/students/{id}/modalities/{modalityRowId}/pause/preview",
    resolver: ({ request, params }) => pauseChangePreview(request, params.id as string, params.modalityRowId as string),
  },
  {
    method: "put",
    path: "/students/{id}/modalities/{modalityRowId}/pause",
    resolver: ({ request, params }) => changePause(request, params.id as string, params.modalityRowId as string),
  },
  {
    // RF-INA-02 (issue 1277): o que vence e está em aberto de cada marcado.
    method: "post",
    path: "/students/accumulated-charges/preview",
    resolver: async ({ request }) => {
      const found = await accumulatedRequest(request);
      if (found instanceof Response) return found;
      if (found.charges.length && lacks("cancelCharge")) return notReleased();
      const students = mockStudents
        .map((s) => ({ s, mine: found.charges.filter((c) => c.studentId === s.id) }))
        .filter(({ mine }) => mine.length)
        .sort((a, b) => a.s.name.localeCompare(b.s.name, "pt-BR"))
        .map(({ s, mine }) => ({ studentId: s.id, name: s.name, count: mine.length, totalCents: mine.reduce((sum, c) => sum + c.amountCents, 0) }));
      return HttpResponse.json({ students, count: found.charges.length, totalCents: found.charges.reduce((sum, c) => sum + c.amountCents, 0) });
    },
  },
  {
    method: "post",
    path: "/students/accumulated-charges/cancel",
    resolver: async ({ request }) => {
      const found = await accumulatedRequest(request);
      if (found instanceof Response) return found;
      const bad = reasonCheck("CANCEL_CHARGE", found.body.reason, found.body.reasonText);
      if (bad) return studentBad(bad.field, bad.message);
      if (typeof found.body.totalCents !== "number") return studentBad("totalCents", "obrigatório");
      if (found.charges.length && lacks("cancelCharge")) return notReleased();
      if (found.charges.reduce((sum, c) => sum + c.amountCents, 0) !== found.body.totalCents) {
        return error(409, "CONFLICT", "Conflito.", [{ field: "totalCents", message: "as cobranças mudaram; confira o total de novo" }]);
      }
      found.charges.forEach((c) => cancelMock(c, found.body));
      return HttpResponse.json({ canceled: found.charges.length, students: new Set(found.charges.map((c) => c.studentId)).size });
    },
  },
  {
    // RN-PLA-10 (#1276): o que a volta de cada modalidade parada vai cobrar.
    method: "get",
    path: "/students/{id}/reactivation",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const stopped = (mockEnrollments[found.id]?.modalities ?? []).filter((m) => SITUATION_MOVES.REACTIVATE.from(m) && managed(m));
      const lines = stopped.map((m) => mockReturnLine(found.id, m));
      return HttpResponse.json({ lines, totalCents: lines.reduce((sum, l) => sum + l.amountCents, 0) });
    },
  },
  {
    // Issue 799 (RN-MAT-15, RN-MAT-23): troca de turma em lote, tudo ou nada.
    method: "post",
    path: "/students/class-change",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const body = (await request.json().catch(() => ({}))) as { studentIds?: string[]; classId?: string; ageConfirmations?: (Omit<AgeConfirmation, "classId"> & { studentId: string })[] };
      const ids = body.studentIds ?? [];
      if (!batchIds(ids)) return studentBad("studentIds", "de 1 a 100, sem repetir");
      const klass = mockClasses.find((c) => c.id === body.classId);
      if (!klass) return error(404, "NOT_FOUND", "Não encontrado.");
      if (activeRole() === "ADMINISTRATOR" && klass.unitId !== ADMIN_UNIT) return error(403, "FORBIDDEN", "Sem permissão.");
      const found = ids.map((id) => mockStudents.find((s) => s.id === id));
      if (found.some((s) => !s)) return error(404, "NOT_FOUND", "Não encontrado.");
      const rows = found.map((s) => (mockEnrollments[s!.id]?.modalities ?? []).find((m) => m.status === "ACTIVE" && m.unitId === klass.unitId && m.modalityId === klass.modalityId));
      const n = rows.findIndex((r) => !r);
      if (n >= 0) return studentBad(`studentIds[${n}]`, `${found[n]!.name}: sem a modalidade ativa na unidade da turma`);
      const moving = rows.filter((r) => r!.primaryClassId !== klass.id);
      // RN-MAT-23: confirma quem entra na turma; quem já a tem como outro horário não pede de novo.
      const outOfRange = rows.flatMap((r, i) => {
        const student = found[i]!;
        const warning = r!.primaryClassId === klass.id || r!.otherClassIds.includes(klass.id) ? null : mockAgeWarning(student.birthDate, klass.id);
        const sent = (body.ageConfirmations ?? []).filter((c) => c.studentId === student.id).map((c) => ({ ...c, classId: klass.id }));
        return warning && !isConfirmed(warning, sent) ? [{ field: `studentIds[${i}]`, message: `${student.name}: ${mockAgeText(warning)}` }] : [];
      });
      if (outOfRange.length) return ageRefusal(outOfRange);
      moving.forEach((r) => {
        r!.primaryClassId = klass.id;
        r!.otherClassIds = r!.otherClassIds.filter((c) => c !== klass.id);
      });
      return HttpResponse.json({ changed: moving.length, unchanged: ids.length - moving.length });
    },
  },
  {
    // RF-ALU-01: lista. Coordenador e Administrador (só a unidade de cadastro dele); Professor e portal 403. Ordem por nome; filtros combinam; size 25/50/100.
    method: "get",
    path: "/students",
    resolver: ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const role = activeRole();
      const p = new URL(request.url).searchParams;
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const bad: { field: string; message: string }[] = [];
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      const sort = p.get("sort");
      if (sort !== null && !["name", "name,asc", "name,desc", "createdAt,asc", "createdAt,desc"].includes(sort)) bad.push({ field: "sort", message: "use campo,asc ou campo,desc com um campo permitido" });
      for (const k of ["ageRangeId", "modalityId", "classId"]) for (const v of multi(p, k) ?? []) if (!uuid.test(v)) bad.push({ field: k, message: "id inválido" });
      if (p.get("levelId") !== null && !uuid.test(p.get("levelId")!)) bad.push({ field: "levelId", message: "id inválido" });
      for (const k of ["ageRangeId", "modalityId", "classId"]) if ((multi(p, k) ?? []).length > 50) bad.push({ field: k, message: "no máximo 50 valores" });
      bad.push(...periodBad(p));
      const quick = p.get("status");
      if (quick !== null && quick !== "ACTIVE" && quick !== "FORMER" && quick !== "BLOCKED") bad.push({ field: "status", message: "inválido" });
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const seal = p.get("seal");
      if (seal !== null && !SEALS.includes(seal as StudentSeal)) return studentBad("seal", "selo inválido");
      const rangeIds = multi(p, "ageRangeId");
      const rangesPicked = (rangeIds ?? []).map((id) => ageRanges.find((r) => r.id === id));
      if (rangesPicked.some((r) => !r)) return error(404, "NOT_FOUND", "Não encontrado.");
      const classIds = multi(p, "classId");
      const modalityIds = multi(p, "modalityId");
      // R19: turma que não existe é 404.
      if (classIds?.some((id) => !mockClasses.some((c) => c.id === id))) return error(404, "NOT_FOUND", "Não encontrado.");
      const financial = p.get("financial");
      if (financial !== null && financial !== "OVERDUE") return studentBad("financial", "inválido");
      const q = teacherKey((p.get("q") ?? "").trim());
      const inScope = mockStudents.filter((s) => role === "COORDINATOR" || studentInUnit(s, ADMIN_UNIT));
      const counts = { active: inScope.filter((s) => enrollmentStatus(s.id) === "ACTIVE").length, former: inScope.filter((s) => enrollmentStatus(s.id) === "FORMER").length, overdue: inScope.filter((s) => studentOverdue(s.id)).length, blocked: inScope.filter((s) => blockedStudent(s.id)).length };
      // Modalidade e turma valem na mesma linha em aberto (com turma, só a ativa) (a turma é principal ou outro horário), e o nível é a faixa atual dela.
      const levelId = p.get("levelId");
      const sameRow = (s: StudentDetail) =>
        (mockEnrollments[s.id]?.modalities ?? []).some((m) => (classIds ? m.status === "ACTIVE" : openRow(m)) && (!modalityIds || modalityIds.includes(m.modalityId)) && (!classIds || classIds.some((id) => m.primaryClassId === id || m.otherClassIds.includes(id))) && (!levelId || rowBelt(s.id, m.modalityId)?.id === levelId));
      const from = p.get("from"), to = p.get("to");
      const byName = sort === "name" || sort?.startsWith("name,");
      const dir = sort?.endsWith(",asc") || sort === "name" ? 1 : -1;
      const found = inScope
        .filter((s) => studentMatches(s, q))
        .filter((s) => !rangesPicked.length || rangesPicked.some((r) => covers(r!, ageOf(s.birthDate))))
        .filter((s) => !seal || sealsOf(s).includes(seal as StudentSeal))
        .filter((s) => (!modalityIds && !classIds && !levelId) || sameRow(s))
        .filter((s) => !quick || (quick === "BLOCKED" ? blockedStudent(s.id) : enrollmentStatus(s.id) === quick))
        .filter((s) => !financial || studentOverdue(s.id))
        .filter((s) => (!from || studentRowOf(s).createdAt.slice(0, 10) >= from) && (!to || studentRowOf(s).createdAt.slice(0, 10) <= to))
        // D3: sem ordem escolhida vale a criação, a mais recente primeiro (no mock, a posição na lista); o id desempata.
        .sort((a, b) => (byName ? dir * teacherKey(a.name).localeCompare(teacherKey(b.name)) : dir * (mockStudents.indexOf(a) - mockStudents.indexOf(b))) || a.id.localeCompare(b.id));
      const items = found.slice((page - 1) * size, page * size).map(studentRowOf);
      return HttpResponse.json({ items, page, size, total: found.length, counts });
    },
  },
  {
    // RF-ALU-01: cadastro. Adulto traz CPF, e-mail e celular; menor traz de 1 a 2 responsáveis (exatamente um financeiro).
    method: "post",
    path: "/students",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const created = buildStudent(((await request.json().catch(() => ({}))) as Partial<StudentInput>) ?? {});
      if (created instanceof Response) return created;
      mockStudents = [...mockStudents, created];
      return HttpResponse.json(created, { status: 201 });
    },
  },
  {
    // RF-MAT-06: cadastro rápido em grade; `dryRun` só confere, sem ele grava tudo ou nada (mesmas mensagens do servidor).
    method: "post",
    path: "/students/quick-registration",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const b = ((await request.json().catch(() => ({}))) as Partial<QuickRegistrationInput>) ?? {};
      const rows = b.rows ?? [];
      if (rows.length < 1 || rows.length > 200) return studentBad("rows", "de 1 a 200 linhas");
      const unit = units.find((u) => u.id === b.unitId);
      if (!unit) return error(404, "NOT_FOUND", "Não encontrado.");
      if (activeRole() === "ADMINISTRATOR" && unit.id !== ADMIN_UNIT) return error(403, "FORBIDDEN", "Sem permissão.");
      if (!unit.active) return studentBad("unitId", "unidade inválida");
      const checks = quickChecks(rows, unit.id);
      if (b.dryRun) return HttpResponse.json({ rows: checks });
      const refused = checks.flatMap((c) => c.errors.map((e) => ({ field: `rows[${c.index}].${e.field}`, message: e.message })));
      if (refused.length) return error(422, "UNPROCESSABLE", "Regra de negócio recusa o pedido.", refused);
      const unconfirmed = checks.filter((c) => (c.duplicate || c.duplicateOfRow !== undefined) && !rows[c.index].confirmDuplicate);
      if (unconfirmed.length) return error(409, "STUDENT_POSSIBLE_DUPLICATE", "Dados inválidos.", unconfirmed.map((c) => ({ field: `rows[${c.index}]`, message: "possível duplicidade" })));
      const seen = (i: number) => rows[i].ageConfirmation;
      const outOfRange = checks.filter((c) => c.ageWarning && !isConfirmed(c.ageWarning, seen(c.index) ? [seen(c.index)!] : []));
      if (outOfRange.length) return ageRefusal(outOfRange.map((c) => ({ field: `rows[${c.index}].classId`, message: mockAgeText(c.ageWarning!) })));
      // RN-MAT-26: o total confirmado é o do lote; sem ele (ou diferente) nada é gravado.
      if (!confirmedAs(b.confirmedCharges, forecastOf(checks.flatMap((c) => c.forecast?.charges ?? []) as MockForecastItem[]))) return notConfirmed();
      const before = { students: mockStudents, enrollments: { ...mockEnrollments } };
      const created: { id: string; name: string }[] = [];
      for (const [index, r] of rows.entries()) {
        const minor = isMinor(r.birthDate!);
        const student: StudentDetail = {
          id: crypto.randomUUID(), registeredUnitId: unit.id, name: r.name!.trim(), birthDate: r.birthDate!, minor, postalCode: null, street: null, number: null, complement: null, district: null, city: null,
          state: null, cpf: null, email: r.email || null, phone: r.phone ? onlyDigits(r.phone) : null, gender: null, referral: null, emergencyName: null, emergencyRelationship: null, emergencyPhone: null,
          photoUrl: null, emailProblem: false, guardians: [],
        };
        mockStudents = [...mockStudents, student];
        if (minor) mockPendingGuardians[student.id] = { name: r.guardianName!.trim(), phone: onlyDigits(r.guardianPhone!) };
        if (r.modalityId) {
          const added = addMockModalities(student, [{ unitId: unit.id, modalityId: r.modalityId, primaryClassId: r.classId!, planId: r.planId!, ageConfirmations: r.ageConfirmation ? [r.ageConfirmation] : [] }], r.alreadyTraining ? r.nextDueOn : undefined);
          if (added instanceof Response) {
            mockStudents = before.students;
            Object.keys(mockEnrollments).filter((id) => !(id in before.enrollments)).forEach((id) => delete mockEnrollments[id]);
            return error(422, "UNPROCESSABLE", "Regra de negócio recusa o pedido.", [{ field: `rows[${index}].classId`, message: "modalidade, turma ou plano recusados" }]);
          }
        }
        created.push({ id: student.id, name: student.name });
      }
      return HttpResponse.json({ created: created.length, students: created }, { status: 201 });
    },
  },
  {
    // RF-BUS-01: busca global da gestão (Coordenador e Administrador); Professor e portal 403, sem sessão 401.
    method: "get",
    path: "/search",
    resolver: ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR") return error(403, "FORBIDDEN", "Sem permissão.");
      const p = new URL(request.url).searchParams;
      return HttpResponse.json(mockSearch(p.get("q")));
    },
  },
  {
    // R22: lista simples de turma ou aula. Professor: só turma ou aula dele (404 fora); gestão: alcance de unidade; Aluno e portal 403.
    method: "get",
    path: "/students/simple",
    resolver: ({ request }) => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "COORDINATOR" && role !== "ADMINISTRATOR" && role !== "TEACHER") return error(403, "FORBIDDEN", "Sem permissão.");
      const p = new URL(request.url).searchParams;
      const lessonId = p.get("lessonId");
      let classId = p.get("classId");
      if ((classId === null) === (lessonId === null)) return studentBad(classId === null ? "classId" : "lessonId", "informe a turma ou a aula, só uma");
      if (lessonId) {
        const adhoc = mockAdhoc.find((a) => a.id === lessonId);
        if (adhoc) return role === "TEACHER" && adhoc.teacherId !== TEACHER_ANA ? error(404, "NOT_FOUND", "Não encontrado.") : HttpResponse.json([]);
        classId = /^(.+)-\d{4}-\d{2}-\d{2}-\d{2}:\d{2}$/.exec(lessonId)?.[1] ?? null;
      }
      const klass = mockClasses.find((c) => c.id === classId && c.status === "ACTIVE");
      if (!klass) return error(404, "NOT_FOUND", "Não encontrado.");
      if (role === "TEACHER" && klass.head !== TEACHER_ANA && !klass.assistants.includes(TEACHER_ANA)) return error(404, "NOT_FOUND", "Não encontrado.");
      if (role === "ADMINISTRATOR" && klass.unitId !== ADMIN_UNIT) return error(404, "NOT_FOUND", "Não encontrado.");
      // RN-INA-04: a bloqueada continua na lista, marcada.
      const inClass = (id: string) => (mockEnrollments[id]?.modalities ?? []).find((m) => openRow(m) && (m.primaryClassId === klass.id || m.otherClassIds.includes(klass.id)));
      const items = mockStudents
        .filter((s) => inClass(s.id))
        .sort((a, b) => teacherKey(a.name).localeCompare(teacherKey(b.name)) || a.id.localeCompare(b.id))
        // Faixa e grau de exemplo (a graduação real chega nas #105 e #106): alternam pela posição na lista.
        .map((s, i) => ({ id: s.id, name: s.name, photoUrl: s.photoUrl, ...SIMPLE_BELTS[i % SIMPLE_BELTS.length], // RN-CHK-05: para o Professor a pausada chega como bloqueada.
          blocked: role === "TEACHER" ? inClass(s.id)!.status !== "ACTIVE" : inClass(s.id)!.status.startsWith("BLOCKED"), paused: role !== "TEACHER" && inClass(s.id)!.status === "PAUSED" }));
      return HttpResponse.json(items);
    },
  },
  {
    // RF-ALU-06, R17: aniversariantes de hoje com modalidade ativa. Administrador (unidade dele); Professor (turmas dele, contato pela chave na unidade da turma); Coordenador e portal 403.
    method: "get",
    path: "/students/birthdays",
    resolver: () => {
      if (!loggedIn) return unauthenticated();
      const role = activeRole();
      if (role !== "ADMINISTRATOR" && role !== "TEACHER") return error(403, "FORBIDDEN", "Sem permissão.");
      const list = mockStudents
        .filter((s) => (role === "TEACHER" ? teacherUnitsOf(s.id).size > 0 : studentInUnit(s, ADMIN_UNIT) && hasActiveModality(s.id)) && sealsOf(s).includes("BIRTHDAY_TODAY"))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => {
          const row = studentRowOf(s);
          return {
            id: s.id, name: s.name, photoUrl: s.photoUrl, age: row.age, ageRange: row.ageRange, registeredUnit: row.registeredUnit,
          };
        });
      return HttpResponse.json(list);
    },
  },
  {
    // RN-ALU-06, R8: só id, nome, foto e situação da matrícula do aluno com esse CPF ou e-mail (um dos dois), de qualquer unidade.
    method: "get",
    path: "/students/lookup",
    resolver: ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const p = new URL(request.url).searchParams;
      const rawCpf = p.get("cpf"), rawEmail = p.get("email")?.trim() || null;
      if (Boolean(rawCpf) === Boolean(rawEmail)) return studentBad(rawCpf ? "email" : "cpf", "informe o CPF ou o e-mail, só um dos dois");
      let found: StudentDetail | undefined;
      if (rawCpf) {
        const cpf = onlyDigits(rawCpf);
        if (!isValidCpf(cpf)) return studentBad("cpf", "CPF inválido");
        found = mockStudents.find((s) => s.cpf === cpf);
      } else found = mockStudents.find((s) => s.email?.toLowerCase() === rawEmail!.toLowerCase());
      return found ? HttpResponse.json({ id: found.id, name: found.name, photoUrl: found.photoUrl, draftStep: (found.cpf ? mockDrafts[found.cpf]?.step : undefined) ?? null }) : error(404, "NOT_FOUND", "Não encontrado.");
    },
  },
  {
    // RN-MAT-01, 02, 03, 04, 19: matricula, acrescenta modalidade ou reabre a matrícula do ex-aluno; tudo ou nada.
    method: "post",
    path: "/students/{id}/modalities",
    resolver: async ({ request, params }) => {
      const found = enrollingStudent(params.id as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as { modalities?: ModalityBody[] }) ?? {};
      const asked = body.modalities;
      if (!Array.isArray(asked) || asked.length === 0) return studentBad("modalities", "obrigatório");
      for (const m of asked) for (const k of ["unitId", "modalityId", "primaryClassId", "planId"] as const) if (!m?.[k]) return studentBad(k, "obrigatório");
      const added = addMockModalities(found, asked);
      return added instanceof Response ? added : HttpResponse.json(enrollmentView(found.id), { status: 201 });
    },
  },
  {
    // RN-MAT-24: matrícula em andamento pelo CPF; sem rascunho, 404.
    method: "get",
    path: "/enrollment-drafts",
    resolver: ({ request }) => {
      const found = draftCpf(new URL(request.url).searchParams.get("cpf"));
      if (found instanceof Response) return found;
      const draft = mockDrafts[found.cpf];
      return draft ? HttpResponse.json(draft) : error(404, "NOT_FOUND", "Não encontrado.");
    },
  },
  {
    // RN-MAT-24: etapa da lista e conteúdo até 64 KB (400); aluno com modalidade ativa, 409.
    method: "put",
    path: "/enrollment-drafts",
    resolver: async ({ request }) => {
      const body = ((await request.json().catch(() => ({}))) as Partial<MockDraft> & { cpf?: string }) ?? {};
      const found = draftCpf(body.cpf);
      if (found instanceof Response) return found;
      if (!body.step || !["STUDENT", "MODALITIES", "SUMMARY"].includes(body.step)) return studentBad("step", "STUDENT, MODALITIES ou SUMMARY");
      if (!body.data || typeof body.data !== "object") return studentBad("data", "obrigatório");
      if (new TextEncoder().encode(JSON.stringify(body.data)).length > 64 * 1024) return studentBad("data", "até 64 KB");
      if (found.student && enrollmentStatus(found.student.id) === "ACTIVE") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      mockDrafts[found.cpf] = { step: body.step, data: body.data, updatedAt: new Date().toISOString() };
      return HttpResponse.json(mockDrafts[found.cpf]);
    },
  },
  {
    method: "delete",
    path: "/enrollment-drafts",
    resolver: ({ request }) => {
      const found = draftCpf(new URL(request.url).searchParams.get("cpf"));
      if (found instanceof Response) return found;
      delete mockDrafts[found.cpf];
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RF-MAT-01: prévia de quem ainda não é aluno; não grava nada.
    method: "post",
    path: "/enrollments/preview",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const body = ((await request.json().catch(() => ({}))) as ConclusionBody & { birthDate?: string }) ?? {};
      if (!body.birthDate) return studentBad("birthDate", "obrigatório");
      const preview = mockPreview({ id: "new", birthDate: body.birthDate } as StudentDetail, body);
      return preview instanceof Response ? preview : HttpResponse.json(preview);
    },
  },
  {
    // RN-MAT-24: o aluno só nasce aqui, junto da matrícula (tudo ou nada).
    method: "post",
    path: "/enrollments/conclude",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const body = ((await request.json().catch(() => ({}))) as ConclusionBody & { student?: Partial<StudentInput> }) ?? {};
      if (!body.student) return studentBad("student", "obrigatório");
      const unitId = body.modalities?.[0]?.unitId;
      if (!unitId) return studentBad("modalities", "obrigatório");
      const created = buildStudent({ ...body.student, registeredUnitId: unitId });
      if (created instanceof Response) return created;
      const before = mockStudents;
      mockStudents = [...before, created];
      const res = concludeMock(created, body, "new");
      if (res.status !== 201) mockStudents = before;
      else if (created.cpf) delete mockDrafts[created.cpf];
      return res;
    },
  },
  {
    method: "post",
    path: "/enrollments/origin-proof",
    resolver: ({ request }) => studentAccess() ?? storeProof(request, "new"),
  },
  {
    // RN-ALU-06: responsável já cadastrado; contato e endereço só com aluno dele no alcance.
    method: "get",
    path: "/guardians/lookup",
    resolver: ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const cpf = onlyDigits(new URL(request.url).searchParams.get("cpf") ?? "");
      if (!isValidCpf(cpf)) return studentBad("cpf", "CPF inválido");
      const linked = mockStudents.flatMap((s) => s.guardians.filter((g) => guardianCpfs[g.guardianId] === cpf).map((g) => ({ s, g })));
      if (!linked.length) return error(404, "NOT_FOUND", "Não encontrado.");
      const reachable = linked.filter((x) => studentInReach(x.s));
      const near = reachable.find((x) => x.s.street) ?? reachable[0];
      return HttpResponse.json(
        near
          ? { name: near.g.name, email: near.g.email, phone: near.g.phone, address: near.s.street ? { postalCode: near.s.postalCode, street: near.s.street, number: near.s.number, complement: near.s.complement, district: near.s.district, city: near.s.city, state: near.s.state } : null }
          : { name: linked[0].g.name, email: null, phone: null, address: null },
      );
    },
  },
  {
    // RN-MAT-01: sem matrícula, 200 com situação NONE e lista vazia; `canEdit` por unidade.
    method: "get",
    path: "/students/{id}/enrollment",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      return found instanceof Response ? found : HttpResponse.json(enrollmentView(found.id));
    },
  },
  {
    // RN-COB-01 (#1269): o que mudaria com outro dia de vencimento; só lê.
    method: "get",
    path: "/students/{id}/enrollment/due-day",
    resolver: ({ request, params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const day = new URL(request.url).searchParams.get("day");
      if (!day) return studentBad("dueDay", "obrigatório");
      const preview = dueDayPreview(found.id, Number(day));
      return preview instanceof Response ? preview : HttpResponse.json(preview);
    },
  },
  {
    // RN-COB-01 (#1269): muda o dia; nada é cobrado na hora e o total tem de ser o que a tela mostrou (409).
    method: "put",
    path: "/students/{id}/enrollment/due-day",
    resolver: async ({ request, params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const body = (await request.json().catch(() => ({}))) as { dueDay?: number; totalCents?: number };
      if (body.dueDay === undefined) return studentBad("dueDay", "obrigatório");
      if (body.totalCents === undefined) return studentBad("totalCents", "obrigatório");
      const preview = dueDayPreview(found.id, body.dueDay);
      if (preview instanceof Response) return preview;
      if (preview.totalCents !== body.totalCents) return conflict();
      mockEnrollments[found.id]!.dueDay = body.dueDay;
      logStudent(found.id, "student.due_day_changed", null);
      return HttpResponse.json(enrollmentView(found.id));
    },
  },
  {
    // RF-MAT-01, R1: prévia da nova matrícula; não grava nada.
    method: "post",
    path: "/students/{id}/enrollment/preview",
    resolver: async ({ request, params }) => {
      const found = enrollingStudent(params.id as string);
      if (found instanceof Response) return found;
      const preview = mockPreview(found, ((await request.json().catch(() => ({}))) as ConclusionBody) ?? {});
      return preview instanceof Response ? preview : HttpResponse.json(preview);
    },
  },
  {
    // RF-MAT-02: idade do aluno hoje e faixa da turma, para o aviso que a gestão confirma (RN-MAT-23); só lê.
    method: "get",
    path: "/students/{id}/enrollment/class-warnings",
    resolver: ({ request, params }) => {
      const found = enrollingStudent(params.id as string);
      if (found instanceof Response) return found;
      const classId = new URL(request.url).searchParams.get("classId");
      if (!classId || !/^[0-9a-f-]{36}$/i.test(classId)) return error(400, "BAD_REQUEST", "classId inválido.");
      const klass = mockClasses.find((c) => c.id === classId);
      if (!klass) return error(404, "NOT_FOUND", "Não encontrado.");
      const outside = unitDenied(klass.unitId);
      if (outside) return outside;
      const row = classRow(klass);
      const studentAge = ageOf(found.birthDate);
      const range = row.ageRange;
      return HttpResponse.json({
        studentAge,
        ageRange: range,
        ageOutOfRange: Boolean(range) && (studentAge < range!.minAge || (range!.maxAge !== null && studentAge > range!.maxAge)),
      });
    },
  },
  {
    // RF-MAT-01, R4: conclui; valida tudo antes de gravar (tudo ou nada), guarda o benefício, a graduação de origem e o início da matrícula por unidade.
    method: "post",
    path: "/students/{id}/enrollment/conclude",
    resolver: async ({ request, params }) => {
      const found = enrollingStudent(params.id as string);
      if (found instanceof Response) return found;
      return concludeMock(found, ((await request.json().catch(() => ({}))) as ConclusionBody) ?? {}, found.id);
    },
  },
  {
    // RF-COB-01 (#72): lista de cobranças. Coordenador e Administrador (só a unidade dele); situação calculada; counts ignora os filtros além da unidade; totals respeita todos.
    method: "get",
    path: "/charges",
    resolver: ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const role = activeRole();
      const p = new URL(request.url).searchParams;
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const [sortField, sortDir] = (p.get("sort") || "createdAt,desc").split(",");
      const bad: { field: string; message: string }[] = [];
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      if (!["createdAt", "dueOn", "amount", "student"].includes(sortField) || !["asc", "desc"].includes(sortDir)) bad.push({ field: "sort", message: "use campo,asc ou campo,desc com um campo permitido" });
      for (const k of ["modalityId", "classId"]) for (const v of multi(p, k) ?? []) if (!uuid.test(v)) bad.push({ field: k, message: "id inválido" });
      if (p.get("studentId") !== null && !uuid.test(p.get("studentId")!)) bad.push({ field: "studentId", message: "id inválido" });
      for (const k of ["modalityId", "classId", "status", "type"]) if ((multi(p, k) ?? []).length > 50) bad.push({ field: k, message: "no máximo 50 valores" });
      bad.push(...periodBad(p));
      const quick = p.get("quick");
      if (quick !== null && !["OVERDUE", "DUE_TODAY", "IN_REVIEW", "PAID_MONTH"].includes(quick)) bad.push({ field: "quick", message: "inválido" });
      const status = multi(p, "status");
      if (status && status.some((v) => !["PENDING", "DUE_TODAY", "OVERDUE", "IN_REVIEW", "PAID", "PAID_LATE", "CANCELED", "RENEGOTIATED", "REFUNDED"].includes(v))) bad.push({ field: "status", message: "inválido" });
      const type = multi(p, "type");
      if (type && type.some((v) => !["MONTHLY", "ENROLLMENT_FEE", "ONE_OFF", "INSTALLMENT", "READJUSTMENT_DIFF"].includes(v))) bad.push({ field: "type", message: "inválido" });
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const modalityIds = multi(p, "modalityId");
      const classIds = multi(p, "classId");
      const studentId = p.get("studentId");
      if (studentId && !mockStudents.some((s) => s.id === studentId && studentInReach(s))) return error(404, "NOT_FOUND", "Não encontrado.");
      if (modalityIds?.some((id) => !modalityCatalog.some((m) => m.id === id)) || classIds?.some((id) => !mockClasses.some((c) => c.id === id))) return error(404, "NOT_FOUND", "Não encontrado.");
      const today = isoDay(new Date());
      const rowOf = (c: MockCharge) => ({
        c, row: mockEnrollments[c.studentId]?.modalities.find((m) => m.id === c.modalityRowId), name: mockStudents.find((s) => s.id === c.studentId)!.name,
        receipt: mockReceipts.find((r) => r.chargeId === c.id), view: chargeRowView(c, today),
      });
      type Entry = ReturnType<typeof rowOf>;
      const inScope = mockCharges.filter((c) => role === "COORDINATOR" || c.unitId === ADMIN_UNIT).map(rowOf);
      const paidMonth = (r: Entry) => (r.view.status === "PAID" || r.view.status === "PAID_LATE") && r.receipt?.paidAt.slice(0, 7) === today.slice(0, 7);
      const count = (st: string) => inScope.filter((r) => r.view.status === st).length;
      const counts = { overdue: count("OVERDUE"), dueToday: count("DUE_TODAY"), inReview: count("IN_REVIEW"), paidMonth: inScope.filter(paidMonth).length, all: inScope.length };
      const q = teacherKey((p.get("q") ?? "").trim());
      const from = p.get("from");
      const to = p.get("to");
      const quickStatus: Record<string, string> = { OVERDUE: "OVERDUE", DUE_TODAY: "DUE_TODAY", IN_REVIEW: "IN_REVIEW" };
      const found = inScope
        .filter((r) => !quick || (quick === "PAID_MONTH" ? paidMonth(r) : r.view.status === quickStatus[quick]))
        .filter((r) => (!from || r.c.dueOn >= from) && (!to || r.c.dueOn <= to))
        .filter((r) => !status || status.includes(r.view.status))
        .filter((r) => !type || type.includes(r.c.type))
        .filter((r) => !studentId || r.c.studentId === studentId)
        .filter((r) => !modalityIds || (r.row && modalityIds.includes(r.row.modalityId)))
        .filter((r) => !classIds || (r.row && classIds.some((id) => r.row!.primaryClassId === id || r.row!.otherClassIds.includes(id))))
        .filter((r) => teacherKey(r.name).includes(q))
        .sort((a, b) => {
          // D3: sem ordem escolhida vale a criação (no mock, a posição na lista); o id desempata.
          const by = sortField === "amount" ? a.c.amountCents - b.c.amountCents : sortField === "student" ? teacherKey(a.name).localeCompare(teacherKey(b.name))
            : sortField === "dueOn" ? a.c.dueOn.localeCompare(b.c.dueOn) : mockCharges.indexOf(a.c) - mockCharges.indexOf(b.c);
          return (sortDir === "asc" ? by : -by) || a.c.id.localeCompare(b.c.id);
        });
      const sumOf = (statuses: string[]) => found.filter((r) => statuses.includes(r.view.status)).reduce((sum, r) => sum + r.c.amountCents, 0);
      // RN-ACE-32 (D2): sem o faturamento e sem filtro por aluno, o total e o pago não saem.
      const hidden = lacks("revenue") && !studentId;
      const totals = {
        count: found.length,
        amountCents: hidden ? null : found.reduce((sum, r) => sum + r.c.amountCents, 0),
        paidCents: hidden ? null : sumOf(["PAID", "PAID_LATE"]),
        openCents: sumOf(["PENDING", "DUE_TODAY", "OVERDUE", "IN_REVIEW"]),
        overdueCents: sumOf(["OVERDUE"]),
      };
      const studentSummary = studentId ? summarize(inScope.filter((r) => r.c.studentId === studentId).map((r) => r.view as unknown as ChargeRow)) : undefined;
      return HttpResponse.json({ items: found.slice((page - 1) * size, page * size).map((r) => r.view), page, size, total: found.length, counts, totals, studentSummary });
    },
  },
  {
    // RN-INA-05 (#1276): antes de registrar, quem volta e o que nasce se estas cobranças forem pagas.
    method: "get",
    path: "/charges/return-preview",
    resolver: ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean);
      if (!batchIds(ids)) return studentBad("ids", "de 1 a 100, sem repetir");
      if (ids.some((id) => !mockCharges.some((c) => c.id === id && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT)))) return error(404, "NOT_FOUND", "Não encontrado.");
      return HttpResponse.json({ returns: returnsFor(ids) });
    },
  },
  {
    // RN-COB-12 (#71): pagamento no balcão do valor total; segunda chamada é 409; `amountCents` diferente é 422.
    method: "post",
    path: "/charges/{id}/payments",
    resolver: async ({ request, params }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const charge = mockCharges.find((c) => c.id === params.id && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT));
      if (!charge) return error(404, "NOT_FOUND", "Não encontrado.");
      const body = ((await request.json().catch(() => ({}))) as { method?: string; paidAt?: string; observation?: string; amountCents?: number; sendReceipt?: boolean }) ?? {};
      if (!["CASH", "PIX_KEY", "CARD_MACHINE", "TRANSFER"].includes(body.method ?? "")) return studentBad("method", "meio inválido");
      if (body.paidAt && Date.parse(body.paidAt) > Date.now()) return studentBad("paidAt", "não pode ser futuro");
      if ((body.observation ?? "").length > 200) return studentBad("observation", "até 200 caracteres");
      if (charge.status !== "OPEN") return error(409, "CHARGE_NOT_PAYABLE", "Esta cobrança não pode receber pagamento.");
      if (body.amountCents !== undefined && body.amountCents !== charge.amountCents) return rule("amountCents", "igual ao valor da cobrança");
      const paidAt = body.paidAt ?? new Date().toISOString();
      const number = mockReceipts.filter((r) => r.unitId === charge.unitId).length + 1;
      const code = crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
      settleMock([charge.id]);
      mockReceipts.push({ code, unitId: charge.unitId, number, chargeId: charge.id, amountCents: charge.amountCents, paidAt, studentName: mockStudents.find((s) => s.id === charge.studentId)?.name ?? "", method: body.method, observation: body.observation ?? null, by: { id: session.account.id, name: session.account.name } });
      return HttpResponse.json({ id: crypto.randomUUID(), chargeId: charge.id, amountCents: charge.amountCents, method: body.method, paidAt, registeredBy: session.account.id, observation: body.observation ?? null, receipt: { number, code }, receiptEmail: body.sendReceipt ? "SENT" : "NOT_REQUESTED" }, { status: 201 });
    },
  },
  {
    // Issue 1279 (RF-COB-04): pagamento de várias cobranças, tudo ou nada; o valor conferido vai junto e o mesmo requestId não paga de novo.
    method: "post",
    path: "/charges/payments",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const b = ((await request.json().catch(() => ({}))) as { requestId?: string; method?: string; paidAt?: string; observation?: string; sendReceipt?: boolean; items?: { chargeId: string; amountCents?: number }[] }) ?? {};
      if (!b.requestId) return studentBad("requestId", "obrigatório");
      if (!["CASH", "PIX_KEY", "CARD_MACHINE", "TRANSFER"].includes(b.method ?? "")) return studentBad("method", "valor inválido");
      if (b.paidAt && Date.parse(b.paidAt) > Date.now()) return studentBad("paidAt", "não pode ser futuro");
      const observation = b.observation?.trim() || null;
      if ((observation ?? "").length > 200) return studentBad("observation", "até 200 caracteres");
      const items = b.items ?? [];
      const ids = items.map((i) => i.chargeId);
      if (!batchIds(ids)) return studentBad("items", "de 1 a 100, sem repetir");
      if (items.some((i) => !Number.isInteger(i.amountCents))) return studentBad("items", "informe o valor de cada cobrança");
      const send = !!b.sendReceipt;
      const hash = JSON.stringify(["PAYMENTS", session.account.id, b.method, b.paidAt ?? null, observation, send, items.map((i) => `${i.chargeId}:${i.amountCents}`).sort()]);
      const repeated = batchRepeat(b.requestId, hash);
      if (repeated) return repeated;
      const found = ids.map((id) => mockCharges.find((c) => c.id === id && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT)));
      if (found.some((c) => !c)) return error(404, "NOT_FOUND", "Não encontrado.");
      const charges = found as MockCharge[];
      const failures: { field: string; message: string }[] = [];
      let notOpen = false;
      charges.forEach((c, n) => {
        const name = mockStudents.find((s) => s.id === c.studentId)?.name ?? "";
        if (c.status !== "OPEN") {
          failures.push({ field: `items[${n}]`, message: `${name}: a cobrança não está mais em aberto` });
          notOpen = true;
        } else if (c.amountCents !== items[n].amountCents) failures.push({ field: `items[${n}]`, message: `${name}: o valor mudou` });
      });
      if (failures.length) return error(409, notOpen ? "CHARGE_NOT_PAYABLE" : "CONFLICT", "Conflito.", failures);
      const paidAt = b.paidAt ?? new Date().toISOString();
      const receipts = { queued: 0, withoutAddress: 0 };
      for (const c of [...charges].sort((x, y) => x.unitId.localeCompare(y.unitId) || x.id.localeCompare(y.id))) {
        const number = mockReceipts.filter((r) => r.unitId === c.unitId).length + 1;
        const code = crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
        settleMock([c.id]);
        mockReceipts.push({ code, unitId: c.unitId, number, chargeId: c.id, amountCents: c.amountCents, paidAt, studentName: mockStudents.find((s) => s.id === c.studentId)?.name ?? "", method: b.method, observation, by: { id: session.account.id, name: session.account.name } });
        const payer = payerOf(c.studentId);
        if (send) receipts[payer.email && !payer.problem ? "queued" : "withoutAddress"] += 1;
      }
      const body = { paid: charges.length, totalCents: charges.reduce((t, c) => t + c.amountCents, 0), receipts };
      mockBatches.set(b.requestId, { hash, body });
      return HttpResponse.json(body, { status: 201 });
    },
  },
  {
    // RF-COB-06 (#79): cobranças em atraso; mesma regra de "Em atraso" da lista. Administrador só a unidade dele; sem conta conectada, `daysToBlock` é nulo.
    method: "get",
    path: "/charges/overdue",
    resolver: ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const p = new URL(request.url).searchParams;
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const [sortField, sortDir] = (p.get("sort") || "daysLate,desc").split(",");
      const bad: { field: string; message: string }[] = [];
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      if (!["daysLate", "amount", "student"].includes(sortField) || !["asc", "desc"].includes(sortDir)) bad.push({ field: "sort", message: "use campo,asc ou campo,desc com um campo permitido" });
      const faixa = p.get("faixa");
      if (faixa !== null && !["UP_TO_30", "OVER_30", "BLOCKING_SOON", "TWO_UNPAID"].includes(faixa)) bad.push({ field: "faixa", message: "inválido" });
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const today = isoDay(new Date());
      const days = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
      const q = teacherKey((p.get("q") ?? "").trim());
      const blockOn = mockFunctions()["overdue-block"];
      const overdue = mockCharges.filter((c) => c.status === "OPEN" && chargeSituation(c, today) === "OVERDUE" && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT));
      // RN-INA-12 (#1275): sem bloqueio, a modalidade com 2 mensalidades ou parcelas em atraso entra no alerta.
      const unpaid = (row: string | null) => !blockOn && row !== null && overdue.filter((o) => o.modalityRowId === row && (o.type === "MONTHLY" || o.type === "INSTALLMENT")).length >= 2;
      const found = overdue
        .map((c) => {
          const v = chargeRowView(c, today);
          const payer = payerOf(c.studentId);
          const last = mockReminders.filter((r) => r.chargeId === c.id && r.kind !== "CHARGE_CREATED").pop();
          return {
            id: c.id, student: v.student, unit: v.unit, modality: v.modality, type: c.type, referenceMonth: c.referenceMonth, description: c.description, amountCents: c.amountCents, dueOn: c.dueOn,
            daysLate: days(today, c.dueOn), daysToBlock: blockOn ? (c.daysToBlock ?? null) : null, blocked: !!c.blocked, modalityRowId: c.modalityRowId, lastReminder: last ? { at: last.createdAt, channel: last.channel, status: last.status, reason: last.reason } : null, payer: { name: payer.name, phone: payer.phone },
          };
        })
        .filter((r) => teacherKey(r.student.name).includes(q))
        .filter((r) => !faixa || (faixa === "TWO_UNPAID" ? unpaid(r.modalityRowId) : faixa === "BLOCKING_SOON" ? r.daysToBlock !== null && r.daysToBlock <= 5 : faixa === "UP_TO_30" ? r.daysLate <= 30 : r.daysLate > 30))
        .sort((a, b) => {
          const by = sortField === "amount" ? a.amountCents - b.amountCents : sortField === "student" ? teacherKey(a.student.name).localeCompare(teacherKey(b.student.name)) : a.daysLate - b.daysLate;
          return (sortDir === "asc" ? by : -by) || a.id.localeCompare(b.id);
        });
      const range = (rows: typeof found) => ({ count: rows.length, amountCents: rows.reduce((sum, r) => sum + r.amountCents, 0) });
      const totals = { ...range(found), students: new Set(found.map((r) => r.student.id)).size, upTo30: range(found.filter((r) => r.daysLate <= 30)), over30: range(found.filter((r) => r.daysLate > 30)) };
      return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length, totalCents: totals.amountCents, totals });
    },
  },
  {
    // RF-COB-06 (#79): lembrete manual por e-mail; resultado por cobrança, na ordem do pedido. Cobrança fora do alcance derruba o pedido inteiro (404).
    method: "post",
    path: "/charges/reminders",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const ids = ((await request.json().catch(() => ({}))) as { chargeIds?: unknown }).chargeIds;
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || new Set(ids).size !== ids.length || !ids.every((i) => typeof i === "string" && uuid.test(i)))
        return studentBad("chargeIds", "de 1 a 100 ids de cobrança, sem repetir");
      const found = (ids as string[]).map((id) => mockCharges.find((c) => c.id === id && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT)));
      if (found.some((c) => !c)) return error(404, "NOT_FOUND", "Não encontrado.");
      const now = Date.now();
      const results = found.map((c) => {
        if (c!.status !== "OPEN") return { chargeId: c!.id, result: "NOT_OPEN" };
        if (mockReminders.some((r) => r.chargeId === c!.id && r.channel === "EMAIL" && r.status === "SENT" && now - Date.parse(r.createdAt) < 86_400_000)) return { chargeId: c!.id, result: "RECENT" };
        const payer = payerOf(c!.studentId);
        const reason = !payer.email ? "NO_ADDRESS" : payer.problem ? "EMAIL_PROBLEM" : null;
        mockReminders.push({ chargeId: c!.id, kind: "MANUAL", channel: "EMAIL", status: reason ? "SKIPPED" : "SENT", reason, createdAt: new Date(now).toISOString(), sentBy: { id: session.account.id, name: session.account.name } });
        return { chargeId: c!.id, result: reason ?? "SENT" };
      });
      return HttpResponse.json({ results });
    },
  },
  {
    // RF-COB-02 (#73): painel da cobrança; Coordenador e Administrador da unidade.
    method: "get",
    path: "/charges/{id}",
    resolver: ({ params }) => {
      const c = chargeFor(params.id as string);
      return c instanceof Response ? c : HttpResponse.json(chargeDetail(c));
    },
  },
  {
    // Issue 799: cancela em lote, tudo ou nada; a já cancelada é contada à parte.
    method: "post",
    path: "/charges/cancel",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const body = (await request.json().catch(() => ({}))) as { chargeIds?: string[]; reason?: string; reasonText?: string };
      const bad = reasonCheck("CANCEL_CHARGE", body.reason, body.reasonText);
      if (bad) return studentBad(bad.field, bad.message);
      const ids = body.chargeIds ?? [];
      if (!batchIds(ids)) return studentBad("chargeIds", "de 1 a 100, sem repetir");
      const found = ids.map((id) => mockCharges.find((c) => c.id === id && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT)));
      if (found.some((c) => !c)) return error(404, "NOT_FOUND", "Não encontrado.");
      if (lacks("cancelCharge")) return notReleased();
      const n = found.findIndex((c) => c!.status !== "OPEN" && c!.status !== "CANCELED");
      if (n >= 0) return error(409, "CONFLICT", "Conflito.", [{ field: `chargeIds[${n}]`, message: "a cobrança não está em aberto" }]);
      const open = found.filter((c) => c!.status === "OPEN") as MockCharge[];
      open.forEach((c) => cancelMock(c, body));
      return HttpResponse.json({ canceled: open.length, alreadyCanceled: found.length - open.length });
    },
  },
  {
    // RN-COB-10 (#73): cancela cobrança em aberto com motivo; repetir em cancelada é 200 sem efeito; as demais situações são 409.
    method: "post",
    path: "/charges/{id}/cancel",
    resolver: async ({ request, params }) => {
      const c = chargeFor(params.id as string);
      if (c instanceof Response) return c;
      const body = (await request.json().catch(() => ({}))) as { reason?: string; reasonText?: string };
      const bad = reasonCheck("CANCEL_CHARGE", body.reason, body.reasonText);
      if (bad) return studentBad(bad.field, bad.message);
      if (lacks("cancelCharge")) return notReleased();
      if (c.status === "OPEN") cancelMock(c, body);
      else if (c.status !== "CANCELED") return conflict();
      return HttpResponse.json(chargeDetail(c));
    },
  },
  {
    // RF-PAG-08 (issue 104): estorno total ou parcial da cobrança paga, com as validações do servidor; a mesma `key` devolve o painel sem novo estorno.
    method: "post",
    path: "/charges/{id}/refund",
    resolver: async ({ request, params }) => {
      const c = chargeFor(params.id as string);
      if (c instanceof Response) return c;
      const b = ((await request.json().catch(() => ({}))) as { key?: string; kind?: string; amountCents?: number; reason?: string; reasonText?: string }) ?? {};
      if (!/^[0-9a-f-]{36}$/i.test(b.key ?? "")) return studentBad("key", "obrigatório");
      if (b.kind !== "TOTAL" && b.kind !== "PARTIAL") return studentBad("kind", "TOTAL ou PARTIAL");
      if (!Number.isInteger(b.amountCents) || b.amountCents! <= 0) return studentBad("amountCents", "maior que zero");
      const bad = reasonCheck("REFUND", b.reason, b.reasonText);
      if (bad) return studentBad(bad.field, bad.message);
      if (lacks("refund")) return notReleased();
      const used = mockReceipts.find((r) => r.refunds?.some((f) => f.key === b.key));
      if (used) return used.chargeId === c.id ? HttpResponse.json(chargeDetail(c)) : conflict();
      const r = mockReceipts.find((x) => x.chargeId === c.id);
      if (c.status !== "PAID" || !r) return conflict();
      const net = r.amountCents - refundedOf(r);
      if (b.kind === "TOTAL" && b.amountCents !== net) return conflict();
      if (b.kind === "PARTIAL" && b.amountCents! >= net) return studentBad("amountCents", "menor que o valor líquido");
      const now = new Date().toISOString();
      const why = reasonStored(b.reason, b.reasonText);
      r.refunds = [...(r.refunds ?? []), { key: b.key!, kind: b.kind, amountCents: b.amountCents!, reason: why.reason, reasonText: why.reasonText, refundedAt: now, by: { id: session.account.id, name: session.account.name } }];
      if (b.kind === "TOTAL") c.status = "REFUNDED";
      else {
        r.canceled = [...(r.canceled ?? []), { code: r.code, suffix: r.suffix ?? "", amountCents: net, note: r.note, canceledAt: now }];
        r.code = crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
        r.suffix = String.fromCharCode(65 + r.canceled.length - 1);
        const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(b.amountCents! / 100);
        r.note = `Estorno parcial de ${money} em ${new Date(now).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;
      }
      return HttpResponse.json(chargeDetail(c));
    },
  },
  {
    // RN-COB-09 (#73): renegocia cobranças em aberto do mesmo aluno e unidade em 1 a 6 parcelas mensais; o resto dos centavos vai para a primeira.
    method: "post",
    path: "/charges/renegotiate",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const b = ((await request.json().catch(() => ({}))) as { chargeIds?: string[]; amountCents?: number | null; firstDueOn?: string; installments?: number; reason?: string; reasonText?: string }) ?? {};
      const badReason = reasonCheck("RENEGOTIATE", b.reason, b.reasonText);
      if (badReason) return studentBad(badReason.field, badReason.message);
      const ids = b.chargeIds ?? [];
      if (ids.length === 0 || new Set(ids).size !== ids.length) return studentBad("chargeIds", "uma ou mais cobranças, sem repetir");
      const n = b.installments ?? 0;
      if (!Number.isInteger(n) || n < 1 || n > 6) return studentBad("installments", "de 1 a 6");
      const first = b.firstDueOn ?? "";
      const parsed = new Date(`${first}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== first) return studentBad("firstDueOn", "data inválida");
      if (first < isoDay(new Date())) return studentBad("firstDueOn", "não pode ser anterior a hoje");
      const found = ids.map((id) => mockCharges.find((c) => c.id === id && (activeRole() === "COORDINATOR" || c.unitId === ADMIN_UNIT)));
      if (found.some((c) => !c)) return error(404, "NOT_FOUND", "Não encontrado.");
      const originals = found as MockCharge[];
      if (new Set(originals.map((c) => c.studentId)).size > 1) return studentBad("chargeIds", "do mesmo aluno e da mesma academia");
      if (new Set(originals.map((c) => c.modalityRowId)).size > 1) return studentBad("chargeIds", "da mesma modalidade, sem misturar mensalidade com avulsa ou taxa");
      if (originals.some((c) => c.status !== "OPEN")) return conflict();
      const sum = originals.reduce((t, c) => t + c.amountCents, 0);
      const total = b.amountCents ?? sum;
      if (total !== sum && originals.length > 1) return studentBad("amountCents", "só pode mudar com uma única cobrança");
      if (total > 10_000_000) return studentBad("amountCents", "até 10000000 centavos");
      if (total <= 0 || total < n) return studentBad("amountCents", "ao menos 1 centavo por parcela");
      const head = [...originals].sort((a, c) => a.dueOn.localeCompare(c.dueOn))[0];
      const group = crypto.randomUUID();
      const [y, m, d] = first.split("-").map(Number);
      const base = Math.floor(total / n);
      const made: MockCharge[] = Array.from({ length: n }, (_, i) => {
        const last = new Date(Date.UTC(y, m + i, 0)).getUTCDate();
        const month = new Date(Date.UTC(y, m - 1 + i, 1));
        return {
          id: crypto.randomUUID(), type: "INSTALLMENT", studentId: head.studentId, unitId: head.unitId, modalityRowId: head.modalityRowId, referenceMonth: head.referenceMonth,
          dueOn: `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`, toleranceDays: 0,
          amountCents: i === 0 ? total - base * (n - 1) : base, status: "OPEN", description: "", originId: head.id, renegotiationId: group, createdBy: { id: session.account.id, name: session.account.name },
        };
      });
      for (const c of originals) Object.assign(c, { status: "RENEGOTIATED", reason: b.reason, reasonText: reasonStored(b.reason, b.reasonText).reasonText ?? undefined, renegotiationId: group, renegotiatedBy: { id: session.account.id, name: session.account.name }, renegotiatedAt: new Date().toISOString() });
      mockCharges.push(...made);
      const today = isoDay(new Date());
      return HttpResponse.json(made.map((c) => chargeRowView(c, today)), { status: 201 });
    },
  },
  {
    // RF-AEX-01 (#155): página pública da aula experimental (as regras estão em trial.ts).
    method: "get",
    path: "/public/trial/{shortName}",
    resolver: ({ params }) => {
      const r = trialPage(String(params.shortName));
      return HttpResponse.json(r.body!, { status: r.status });
    },
  },
  {
    method: "post",
    path: "/public/trial/{shortName}/requests",
    resolver: async ({ params, request }) => {
      const r = trialRequest(String(params.shortName), ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
      return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
    },
  },
  {
    // RN-COB-21 (issue 1290): pagamento pelo link do e-mail, sem sessão.
    method: "get",
    path: "/public/charges/{code}",
    resolver: ({ params }) => {
      const r = payByLinkView(String(params.code));
      return HttpResponse.json(r.body, { status: r.status });
    },
  },
  {
    method: "post",
    path: "/public/charges/{code}/payments",
    resolver: ({ params }) => {
      const r = payByLinkStart(String(params.code));
      return HttpResponse.json(r.body, { status: r.status });
    },
  },
  {
    // RN-COB-16 (#71): conferência pública, sem sessão; só unidade, número, referência, valor, data e iniciais.
    method: "get",
    path: "/public/receipts/{code}",
    resolver: ({ params }) => {
      const found = receiptByCode(params.code as string);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      const { r } = found;
      const c = mockCharges.find((x) => x.id === r.chargeId)!;
      const row = mockEnrollments[c.studentId]?.modalities.find((x) => x.id === c.modalityRowId);
      const reference = c.type === "MONTHLY" ? `${modalityCatalog.find((m) => m.id === row?.modalityId)?.name ?? ""} · ${c.referenceMonth!.slice(5, 7)}/${c.referenceMonth!.slice(0, 4)}` : c.description;
      return HttpResponse.json({ unit: units.find((u) => u.id === r.unitId)?.name ?? "", number: r.number, suffix: found.suffix, reference, amountCents: found.amountCents, paidAt: r.paidAt, payerInitials: initials(r.studentName), note: found.note, canceled: found.canceledAt !== null, canceledAt: found.canceledAt });
    },
  },
  {
    // RN-COB-16 (#75): PDF do recibo pelo código, sem sessão; código desconhecido é 404.
    method: "get",
    path: "/public/receipts/{code}/pdf",
    resolver: ({ params }) => {
      if (!receiptByCode(params.code as string)) return error(404, "NOT_FOUND", "Não encontrado.");
      return new HttpResponse("%PDF-1.4\n%%EOF\n", { headers: { "Content-Type": "application/pdf" } });
    },
  },
  {
    // RN-COB-16 (#338): PDF do recibo com o CPF completo, só com sessão e acesso a cobranças; código desconhecido é 404.
    method: "get",
    path: "/receipts/{code}/pdf",
    resolver: ({ params }) => {
      const denied = studentAccess();
      if (denied) return denied;
      if (!receiptByCode(params.code as string)) return error(404, "NOT_FOUND", "Não encontrado.");
      return new HttpResponse("%PDF-1.4\n%%EOF\n", { headers: { "Content-Type": "application/pdf" } });
    },
  },
  {
    // RF-COB-03, RN-COB-02 (#1269): as mensalidades que vencem nos próximos 30 dias e ainda não foram criadas; só lê.
    method: "get",
    path: "/billing/generation-preview",
    resolver: () => {
      const denied = studentAccess();
      if (denied) return denied;
      const today = isoDay(new Date());
      const to = addDays(today, 30);
      const inReach = (id: string) => activeRole() === "COORDINATOR" || id === ADMIN_UNIT;
      const scope = units.filter((u) => u.active && inReach(u.id));
      type PreviewLine = { dueOn: string; unitId: string; amountCents: number } & Record<string, unknown>;
      const lines: PreviewLine[] = [];
      const skipped: unknown[] = [];
      for (const unit of scope) {
        for (const [studentId, e] of Object.entries(mockEnrollments)) {
          const student = mockStudents.find((s) => s.id === studentId);
          for (const row of e.modalities) {
            if (!student || row.unitId !== unit.id) continue;
            const modality = modalityCatalog.find((m) => m.id === row.modalityId)?.name ?? "";
            const next = nextDueOf(studentId, row);
            const skip = (reason: string) => skipped.push({ studentId, student: student.name, modality, unit: unit.name, dueOn: next, reason });
            if (next > to) continue;
            if (row.status === "ENDED") {
              const again = e.modalities.some((m) => m.modalityId === row.modalityId && m.status === "ACTIVE");
              if (!again && row.endedAt?.slice(0, 7) === today.slice(0, 7)) skip("MODALITY_ENDED");
              continue;
            }
            if (closureOpenAt(row.id)) {
              skip("END_REQUESTED");
              continue;
            }
            const { plan, discount, amount } = rowMonthly(row);
            if (!plan) continue;
            if (amount === 0) {
              skip("FULL_BENEFIT");
              continue;
            }
            for (let dueOn = next; dueOn <= to; dueOn = onDay(dueOn, dueDayOf(studentId), 1)) {
              lines.push({ dueOn, unitId: unit.id, studentId, student: student.name, modalityRowId: row.id, modality, unit: unit.name, plan: plan.name, discountCents: discount, amountCents: amount, adjustable: dueOn === next });
            }
          }
        }
      }
      const sum = (values: number[]) => values.reduce((t, v) => t + v, 0);
      const days = [...new Set(lines.map((l) => l.dueOn))].sort().map((dueOn) => {
        const ofDay = lines.filter((l) => l.dueOn === dueOn);
        const generatesOn = addDays(dueOn, -10) > today ? addDays(dueOn, -10) : today;
        return { dueOn, generatesOn, count: ofDay.length, totalCents: sum(ofDay.map((l) => l.amountCents)), lines: ofDay.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== "unitId"))) };
      });
      const created = mockCharges.filter((c) => c.type === "MONTHLY" && (c.status === "OPEN" || c.status === "IN_REVIEW") && c.dueOn >= today && c.dueOn <= to && scope.some((u) => u.id === c.unitId));
      return HttpResponse.json({
        from: today, to, days, count: lines.length, totalCents: sum(lines.map((l) => l.amountCents)),
        alreadyCreated: { count: created.length, totalCents: sum(created.map((c) => c.amountCents)) }, skipped,
      });
    },
  },
  {
    method: "get",
    path: "/billing/payment-cases",
    resolver: () => {
      const denied = studentAccess();
      if (denied) return denied;
      const reach = activeRole() === "COORDINATOR" ? mockPaymentCases : mockPaymentCases.filter((c) => c.unit.id === ADMIN_UNIT);
      return HttpResponse.json({ items: reach });
    },
  },
  {
    method: "post",
    path: "/billing/payment-cases/{id}/resolve",
    resolver: async ({ request, params }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const { resolution } = (await request.json()) as { resolution?: string };
      const found = mockPaymentCases.find((c) => c.id === params.id);
      const valid = resolution === "REFUNDED" || resolution === "CREDITED" || (resolution === "SETTLED" && found?.kind !== "DUPLICATE");
      if (!valid) return error(422, "UNPROCESSABLE", "Dados inválidos.", [{ field: "resolution", message: "valor inválido" }]);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      mockPaymentCases = mockPaymentCases.filter((c) => c.id !== found.id);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RF-COB-08 (#77): recebimentos do dia da unidade, calculados dos pagamentos do simulado; só lê. Unidade fora do alcance: resposta vazia.
    method: "get",
    path: "/billing/daily-receipts",
    resolver: ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const q = new URL(request.url).searchParams;
      const unitId = q.get("unitId");
      if (!unitId || !/^[0-9a-f-]{36}$/i.test(unitId)) return studentBad("unitId", "obrigatório");
      const localDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
      const today = localDay(new Date());
      const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
      const wantedFrom = q.get("from") || "";
      const wantedTo = q.get("to") || "";
      if (wantedFrom && !isDay(wantedFrom)) return studentBad("from", "use AAAA-MM-DD");
      if (wantedTo && !isDay(wantedTo)) return studentBad("to", "use AAAA-MM-DD");
      const from = wantedFrom || wantedTo || today;
      const to = wantedTo || from;
      if (to < from) return studentBad("to", "anterior ao início");
      const reach = activeRole() === "COORDINATOR" || unitId === ADMIN_UNIT;
      // RN-ACE-32 (D1): sem o faturamento, só o dia de hoje.
      if (reach && lacks("revenue") && !(from === today && to === today)) return notReleased();
      // Fora do alcance, since = today: não revela a criação da unidade.
      const since = reach ? (UNIT_CREATED_ON) : today;
      if (reach) {
        if (from > today) return studentBad("from", "não pode ser futura");
        if (to > today) return studentBad("to", "não pode ser futura");
        if (from < since) return studentBad("from", "anterior à criação da unidade");
        if ((Date.parse(to) - Date.parse(from)) / 86_400_000 >= 366) return studentBad("to", "intervalo de no máximo 366 dias");
      }
      const inReach = mockReceipts.filter((r) => reach && r.unitId === unitId);
      const inPeriod = (at: string) => localDay(new Date(at)) >= from && localDay(new Date(at)) <= to;
      // Só os totais: a lista de pagamentos não vai ao cliente (issue 112).
      const payments = inReach
        .filter((r) => inPeriod(r.paidAt))
        .sort((a, b) => b.paidAt.localeCompare(a.paidAt))
        .map((r) => ({ method: r.method ?? "CASH", registeredBy: r.by ?? null, amountCents: r.amountCents }));
      // A devolução conta no dia em que aconteceu, no meio do pagamento original e sem pessoa (issue 1265).
      const refunds = inReach.flatMap((r) => (r.refunds ?? []).filter((f) => inPeriod(f.refundedAt)).map((f) => ({ method: r.method ?? "CASH", amountCents: f.amountCents })));
      const refundedOfMethod = (method: string) => refunds.filter((f) => f.method === method).reduce((t, f) => t + f.amountCents, 0);
      const refundedCents = refunds.reduce((t, f) => t + f.amountCents, 0);
      const total = (list: typeof payments) => ({ count: list.length, totalCents: list.reduce((t, p) => t + p.amountCents, 0) });
      const group = (list: typeof payments, id: (p: (typeof payments)[number]) => string) => {
        const groups = new Map<string, typeof payments>();
        for (const p of list) groups.set(id(p), [...(groups.get(id(p)) ?? []), p]);
        return [...groups.values()];
      };
      const byMethod = (list: typeof payments) => group(list, (p) => p.method).map((g) => ({ method: g[0].method, ...total(g) }));
      const onlyRefunded = [...new Set(refunds.map((f) => f.method))].filter((m) => !payments.some((p) => p.method === m));
      return HttpResponse.json({
        from,
        to,
        today,
        since,
        ...total(payments),
        refundedCents,
        netCents: total(payments).totalCents - refundedCents,
        byMethod: [
          ...byMethod(payments).map((m) => ({ ...m, refundedCents: refundedOfMethod(m.method) })),
          ...onlyRefunded.map((method) => ({ method, count: 0, totalCents: 0, refundedCents: refundedOfMethod(method) })),
        ],
        byRegistrar: group(payments, (p) => p.registeredBy?.id ?? "").map((g) => ({ registeredBy: g[0].registeredBy, ...total(g), byMethod: byMethod(g) })),
      });
    },
  },
  {
    // RN-COB-02, RN-COB-10 (#74, #1269): cancela a próxima mensalidade da modalidade, a que vence em até 30 dias (fica CANCELED com o motivo) e
    // avança; outro vencimento, 409.
    method: "post",
    path: "/students/{id}/modalities/{modalityRowId}/next-charge/cancel",
    resolver: async ({ request, params }) => {
      const found = nextChargeFor(params.id as string, params.modalityRowId as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as { reason?: unknown; reasonText?: unknown; dueOn?: string }) ?? {};
      const bad = reasonCheck("CANCEL_CHARGE", body.reason, body.reasonText);
      if (bad) return studentBad(bad.field, bad.message);
      if (lacks("cancelCharge")) return notReleased();
      if ((body.dueOn ?? found.dueOn) !== found.dueOn || found.dueOn > addDays(isoDay(new Date()), 30)) return conflict();
      const c: MockCharge = {
        id: crypto.randomUUID(), type: "MONTHLY", studentId: params.id as string, unitId: found.row.unitId, modalityRowId: found.row.id, referenceMonth: firstOfMonth(found.dueOn),
        dueOn: found.dueOn, periodStart: found.dueOn, periodEnd: onDay(found.dueOn, dueDayOf(params.id as string), 1), toleranceDays: 0, amountCents: rowMonthly(found.row).amount, status: "OPEN", description: "",
      };
      cancelMock(c, body);
      mockCharges.push(c);
      return HttpResponse.json({ chargeId: c.id, referenceMonth: c.referenceMonth });
    },
  },
  {
    // RN-COB-11 (#76): cobrança avulsa; o requestId vira o id da cobrança (200 na repetição igual, 409 com outros dados). Fora da geração de mensalidades.
    method: "post",
    path: "/students/{id}/charges",
    resolver: async ({ request, params }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const b = ((await request.json().catch(() => ({}))) as { requestId?: string; unitId?: string; description?: unknown; amountCents?: unknown; dueOn?: unknown }) ?? {};
      if (!b.unitId) return studentBad("unitId", "obrigatório");
      const fields = oneOffFields(b);
      if (fields instanceof Response) return fields;
      const { description, amountCents: amount, dueOn } = fields;
      if (dueOn < isoDay(new Date())) return studentBad("dueOn", "não pode ser anterior a hoje");
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      if (!units.some((u) => u.id === b.unitId) || (activeRole() === "ADMINISTRATOR" && b.unitId !== ADMIN_UNIT)) return error(404, "NOT_FOUND", "Não encontrado.");
      const same = b.requestId ? mockCharges.find((c) => c.id === b.requestId) : undefined;
      if (same) {
        const equal = same.type === "ONE_OFF" && same.studentId === found.id && same.unitId === b.unitId && same.description === description && same.amountCents === amount && same.dueOn === dueOn;
        return equal ? HttpResponse.json(chargeRowView(same, isoDay(new Date()))) : conflict();
      }
      if (!(mockEnrollments[found.id]?.modalities ?? []).some((m) => m.unitId === b.unitId) || (found.minor && !found.guardians.some((g) => g.financial)))
        return error(422, "UNPROCESSABLE", "Regra de negócio recusa o pedido.");
      const c: MockCharge = { id: b.requestId ?? crypto.randomUUID(), type: "ONE_OFF", studentId: found.id, unitId: b.unitId, modalityRowId: null, referenceMonth: null, dueOn, toleranceDays: 0, amountCents: amount, status: "OPEN", description, createdBy: { id: session.account.id, name: session.account.name } };
      mockCharges.push(c);
      return HttpResponse.json(chargeRowView(c, isoDay(new Date())), { status: 201 });
    },
  },
  {
    // Issue 1279 (RN-COB-11): uma cobrança avulsa por aluno marcado ou da turma, tudo ou nada. A recusa diz todas as falhas em `studentIds[n]`; sem matrícula na unidade, sem nome.
    method: "post",
    path: "/charges/one-off",
    resolver: async ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const b = ((await request.json().catch(() => ({}))) as { requestId?: string; unitId?: string; classId?: string; studentIds?: string[]; description?: unknown; amountCents?: unknown; dueOn?: unknown }) ?? {};
      if (!b.requestId) return studentBad("requestId", "obrigatório");
      if (!b.unitId) return studentBad("unitId", "obrigatório");
      const fields = oneOffFields(b);
      if (fields instanceof Response) return fields;
      const { description, amountCents, dueOn } = fields;
      const ids = b.studentIds ?? [];
      const max = b.classId ? 200 : 100;
      if (!batchIds(ids, max)) return studentBad("studentIds", `de 1 a ${max}, sem repetir`);
      const hash = JSON.stringify(["ONE_OFF_CHARGES", session.account.id, b.unitId, b.classId ?? null, description, amountCents, dueOn, [...ids].sort()]);
      const repeated = batchRepeat(b.requestId, hash);
      if (repeated) return repeated;
      const unitId = b.unitId;
      if (!units.some((u) => u.id === unitId) || (activeRole() === "ADMINISTRATOR" && unitId !== ADMIN_UNIT)) return error(404, "NOT_FOUND", "Não encontrado.");
      if (dueOn < isoDay(new Date())) return studentBad("dueOn", "não pode ser anterior a hoje");
      const klass = b.classId ? mockClasses.find((c) => c.id === b.classId && c.unitId === unitId) : undefined;
      if (b.classId && !klass) return error(404, "NOT_FOUND", "Não encontrado.");
      const found = ids.map((id) => mockStudents.find((s) => s.id === id));
      if (found.some((s) => !s)) return error(404, "NOT_FOUND", "Não encontrado.");
      const failures: { field: string; message: string }[] = [];
      let stale = false;
      (found as StudentDetail[]).forEach((s, n) => {
        const field = `studentIds[${n}]`;
        const rows = (mockEnrollments[s.id]?.modalities ?? []).filter((m) => m.unitId === unitId);
        const inClass = !!klass && (!!klass.scenario?.roster.some((r) => r.id === s.id) || rows.some((m) => m.status === "ACTIVE" && (m.primaryClassId === klass.id || m.otherClassIds.includes(klass.id))));
        if (studentAnonymizedAt[s.id]) {
          failures.push({ field, message: "cadastro anonimizado" });
          stale = true;
        } else if (!rows.length) failures.push({ field, message: "aluno sem matrícula nesta academia" });
        else if (klass && !inClass) {
          failures.push({ field, message: `${s.name}: não está mais nesta turma` });
          stale = true;
        } else if (s.minor && !s.guardians.some((g) => g.financial)) failures.push({ field, message: `${s.name}: menor sem responsável financeiro` });
      });
      if (failures.length) return stale ? error(409, "CONFLICT", "Conflito.", failures) : error(422, "UNPROCESSABLE", "Regra de negócio recusa o pedido.", failures);
      for (const id of ids) mockCharges.push({ id: crypto.randomUUID(), type: "ONE_OFF", studentId: id, unitId, modalityRowId: null, referenceMonth: null, dueOn, toleranceDays: 0, amountCents, status: "OPEN", description, createdBy: { id: session.account.id, name: session.account.name } });
      const body = { created: ids.length, totalCents: ids.length * amountCents };
      mockBatches.set(b.requestId, { hash, body });
      return HttpResponse.json(body, { status: 201 });
    },
  },
  {
    // RF-MAT-01, R7: comprovante da graduação de origem (JPG, PNG, WebP ou PDF, até 5 MB); devolve a chave que a conclusão referencia.
    method: "post",
    path: "/students/{id}/enrollment/origin-proof",
    resolver: async ({ request, params }) => {
      const found = enrollingStudent(params.id as string);
      if (found instanceof Response) return found;
      return storeProof(request, found.id);
    },
  },
  {
    // RN-MAT-15, R9: troca a turma principal e os outros horários; vale na hora. Administrador só na sua unidade (RN-ALU-07).
    method: "put",
    path: "/students/{id}/modalities/{modalityRowId}/class",
    resolver: async ({ request, params }) => {
      const found = modalityRowFor(params.id as string, params.modalityRowId as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as { primaryClassId?: string; otherClassIds?: string[] | null; reason?: string | null; reasonText?: string | null; portalRequestId?: string | null; ageConfirmations?: AgeConfirmation[] }) ?? {};
      if (!body.primaryClassId) return studentBad("primaryClassId", "obrigatório");
      const linked = applyingRequest(body.portalRequestId, found.student.id, "CLASS_CHANGE", found.row.id);
      if (linked instanceof Response) return linked;
      const badReason = reasonCheck("CHANGE_ENROLLMENT", body.reason, body.reasonText, { optional: true });
      if (badReason) return studentBad(badReason.field, badReason.message);
      const m = found.row;
      const check = checkClasses(m.unitId, m.modalityId, body.primaryClassId, body.otherClassIds ?? []);
      if (check) return check;
      // RN-MAT-23: a turma que o aluno já tem, principal ou outro horário, não pede confirmação de novo.
      const outOfRange = unconfirmedAge(found.student.birthDate, body.primaryClassId, body.otherClassIds ?? [], body.ageConfirmations, [m.primaryClassId, ...m.otherClassIds]);
      if (outOfRange.length) return ageRefusal(outOfRange);
      m.primaryClassId = body.primaryClassId;
      m.otherClassIds = [...new Set(body.otherClassIds ?? [])];
      approveApplied(linked);
      logStudent(found.student.id, "student.class_changed", body.reason?.trim() || null, reasonStored(body.reason, body.reasonText).reasonText);
      return HttpResponse.json(enrollmentView(found.student.id));
    },
  },
  {
    // RN-MAT-15, D10, R10: o plano novo fica agendado em nextPlan; pedir o atual limpa; o atual sem agendamento é 422.
    method: "put",
    path: "/students/{id}/modalities/{modalityRowId}/plan",
    resolver: async ({ request, params }) => {
      const found = modalityRowFor(params.id as string, params.modalityRowId as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as { planId?: string; reason?: string | null; reasonText?: string | null; portalRequestId?: string | null }) ?? {};
      if (!body.planId) return studentBad("planId", "obrigatório");
      const linked = applyingRequest(body.portalRequestId, found.student.id, "PLAN_CHANGE", found.row.id);
      if (linked instanceof Response) return linked;
      const badReason = reasonCheck("CHANGE_ENROLLMENT", body.reason, body.reasonText, { optional: true });
      if (badReason) return studentBad(badReason.field, badReason.message);
      const m = found.row;
      const current = body.planId === m.planId;
      if (current && !m.nextPlanId) return rule("planId", "já é o plano atual");
      const plan = mockPlans.find((p) => p.id === body.planId);
      if (!plan) return error(404, "NOT_FOUND", "Não encontrado.");
      if (plan.unitId !== m.unitId || modalityCatalog[plan.modalityIndex].id !== m.modalityId || plan.status !== "ACTIVE") return rule("planId", "plano inativo ou de outra modalidade");
      m.nextPlanId = current ? null : body.planId;
      approveApplied(linked);
      logStudent(found.student.id, "student.plan_changed", body.reason?.trim() || null, reasonStored(body.reason, body.reasonText).reasonText);
      return HttpResponse.json(enrollmentView(found.student.id));
    },
  },
  {
    // RN-MAT-17, R1 a R3: encerra a modalidade ativa com motivo da lista e observação opcional (até 500); a linha fica.
    method: "post",
    path: "/students/{id}/modalities/{modalityRowId}/end",
    resolver: async ({ request, params }) => {
      const found = modalityRowFor(params.id as string, params.modalityRowId as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as { reason?: string; reasonText?: string; note?: string | null; charges?: { chargeId: string; action: string; reason?: string; reasonText?: string }[] }) ?? {};
      const badEnd = reasonCheck("END_MODALITY", body.reason, body.reasonText);
      if (badEnd) return studentBad(badEnd.field, badEnd.message);
      if ((body.note ?? "").trim().length > 500) return studentBad("note", "até 500 caracteres");
      // RN-MAT-17 (#73): decisão por cobrança em aberto da modalidade; tudo ou nada.
      const decisions = body.charges ?? [];
      const open = (id: string) => mockCharges.find((c) => c.id === id && c.modalityRowId === found.row.id && c.status === "OPEN");
      for (const [i, d] of decisions.entries()) {
        if (!open(d.chargeId) || decisions.findIndex((x) => x.chargeId === d.chargeId) !== i) return studentBad(`charges[${i}].chargeId`, "cobrança em aberto desta modalidade");
        if (!["KEEP", "CANCEL"].includes(d.action)) return studentBad(`charges[${i}].action`, "KEEP ou CANCEL");
        const bad = d.action === "CANCEL" ? reasonCheck("CANCEL_CHARGE", d.reason, d.reasonText, { codeField: `charges[${i}].reason`, textField: `charges[${i}].reasonText` }) : null;
        if (bad) return studentBad(bad.field, bad.message);
      }
      if (decisions.some((d) => d.action === "CANCEL") && lacks("cancelCharge")) return notReleased();
      // RN-MAT-18 (#86): com pedido de encerramento aberto, as cobranças com vencimento depois dele saem canceladas, sem escolha.
      for (const c of mockCharges) if (c.modalityRowId === found.row.id && c.status === "OPEN" && afterClosure(found.row.id, c.dueOn)) cancelMock(c, { reason: "OTHER", reasonText: "Encerramento solicitado pelo aluno" });
      for (const d of decisions) if (d.action === "CANCEL" && open(d.chargeId)) cancelMock(open(d.chargeId)!, d);
      for (const r of mockPortalRequests) if (r.status === "OPEN" && r.modalityRowId === found.row.id) Object.assign(r, { status: "CLOSED", decidedAt: new Date().toISOString() });
      found.row.status = "ENDED";
      found.row.endedAt = new Date().toISOString();
      logStudent(found.student.id, "student.modality_ended", null);
      return HttpResponse.json(enrollmentView(found.student.id));
    },
  },
  {
    // RN-MAT-17, R11 (#73): cobranças em aberto da modalidade, da mais antiga para a mais nova.
    method: "get",
    path: "/students/{id}/modalities/{modalityRowId}/end-preview",
    resolver: ({ params }) => {
      const found = modalityRowFor(params.id as string, params.modalityRowId as string);
      if (found instanceof Response) return found;
      const today = isoDay(new Date());
      const openCharges = mockCharges
        .filter((c) => c.modalityRowId === found.row.id && c.status === "OPEN")
        .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
        .map((c) => ({ id: c.id, referenceMonth: c.referenceMonth, dueOn: c.dueOn, amountCents: c.amountCents, status: chargeSituation(c, today), afterRequest: afterClosure(found.row.id, c.dueOn) }));
      return HttpResponse.json({ openCharges });
    },
  },
  {
    method: "get",
    path: "/students/{id}",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      return found instanceof Response ? found : HttpResponse.json(found);
    },
  },
  {
    // RF-ALU-04: edita os dados pessoais (sem unidade de cadastro nem responsáveis). Mesmas validações do cadastro; o próprio aluno não conta como duplicado.
    method: "put",
    path: "/students/{id}",
    resolver: async ({ request, params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const b = ((await request.json().catch(() => ({}))) as Partial<StudentUpdate>) ?? {};
      const name = b.name?.trim() ?? "";
      if (name.length < 2 || name.length > 80) return studentBad("name", "de 2 a 80 caracteres");
      if (!b.birthDate || new Date(b.birthDate).getTime() >= Date.now()) return studentBad("birthDate", "informe uma data no passado");
      const checked = optionalAddress(b);
      if ("field" in checked) return studentBad(checked.field, checked.message);
      const cpf = b.cpf ? onlyDigits(b.cpf) : null;
      if (cpf && !isValidCpf(cpf)) return studentBad("cpf", "CPF inválido");
      const phone = b.phone ? onlyDigits(b.phone) : null;
      if (phone && !/^\d{10,11}$/.test(phone)) return studentBad("phone", "celular com DDD");
      const minor = isMinor(b.birthDate);
      if (!minor) {
        if (!cpf) return studentBad("cpf", "obrigatório");
        if (!b.email) return studentBad("email", "obrigatório");
        if (!phone) return studentBad("phone", "obrigatório");
      } else if (found.guardians.length === 0) return studentBad("birthDate", "aluno menor de 18 anos precisa de ao menos um responsável");
      const emergency = [b.emergencyName, b.emergencyRelationship, b.emergencyPhone].filter(Boolean).length;
      if (emergency > 0 && emergency < 3) return studentBad(!b.emergencyName ? "emergencyName" : !b.emergencyRelationship ? "emergencyRelationship" : "emergencyPhone", "informe nome, parentesco e telefone do contato de emergência, ou nenhum");
      if (cpf) {
        const same = mockStudents.find((s) => s.cpf === cpf && s.id !== found.id);
        if (same) return studentError(409, "STUDENT_CPF_EXISTS", same);
      } else if (!b.confirmDuplicate && (teacherKey(name) !== teacherKey(found.name) || b.birthDate !== found.birthDate)) {
        const same = mockStudents.find((s) => s.id !== found.id && teacherKey(s.name) === teacherKey(name) && s.birthDate === b.birthDate);
        if (same) return studentError(409, "STUDENT_POSSIBLE_DUPLICATE", same);
      }
      // RN-ACE-28: o convite ainda não aceito era do e-mail anterior.
      if ((found.email ?? "").toLowerCase() !== (b.email ?? "").toLowerCase()) {
        if (studentPortalAccess[found.id] === "PENDING") delete studentPortalAccess[found.id];
        found.emailProblem = false;
      }
      Object.assign(found, {
        name, birthDate: b.birthDate, minor, ...checked.address, cpf, email: b.email ?? null, phone, gender: b.gender ?? null, referral: b.referral ?? null, emergencyName: b.emergencyName ?? null,
        emergencyRelationship: b.emergencyRelationship ?? null, emergencyPhone: b.emergencyPhone ? onlyDigits(b.emergencyPhone) : null,
      });
      logStudent(found.id, "student.updated", null);
      return HttpResponse.json(found);
    },
  },
  {
    // O corpo multipart é lido como texto (como na foto do professor); o mock só guarda que existe uma foto.
    method: "put",
    path: "/students/{id}/photo",
    resolver: async ({ request, params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const raw = await request.text();
      if (!raw.includes('name="file"') || raw.length < 20 || raw.length > 5 * 1024 * 1024) return studentBad("file", "arquivo inválido");
      found.photoUrl = MOCK_LOGO;
      logStudent(found.id, "student.photo_updated", null);
      return HttpResponse.json(found);
    },
  },
  {
    method: "delete",
    path: "/students/{id}/photo",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      if (found.photoUrl) logStudent(found.id, "student.photo_removed", null);
      found.photoUrl = null;
      return HttpResponse.json(found);
    },
  },
  {
    // RF-ALU-03, R16: ficha. Coordenador e Administrador (alcance como no detalhe); Professor só de aluno de turma dele, com as chaves na unidade da turma; portal 403.
    method: "get",
    path: "/students/{id}/record",
    resolver: ({ params }) => {
      if (loggedIn && activeRole() === "TEACHER") {
        const found = mockStudents.find((x) => x.id === params.id);
        if (!teacherKeyIn(ADMIN_UNIT, "studentRecord") && ![...units].some((u) => teacherKeyIn(u.id, "studentRecord"))) return error(403, "FORBIDDEN", "Sem permissão.");
        const classUnits = found ? teacherUnitsOf(found.id) : new Set<string>();
        if (!found || classUnits.size === 0) return error(404, "NOT_FOUND", "Não encontrado.");
        if (![...classUnits].some((u) => teacherKeyIn(u, "studentRecord"))) return error(403, "FORBIDDEN", "Sem permissão.");
        const contacts = [...classUnits].some((u) => teacherKeyIn(u, "studentContacts"));
        const row = studentRowOf(found);
        return HttpResponse.json({
          id: found.id, name: found.name, photoUrl: found.photoUrl, age: row.age, minor: found.minor, ageRange: row.ageRange, registeredUnit: row.registeredUnit,
          ...(contacts ? { contact: { phone: found.phone, email: found.email, emailProblem: found.emailProblem }, emergency: { name: found.emergencyName, relationship: found.emergencyRelationship, phone: found.emergencyPhone } } : {}),
          guardians: found.guardians.map((g) => ({ guardianId: g.guardianId, name: g.name, ...(contacts ? { email: g.email, phone: g.phone, emailProblem: g.emailProblem } : {}) })),
        });
      }
      const s = studentFor(params.id as string);
      if (s instanceof Response) return s;
      const row = studentRowOf(s);
      return HttpResponse.json({
        id: s.id, name: s.name, photoUrl: s.photoUrl, birthDate: s.birthDate, age: row.age, minor: s.minor, ageRange: row.ageRange,
        registeredUnit: row.registeredUnit, seals: row.seals, contact: { phone: s.phone, email: s.email, emailProblem: s.emailProblem }, cpf: s.cpf,
        address: { postalCode: s.postalCode, street: s.street, number: s.number, complement: s.complement, district: s.district, city: s.city, state: s.state },
        emergency: { name: s.emergencyName, relationship: s.emergencyRelationship, phone: s.emergencyPhone },
        guardians: s.guardians,
        ...(mockPendingGuardians[s.id] && !s.guardians.length ? { pendingGuardian: mockPendingGuardians[s.id] } : {}),
        // RF-ORG-08: a última ação de cadastro; só a gestão recebe (o ramo do Professor, acima, não traz).
        lastChange: { at: (studentLog[s.id] ?? []).at(-1)?.at ?? "2026-01-10T12:00:00Z", by: "Ana Coordenadora" },
        ...(studentAnonymizedAt[s.id] ? { anonymizedAt: studentAnonymizedAt[s.id] } : {}),
        ...(!s.minor && studentPortalAccess[s.id] ? { portalAccess: studentPortalAccess[s.id] } : {}),
      });
    },
  },
  {
    // RF-GRA-04: linha do tempo de graduações da ficha. Coordenador e Administrador (alcance do detalhe) consultam e corrigem; Professor só consulta, de aluno de turma dele.
    method: "get",
    path: "/students/{id}/graduations",
    resolver: ({ params }) => {
      if (loggedIn && activeRole() === "TEACHER") {
        const found = mockStudents.find((x) => x.id === params.id);
        const classUnits = found ? teacherUnitsOf(found.id) : new Set<string>();
        if (!found || classUnits.size === 0) return error(404, "NOT_FOUND", "Não encontrado.");
        if (![...classUnits].some((u) => teacherKeyIn(u, "studentRecord"))) return error(403, "FORBIDDEN", "Sem permissão.");
        return HttpResponse.json(gradTimeline(found, false));
      }
      const s = studentFor(params.id as string);
      return s instanceof Response ? s : HttpResponse.json(gradTimeline(s, true));
    },
  },
  {
    // RF-ALU-03: histórico, da ação mais recente para a mais antiga, sem valores antes e depois.
    method: "get",
    path: "/students/{id}/history",
    resolver: ({ request, params }) => {
      const s = studentFor(params.id as string);
      if (s instanceof Response) return s;
      const p = new URL(request.url).searchParams;
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      if (!Number.isInteger(page) || page < 1) return studentBad("page", "deve ser 1 ou maior");
      if (![25, 50, 100].includes(size)) return studentBad("size", "deve ser 25, 50 ou 100");
      const base = (action: string, at: string) => ({ action, at, actor: "Ana Coordenadora", actorProfile: "COORDINATOR", reason: null, reasonText: null });
      const area = p.get("area");
      const period = p.get("period") ?? "12m";
      if (area !== null && area !== "FINANCIAL" && area !== "STUDENTS") return studentBad("area", "FINANCIAL ou STUDENTS");
      if (period !== "12m" && period !== "all") return studentBad("period", "12m ou all");
      // Datas fixas: a ficha e a referência visual mostram sempre as mesmas; teste que depende dos 12 meses fixa o relógio.
      const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
      const financial = (action: string) => ["charge", "payment", "reminder"].includes(action.split(".")[0]);
      const all = [base("student.created", "2026-01-10T12:00:00Z"), base("student.enrolled", "2026-01-10T12:05:00Z"), base("student.modality_added", "2026-01-11T09:00:00Z"), ...(studentLog[s.id] ?? [])]
        .reverse()
        .filter((e) => (area === null || financial(e.action) === (area === "FINANCIAL")) && (period === "all" || e.at >= since));
      return HttpResponse.json({ items: all.slice((page - 1) * size, page * size), page, size, total: all.length });
    },
  },
  {
    // RN-RSP-02, RN-RSP-06: liga com motivo; o primeiro é o financeiro; o terceiro dá GUARDIAN_LIMIT.
    method: "post",
    path: "/students/{id}/guardians",
    resolver: async ({ request, params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as Partial<StudentGuardianInput>) ?? {};
      const badReason = studentReason("LINK_GUARDIAN", body);
      if (badReason) return badReason;
      if (found.guardians.length >= 2) return error(409, "GUARDIAN_LIMIT", "Um aluno tem no máximo dois responsáveis.");
      const row = guardianRow(body, found.guardians.length === 0 || body.financial === true);
      if (row instanceof Response) return row;
      if (found.guardians.some((g) => g.guardianId === row.guardianId)) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      const others = row.financial ? found.guardians.map((g) => ({ ...g, financial: false })) : found.guardians;
      found.guardians = sortedGuardians([...others, row]);
      logStudent(found.id, "student.guardian_linked", body.reason?.trim() ?? null, reasonStored(body.reason, body.reasonText).reasonText);
      return HttpResponse.json(found);
    },
  },
  {
    // Só `financial = true` existe (D4); `false` sozinho dá 400.
    method: "put",
    path: "/students/{id}/guardians/{guardianId}",
    resolver: async ({ request, params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as { financial?: boolean }) ?? {};
      if (body.financial !== true) return studentBad("financial", "só é possível indicar quem passa a ser o financeiro");
      if (!found.guardians.some((g) => g.guardianId === params.guardianId)) return error(404, "NOT_FOUND", "Não encontrado.");
      found.guardians = sortedGuardians(found.guardians.map((g) => ({ ...g, financial: g.guardianId === params.guardianId })));
      logStudent(found.id, "student.guardian_financial_changed", null);
      return HttpResponse.json(found);
    },
  },
  {
    // RN-RSP-01, RN-RSP-05: motivo de 3 a 200; o último responsável de menor dá MINOR_NEEDS_GUARDIAN; o financeiro passa ao que fica.
    method: "post",
    path: "/students/{id}/guardians/{guardianId}/unlink",
    resolver: async ({ request, params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as { reason?: string; reasonText?: string }) ?? {};
      const badReason = studentReason("UNLINK_GUARDIAN", body);
      if (badReason) return badReason;
      const leaving = found.guardians.find((g) => g.guardianId === params.guardianId);
      if (!leaving) return error(404, "NOT_FOUND", "Não encontrado.");
      if (found.minor && found.guardians.length === 1) return error(409, "MINOR_NEEDS_GUARDIAN", "Aluno menor de 18 anos precisa de ao menos um responsável.");
      const left = found.guardians.filter((g) => g.guardianId !== params.guardianId);
      found.guardians = left.map((g) => ({ ...g, financial: leaving.financial ? true : g.financial }));
      logStudent(found.id, "student.guardian_unlinked", body.reason?.trim() ?? null, reasonStored(body.reason, body.reasonText).reasonText);
      return HttpResponse.json(found);
    },
  },
  {
    // RN-ACE-13: no máximo 3 reenvios por dia (429); acesso ativo dá 409.
    method: "post",
    path: "/students/{id}/guardians/{guardianId}/invite",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const guardian = found.guardians.find((g) => g.guardianId === params.guardianId);
      if (!guardian) return error(404, "NOT_FOUND", "Não encontrado.");
      if (guardian.access === "ACTIVE" || guardian.access === "EXPIRED") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      if (guardian.access === "ENDED") {
        const limit = tooManyInvites(guardian.email); // RN-ACE-29: convida de novo quem ficou sem acesso
        if (limit) return limit;
        for (const s of mockStudents) s.guardians = s.guardians.map((g) => (g.guardianId === guardian.guardianId ? { ...g, access: "PENDING" as const } : g));
        logStudent(found.id, "student.guardian_invite_resent", null);
        return new HttpResponse(null, { status: 204 });
      }
      if (guardianResends >= 3) return error(429, "TOO_MANY_REQUESTS", "Muitas tentativas.");
      guardianResends += 1;
      logStudent(found.id, "student.guardian_invite_resent", null);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RN-ACE-26 (issue 730): copiar o link de um convite novo; conta no mesmo limite de 3 reenvios por dia do e-mail. Acesso ativo dá 409.
    method: "post",
    path: "/students/{id}/guardians/{guardianId}/invite/link",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const guardian = found.guardians.find((g) => g.guardianId === params.guardianId);
      if (!guardian) return error(404, "NOT_FOUND", "Não encontrado.");
      if (guardian.access !== "PENDING") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      return inviteLinkResponse(found.id, guardian.guardianId);
    },
  },
  {
    // RN-RSP-08 (issue 1178): traz o CPF, que não aparece na ficha.
    method: "get",
    path: "/students/{id}/guardians/{guardianId}/data",
    resolver: ({ params }) => {
      const g = guardianOf(params);
      return g instanceof Response ? g : HttpResponse.json(g.data, { headers: { "Cache-Control": "no-store" } });
    },
  },
  {
    method: "put",
    path: "/students/{id}/guardians/{guardianId}/data",
    resolver: async ({ request, params }) => {
      const g = guardianOf(params);
      if (g instanceof Response) return g;
      const body = ((await request.json().catch(() => ({}))) as Partial<StudentGuardianDataInput>) ?? {};
      const bad = guardianBad(body);
      if (bad) return bad;
      const next = { name: body.name!.trim(), email: body.email!.trim(), phone: onlyDigits(body.phone!) };
      const cpf = onlyDigits(body.cpf!);
      const newEmail = next.email.toLowerCase() !== g.row.email.toLowerCase();
      const newCpf = cpf !== g.data.cpf;
      if (!newEmail) next.email = g.row.email;
      if (!newEmail && !newCpf && next.name === g.row.name && next.phone === g.row.phone) return HttpResponse.json(g.student);
      if ((newEmail || newCpf) && !g.data.canChangeIdentity) return error(403, "FORBIDDEN", "Sem permissão.");
      if (newEmail && !g.data.canChangeEmail) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      const others = mockStudents.flatMap((s) => s.guardians).filter((x) => x.guardianId !== g.row.guardianId);
      const taken = others.some((x) => x.email.toLowerCase() === next.email.toLowerCase()) || Object.entries(guardianCpfs).some(([id, c]) => id !== g.row.guardianId && c === cpf);
      if (taken || ((newEmail || newCpf) && ofAnotherStudent(next.email, cpf))) return error(409, "GUARDIAN_CONFLICT", "Este e-mail ou CPF já é de outra pessoa da academia.");
      const limit = newEmail ? tooManyInvites(next.email) : null;
      if (limit) return limit;
      guardianCpfs[g.row.guardianId] = cpf;
      return g.save({ ...next, ...(newEmail ? { access: "PENDING", emailProblem: false } : {}) }, "student.guardian_updated");
    },
  },
  {
    // RN-ACE-29: o vínculo com os alunos e o papel financeiro continuam.
    method: "post",
    path: "/students/{id}/guardians/{guardianId}/access/remove",
    resolver: ({ params }) => {
      const g = guardianOf(params);
      if (g instanceof Response) return g;
      if (!g.data.canChangeIdentity) return error(403, "FORBIDDEN", "Sem permissão.");
      if (!g.data.canRemoveAccess) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      return g.save({ access: "ENDED" }, "student.guardian_access_removed");
    },
  },
  {
    // RN-ACE-29 (issue 1178): convida o adulto sem acesso; e-mail de responsável com outro CPF, ou de outro aluno com acesso, é de outra pessoa.
    method: "post",
    path: "/students/{id}/portal-invite",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      if (studentAnonymizedAt[found.id]) return error(409, "STUDENT_ANONYMIZED", "Este aluno foi anonimizado.");
      if (found.minor || studentPortalAccess[found.id]) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      if (!found.email) return HttpResponse.json({ inviteStatus: "NO_EMAIL" });
      const email = found.email.toLowerCase();
      const guardian = mockStudents.flatMap((s) => s.guardians).find((g) => g.email.toLowerCase() === email);
      if ((guardian && guardianCpfs[guardian.guardianId] !== found.cpf) || mockStudents.some((s) => s.id !== found.id && studentPortalAccess[s.id] && s.email?.toLowerCase() === email)) {
        return HttpResponse.json({ inviteStatus: "EMAIL_IN_USE" });
      }
      const limit = tooManyInvites(email);
      if (limit) return limit;
      studentPortalAccess[found.id] = "PENDING";
      logStudent(found.id, "student.access_granted", null);
      return HttpResponse.json({ inviteStatus: "SENT" });
    },
  },
  {
    method: "post",
    path: "/students/{id}/portal-access/remove",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const access = studentPortalAccess[found.id];
      if (access !== "PENDING" && access !== "ACTIVE") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      delete studentPortalAccess[found.id];
      logStudent(found.id, "student.access_removed", null);
      return HttpResponse.json(found);
    },
  },
  {
    method: "post",
    path: "/students/{id}/portal-invite/link",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      if (found.minor || studentPortalAccess[found.id] !== "PENDING") return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      return inviteLinkResponse(found.id, null);
    },
  },
  {
    // RN-RSP-03: cartões do portal (Aluno e Responsável); no mock, o Aluno é o adulto e também responsável do menor.
    method: "get",
    path: "/portal/students",
    resolver: () => {
      const denied = portalAccess();
      if (denied) return denied;
      // RN-POR-03: com termo pendente que a conta aceita, 403 TERM_PENDING.
      if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      const card = (s: StudentDetail, self: boolean) => ({ id: s.id, name: s.name, photoUrl: s.photoUrl, self });
      const adult = mockStudents.find((s) => s.id === STUDENT_ADULT)!;
      const minor = mockStudents.find((s) => s.id === STUDENT_MINOR)!;
      return HttpResponse.json(activeRole() === "STUDENT" ? [card(adult, true), card(minor, false)] : [card(minor, false)]);
    },
  },
  {
    // RF-LGP-01 (issue 117): dados dos alunos ligados à conta; "reduzido@exemplo.com" não tem dado de aluno.
    method: "get",
    path: "/portal/data-export",
    resolver: () => {
      const denied = portalAccess();
      if (denied) return denied;
      return studentDataExport(current.account.email === REDUCED_ACCOUNT ? [] : portalMine(), "meus-dados-ctcore.json");
    },
  },
  {
    // RF-LGP-01 (issue 117): o mesmo arquivo pela ficha, só para a gestão.
    method: "get",
    path: "/students/{id}/data-export",
    resolver: ({ params }) => {
      if (loggedIn && activeRole() === "TEACHER") return error(403, "FORBIDDEN", "Sem permissão.");
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      return studentDataExport([found], "dados-do-aluno-ctcore.json");
    },
  },
  {
    // RF-LGP-04 (issue 120): o resumo da janela. Mesmo alcance da ficha; a situação sai da matrícula e das cobranças do simulado.
    method: "get",
    path: "/students/{id}/anonymization-check",
    resolver: ({ params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      return HttpResponse.json(anonymizationCheck(found));
    },
  },
  {
    // RF-LGP-04: palavra errada 400; sem token 403; já anonimizado ou com impedimento 409. Anonimiza a ficha em memória.
    method: "post",
    path: "/students/{id}/anonymization",
    resolver: async ({ request, params }) => {
      const found = studentFor(params.id as string);
      if (found instanceof Response) return found;
      const { confirmation } = (await request.json()) as { confirmation?: string };
      if (studentAnonymizedAt[found.id]) return error(409, "STUDENT_ANONYMIZED", "Este aluno já foi anonimizado.");
      if ((confirmation ?? "").trim().toUpperCase() !== "ANONIMIZAR") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "confirmation", message: "digite ANONIMIZAR" }]);
      const check = anonymizationCheck(found);
      if (!check.canAnonymize) return error(409, "ANONYMIZATION_BLOCKED", "Aluno com impedimento.", [{ field: "activeModalities", message: String(check.activeModalities) }, { field: "openDebtCents", message: String(check.openDebtCents) }]);
      if (!request.headers.get("X-Reauth-Token")) return error(403, "REAUTH_REQUIRED", "Confirme sua senha para continuar.");
      Object.assign(found, { name: "Aluno anonimizado", cpf: null, email: null, phone: null, photoUrl: null, gender: null, referral: null, emergencyName: null, emergencyRelationship: null, emergencyPhone: null, birthDate: `${found.birthDate.slice(0, 4)}-01-01`, postalCode: "00000000", street: "-", number: "-", complement: null, district: "-", city: "-", state: "-", guardians: [] });
      studentAnonymizedAt[found.id] = new Date().toISOString();
      logStudent(found.id, "student.anonymized", null);
      return new HttpResponse(null, { status: 200 });
    },
  },
  {
    // RF-LGP-02 (#118): situação da pessoa em cada academia ligada. "reduzido@exemplo.com" não tem academia com dado ligado (lista vazia); nas demais há uma academia, com modalidades ativas e as cobranças em aberto do simulado.
    method: "get",
    path: "/portal/account-deletion",
    resolver: () => {
      const denied = portalAccess();
      if (denied) return denied;
      if (current.account.email === REDUCED_ACCOUNT) return HttpResponse.json({ organizations: [] });
      const mine = portalMine().map((s) => s.id);
      const openDebtCents = mockCharges.filter((c) => mine.includes(c.studentId) && (c.status === "OPEN" || c.status === "IN_REVIEW")).reduce((sum, c) => sum + c.amountCents, 0);
      return HttpResponse.json({ organizations: [{ organizationId: current.links.find((l) => l.id === current.activeLinkId)!.organizationId, name: "Academia Alfa", activeModalities: true, openDebtCents, request: deletionRequest }] });
    },
  },
  {
    // RF-LGP-02 (#118): pede a exclusão. Palavra diferente de EXCLUIR ou senha vazia 400; senha "errada" e código fora de VALID_CODES 401 (com duas etapas ligadas); pedido já aberto ou sem academia 409.
    method: "post",
    path: "/portal/account-deletion",
    resolver: async ({ request }) => {
      const denied = portalAccess();
      if (denied) return denied;
      const { confirmation, password, code } = (await request.json()) as { confirmation?: string; password?: string; code?: string };
      const fields = [
        ...((confirmation ?? "").trim() === "EXCLUIR" ? [] : [{ field: "confirmation", message: "digite EXCLUIR" }]),
        ...(password ? [] : [{ field: "password", message: "obrigatória" }]),
      ];
      if (fields.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", fields);
      if (password === "errada") return error(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
      if (current.twoFactor.enabled && (!code || !VALID_CODES.includes(code))) return error(401, "INVALID_TWO_FACTOR_CODE", "Código inválido.");
      if (current.account.email === REDUCED_ACCOUNT) return error(409, "CONFLICT", "Os dados entram em conflito com algo que já existe.");
      if (deletionRequest) return error(409, "REQUEST_ALREADY_OPEN", "Já existe um pedido aberto.");
      const now = Date.now();
      deletionRequest = { requestedAt: new Date(now).toISOString(), dueAt: new Date(now + 15 * 86_400_000).toISOString() };
      const organizationId = current.links.find((l) => l.id === current.activeLinkId)!.organizationId;
      // O sino da gestão recebe o aviso (RF-LGP-02, Coordenadores da organização).
      mockNotifications.unshift({ id: crypto.randomUUID(), unitId: null, type: "DATA_DELETION_REQUEST", createdAt: deletionRequest.requestedAt, readAt: null, refType: "deletion_request", refId: crypto.randomUUID(), params: {} });
      return HttpResponse.json({ requests: [{ organizationId, name: "Academia Alfa", ...deletionRequest }] }, { status: 201 });
    },
  },
  {
    // RF-POR-01, RN-POR-08: moldura do portal. "reduzido@exemplo.com" é o aluno sem modalidade ativa (reduced, contador 0); as demais contas têm 3 avisos não lidos.
    method: "get",
    path: "/portal/shell",
    resolver: () => {
      // issue 954: `units` são as da pessoa (issue 1268: a unidade da academia).
      const portalUnits = [{ id: ADMIN_UNIT, name: ACADEMY, coverUrl: null as string | null }];
      // issue 789: o Professor usa a moldura do portal, sem termo; o contador é o das notificações dele (RN-NOT-03).
      if (loggedIn && activeRole() === "TEACHER") {
        return HttpResponse.json({ organization: { name: organization.name, logoUrl: organization.logoUrl }, reduced: false, unreadAnnouncements: unreadNotifications(), unit: null, units: portalUnits, pausedUntil: null });
      }
      const denied = portalAccess();
      if (denied) return denied;
      if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      const reduced = reducedPortal();
      return HttpResponse.json({ organization: { name: organization.name, logoUrl: organization.logoUrl }, reduced, unreadAnnouncements: reduced ? 0 : bellCount(), unit: { name: ACADEMY, address: "Rua Fictícia, 100, Centro, Rio de Janeiro", phone: "(21) 90000-0000", email: "contato@unidade.example" }, units: portalUnits, pausedUntil: pausedBack() });
    },
  },
  {
    // RF-POR-02 (#89): Início do portal. Aluno: o adulto (cobranças reais do simulado); "familia@exemplo.com" é o Responsável com dois filhos; "reduzido@exemplo.com" só vê a cobrança.
    // O que não vem do simulado (aulas, avisos, faixas e o segundo filho) é fixo; a gestão recebe 403, `studentId` fora da conta 404.
    method: "get",
    path: "/portal/home",
    resolver: ({ request }) => {
      const denied = portalAccess();
      if (denied) return denied;
      if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      return portalHome(new URL(request.url).searchParams.get("studentId"));
    },
  },
  {
    // RF-POR-05 (#92): Financeiro. Abertas (com a conferência), família, histórico por ano e recibos; o débito automático não tem rota (Sprint 11). Gestão 403, `studentId` fora da conta 404, `year` fora de 2000 a 2100 400.
    method: "get",
    path: "/portal/finance",
    resolver: ({ request }) => {
      const denied = portalAccess();
      if (denied) return denied;
      if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      return portalFinance(new URL(request.url));
    },
  },
  {
    // RN-COB-16: PDF do recibo de aluno da conta; código desconhecido 404 igual.
    method: "get",
    path: "/portal/receipts/{code}/pdf",
    resolver: ({ params }) => {
      const denied = portalAccess();
      if (denied) return denied;
      if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      const known = String(params.code).startsWith("RC-MOCK-") || mockReceipts.some((r) => r === receiptByCode(params.code as string)?.r && portalMine().some((s) => mockCharges.find((c) => c.id === r.chargeId)?.studentId === s.id));
      if (!known) return error(404, "NOT_FOUND", "Não encontrado.");
      return new HttpResponse("%PDF-1.4\n%%EOF", { headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store" } });
    },
  },
  {
    // RF-POR-05, RN-COB-13: pagar junto. Chave Pix, total e cobranças.
    method: "get",
    path: "/portal/charges/pix-instructions",
    resolver: ({ request }) => {
      const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean);
      const charges = financeBatch(ids);
      if (charges instanceof Response) return charges;
      return HttpResponse.json({
        ...pixDelivery(charges[0].unitId, financeKey(charges[0])),
        totalCents: charges.reduce((n, c) => n + c.amountCents, 0),
        unit: units.find((u) => u.id === charges[0].unitId)?.name ?? "",
        charges: charges.map((c) => ({ chargeId: c.id, studentName: c.studentName, amountCents: c.amountCents, dueOn: c.dueOn })),
      });
    },
  },
  {
    // Um arquivo (`file`) para várias cobranças (`chargeIds`): todas vão para "Em conferência" ou nenhuma; responde um comprovante por cobrança.
    method: "post",
    path: "/portal/charges/proof",
    resolver: async ({ request }) => {
      const text = await request.text();
      const sent = financeSend([...text.matchAll(/name="chargeIds"\r?\n\r?\n([^\r\n]*)/gi)].map((m) => m[1].trim()), text);
      return sent instanceof Response ? sent : HttpResponse.json(sent, { status: 201 });
    },
  },
  {
    // RF-PAG-02 (issue 98): opções do pagamento online. Total único sem taxa; `online` falso com a unidade não conectada ou sem Pix, crédito e débito ligados.
    method: "get",
    path: "/portal/payments/options",
    resolver: ({ request }) => {
      const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean);
      const charges = financeBatch(ids, "ids", false);
      if (charges instanceof Response) return charges;
      return HttpResponse.json({
        online: portalMethods(charges[0].unitId).length > 0,
        unit: homeUnit(charges[0].unitId),
        totalCents: charges.reduce((n, c) => n + c.amountCents, 0),
        pendingBoleto: charges.map((c) => c.boleto).sort((a, b) => Number(a?.outdated) - Number(b?.outdated)).find(Boolean) ?? null,
        charges: charges.map((c) => ({ chargeId: c.id, studentId: c.studentId, studentName: c.studentName, referenceLabel: c.description || "Cobrança", dueOn: c.dueOn, amountCents: c.amountCents, paymentUnderReview: c.paymentUnderReview })),
        returns: returnsFor(ids),
      });
    },
  },
  {
    // Inicia o pagamento: idempotente pelo `id`; 400 no `id`, 422 sem conexão ou com o meio desligado.
    method: "post",
    path: "/portal/payments",
    resolver: async ({ request }) => portalPay(((await request.json().catch(() => ({}))) as Record<string, unknown>) ?? {}),
  },
  {
    // RF-PAG-03 (issue 99): situação da tentativa, consultada pelo portal a cada 5 s enquanto o Pix vale. Depois de /portal/payments/options.
    method: "get",
    path: "/portal/payments/{id}",
    resolver: ({ params }) => portalAttempt(String(params.id)),
  },
  {
    // RN-COB-21: link "Pagar agora" dos e-mails. Depois das rotas fixas de /portal/charges, para `{id}` não pegar "pix-instructions".
    method: "get",
    path: "/portal/charges/{id}",
    resolver: ({ params }) => portalChargeLink(String(params.id)),
  },
  {
    // RF-POR-07 (#94): Meus dados. Mesmas contas do Início; "reduzido@exemplo.com" vem com `reduced` e sem treinos, planos e graduação; gestão 403, `studentId` fora da conta 404.
    method: "get",
    path: "/portal/info",
    resolver: ({ request }) => portalInfo(new URL(request.url).searchParams.get("studentId")),
  },
  {
    // Telefone, endereço e emergência: lista fechada de campos; campo fora dela ou regra do cadastro quebrada, 422 no campo.
    method: "put",
    path: "/portal/students/{id}/contact",
    resolver: async ({ request, params }) => portalContact(String(params.id), ((await request.json().catch(() => ({}))) as Record<string, unknown>) ?? {}),
  },
  {
    // Foto: arquivo (`file`) PNG, JPG ou WebP; outro tipo, 422 no campo `file` e a foto fica.
    method: "put",
    path: "/portal/students/{id}/photo",
    resolver: async ({ request, params }) => {
      const gate = infoGate(String(params.id));
      if (gate) return gate;
      const text = await request.text();
      const type = /name="file"[^\r\n]*\r?\nContent-Type: ([^\r\n]+)/i.exec(text)?.[1]?.trim();
      if (!type || !["image/png", "image/jpeg", "image/webp"].includes(type)) return error(422, "UNPROCESSABLE", "Regra de negócio recusa o pedido.", [{ field: "file", message: "imagem PNG, JPG ou WebP" }]);
      portalInfoEdits.set(String(params.id), { ...portalInfoEdits.get(String(params.id)), photoUrl: PHOTO_URL });
      return HttpResponse.json(infoPersonal(String(params.id)));
    },
  },
  {
    method: "delete",
    path: "/portal/students/{id}/photo",
    resolver: ({ params }) => {
      const gate = infoGate(String(params.id));
      if (gate) return gate;
      portalInfoEdits.set(String(params.id), { ...portalInfoEdits.get(String(params.id)), photoUrl: null });
      return HttpResponse.json(infoPersonal(String(params.id)));
    },
  },
  {
    // RF-POR-03 (#90): carteirinha. Mesmas contas do Início; "reduzido@exemplo.com" é o aluno inativo (INACTIVE, sem modalidades, rota continua 200); gestão 403, `studentId` fora da conta 404.
    method: "get",
    path: "/portal/card",
    resolver: ({ request }) => {
      const denied = portalAccess();
      if (denied) return denied;
      if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      const cards = homeCards();
      const selected = new URL(request.url).searchParams.get("studentId") ?? cards[0].id;
      const student = cards.find((c) => c.id === selected);
      if (!student) return error(404, "NOT_FOUND", "Não encontrado.");
      const jiu = homeRef("Jiu-Jitsu");
      const judo = homeRef("Judô");
      const inactive = current.account.email === REDUCED_ACCOUNT;
      const paused = current.account.email === PAUSED_ACCOUNT;
      const modalities = inactive || paused
        ? []
        : selected === CHILD_TWO
          ? [{ modality: judo, unit: homeUnit(ADMIN_UNIT), belt: { levelName: "Branca", color: "#FFFFFF", secondaryColor: null, degree: 0 } }]
          : [
              { modality: jiu, unit: homeUnit(ADMIN_UNIT), belt: { levelName: "Azul", color: "#1E40AF", secondaryColor: null, degree: 2 } },
              { modality: judo, unit: homeUnit(ADMIN_UNIT), belt: null },
            ];
      return HttpResponse.json({
        organization: { name: organization.name, logoUrl: organization.logoUrl },
        student: { id: student.id, name: student.name, photoUrl: student.photoUrl },
        students: cards.map((c) => ({ id: c.id, name: c.name, self: c.self })),
        status: paused ? "PAUSED" : inactive ? "INACTIVE" : "ACTIVE",
        today: isoDay(new Date()),
        generatedAt: new Date().toISOString(),
        timezone: "America/Sao_Paulo",
        memberSince: inactive ? null : "2022-03-14",
        returnsOn: pausedBack(),
        modalities,
      });
    },
  },
  {
    // RF-POR-06 (#93): avisos do aluno. Mesmas contas do Início; "reduzido@exemplo.com" é 200 vazio com `reduced`; gestão 403, `studentId` fora da conta 404, `filter` ou `modalityId` inválidos 400.
    method: "get",
    path: "/portal/announcements",
    resolver: ({ request }) => portalNoticeGate() ?? portalAnnouncements(new URL(request.url)),
  },
  {
    // Abrir grava a leitura do aluno escolhido; aviso que ele não alcança, 404.
    method: "post",
    path: "/portal/announcements/{id}/open",
    resolver: ({ request, params }) => portalNoticeGate() ?? portalOpenNotice(String(params.id), new URL(request.url).searchParams.get("studentId")),
  },
  {
    // Marcar todos como lidos: marca de "limpo" da conta, sem leitura; repetir responde 0.
    method: "post",
    path: "/portal/announcements/read-all",
    resolver: () => portalNoticeGate() ?? portalReadAll(),
  },
  {
    // RF-POR-04 (#91): agenda da semana. Mesmas contas do Início; "reduzido@exemplo.com" é 200 vazio com `reduced`; gestão 403, `studentId` fora da conta 404, `week` ou `scope` inválidos 400.
    method: "get",
    path: "/portal/schedule",
    resolver: ({ request }) => {
      const denied = portalAccess();
      if (denied) return denied;
      if (portalMine().some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      const q = new URL(request.url).searchParams;
      const cards = homeCards();
      const selected = q.get("studentId") ?? cards[0].id;
      if (!cards.some((c) => c.id === selected)) return error(404, "NOT_FOUND", "Não encontrado.");
      const scope = q.get("scope") ?? "ALL";
      const asked = q.get("week");
      const valid = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && isoDay(new Date(`${d}T12:00:00Z`)) === d;
      if ((scope !== "ALL" && scope !== "MAIN") || (asked !== null && !valid(asked))) return error(400, "VALIDATION_ERROR", "Dados inválidos.");
      const today = isoDay(new Date());
      const base = asked ?? today;
      // Semana de domingo a sábado (issue 655); as aulas do mock seguem de segunda a sábado.
      const sunday = addDays(base, -new Date(`${base}T12:00:00Z`).getUTCDay());
      const monday = addDays(sunday, 1);
      const head = { reduced: false, students: cards.map((c) => ({ id: c.id, name: c.name, self: c.self })), studentId: selected, scope, weekStart: sunday, weekEnd: addDays(sunday, 6), today, timezone: "America/Sao_Paulo" };
      if (reducedPortal()) return HttpResponse.json({ ...head, reduced: true, lessons: [], noClassDays: [], events: [] });
      const jiu = homeRef("Jiu-Jitsu");
      const judo = homeRef("Judô");
      const lesson = (id: string, day: number, startsAt: string, endsAt: string, title: string, kind: string, modality: { id: string; name: string }, unit: string, over: object = {}) => {
        const date = addDays(monday, day);
        return {
          id: `00000000-0000-0000-0000-0000000007f${id}`, date, startsAt, endsAt, title, kind, status: "SCHEDULED", cancelReasonCode: null, cancelReason: null, changed: false,
          originalDate: null, originalStartsAt: null, substitute: false, past: new Date(`${date}T${endsAt}:00`).getTime() <= Date.now(), noticeId: null, modality, unit: homeUnit(unit), teacherName: "Prof. Carlos Teste", ...over,
        };
      };
      const lessons =
        selected === CHILD_TWO
          ? [lesson("1", 0, "17:00", "18:00", "Judô Infantil", "MAIN", judo, ADMIN_UNIT)]
          : [
              lesson("2", 1, "19:00", "20:00", "Jiu-Jitsu Adulto", "MAIN", jiu, ADMIN_UNIT, { changed: true, originalDate: addDays(monday, 0), originalStartsAt: "18:00", noticeId: "00000000-0000-0000-0000-0000000007e1" }),
              lesson("3", 3, "19:00", "20:00", "Judô Adulto", "OTHER", judo, ADMIN_UNIT, { status: "CANCELLED", cancelReasonCode: "HOLIDAY", noticeId: "00000000-0000-0000-0000-0000000007e2" }),
              lesson("4", 5, "10:00", "11:00", "Seminário de guarda", "ADHOC", jiu, ADMIN_UNIT, { substitute: true, changed: true, teacherName: "Prof. Marta Teste" }),
            ];
      const noClassDays = selected === CHILD_TWO ? [] : [{ date: addDays(monday, 2), reason: "Reforma do tatame", unit: homeUnit(ADMIN_UNIT) }];
      // Issue 909: Seminário e Outro da semana no portal; a Reunião nunca chega ao aluno (RN-AGE-14).
      const events = scope === "MAIN" || selected === CHILD_TWO ? [] : mockEvents.filter((e) => e.kind !== "MEETING" && e.date >= head.weekStart && e.date <= head.weekEnd).map((e) => ({ id: e.id, kind: e.kind, date: e.date, startsAt: e.startsAt, endsAt: e.endsAt, title: e.title, notes: e.notes, unit: homeUnit(ADMIN_UNIT) }));
      return HttpResponse.json({ ...head, lessons: scope === "MAIN" ? lessons.filter((l) => l.kind === "MAIN") : lessons, noClassDays, events });
    },
  },
  {
    // RN-MAT-11, RN-MAT-14: pendências de aceite que a conta aceita; funciona com o termo pendente.
    method: "get",
    path: "/portal/term",
    resolver: () => {
      const denied = portalAccess();
      if (denied) return denied;
      return HttpResponse.json(portalMine().filter((s) => termPending(s.id)).map((s) => ({ id: s.id, name: s.name, term: pendingTerm(s), imageUse: { ...termText("IMAGE_USE"), granted: portalImage.get(s.id) ?? false } })));
    },
  },
  {
    // RN-MAT-12: versão obrigatória (400) e vigente (409); repetir ou sem pendência, 200 sem gravar; aluno de outra conta, 404.
    method: "post",
    path: "/portal/students/{id}/term-acceptance",
    resolver: async ({ params, request }) => {
      const denied = portalAccess();
      if (denied) return denied;
      const body = (await request.json().catch(() => ({}))) as { version?: unknown; imageUse?: boolean; hash?: string };
      if (!Number.isInteger(body.version)) return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "version", message: "obrigatória" }]);
      const student = portalMine().find((s) => s.id === params.id);
      if (!student) return error(404, "NOT_FOUND", "Não encontrado.");
      if (body.version !== termText("ENROLLMENT").version) return error(409, "TERMS_VERSION_CONFLICT", "O termo mudou.");
      const wrote = termPending(student.id);
      if (wrote && body.hash !== undefined && body.hash !== pendingTerm(student).hash) return error(409, "TERMS_VERSION_CONFLICT", "O termo mudou.");
      if (wrote) {
        portalAccepted.set(student.id, new Date().toISOString());
        if (body.imageUse) portalImage.set(student.id, true);
      }
      return HttpResponse.json({ studentId: student.id, version: body.version, imageUse: portalImage.get(student.id) ?? false }, { status: wrote ? 201 : 200 });
    },
  },
  {
    method: "get",
    path: "/portal/students/{id}/image-use",
    resolver: ({ params }) => {
      const denied = portalAccess();
      if (denied) return denied;
      if (!homeCards().some((s) => s.id === params.id)) return error(404, "NOT_FOUND", "Não encontrado.");
      return HttpResponse.json({ ...termText("IMAGE_USE"), granted: portalImage.get(params.id as string) ?? false });
    },
  },
  {
    method: "put",
    path: "/portal/students/{id}/image-use",
    resolver: async ({ params, request }) => {
      const denied = portalAccess();
      if (denied) return denied;
      const body = (await request.json().catch(() => ({}))) as { granted?: unknown; version?: number };
      if (typeof body.granted !== "boolean") return error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field: "granted", message: "obrigatório" }]);
      if (!homeCards().some((s) => s.id === params.id)) return error(404, "NOT_FOUND", "Não encontrado.");
      if (body.granted && body.version !== undefined && body.version !== termText("IMAGE_USE").version) return error(409, "TERMS_VERSION_CONFLICT", "O termo mudou.");
      portalImage.set(params.id as string, body.granted);
      return HttpResponse.json({ ...termText("IMAGE_USE"), granted: body.granted });
    },
  },
  {
    // RN-MAT-13: modalidades ativas criadas depois do aceite e ainda sem confirmação, com o valor atual do plano.
    method: "get",
    path: "/portal/modality-confirmations",
    resolver: () => {
      const denied = portalAccess();
      if (denied) return denied;
      const mine = portalMine();
      if (mine.some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      return HttpResponse.json(mine.flatMap((s) => confirmable(s)));
    },
  },
  {
    method: "post",
    path: "/portal/modality-confirmations/{modalityRowId}",
    resolver: ({ params }) => {
      const denied = portalAccess();
      if (denied) return denied;
      const mine = portalMine();
      if (mine.some((s) => termPending(s.id))) return error(403, "TERM_PENDING", "Aceite o termo para continuar.");
      const found = mine.flatMap((s) => confirmable(s)).find((i) => i.modalityRowId === params.modalityRowId);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      portalConfirmed.add(found.modalityRowId);
      return HttpResponse.json({ modalityRowId: found.modalityRowId, studentId: found.studentId, planId: found.planId, planValueCents: found.planValueCents }, { status: 201 });
    },
  },
  {
    // RF-MAT-04 (#86): o que o aluno pode pedir; lê o adulto (Aluno) ou o menor (Responsável).
    method: "get",
    path: "/portal/students/{id}/request-options",
    resolver: ({ params }) => {
      const student = portalRequestStudent(params.id as string);
      if (student instanceof Response) return student;
      const rows = (mockEnrollments[student.id]?.modalities ?? []).filter((m) => m.status === "ACTIVE");
      const named = (id: string, list: { id: string; name: string }[]) => ({ id, name: list.find((x) => x.id === id)?.name ?? "" });
      const modalities = rows.map((m) => ({
        modalityRowId: m.id, modalityId: m.modalityId, modality: modalityCatalog.find((c) => c.id === m.modalityId)?.name ?? "", unitId: m.unitId,
        unit: units.find((u) => u.id === m.unitId)?.name ?? "", currentClass: named(m.primaryClassId, mockClasses), currentPlan: named(m.planId, mockPlans),
        closureRequestedAt: closureOpenAt(m.id),
        classes: mockClasses.filter((c) => c.status === "ACTIVE" && c.unitId === m.unitId && c.modalityId === m.modalityId && c.id !== m.primaryClassId).map((c) => ({ id: c.id, name: c.name, schedule: c.schedule.map(([weekday, startsAt, endsAt]) => ({ weekday, startsAt, endsAt })), teacher: mockTeachers.find((t) => t.id === c.head && t.status === "ACTIVE")?.name ?? null, ...availability(classOutOfAge(student, c)) })),
        plans: mockPlans.filter((p) => p.status === "ACTIVE" && p.unitId === m.unitId && modalityCatalog[p.modalityIndex].id === m.modalityId && p.id !== m.planId).map((p) => ({ id: p.id, name: p.name, valueCents: p.valueCents, ...availability(planOutOfAge(student, p)) })),
      }));
      const offers = units.flatMap((u) =>
        modalityCatalog.filter((c) => activeModalities.has(c.id) && unitModalities.get(u.id)?.has(c.id) && !rows.some((m) => m.modalityId === c.id)).map((c) => ({ unitId: u.id, unit: u.name, modalityId: c.id, modality: c.name })),
      );
      // RN-MAT-16a: contato (o mesmo de Meus dados) e chaves de cada unidade das modalidades e das ofertas, por nome.
      const unitIds = new Set([...modalities.map((m) => m.unitId), ...offers.map((o) => o.unitId)]);
      const requestUnits = units
        .filter((u) => unitIds.has(u.id))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((u) => {
          const { phone, email } = infoUnit(u.id);
          return { unitId: u.id, unit: u.name, phone, email, ...unitDetail(u.id).settings.portalRequests };
        });
      return HttpResponse.json({ modalities, offers, units: requestUnits });
    },
  },
  {
    method: "get",
    path: "/portal/students/{id}/requests",
    resolver: ({ params }) => {
      const student = portalRequestStudent(params.id as string);
      if (student instanceof Response) return student;
      return HttpResponse.json(mockPortalRequests.filter((r) => r.studentId === student.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(requestView));
    },
  },
  {
    // RN-MAT-16, RN-MAT-18: cria o pedido; igual ainda aberto, 409; encerramento aberto trava troca de turma e de plano.
    method: "post",
    path: "/portal/students/{id}/requests",
    resolver: async ({ request, params }) => {
      const student = portalRequestStudent(params.id as string);
      if (student instanceof Response) return student;
      const b = ((await request.json().catch(() => ({}))) as Record<string, string | undefined>) ?? {};
      const kind = b.kind ?? "";
      if (!REQUEST_KINDS.includes(kind)) return studentBad("kind", "um dos tipos de pedido");
      if ((b.note ?? "").length > 500) return studentBad("note", "até 500 caracteres");
      const rows = (mockEnrollments[student.id]?.modalities ?? []).filter((m) => m.status === "ACTIVE");
      const row = rows.find((m) => m.id === b.modalityRowId);
      if (kind !== "NEW_MODALITY" && !row) return studentBad("modalityRowId", "modalidade ativa do aluno");
      // RN-MAT-16a: chave desligada na unidade do pedido (a da modalidade; na nova modalidade, a de destino), 409 sem gravar.
      const switchedOff = (unitId: string) => !!PORTAL_SWITCH_OF[kind] && units.some((u) => u.id === unitId) && !unitDetail(unitId).settings.portalRequests[PORTAL_SWITCH_OF[kind]];
      const disabled = () => error(409, "PORTAL_REQUEST_DISABLED", "A academia não recebe este pedido pelo portal.");
      if (row && switchedOff(row.unitId)) return disabled();
      const draft: MockPortalRequest = {
        id: crypto.randomUUID(), kind, status: "OPEN", studentId: student.id, unitId: row?.unitId ?? b.targetUnitId ?? "", modalityRowId: row?.id ?? null, targetClassId: null, targetPlanId: null,
        targetModalityId: null, targetUnitId: null, reason: null, note: b.note?.trim() || null, response: null, createdAt: new Date().toISOString(), decidedAt: null,
      };
      if (kind === "CLASS_CHANGE") {
        const klass = mockClasses.find((c) => c.id === b.targetClassId);
        if (!klass || klass.status !== "ACTIVE" || klass.unitId !== row!.unitId || klass.modalityId !== row!.modalityId || klass.id === row!.primaryClassId) return studentBad("targetClassId", "turma ativa da mesma unidade e modalidade, diferente da atual");
        if (classOutOfAge(student, klass)) return studentBad("targetClassId", "idade do aluno fora da faixa etária da turma");
        draft.targetClassId = klass.id;
      } else if (kind === "PLAN_CHANGE") {
        const plan = mockPlans.find((p) => p.id === b.targetPlanId);
        if (!plan || plan.status !== "ACTIVE" || plan.unitId !== row!.unitId || modalityCatalog[plan.modalityIndex].id !== row!.modalityId || plan.id === row!.planId) return studentBad("targetPlanId", "plano ativo da mesma unidade e modalidade, diferente do atual");
        if (planOutOfAge(student, plan)) return studentBad("targetPlanId", "idade do aluno fora da faixa etária do plano");
        draft.targetPlanId = plan.id;
      } else if (kind === "NEW_MODALITY") {
        if (!units.some((u) => u.id === b.targetUnitId) || !b.targetModalityId || !activeModalities.has(b.targetModalityId) || !unitModalities.get(b.targetUnitId!)?.has(b.targetModalityId)) return studentBad("targetModalityId", "modalidade inativa ou não oferecida pela unidade");
        if (switchedOff(b.targetUnitId!)) return disabled();
        if (rows.some((m) => m.modalityId === b.targetModalityId)) return studentBad("targetModalityId", "o aluno já tem esta modalidade ativa");
        draft.targetUnitId = b.targetUnitId!;
        draft.targetModalityId = b.targetModalityId;
      } else {
        const badClosure = reasonCheck("END_MODALITY", b.reason, b.reasonText);
        if (badClosure) return studentBad(badClosure.field, badClosure.message);
        draft.reason = b.reason!;
        draft.reasonText = reasonStored(b.reason, b.reasonText).reasonText;
      }
      const same = (r: MockPortalRequest) =>
        r.status === "OPEN" && r.studentId === student.id && r.kind === kind && (kind === "NEW_MODALITY" ? r.targetUnitId === draft.targetUnitId && r.targetModalityId === draft.targetModalityId : r.modalityRowId === draft.modalityRowId);
      const locked = row && (kind === "CLASS_CHANGE" || kind === "PLAN_CHANGE") && openClosure(row.id);
      if (locked || mockPortalRequests.some(same)) return error(409, "REQUEST_ALREADY_OPEN", "Já existe um pedido igual em aberto.");
      mockPortalRequests.push(draft);
      return HttpResponse.json(requestView(draft), { status: 201 });
    },
  },
  {
    // RF-MAT-04 (#86): lista da gestão; por padrão os abertos, do mais antigo ao mais novo; o Administrador só vê a unidade dele.
    method: "get",
    path: "/portal-requests",
    resolver: ({ request }) => {
      const denied = requestAdminAccess();
      if (denied) return denied;
      const p = new URL(request.url).searchParams;
      const status = p.get("status") ?? "OPEN";
      const kind = multi(p, "kind");
      if ((status !== "ALL" && !REQUEST_STATUSES.includes(status)) || kind?.some((k) => !REQUEST_KINDS.includes(k))) return error(400, "BAD_REQUEST", "Filtro inválido.");
      const bad = [...multiBad(p, ["kind"]), ...periodBad(p)];
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const from = p.get("from"), to = p.get("to");
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const inReach = mockPortalRequests.filter((r) => activeRole() === "COORDINATOR" || r.unitId === ADMIN_UNIT);
      const all = inReach.filter((r) => (status === "ALL" || r.status === status) && (!kind || kind.includes(r.kind)) && (!from || r.createdAt.slice(0, 10) >= from) && (!to || r.createdAt.slice(0, 10) <= to))
        // D7: a fila de abertos vai do mais antigo ao mais novo; as demais situações, do mais novo ao mais antigo.
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) * (status === "OPEN" ? 1 : -1));
      // Contagens dos abertos do alcance, sem o filtro de tipo.
      const open = inReach.filter((r) => r.status === "OPEN");
      const counts = { total: open.length, ...Object.fromEntries(REQUEST_KINDS.map((k) => [k, open.filter((r) => r.kind === k).length])) };
      return HttpResponse.json({ items: all.slice((page - 1) * size, page * size).map(requestView), page, size, total: all.length, counts });
    },
  },
  {
    method: "get",
    path: "/portal-requests/{id}",
    resolver: ({ params }) => {
      const found = requestFor(params.id as string);
      return found instanceof Response ? found : HttpResponse.json(requestView(found));
    },
  },
  {
    // Issue 799: recusa em lote, tudo ou nada.
    method: "post",
    path: "/portal-requests/refuse",
    resolver: async ({ request }) => {
      const denied = requestAdminAccess();
      if (denied) return denied;
      const body = (await request.json().catch(() => ({}))) as { requestIds?: string[]; reason?: string; reasonText?: string };
      const bad = reasonCheck("REFUSE_REQUEST", body.reason, body.reasonText);
      if (bad) return studentBad(bad.field, bad.message);
      const ids = body.requestIds ?? [];
      if (!batchIds(ids)) return studentBad("requestIds", "de 1 a 100, sem repetir");
      const found = ids.map((id) => requestFor(id));
      const missing = found.find((r) => r instanceof Response);
      if (missing) return missing as Response;
      const all = found as Exclude<ReturnType<typeof requestFor>, Response>[];
      const n = all.findIndex((r) => r.status !== "OPEN");
      if (n >= 0) return error(409, "REQUEST_NOT_OPEN", "O pedido já foi decidido.", [{ field: `requestIds[${n}]`, message: "o pedido já foi decidido" }]);
      all.forEach((r) => Object.assign(r, { status: "REFUSED", responseCode: body.reason, response: reasonStored(body.reason, body.reasonText).reasonText, decidedAt: new Date().toISOString() }));
      return HttpResponse.json({ refused: all.length });
    },
  },
  {
    // Recusar exige mensagem de 3 a 500 caracteres; no encerramento a modalidade volta a Ativa (o selo sai com o pedido aberto).
    method: "post",
    path: "/portal-requests/{id}/refuse",
    resolver: async ({ request, params }) => {
      const found = requestFor(params.id as string);
      if (found instanceof Response) return found;
      const refusal = ((await request.json().catch(() => ({}))) as { reason?: string; reasonText?: string }) ?? {};
      const badRefusal = reasonCheck("REFUSE_REQUEST", refusal.reason, refusal.reasonText);
      if (badRefusal) return studentBad(badRefusal.field, badRefusal.message);
      if (found.status !== "OPEN") return error(409, "REQUEST_NOT_OPEN", "O pedido já foi decidido.");
      Object.assign(found, { status: "REFUSED", responseCode: refusal.reason, response: reasonStored(refusal.reason, refusal.reasonText).reasonText, decidedAt: new Date().toISOString() });
      return HttpResponse.json(requestView(found));
    },
  },
  {
    // RF-COB-05 (#87): chave Pix da unidade para pagar; só cobrança aberta (409) de unidade com chave (422).
    method: "get",
    path: "/portal/charges/{id}/pix-instructions",
    resolver: ({ params }) => {
      if (fixedId(params.id as string)) {
        const fixed = financeBatch([params.id as string]);
        if (fixed instanceof Response) return fixed;
        const [f] = fixed;
        return HttpResponse.json({ chargeId: f.id, ...pixDelivery(f.unitId, financeKey(f)), amountCents: f.amountCents, dueOn: f.dueOn, unit: units.find((u) => u.id === f.unitId)?.name ?? "" });
      }
      const c = portalCharge(params.id as string);
      if (c instanceof Response) return c;
      if (c.status !== "OPEN") return error(409, "CHARGE_NOT_PAYABLE", "Esta cobrança não pode receber pagamento.");
      const pixKey = unitPixKey(c.unitId);
      if (!pixKey) return error(422, "PIX_KEY_MISSING", "A academia não tem chave Pix.");
      return HttpResponse.json({ chargeId: c.id, ...pixDelivery(c.unitId, pixKey), amountCents: c.amountCents, dueOn: c.dueOn, unit: units.find((u) => u.id === c.unitId)?.name ?? "" });
    },
  },
  {
    // RN-COB-13: comprovante JPG, PNG, WebP ou PDF até 5 MB (campo `file`); a cobrança passa a "Em conferência" e a gestão é avisada.
    method: "post",
    path: "/portal/charges/{id}/proof",
    resolver: async ({ request, params }) => {
      if (fixedId(params.id as string)) {
        const sent = financeSend([params.id as string], await request.text());
        return sent instanceof Response ? sent : HttpResponse.json(sent[0], { status: 201 });
      }
      const c = portalCharge(params.id as string);
      if (c instanceof Response) return c;
      // Multipart lido como texto (o parser do Node não aceita o File do jsdom nos testes): cabeçalho da parte, linha em branco, conteúdo.
      const part = /Content-Type:\s*(\S+)\r?\n\r?\n([\s\S]*?)\r?\n--/i.exec(await request.text());
      if (!part || part[2].length === 0) return rule("file", "envie o comprovante");
      if (part[2].length > 5 * 1024 * 1024) return rule("file", "até 5 MB");
      if (!PROOF_TYPES.includes(part[1])) return rule("file", "use JPG, PNG, WebP ou PDF");
      if (c.status !== "OPEN") return error(409, "CHARGE_NOT_PAYABLE", "Esta cobrança não pode receber pagamento.");
      if (!unitPixKey(c.unitId)) return error(422, "PIX_KEY_MISSING", "A academia não tem chave Pix.");
      if (!pixAvailable(c.unitId)) return pixUnavailable();
      const proof: MockPaymentProof = { id: crypto.randomUUID(), chargeId: c.id, studentId: c.studentId, unitId: c.unitId, sentAt: new Date().toISOString(), status: "PENDING", contentType: part[1], refusalReason: null, decidedAt: null };
      mockProofsSent.push(proof);
      c.status = "IN_REVIEW";
      mockNotifications.unshift({ id: crypto.randomUUID(), unitId: c.unitId, type: "PAYMENT_PROOF", createdAt: proof.sentAt, readAt: null, refType: "payment_proof", refId: proof.id, params: { studentName: mockStudents.find((s) => s.id === c.studentId)?.name ?? "", amountCents: c.amountCents } });
      return HttpResponse.json({ id: proof.id, chargeId: c.id, status: "PENDING", sentAt: proof.sentAt }, { status: 201 });
    },
  },
  {
    // RF-COB-05: pendentes, do mais antigo ao mais novo; o Administrador só vê a unidade dele.
    method: "get",
    path: "/payment-proofs",
    resolver: ({ request }) => {
      const denied = studentAccess();
      if (denied) return denied;
      const p = new URL(request.url).searchParams;
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const all = mockProofsSent
        .filter((x) => x.status === "PENDING" && (activeRole() === "COORDINATOR" || x.unitId === ADMIN_UNIT))
        .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
      // RN-COB-14: a página e o total contam envios (aluno e instante); o de várias cobranças não se divide.
      const envio = (x: (typeof all)[number]) => `${x.studentId}|${x.sentAt}`;
      const envios = [...new Set(all.map(envio))];
      const pageKeys = new Set(envios.slice((page - 1) * size, page * size));
      return HttpResponse.json({ items: all.filter((x) => pageKeys.has(envio(x))).map(proofView), page, size, total: envios.length });
    },
  },
  {
    method: "get",
    path: "/payment-proofs/{id}",
    resolver: ({ params }) => {
      const found = proofFor(params.id as string);
      return found instanceof Response ? found : HttpResponse.json(proofView(found));
    },
  },
  {
    // RN-COB-13: confirmar paga a cobrança (PIX_KEY, origem PORTAL, data do envio) com recibo; repetir é 409.
    method: "post",
    path: "/payment-proofs/{id}/confirm",
    resolver: async ({ request, params }) => {
      const found = proofFor(params.id as string);
      if (found instanceof Response) return found;
      const body = ((await request.json().catch(() => ({}))) as { sendReceipt?: boolean }) ?? {};
      if (found.status !== "PENDING") return error(409, "PROOF_NOT_PENDING", "O comprovante já foi decidido.");
      const charge = mockCharges.find((c) => c.id === found.chargeId)!;
      const number = mockReceipts.filter((r) => r.unitId === charge.unitId).length + 1;
      const code = crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
      settleMock([charge.id]);
      mockReceipts.push({ code, unitId: charge.unitId, number, chargeId: charge.id, amountCents: charge.amountCents, paidAt: found.sentAt, studentName: mockStudents.find((s) => s.id === charge.studentId)?.name ?? "", method: "PIX_KEY", observation: null, by: { id: session.account.id, name: session.account.name } });
      Object.assign(found, { status: "CONFIRMED", decidedAt: new Date().toISOString() });
      const payment = { id: crypto.randomUUID(), chargeId: charge.id, amountCents: charge.amountCents, method: "PIX_KEY", paidAt: found.sentAt, registeredBy: session.account.id, observation: null, receipt: { number, code }, receiptEmail: body.sendReceipt ? "SENT" : "NOT_REQUESTED" };
      return HttpResponse.json({ proof: proofView(found), payment });
    },
  },
  {
    // Recusar exige motivo de 3 a 200 caracteres; a cobrança volta a aberta e o comprovante sai da fila.
    method: "post",
    path: "/payment-proofs/{id}/refuse",
    resolver: async ({ request, params }) => {
      const found = proofFor(params.id as string);
      if (found instanceof Response) return found;
      const refusal = ((await request.json().catch(() => ({}))) as { reason?: string; reasonText?: string }) ?? {};
      const badRefusal = reasonCheck("REFUSE_PROOF", refusal.reason, refusal.reasonText);
      if (badRefusal) return studentBad(badRefusal.field, badRefusal.message);
      if (found.status !== "PENDING") return error(409, "PROOF_NOT_PENDING", "O comprovante já foi decidido.");
      mockCharges.find((c) => c.id === found.chargeId)!.status = "OPEN";
      Object.assign(found, { status: "REFUSED", refusalReason: refusal.reason, refusalReasonText: reasonStored(refusal.reason, refusal.reasonText).reasonText, decidedAt: new Date().toISOString() });
      return HttpResponse.json(proofView(found));
    },
  },
  {
    // RF-COM-01 (#81): lista de comunicados com filtros, alcance por perfil e contagens; o agendado traz `recipients` nulo e `reads` 0.
    method: "get",
    path: "/announcements",
    resolver: ({ request }) => {
      const denied = announcementAccess(true);
      if (denied) return denied;
      const p = new URL(request.url).searchParams;
      const page = Number(p.get("page") ?? 1);
      const size = Number(p.get("size") ?? 25);
      const [sortField, sortDir] = (p.get("sort") || "createdAt,desc").split(",");
      const from = p.get("from");
      const to = p.get("to");
      const type = multi(p, "type");
      const classId = multi(p, "classId");
      const authorId = multi(p, "authorId");
      const modalityId = multi(p, "modalityId");
      const bad: { field: string; message: string }[] = [];
      if (!Number.isInteger(page) || page < 1) bad.push({ field: "page", message: "deve ser 1 ou maior" });
      if (![25, 50, 100].includes(size)) bad.push({ field: "size", message: "deve ser 25, 50 ou 100" });
      if (!["createdAt", "date", "title", "type"].includes(sortField) || !["asc", "desc"].includes(sortDir)) bad.push({ field: "sort", message: "use campo,asc ou campo,desc com um campo permitido" });
      if (from && !ANNOUNCEMENT_DAY.test(from)) bad.push({ field: "from", message: "use AAAA-MM-DD" });
      if (to && !ANNOUNCEMENT_DAY.test(to)) bad.push({ field: "to", message: "use AAAA-MM-DD" });
      bad.push(...periodBad(p).filter((x) => x.message !== "data inválida"), ...multiBad(p, ["type", "classId", "authorId", "modalityId"]));
      if (type?.some((t) => !ANNOUNCEMENT_TYPES.includes(t))) bad.push({ field: "type", message: "tipo de comunicado inválido" });
      if (classId?.some((c) => !ANNOUNCEMENT_UUID.test(c))) bad.push({ field: "classId", message: "id inválido" });
      if (authorId?.some((u) => !ANNOUNCEMENT_UUID.test(u))) bad.push({ field: "authorId", message: "id inválido" });
      if (modalityId?.some((u) => !ANNOUNCEMENT_UUID.test(u))) bad.push({ field: "modalityId", message: "id inválido" });
      if (bad.length) return error(400, "VALIDATION_ERROR", "Dados inválidos.", bad);
      const targetOf = (a: MockAnnouncement) => {
        if (a.kind === "CLASS") {
          const c = mockClasses.find((x) => x.id === a.classId)!;
          return { kind: a.kind, id: c.id, name: c.name };
        }
        if (a.kind === "MODALITY") {
          const m = modalityCatalog.find((x) => x.id === a.modalityId);
          return { kind: a.kind, id: m?.id ?? null, name: m?.name ?? null };
        }
        if (a.kind === "STUDENTS") return { kind: a.kind, id: null, name: null };
        const u = units.find((x) => x.id === a.unitId);
        return { kind: a.kind, id: u?.id ?? null, name: u?.name ?? null };
      };
      const found = mockAnnouncements
        .filter((a) => announcementInReach(a) && (!from || announcementDay(a) >= from) && (!to || announcementDay(a) <= to) && (!type || type.includes(a.type)) && (!classId || (a.classId !== null && a.classId !== undefined && classId.includes(a.classId))) && (!authorId || authorId.includes(a.authorId)) && (!modalityId || modalityId.includes(announcementModality(a) ?? "")))
        .sort((a, b) => {
          const by = sortField === "title" ? a.title.localeCompare(b.title) : sortField === "type" ? a.type.localeCompare(b.type) : sortField === "date" ? a.date.localeCompare(b.date) : mockAnnouncements.indexOf(a) - mockAnnouncements.indexOf(b);
          return (sortDir === "asc" ? by : -by) || a.id.localeCompare(b.id);
        });
      const items = found.slice((page - 1) * size, page * size).map((a) => ({
        id: a.id, date: a.date, target: targetOf(a), title: a.title, type: a.type, author: a.author, status: a.scheduled ? "SCHEDULED" : "SENT",
        recipients: a.scheduled ? null : a.recipients, reads: a.scheduled ? 0 : a.reads, pinnedUntil: a.pinnedUntil ?? null, estimatedRecipients: a.scheduled ? ANNOUNCEMENT_ESTIMATE[a.kind] : null,
        editable: a.scheduled && !a.noClassDayId && activeRole() !== "TEACHER",
        body: activeRole() === "TEACHER" ? plainAnnouncement(a.body ?? "Texto fictício do comunicado.") : null,
      }));
      return HttpResponse.json({ items, page, size, total: found.length });
    },
  },
  {
    // RF-COM-01 (#491): uso do limite do dia da academia (enviados e agendados de hoje).
    method: "get",
    path: "/announcements/daily-limit",
    resolver: () => {
      const denied = announcementAccess();
      if (denied) return denied;
      const today = announcementDay({ date: new Date().toISOString() } as MockAnnouncement);
      return HttpResponse.json({ used: mockAnnouncements.filter((a) => announcementDay(a) === today).length, limit: ANNOUNCEMENT_LIMIT });
    },
  },
  {
    // RN-COM-06 (issue 375): edita o agendado.
    method: "put",
    path: "/announcements/{id}",
    resolver: async ({ request, params }) => {
      const denied = announcementAccess();
      if (denied) return denied;
      const body = (await request.json()) as AnnouncementBody;
      const fieldBad = (field: string, message: string) => error(400, "VALIDATION_ERROR", "Dados inválidos.", [{ field, message }]);
      if (body.noClassDayId) return fieldBad("noClassDayId", "o comunicado de dia sem aula se altera na agenda");
      if (!body.sendAt) return fieldBad("sendAt", "obrigatório");
      const found = mockAnnouncements.find((a) => a.id === params.id);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      if (!announcementInReach(found)) return error(403, "FORBIDDEN", "Sem permissão.");
      if (!found.scheduled) return error(409, "ANNOUNCEMENT_ALREADY_SENT", "Este comunicado já foi enviado e não pode ser editado.");
      const checked = announcementCheck(body);
      if (checked instanceof Response) return checked;
      const { when, title, target } = checked;
      const date = when.toISOString();
      const day = announcementDay({ date } as MockAnnouncement);
      if (announcementDay(found) !== day && mockAnnouncements.filter((a) => announcementDay(a) === day).length >= ANNOUNCEMENT_LIMIT) {
        return error(409, "ANNOUNCEMENT_DAILY_LIMIT", "A academia já atingiu o limite de 20 comunicados por dia.");
      }
      const next: MockAnnouncement = { ...found, date, kind: target.kind, classId: target.classId, modalityId: target.modalityId, unitId: target.unitId, type: body.type!, title, pinnedUntil: body.pinnedUntil || null, body: body.body, channels: announcementChannels(body), studentIds: body.studentIds };
      mockAnnouncements = mockAnnouncements.map((a) => (a.id === found.id ? next : a));
      return HttpResponse.json(announcementPreview(target.recipients, body));
    },
  },
  {
    // RF-COM-01 (#81): cancela o agendado. Enviado: 409; Administrador só na unidade dele; Professor só o que ele agendou; id desconhecido: 404.
    method: "delete",
    path: "/announcements/{id}",
    resolver: ({ params }) => {
      const denied = announcementAccess();
      if (denied) return denied;
      const found = mockAnnouncements.find((a) => a.id === params.id);
      if (!found) return error(404, "NOT_FOUND", "Não encontrado.");
      const role = activeRole();
      const allowed = role === "COORDINATOR" || (role === "ADMINISTRATOR" && (found.unitId === ADMIN_UNIT || found.unitId === null)) || (role === "TEACHER" && found.authorId === current.account.id);
      if (!allowed) return error(403, "FORBIDDEN", "Sem permissão.");
      if (!found.scheduled) return error(409, "ANNOUNCEMENT_ALREADY_SENT", "Este comunicado já foi enviado e não pode ser cancelado.");
      mockAnnouncements = mockAnnouncements.filter((a) => a.id !== found.id);
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    // RF-COM-02, RN-COM-12 (#83): o título e o texto inicial de cada tipo de comunicado.
    method: "get",
    path: "/announcements/templates",
    resolver: () => {
      const denied = announcementAccess();
      if (denied) return denied;
      return HttpResponse.json({ templates: ANNOUNCEMENT_TEMPLATES });
    },
  },
  {
    // Issue 658 (D5): autores dos comunicados que a pessoa vê (o mesmo alcance da lista), por nome.
    method: "get",
    path: "/announcements/authors",
    resolver: () => {
      const denied = announcementAccess();
      if (denied) return denied;
      const items = [...new Map(mockAnnouncements.filter(announcementInReach).map((a) => [a.authorId, { id: a.authorId, name: a.author }])).values()].sort((a, b) => a.name.localeCompare(b.name));
      return HttpResponse.json({ items });
    },
  },
  {
    // RF-COM-02 (#82): destinos que o perfil pode escolher. Coordenador e Administrador: a academia inteira (o Administrador, também a unidade dele); Professor: só as turmas dele.
    method: "get",
    path: "/announcements/targets",
    resolver: () => {
      const denied = announcementAccess();
      if (denied) return denied;
      const role = activeRole();
      const classes = mockClasses.filter((c) => c.status === "ACTIVE" && (role === "COORDINATOR" || (role === "ADMINISTRATOR" && c.unitId === ADMIN_UNIT) || (role === "TEACHER" && (c.head === TEACHER_ANA || c.assistants.includes(TEACHER_ANA)))));
      const manager = role !== "TEACHER";
      const reach = units.filter((u) => u.active && (role === "COORDINATOR" || u.id === ADMIN_UNIT));
      const modalities = manager ? [...new Map(classes.map((c) => [c.modalityId, { id: c.modalityId, name: modalityCatalog.find((m) => m.id === c.modalityId)?.name ?? "", unitId: c.unitId }])).values()] : [];
      return HttpResponse.json({
        units: manager ? reach.map((u) => ({ id: u.id, name: u.name })) : [],
        classes: classes.map((c) => ({ id: c.id, name: c.name, unitId: c.unitId, modalityId: c.modalityId })),
        modalities,
        organization: manager,
      });
    },
  },
  {
    // RN-COM-06 (issue 1112): lê o agendado para editar. Depois das rotas fixas de `/announcements/...`, para não capturá-las.
    method: "get",
    path: "/announcements/{id}",
    resolver: ({ params }) => {
      const denied = announcementAccess();
      if (denied) return denied;
      const a = mockAnnouncements.find((x) => x.id === params.id);
      if (!a) return error(404, "NOT_FOUND", "Não encontrado.");
      if (!announcementInReach(a)) return error(403, "FORBIDDEN", "Sem permissão.");
      if (!a.scheduled) return error(409, "ANNOUNCEMENT_ALREADY_SENT", "Este comunicado já foi enviado e não pode ser editado.");
      if (a.noClassDayId) return error(409, "CONFLICT", "O comunicado de dia sem aula se altera na agenda.", [{ field: "noClassDayId", message: "o comunicado de dia sem aula se altera na agenda" }]);
      return HttpResponse.json({
        targetKind: a.kind, unitId: a.unitId, classId: a.classId, modalityId: a.kind === "MODALITY" ? (a.modalityId ?? null) : null,
        studentIds: a.kind === "STUDENTS" ? (a.studentIds ?? []) : null, type: a.type, title: a.title, body: a.body ?? "Texto fictício do comunicado.",
        channels: a.channels ?? ["PORTAL"], pinnedUntil: a.pinnedUntil ?? null, sendAt: a.date,
      });
    },
  },
  {
    // RF-COM-02 (#82): prévia sem gravar. Contagens fixas por tipo de destino (o simulado não tem alunos por turma).
    method: "post",
    path: "/announcements/preview",
    resolver: async ({ request }) => {
      const denied = announcementAccess();
      if (denied) return denied;
      const body = (await request.json()) as AnnouncementBody;
      const bad = announcementChannelsBad(body);
      if (bad) return bad;
      const target = announcementTarget(body);
      if (target instanceof Response) return target;
      return HttpResponse.json(announcementPreview(target.recipients, body));
    },
  },
  {
    // RF-COM-02 (#82): cria o comunicado (enviado agora ou agendado). Limite de 20 por dia da academia (409), 403 fora do alcance, 400 com o campo.
    method: "post",
    path: "/announcements",
    resolver: async ({ request }) => {
      const denied = announcementAccess();
      if (denied) return denied;
      const body = (await request.json()) as AnnouncementBody;
      const checked = announcementCheck(body);
      if (checked instanceof Response) return checked;
      const { when, title, target } = checked;
      const iso = when.toISOString();
      const day = announcementDay({ date: iso } as MockAnnouncement);
      if (mockAnnouncements.filter((a) => announcementDay(a) === day).length >= ANNOUNCEMENT_LIMIT) {
        return error(409, "ANNOUNCEMENT_DAILY_LIMIT", "A academia já atingiu o limite de 20 comunicados por dia.");
      }
      const scheduled = !!body.sendAt;
      const created: MockAnnouncement = {
        id: crypto.randomUUID(), date: iso, kind: target.kind, classId: target.classId, modalityId: target.modalityId, unitId: target.unitId, type: body.type!, title,
        author: current.account.name, authorId: current.account.id, scheduled, recipients: target.recipients, reads: 0, pinnedUntil: body.pinnedUntil || null,
        body: body.body, channels: announcementChannels(body), studentIds: body.studentIds, noClassDayId: body.noClassDayId,
      };
      mockAnnouncements = [...mockAnnouncements, created];
      return HttpResponse.json({ id: created.id, status: scheduled ? "SCHEDULED" : "SENT", recipients: scheduled ? null : target.recipients }, { status: 201 });
    },
  },
  ...signupRoutes,
  ...onboardingRoutes({ access: () => organizationAccess(true), email: () => current.account.email }),
  ...simulatorRoutes,
  ...payableRoutes({ access: studentAccess, role: activeRole, revenue: () => !lacks("revenue"), unitNames: { [ADMIN_UNIT]: ACADEMY }, centro: ADMIN_UNIT, actor: session.account.name, teacher: { id: TEACHER_ANA, name: "Ana Professora" }, teacherPays: () => Object.values(teacherPays).filter((p) => p.kind !== "NONE").length }),
  ...functionRoutes({ access: studentAccess, role: activeRole, actor: session.account.name }),
  ...importRoutes({ access: auditRole, role: activeRole, centro: ADMIN_UNIT, actor: session.account.name }),
  {
    method: "post",
    path: "/platform/support",
    resolver: async ({ request }) => {
      if (!loggedIn || !(current as { platform?: unknown }).platform) return error(403, "FORBIDDEN", "Sem permissão.");
      const { organizationId } = (await request.json()) as { organizationId: string };
      return enterSupport(organizationId) ? HttpResponse.json(sessionView(current)) : error(404, "NOT_FOUND", "Não encontrado.");
    },
  },
  {
    method: "delete",
    path: "/platform/support",
    resolver: () => {
      if (!loggedIn || !(current as { platform?: unknown }).platform) return error(403, "FORBIDDEN", "Sem permissão.");
      leaveSupport();
      return HttpResponse.json(sessionView(current));
    },
  },
  ...supportRoutes({
    access: () => (!loggedIn ? unauthenticated() : activeRole() === "COORDINATOR" ? null : error(403, "FORBIDDEN", "Sem permissão.")),
    name: () => current.account.name,
  }),
  ...supportTicketRoutes({
    access: () => (!loggedIn ? unauthenticated() : ["COORDINATOR", "ADMINISTRATOR", "TEACHER"].includes(activeRole() ?? "") ? null : error(403, "FORBIDDEN", "Sem permissão.")),
    owner: () => `${current.account.email} ${current.activeLinkId}`,
  }),
  ...suggestionRoutes({ access: studentAccess, accountId: () => current.account.email, ownerId: session.account.email }),
  ...platformSuggestionRoutes({ staff: () => loggedIn && !!(current as { platform?: unknown }).platform, ownerId: session.account.email }),
];

// RF-LGP-01 (issue 117): espelha StudentDataExport do OpenAPI, com dados fictícios e sem coleções.
function studentDataExport(list: StudentDetail[], fileName: string) {
  const students = list.map((s) => ({
    registration: { name: s.name, birthDate: s.birthDate, email: s.email, phone: s.phone, photo: null },
    enrollments: [], graduations: [], charges: [], payments: [], acceptances: { terms: [], modalityConfirmations: [] },
  }));
  return HttpResponse.json({ generatedAt: new Date().toISOString(), organization: "Academia Alfa", students }, { headers: { "Content-Disposition": `attachment; filename="${fileName}"` } });
}

// RF-ASS-05 (RN-ASS-08): com a assinatura em Somente leitura, escrita da gestão volta 403; portal, /subscription, /auth, /platform e o aviso do provedor seguem livres, como no servidor.
const somenteLeituraLivre = /^\/(portal|subscription|support-tickets|auth|platform|webhooks|simulator)(\/|$)/;
// RN-ASS-28: as únicas escritas da gestão que Somente leitura aceita.
const somenteLeituraPagamento = new Set(["post /charges/{id}/payments", "post /charges/payments", "post /payment-proofs/{id}/confirm", "post /payment-proofs/{id}/refuse"]);
// Sem sessão, o painel responde 401 antes de olhar o perfil, como o servidor (issue 1192).
const comSomenteLeitura = (r: Route): Route["resolver"] => (info) =>
  !loggedIn && r.path.startsWith("/platform/") ? unauthenticated() :
  r.method !== "get" && subscriptionStatus === "READ_ONLY" && !somenteLeituraLivre.test(r.path) && !somenteLeituraPagamento.has(`${r.method} ${r.path}`)
    ? error(403, "SUBSCRIPTION_READ_ONLY", "Assinatura em somente leitura.")
    : r.resolver(info);

// RN-PNL-03: em modo suporte o mock recusa como o SupportModeFilter do servidor.
const comModoSuporte = (r: Route): Route["resolver"] => (info) =>
  (loggedIn && inSupport(current) && supportRefusal(r.method, new URL(info.request.url).pathname.replace("/api/v1", ""), info.request.headers.get("X-Support-Reason"))) || comSomenteLeitura(r)(info);

// #1194: a rota responde primeiro, para 401, 403, 404 e as mensagens dela valerem; só o que ela aceitaria passa pela conferência do contrato.
const comConsultaDoContrato = (r: Route): Route => ({
  ...r,
  resolver: async (info) => {
    const ruim = r.method === "get" ? consultaInvalida(r.path, new URL(info.request.url).searchParams) : null;
    if (!ruim) return r.resolver(info);
    try {
      const res = await r.resolver(info);
      if (res instanceof Response && res.status >= 400) return res;
    } catch {
      // o valor inválido quebrou a rota do mock: vale a recusa do contrato
    }
    return error(ruim.status, ruim.status === 422 ? "UNPROCESSABLE" : "VALIDATION_ERROR", "Dados inválidos.", [{ field: ruim.field, message: ruim.message }]);
  },
});

export const handlers = routes.map((r) =>
  http[r.method](`/api/v1${r.path.replace(/\{(\w+)\}/g, ":$1")}`, comEstadoForcado(comModoSuporte(comConsultaDoContrato(r)))),
);
