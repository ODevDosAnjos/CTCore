import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { SystemGate } from "@/components/errors/SystemGate";
import { LoginCodePage } from "@/features/auth/LoginCode";
import { LoginPage } from "@/features/auth/LoginPage";
import { AcceptPaymentPage } from "@/features/signup/AcceptPaymentPage";
import { ConfirmEmailLinkPage } from "@/features/signup/ConfirmEmailLinkPage";
import { ConfirmEmailStep } from "@/features/signup/ConfirmEmailStep";
import { SignupPage } from "@/features/signup/SignupPage";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { AreaUnavailablePage } from "@/features/auth/AreaUnavailablePage";
import { InvitePage } from "@/features/auth/InvitePage";
import { PayByLinkPage } from "@/features/payments/PayByLinkPage";
import { PublicReceiptPage } from "@/features/payments/PublicReceiptPage";
import { TrialPage } from "@/features/trial/TrialPage";
import { SimulatedCheckoutPage } from "@/features/simulator/SimulatedCheckoutPage";
import { ResetPasswordPage } from "@/features/auth/ResetPasswordPage";
import { RequireSession } from "@/features/auth/RequireSession";
import { RequireTwoFactor, TWO_FACTOR_REQUIRED_PATH } from "@/features/auth/RequireTwoFactor";
import { TwoFactorRequiredPage } from "@/features/auth/TwoFactorRequiredPage";
import { AuditRecordPage } from "@/features/data-security/AuditRecordPage";
import { DataSecurityPage } from "@/features/data-security/DataSecurityPage";
import { SubscriptionPage } from "@/features/subscription/SubscriptionPage";
import { OrganizationSettingsPage } from "@/features/organization/OrganizationSettingsPage";
import { NewUnitPage } from "@/features/units/NewUnitPage";
import { LegacyUnitRedirect } from "@/features/units/LegacyUnitRedirect";
import { UnitSettingsPage } from "@/features/units/UnitSettingsPage";
import { SettingsIndexPage } from "@/features/units/SettingsIndexPage";
import { UnitsPage } from "@/features/units/UnitsPage";
import { AdministratorHomePage } from "@/features/home/AdministratorHomePage";
import { TeacherHomePage } from "@/features/home/TeacherHomePage";
import { CoordinatorHomePage } from "@/features/home/CoordinatorHomePage";
import { OnboardingPage } from "@/features/onboarding/OnboardingPage";
import { ASSISTANT_PATH, ONBOARDING_PATH, type OnboardingView } from "@/features/onboarding/useOnboarding";
import { LoadingState } from "@/components/states";
import { useApiQuery } from "@/lib/useApiQuery";
import { QuickRegistrationPage } from "@/features/students/quick/QuickRegistrationPage";
import { EnrollmentWizardPage } from "@/features/students/enrollment-wizard/EnrollmentWizardPage";
import { PortalRequestsPage } from "@/features/portal-requests/PortalRequestsPage";
import { StudentsPage } from "@/features/students/StudentsPage";
import { StudentRecordPage } from "@/features/students/StudentRecordPanel";
import { StudentEditPage } from "@/features/students/StudentEditPage";
import { ChargesPage } from "@/features/charges/ChargesPage";
import { ChargePanelPage } from "@/features/charges/ChargePanelPage";
import { ChargePreviewPage } from "@/features/charges/ChargePreviewPage";
import { RenegotiatePage } from "@/features/charges/RenegotiatePage";
import { DailyReceiptsPage } from "@/features/charges/DailyReceiptsPage";
import { OverduePage } from "@/features/charges/OverduePage";
import { PaymentProofsPage } from "@/features/payment-proofs/PaymentProofsPage";
import { AnnouncementsPage } from "@/features/announcements/AnnouncementsPage";
import { EditAnnouncementPage, NewAnnouncementPage } from "@/features/announcements/NewAnnouncementPage";
import { TeachersPage } from "@/features/teachers/TeachersPage";
import { TeacherPanel } from "@/features/teachers/TeacherPanel";
import { TeacherEditPage } from "@/features/teachers/TeacherEditPage";
import { TeacherNewPage } from "@/features/teachers/TeacherNewPage";
import { ClassesPage } from "@/features/classes/ClassesPage";
import { ClassPanel } from "@/features/classes/ClassPanel";
import { ClassEditPage, ClassNewPage } from "@/features/classes/ClassFormPage";
import { PlansPage } from "@/features/plans/PlansPage";
import { PlanPanelPage } from "@/features/plans/PlanInspectDrawer";
import { BenefitsPage } from "@/features/benefits/BenefitsPage";
import { PayablePanel } from "@/features/payables/PayablePanel";
import { PayablesPage } from "@/features/payables/PayablesPage";
import { PayablesSummaryPage } from "@/features/payables/PayablesSummaryPage";
import { GraduationBatchPage } from "@/features/graduations/GraduationBatchPage";
import { GraduationsPage } from "@/features/graduations/GraduationsPage";
import { AgendaPage } from "@/features/agenda/AgendaPage";
import { LessonPanelPage } from "@/features/agenda/LessonPanelPage";
import { EventPanelPage, RecessPanelPage } from "@/features/agenda/EventPanelPage";
import { PermissionsTablePage } from "@/features/users/PermissionsTablePage";
import { AdministratorsPage } from "@/features/users/AdministratorsPage";
import { AdministratorPanel } from "@/features/users/AdministratorPanel";
import { AdministratorEditPage } from "@/features/users/AdministratorEditPage";
import { NewsPage } from "@/features/news/NewsPage";
import { AccountPage } from "@/features/account/AccountPage";
import { ConfirmEmailPage } from "@/features/account/ConfirmEmailPage";
import { ModalityConfirmations } from "@/features/portal/ModalityConfirmations";
import { PortalRequestsPage as PortalOwnRequestsPage } from "@/features/portal/PortalRequestsPage";
import { PortalAgendaPage } from "@/features/portal/PortalAgendaPage";
import { PortalAnnouncementsPage } from "@/features/portal/PortalAnnouncementsPage";
import { PortalCardPage } from "@/features/portal/PortalCardPage";
import { PortalFinancePage } from "@/features/portal/PortalFinancePage";
import { PortalHomePage } from "@/features/portal/PortalHomePage";
import { TeacherNoticesPage } from "@/features/portal/TeacherNoticesPage";
import { RequireFullPortal } from "@/features/portal/RequireFullPortal";
import { PortalTermPage } from "@/features/portal/PortalTermPage";
import { TeacherRecordPage } from "@/features/students/TeacherRecordPage";
import { RequireArea } from "@/features/auth/RequireArea";
import { NotFoundPage } from "@/features/auth/NotFoundPage";
import { RoleShell } from "@/features/auth/RoleShell";
import { PlatformHomePage } from "@/features/platform/PlatformHomePage";
import { PlatformOrganizationsPage } from "@/features/platform/PlatformOrganizationsPage";
import { PlatformNoticesPage } from "@/features/platform/PlatformNoticesPage";
import { PlatformCatalogPage } from "@/features/platform/PlatformCatalogPage";
import { PlatformDocumentsPage } from "@/features/platform/PlatformDocumentsPage";
import { PlatformTermsPage } from "@/features/auth/PlatformTermsPage";
import { PLATFORM_TERMS_PATH } from "@/features/auth/RequirePlatformTerms";
import { PlatformCouponsPage } from "@/features/platform/PlatformCouponsPage";
import { PlatformPricesPage } from "@/features/platform/PlatformPricesPage";
import { PlatformOrganizationPage } from "@/features/platform/PlatformOrganizationPage";
import { PlatformSuggestionsPage } from "@/features/platform/PlatformSuggestionsPage";
import { PlatformTeamPage } from "@/features/platform/PlatformTeamPage";
import { useSession } from "@/features/auth/SessionProvider";
import { routeById, routes, type AppRoute } from "@/routes";

