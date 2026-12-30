import { useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useTabParam } from "@/components/ui/useTabParam";
import { LogoutButton } from "@/features/auth/LogoutButton";
import { useSession } from "@/features/auth/SessionProvider";
import { PortalHeading } from "@/features/portal/PortalHeading";
import { cn } from "@/lib/utils";
import { isManagement } from "@/routes";
import { AccessCard, type AccessDialog } from "./AccessCard";
import { AccountMenuList } from "./AccountMenuList";
import { MyDataTab } from "./MyDataTab";
import { MyLinks } from "./MyLinks";
import { NotificationsTab, PortalNotifications } from "./NotificationsTab";
import { PrivacyTab } from "./PrivacyTab";
import { ProfileTab } from "./ProfileTab";
import { RecentActivity } from "./RecentActivity";
import { SessionsSection } from "./SessionsSection";
import { TrustedComputersSection } from "./TrustedComputersSection";
import { TwoFactorSection } from "./TwoFactorSection";
import { useAccountActivity, useAccountSessions } from "./useAccount";

const TABS = ["perfil", "seguranca", "notificacoes", "privacidade"] as const;
const MY_DATA = ["perfil", "meus-dados", "seguranca", "notificacoes", "privacidade"] as const; // Aluno e Responsável (RF-POR-07)
const PLATFORM = ["seguranca"] as const; // equipe da plataforma sem vínculo: as outras abas são de quem é de uma academia
const NARROW = "(max-width: 767px)"; // mesmo ponto de quebra da moldura da gestão (D7)

function useBelowMd() {
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(NARROW).matches ?? false);
  useEffect(() => {
    const m = window.matchMedia?.(NARROW);
    if (!m) return;
    const on = () => setNarrow(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

// RF-ACE-04, decisão 24: "Minha conta" para qualquer perfil logado, nas mesmas abas (`?aba=`; no portal a Privacidade só tem o pedido de exclusão, RF-LGP-02); as rotas agem só sobre a conta da sessão (R13).
export function AccountPage() {
  const { t } = useTranslation();
  const { state } = useSession();
  const session = state.status === "ready" ? state.session : undefined;
  const portal = !isManagement(session?.links.find((l) => l.id === session.activeLinkId)?.role ?? "");
  const sessions = useAccountSessions();
  const activity = useAccountActivity();
  const [dialog, setDialog] = useState<AccessDialog>(null);
  const narrow = useBelowMd();
  const [params] = useSearchParams();
  const role = session?.links.find((l) => l.id === session.activeLinkId)?.role;
  // Em modo suporte a conta é a da equipe, não a da academia: só a Segurança (RN-PNL-03).
  const support = !!session?.support;
  const platform = support || (!!session?.platform && !role);
  const ids: readonly (typeof MY_DATA)[number][] = useMemo(() => (platform ? PLATFORM : role === "STUDENT" || role === "GUARDIAN" ? MY_DATA : TABS), [platform, role]);
  const [tab, setTab] = useTabParam(ids);
  const chosen = (ids as readonly string[]).includes(params.get("aba") ?? "");

  const access = <AccessCard onPasswordChanged={sessions.reload} portal={portal} dialog={dialog} onDialogChange={setDialog} />;
  const twoFactor = <TwoFactorSection portal={portal} />;
  const sessionList = <SessionsSection {...sessions} portal={portal} />;
  // RN-ACE-31: só há computador confiável com as duas etapas; a equipe da plataforma (e o modo suporte, que é dela) nunca tem.
  const trustedList = session?.twoFactor.enabled && !session.platform ? <TrustedComputersSection portal={portal} /> : null;
  const recent = <RecentActivity {...activity} portal={portal} onNotMe={() => setDialog("password")} />;
  const content = {
    perfil: portal ? (
      <MyLinks portal />
    ) : (
      <div className="space-y-4">
        <ProfileTab />
        <MyLinks portal={false} />
      </div>
    ),
    // D5: no portal, o arranjo do canvas PortalConta; na gestão, o do MinhaConta (duas colunas só em tela larga).
    seguranca: portal ? (
      <div className="flex flex-col gap-4">
        <div className="grid items-start gap-4 md:grid-cols-2">
          {access}
          {twoFactor}
        </div>
        {sessionList}
        {trustedList}
        {recent}
      </div>
    ) : (
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {access}
          {twoFactor}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {sessionList}
          {trustedList}
        </div>
        {/* A tabela da atividade tem cinco colunas: na largura toda, abaixo das duas colunas. */}
        <div className="min-w-0 xl:col-span-2">{recent}</div>
      </div>
    ),
    "meus-dados": <MyDataTab />,
    notificacoes: portal ? <PortalNotifications /> : <NotificationsTab />,
    privacidade: <PrivacyTab portal={portal} />,
  };
  const tabs = (
    <Tabs
      label={t("account.tabs.label")}
      value={tab}
      onValueChange={setTab}
      className={cn(!portal && "max-md:[&>[role=tablist]]:hidden")}
      tabs={ids.map((id) => ({ id, label: t(`account.tabs.${id}`), content: content[id] }))}
    />
  );

  if (portal)
    return (
      <div className="flex flex-col gap-4">
        <Link to="/" className="inline-flex min-h-11 items-center gap-1 self-start text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden">
          <ArrowLeft aria-hidden className="size-4" />
          {t("account.portal.back")}
        </Link>
        <PortalHeading title={t("account.title")} />
        {tabs}
        {/* No celular a barra do portal não tem o botão de sair: ele fica no fim de Minha conta. */}
        <div className="mt-2 md:hidden">
          <LogoutButton />
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      {narrow && chosen && !support && (
        <Link to="/conta" className="inline-flex min-h-11 items-center gap-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ArrowLeft aria-hidden className="size-4" />
          {t("account.back")}
        </Link>
      )}
      <PageHeader title={t("account.title")} />
      {/* Abaixo de 768 px sem `aba` válida a tela é a lista de atalhos (canvas GMConta). */}
      {narrow && !chosen && !support ? <AccountMenuList sessionCount={sessions.status === "ready" ? sessions.items.length : null} /> : tabs}
    </div>
  );
}
