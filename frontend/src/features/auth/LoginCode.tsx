import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { Lock } from "lucide-react";
import { ActionError } from "@/components/errors/ActionError";
import { AuthShell } from "@/components/layout/AuthShell";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ApiError, api } from "@/lib/api";
import { formatTime } from "@/lib/format";
import { CodeField } from "./CodeField";
import { retryAtOf, useLockedUntil } from "./loginRefusal";
import { safeNext } from "./safeNext";
import { useSession, type SessionView } from "./SessionProvider";
import { Turnstile } from "./Turnstile";
import type { LoginState, TwoFactorRequired } from "./TwoFactorStep";

/** O que falhou e pode ser tentado de novo. A sessão já aberta não repete o código, que só vale uma vez. */
type Failure = { error: unknown; action: "request" | "code" | { session: SessionView } };

/** RN-ACE-30: entrar com um código de 6 números por e-mail, na tela própria e no login por cima da tela. */
export function LoginCodeSteps({
  email: initialEmail,
  over,
  onSession,
  onTwoFactor,
  onPassword,
}: {
  email: string;
  /** Login por cima da tela (issue 1192): o e-mail é o da conta e há a saída para outra conta. */
  over?: { onOther: () => void };
  onSession: (session: SessionView) => void | Promise<void>;
  onTwoFactor: (required: TwoFactorRequired, email: string) => void;
  onPassword: (email: string) => void;
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(initialEmail);
  /** Quantos códigos esta tela já pediu; zero é o passo do e-mail. */
  const [requests, setRequests] = useState(0);
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<{ email?: string; code?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState<Failure | null>(null);
  const [sending, setSending] = useState<"request" | "code" | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [lockedUntil, setLockedUntil] = useLockedUntil();
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const overScreen = !!over;

  // Por cima da tela, a troca da senha pelo código tira o campo em foco: o foco vai para o primeiro campo.
  useEffect(() => {
    if (overScreen) emailRef.current?.focus();
  }, [overScreen]);
  useEffect(() => {
    if (requests > 0) codeRef.current?.focus();
  }, [requests]);

  function refused(error: unknown, action: Failure["action"]) {
    if (error instanceof ApiError && error.status === 429) {
      const retryAt = retryAtOf(error);
      if (retryAt > Date.now()) setLockedUntil(retryAt);
      else setNotice(t("auth.errors.tooMany"));
    } else if (error instanceof ApiError && error.code === "CHALLENGE_FAILED") setNotice(t("auth.errors.challenge"));
    else setFailed({ error, action });
  }

  function clear() {
    setErrors({});
    setNotice(null);
    setFailed(null);
    setLockedUntil(null);
  }

  async function request() {
    if (sending) return;
    clear();
    if (!email.trim()) {
      setErrors({ email: t("auth.errors.emailRequired") });
      emailRef.current?.focus();
      return;
    }
    setSending("request");
    try {
      const body = { email: email.trim(), ...(token ? { challengeToken: token } : {}) };
      await api<{ message: string }>("/auth/login/code/request", { method: "POST", body });
      setCode("");
      setRequests((n) => n + 1);
    } catch (err) {
      refused(err, "request");
    } finally {
      setSending(null);
      setResetKey((k) => k + 1); // o desafio vale uma vez
    }
  }

  async function finish(session: SessionView) {
    setFailed(null);
    try {
      await onSession(session);
    } catch (err) {
      setFailed({ error: err, action: { session } });
    }
  }

  async function enter(value = code) {
    if (sending || lockedUntil !== null) return;
    clear();
    if (value.length < 6) {
      setErrors({ code: t("auth.code.required") });
      codeRef.current?.focus();
      return;
    }
    setSending("code");
    try {
      const res = await api<SessionView | TwoFactorRequired>("/auth/login/code", { method: "POST", body: { email: email.trim(), code: value } });
      if ("twoFactorRequired" in res) onTwoFactor(res, email.trim());
      else await finish(res);
    } catch (err) {
      if (err instanceof ApiError && err.code === "INVALID_LOGIN_CODE") {
        setCode("");
        setErrors({ code: t("auth.code.invalid") });
        codeRef.current?.focus();
      } else refused(err, "code");
    } finally {
      setSending(null);
    }
  }

  function retry({ action }: Failure) {
    if (action === "request") void request();
    else if (action === "code") void enter();
    else void finish(action.session);
  }

  /** Outro e-mail pede outro código: volta ao primeiro passo. */
  function changeEmail(value: string) {
    setEmail(value);
    if (requests === 0) return;
    clear();
    setRequests(0);
    setCode("");
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (requests > 0) void enter();
    else void request();
  }

  const asked = requests > 0;
  const busy = sending === (asked ? "code" : "request");
  const aside = over ? { target: "_blank", rel: "noopener" } : {}; // sair daqui perderia a tela que está atrás

  return (
    <AuthShell title={t(over ? "auth.expired.title" : "auth.code.title")} subtitle={t(over ? "auth.expired.subtitle" : "auth.code.subtitle")}>
      <form noValidate onSubmit={submit} className="space-y-4" aria-busy={sending !== null}>
        {failed && <ActionError error={failed.error} action={{ label: t("states.retry"), onClick: () => retry(failed) }} />}
        {lockedUntil !== null && (
          <Banner tone="warn" icon={Lock}>
            {t("auth.errors.locked", { time: formatTime(lockedUntil) })}
          </Banner>
        )}
        {notice && <Banner tone="danger">{notice}</Banner>}
        <Field label={t("auth.email")} error={errors.email}>
          {(c) => <Input {...c} ref={emailRef} type="email" autoComplete="username" readOnly={overScreen} value={email} onChange={(e) => changeEmail(e.target.value)} />}
        </Field>
        {asked && (
          <>
            <Banner tone="info">{t("auth.code.sent")}</Banner>
            <CodeField inputRef={codeRef} label={t("auth.code.label")} value={code} onChange={setCode} onComplete={(v) => void enter(v)} error={errors.code} />
          </>
        )}
        <Turnstile onToken={setToken} resetKey={resetKey} />
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={lockedUntil !== null}>
          {asked ? t(busy ? "auth.sending" : "auth.submit") : t(busy ? "auth.code.sending" : "auth.code.send")}
        </Button>
        {asked && (
          <Button type="button" variant="secondary" size="lg" className="w-full" loading={sending === "request"} disabled={lockedUntil !== null} onClick={() => void request()}>
            {t("auth.code.resend")}
          </Button>
        )}
        {/* R15: a saída da trava que o aviso cita; a senha nova a encerra (RN-ACE-10). */}
        {lockedUntil !== null && (
          <Button asChild variant="secondary" size="lg" className="w-full">
            <Link to="/esqueci-senha" {...aside}>
              {t("auth.createPassword")}
            </Link>
          </Button>
        )}
        <Button type="button" variant="ghost" size="lg" className="w-full" onClick={() => onPassword(email)}>
          {t("auth.code.password")}
        </Button>
        {over && (
          <div className="space-y-1">
            <Button type="button" variant="ghost" size="lg" className="w-full" onClick={over.onOther}>
              {t("auth.expired.other")}
            </Button>
            <p className="text-center text-sm text-muted-foreground">{t("auth.expired.otherNote")}</p>
          </div>
        )}
      </form>
    </AuthShell>
  );
}

/** `/entrar/codigo`. O `next` do endereço segue na ida e na volta. */
export function LoginCodePage() {
  const { state, setSession } = useSession();
  const navigate = useNavigate();
  const { search, state: routed } = useLocation();
  const [params] = useSearchParams();
  if (state.status === "ready") return <Navigate to={safeNext(params.get("next"))} replace />;
  const to = { pathname: "/entrar", search };
  return (
    <LoginCodeSteps
      email={(routed as LoginState | null)?.email ?? ""}
      onSession={setSession}
      // o mesmo caminho da senha nova: o passo do autenticador mora em /entrar
      onTwoFactor={(secondStep, email) => navigate(to, { replace: true, state: { secondStep, after: "code", email } satisfies LoginState })}
      onPassword={(email) => navigate(to, { state: { email } satisfies LoginState })}
    />
  );
}