// RF-CAD-04 (D3): com o assistente em aberto o Coordenador vai a ele; falha na consulta mostra o Início.
function CoordinatorHome() {
  const onboarding = useApiQuery<OnboardingView>(ONBOARDING_PATH);
  const { state } = useSession();
  if (onboarding.status === "loading") return <LoadingState />;
  // Em modo suporte (RN-PNL-02) o assistente é do Coordenador: o suporte cai no Início.
  if (onboarding.data?.open && !(state.status === "ready" && state.session.support)) return <Navigate to={ASSISTANT_PATH} replace />;
  return <CoordinatorHomePage />;
}

// "/" serve os dois mundos: a moldura vem da rota-pai (RoleShell); aqui só muda o conteúdo pelo perfil.
function Home() {
  const { state } = useSession();
  const session = state.status === "ready" ? state.session : undefined;
  const role = session?.links.find((l) => l.id === session.activeLinkId)?.role;
  if (session?.platform && !session.links.length) return <Navigate to={routeById("platformHome").path} replace />;
  if (role === "COORDINATOR") return <CoordinatorHome />;
  if (role === "ADMINISTRATOR") return <AdministratorHomePage />;
  if (role === "TEACHER") return <TeacherHomePage />;
  return (
    <>
      <PortalHomePage />
      <ModalityConfirmations />
    </>
  );
}

const P = (id: string) => routeById(id).path;

