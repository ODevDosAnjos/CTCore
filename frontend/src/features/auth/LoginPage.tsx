import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { AuthShell } from "@/components/layout/AuthShell";
import { Lock } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ApiError, api } from "@/lib/api";
import { formatTime } from "@/lib/format";
import { LoginCodeSteps } from "./LoginCode";
import { retryAtOf, useLockedUntil } from "./loginRefusal";
import { safeNext } from "./safeNext";
import { useSession, type SessionView } from "./SessionProvider";
import { Turnstile } from "./Turnstile";
import { PasswordInput } from "./PasswordFields";
import { TwoFactorStep, type LoginState, type SecondStepState, type TwoFactorRequired } from "./TwoFactorStep";
import { ActionError } from "@/components/errors/ActionError";

/** Login por cima da tela (issue 1192): a conta é a de antes, e quem chama decide o que fazer com a sessão. */
interface Resume {
  email: string;
  onSession: (session: SessionView) => Promise<void>;
  onOther: () => void;
}

export function LoginPage() {
  return <LoginSteps />;
}

/** Senha (ou o código por e-mail) e, se a conta pede, o autenticador. Com `resume`, a tela de quem entra continua montada atrás. */
export function LoginSteps({ resume }: { resume?: Resume }) {
  const { t } = useTranslation();
  const { state, refresh, setSession } = useSession();
  const navigate = useNavigate();
  const { state: routed, search } = useLocation();
  const arrived = resume ? null : (routed as LoginState | null);
  const [params] = useSearchParams();
  const [email, setEmail] = useState(resume?.email ?? arrived?.email ?? "");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [show, setShow] = useState(false);
  const [ticket, setTicket] = useState<(TwoFactorRequired & { after?: SecondStepState["after"] }) | null>(arrived?.secondStep ? { ...arrived.secondStep, after: arrived.after } : null);
  const [lockedUntil, setLockedUntil] = useLockedUntil();
  const passwordRef = useRef<HTMLInputElement>(null);
  // Só no login por cima: na tela, o código tem o endereço próprio.
  const [byCode, setByCode] = useState(false);
  const leftCode = useRef(false);

  // De volta do código por cima da tela, o foco vai para a senha, como na abertura.
  useEffect(() => {
    if (byCode) leftCode.current = true;
    else if (leftCode.current) passwordRef.current?.focus();
  }, [byCode]);

  // Antes do desvio: quem criou a senha nova num navegador ainda "logado" precisa do código (o servidor já encerrou aquela sessão).
  if (ticket) {
    return (
      <TwoFactorStep
        ticket={ticket.ticket}
        backupCodesRemaining={ticket.backupCodesRemaining}
        canTrustComputer={ticket.canTrustComputer}
        after={ticket.after}
        onDone={(session) => {
          if (resume) {
            // o bilhete já foi gasto: se a volta à tela falhar, recomeça pela senha
            resume.onSession(session).catch((err: unknown) => {
              setTicket(null);
              setFailed(err);
            });
            return;
          }
          setTicket(null);
          setSession(session);
        }}
        onExpired={() => {
          setTicket(null);
          setNotice(t("twoFactor.login.expired"));
          if (ticket.after && !resume) navigate({ pathname: "/entrar", search }, { replace: true }); // tira o bilhete do histórico
          if (state.status === "ready" && !resume) void refresh();
        }}
      />
    );
  }
  if (state.status === "ready" && !resume) return <Navigate to={safeNext(params.get("next"))} replace />;
  if (resume && byCode) {
    return (
      <LoginCodeSteps
        email={resume.email}
        over={{ onOther: resume.onOther }}
        onSession={resume.onSession}
        onTwoFactor={(required) => {
          setByCode(false);
          setNotice(null);
          setTicket({ ...required, after: "code" });
        }}
        onPassword={() => setByCode(false)}
      />
    );
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (sending) return;
    const next = {
      email: email.trim() ? undefined : t("auth.errors.emailRequired"),
      password: password ? undefined : t("auth.errors.passwordRequired"),
    };
    setErrors(next);
    setNotice(null);
    setLockedUntil(null);
    if (next.email || next.password) return;
    setFailed(null);
    setSending(true);
    try {
      const body = { email: email.trim(), password, ...(token ? { challengeToken: token } : {}) };
      const res = await api<SessionView | TwoFactorRequired>("/auth/login", { method: "POST", body });
      if ("twoFactorRequired" in res) {
        setTicket(res);
        setPassword("");
      } else if (resume) await resume.onSession(res);
      else setSession(res);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const code = err instanceof ApiError ? err.code : "";
      if (code === "INVALID_CREDENTIALS") {
        setNotice(t("auth.errors.invalid"));
        setPassword("");
        passwordRef.current?.focus();
      } else if (status === 429) {
        const retryAt = retryAtOf(err);
        if (retryAt > Date.now()) setLockedUntil(retryAt);
        else setNotice(t("auth.errors.tooMany"));
      } else if (code === "CHALLENGE_FAILED") {
        setNotice(t("auth.errors.challenge"));
        setResetKey((k) => k + 1);
      } else {
        setFailed(err);
      }
    } finally {
      setSending(false);
    }
  }

  const aside = resume ? { target: "_blank", rel: "noopener" } : {}; // sair daqui perderia a tela que está atrás

  return (
    <AuthShell title={t(resume ? "auth.expired.title" : "auth.title")} subtitle={t(resume ? "auth.expired.subtitle" : "auth.subtitle")}>
        <form noValidate onSubmit={submit} className="space-y-4" aria-busy={sending}>
          {failed != null && <ActionError error={failed} action={{ label: t("states.retry"), onClick: () => void submit() }} />}
          {lockedUntil !== null && (
            <Banner tone="warn" icon={Lock}>
              {t("auth.errors.locked", { time: formatTime(lockedUntil) })}
            </Banner>
          )}
          {state.status === "anon" && state.replaced && <Banner tone="danger">{t("auth.sessionReplaced")}</Banner>}
          {state.status === "anon" && state.transferred && <Banner tone="info">{t("auth.coordinationTransferred")}</Banner>}
          {notice && <Banner tone="danger">{notice}</Banner>}
          <Field label={t("auth.email")} error={errors.email}>
            {(c) => <Input {...c} type="email" autoComplete="username" readOnly={!!resume} value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <Field label={t("auth.password")} error={errors.password}>
            {(c) => (
              <PasswordInput
                {...c}
                show={show}
                onToggle={() => setShow((s) => !s)}
                labels={{ show: t("auth.show"), hide: t("auth.hide") }}
                ref={passwordRef}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
          <p className="text-right text-sm font-medium">
            <Link className="underline" to="/esqueci-senha" {...aside}>
              {t("auth.forgot")}
            </Link>
          </p>
          <Turnstile onToken={setToken} resetKey={resetKey} />
          <Button type="submit" size="lg" className="w-full" loading={sending} disabled={lockedUntil !== null}>
            {sending ? t("auth.sending") : t("auth.submit")}
          </Button>
          {resume && (
            <Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => setByCode(true)}>
              {t("auth.code.entry")}
            </Button>
          )}
          {lockedUntil !== null && (
            <Button asChild variant="secondary" size="lg" className="w-full">
              <Link to="/esqueci-senha" {...aside}>{t("auth.createPassword")}</Link>
            </Button>
          )}
          {lockedUntil !== null && <p className="text-sm text-muted-foreground">{t("auth.lockedNote")}</p>}
          {!resume && (
            <p className="text-center text-sm font-medium">
              <Link className="underline" to={{ pathname: "/entrar/codigo", search }} state={{ email } satisfies LoginState}>
                {t("auth.code.entry")}
              </Link>
            </p>
          )}
          {resume && (
            <div className="space-y-1">
              <Button type="button" variant="ghost" size="lg" className="w-full" onClick={resume.onOther}>
                {t("auth.expired.other")}
              </Button>
              <p className="text-center text-sm text-muted-foreground">{t("auth.expired.otherNote")}</p>
            </div>
          )}
        </form>
    </AuthShell>
  );
}