// RF-PNL-01: o painel é só da equipe da plataforma; quem tem vínculo vê "página não encontrada" na moldura dele (R7). A equipe que abre endereço desconhecido volta ao painel.
function PlatformRoute({ children }: { children: ReactNode }) {
  const { state } = useSession();
  return state.status === "ready" && state.session.platform ? children : <NotFoundPage />;
}
function Unknown() {
  const { state } = useSession();
  return state.status === "ready" && state.session.platform && !state.session.links.length ? <Navigate to={P("platformHome")} replace /> : <NotFoundPage />;
}

// Telas da gestão por id do mapa de rotas (`routes.ts`): endereço, acesso, menu e trilha vêm de lá.
const screens: Record<string, ReactNode> = {
  students: <StudentsPage />,
  studentRecord: <StudentRecordPage />,
  studentEdit: <StudentEditPage />,
  enrollment: <EnrollmentWizardPage />,
  studentQuick: <QuickRegistrationPage />,
  requests: <PortalRequestsPage />,
  teachers: <TeachersPage />,
  teacherPanel: <TeacherPanel />,
  teacherNew: <TeacherNewPage />,
  teacherEdit: <TeacherEditPage />,
  agenda: <AgendaPage />,
  lesson: <LessonPanelPage />,
  teacherRecord: <TeacherRecordPage />,
  classes: <ClassesPage />,
  classPanel: <ClassPanel />,
  classNew: <ClassNewPage />,
  classEdit: <ClassEditPage />,
  agendaEvent: <EventPanelPage />,
  recess: <RecessPanelPage />,
  collections: <ChargesPage />,
  chargePanel: <ChargePanelPage />,
  upcomingCharges: <ChargePreviewPage />,
  chargeRenegotiate: <RenegotiatePage />,
  dailyReceipts: <DailyReceiptsPage />,
  overdue: <OverduePage />,
  paymentProofs: <PaymentProofsPage />,
  plans: <PlansPage />,
  planPanel: <PlanPanelPage />,
  benefits: <BenefitsPage />,
  payables: <PayablesPage />,
  payablePanel: <PayablePanel />,
  payablesSummary: <PayablesSummaryPage />,
  graduation: <GraduationsPage />,
  graduationBatch: <GraduationBatchPage />,
  announcements: <AnnouncementsPage />,
  newAnnouncement: <NewAnnouncementPage />,
  editAnnouncement: <EditAnnouncementPage />,
  teacherNotices: <TeacherNoticesPage />,
  news: <NewsPage />,
  settings: <SettingsIndexPage />,
  organizationSettings: <OrganizationSettingsPage />,
  subscription: <SubscriptionPage />,
  dataSecurity: <DataSecurityPage />,
  auditRecord: <AuditRecordPage />,
  units: <UnitsPage />,
  newUnit: <NewUnitPage />,
  unitSettings: <UnitSettingsPage />,
  unitLegacy: <LegacyUnitRedirect to="unitSettings" />,
  administrators: <AdministratorsPage />,
  administratorPanel: <AdministratorPanel />,
  administratorEdit: <AdministratorEditPage />,
  permissionsTable: <PermissionsTablePage />,
  permissionsTableLegacy: <LegacyUnitRedirect to="permissionsTable" />,
};

// O aviso (RNF-44) do termo do portal, que fica fora das molduras, precisa sobreviver à ida ao Início: o provedor mora acima das duas.
function ToastLayout() {
  return (
    <ToastProvider>
      <Outlet />
    </ToastProvider>
  );
}

// Endereço que mudou (R6): vai ao novo e mantém a consulta (?...) do antigo, que links de notificações e e-mails ainda trazem.
export function Moved({ to }: { to: string }) {
  const { search } = useLocation();
  const [pathname, own] = to.split("?");
  const query = new URLSearchParams(own);
  new URLSearchParams(search).forEach((v, k) => query.has(k) || query.set(k, v)); // o do destino vale sobre o do endereço antigo
  return <Navigate to={{ pathname, search: query.size ? `?${query}` : "" }} replace />;
}

// Uma <Route> por rota da gestão; a rota com `parent` entra dentro da mãe (que tem um <Outlet />). Cada uma passa pelo guarda do mapa (D1).
function managementRoutes(parent?: string): ReactNode[] {
  return routes
    .filter((r) => r.area === "management" && r.parent === parent && (r.redirect || screens[r.id]))
    .map((r: AppRoute) => {
      const children = managementRoutes(r.id);
      const element = r.redirect ? <Moved to={r.redirect} /> : <RequireArea route={r}>{screens[r.id]}</RequireArea>;
      return (
        <Route key={r.id} path={r.path} element={element}>
          {children}
        </Route>
      );
    });
}

// Rota do portal: o mesmo guarda do mapa (o perfil da gestão não entra nela).
const portal = (id: string, screen: ReactNode) => <RequireArea route={routeById(id)}>{screen}</RequireArea>;

// Vitrine de desenvolvimento: sob import.meta.env.DEV o Vite elimina a rota e o módulo do build.
const Vitrine = import.meta.env.DEV ? lazy(() => import("@/dev/Vitrine")) : null;

// Precisa estar dentro de um roteador e do SessionProvider (main.tsx).
export function App() {
  return (
    <SystemGate>
    <Routes>
      {Vitrine && (
        <Route path="/dev/vitrine" element={<Suspense fallback={null}><Vitrine /></Suspense>} />
      )}
      <Route path="/entrar" element={<LoginPage />} />
      <Route path="/entrar/codigo" element={<LoginCodePage />} />
      <Route path="/cadastro" element={<SignupPage />} />
      <Route path="/cadastro/confirmar-email/:code" element={<ConfirmEmailLinkPage />} />
      <Route path="/cadastro/email/:signupId" element={<ConfirmEmailStep />} />
      <Route path="/cadastro/aceite/:signupId" element={<AcceptPaymentPage />} />
      <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
      <Route path="/redefinir-senha/:code" element={<ResetPasswordPage />} />
      <Route path="/convite/:code" element={<InvitePage />} />
      <Route path="/recibo/:codigo" element={<PublicReceiptPage />} />
      <Route path="/pagar/:codigo" element={<PayByLinkPage />} />
      <Route path="/aula/:unidade" element={<TrialPage />} />
      {/* Issue 1005: página de teste do provedor; a API só responde no modo simulado. */}
      <Route path="/simulador/pagamento/:checkoutId" element={<SimulatedCheckoutPage />} />
      <Route element={<RequireSession />}>
        <Route element={<RequireTwoFactor />}>
          <Route element={<ToastLayout />}>
          <Route path={TWO_FACTOR_REQUIRED_PATH} element={<TwoFactorRequiredPage />} />
          <Route path="/portal/termo" element={<PortalTermPage />} />
          <Route path={ASSISTANT_PATH} element={<OnboardingPage />} />
          <Route path={PLATFORM_TERMS_PATH} element={<PlatformTermsPage />} />
          <Route element={<RoleShell />}>
            <Route path={P("confirmEmail")} element={<ConfirmEmailPage />} />
            <Route path={P("noAccess")} element={<AreaUnavailablePage />} />
            {managementRoutes()}
            <Route path={P("home")} element={<Home />} />
            <Route path={P("platformHome")} element={<PlatformRoute><PlatformHomePage /></PlatformRoute>} />
            <Route path={P("platformOrganizations")} element={<PlatformRoute><PlatformOrganizationsPage /></PlatformRoute>} />
            <Route path={P("platformOrganization")} element={<PlatformRoute><PlatformOrganizationPage /></PlatformRoute>} />
            <Route path={P("platformNotices")} element={<PlatformRoute><PlatformNoticesPage /></PlatformRoute>} />
            <Route path={P("platformCoupons")} element={<PlatformRoute><PlatformCouponsPage /></PlatformRoute>} />
            <Route path={P("platformPrices")} element={<PlatformRoute><PlatformPricesPage /></PlatformRoute>} />
            <Route path={P("platformCatalog")} element={<PlatformRoute><PlatformCatalogPage /></PlatformRoute>} />
            <Route path={P("platformDocuments")} element={<PlatformRoute><PlatformDocumentsPage /></PlatformRoute>} />
            <Route path={P("platformSuggestions")} element={<PlatformRoute><PlatformSuggestionsPage /></PlatformRoute>} />
            <Route path={P("platformTeam")} element={<PlatformRoute><PlatformTeamPage /></PlatformRoute>} />
            <Route path={P("account")} element={<AccountPage />} />
            <Route path={P("portalRequests")} element={portal("portalRequests", <PortalOwnRequestsPage />)} />
            <Route path={P("portalCard")} element={portal("portalCard", <PortalCardPage />)} />
            <Route path={P("portalAgenda")} element={portal("portalAgenda", <RequireFullPortal><PortalAgendaPage /></RequireFullPortal>)} />
            <Route path={P("portalAnnouncements")} element={portal("portalAnnouncements", <RequireFullPortal><PortalAnnouncementsPage /></RequireFullPortal>)} />
            <Route path={P("portalFinance")} element={portal("portalFinance", <PortalFinancePage />)} />
            <Route path={P("portalInfo")} element={<Moved to={routeById("portalInfo").redirect!} />} />
            <Route path="*" element={<Unknown />} />
          </Route>
          </Route>
        </Route>
      </Route>
    </Routes>
    </SystemGate>
  );
}
