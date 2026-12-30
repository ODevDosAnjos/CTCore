import { useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { AuthShell } from "@/components/layout/AuthShell";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiError, api } from "@/lib/api";
import { CodeField } from "./CodeField";
import type { SessionView } from "./SessionProvider";
import { platformContact } from "./SupportContact";
import { ActionError } from "@/components/errors/ActionError";

/** 200 do login, da nova senha e do aceite de convite em conta com as duas etapas ligadas (RN-ACE-17). */
export interface TwoFactorRequired {
  twoFactorRequired: true;
  ticket: string;
  /** Códigos de reserva que restam (D3); sem o número, a caixa informativa fala só de gerar códigos novos. */
  backupCodesRemaining?: number;
  /** RN-ACE-31: a conta pode marcar o computador como confiável (a equipe da plataforma não pode). */
  canTrustComputer?: boolean;
}

/** Estado do roteador com que a nova senha, o convite e o código por e-mail chegam a /entrar: recarregar a página mantém o passo do autenticador. */
export interface SecondStepState {
  secondStep: TwoFactorRequired;
  after: "reset" | "invite" | "code";
}

/** O que /entrar e /entrar/codigo trocam pelo roteador: o passo do autenticador e o e-mail já digitado. */
export type LoginState = Partial<SecondStepState> & { email?: string };

// RF-ACE-01 (canvas LoginDuasEtapas e LoginCodigoReserva): segundo passo do login com o bilhete devolvido pela senha certa.
export function TwoFactorStep({
  ticket,
  backupCodesRemaining,
  canTrustComputer = false,
  after,
  onDone,
  onExpired,
}: {
  ticket: string;
  backupCodesRemaining?: number;
  canTrustComputer?: boolean;
  /** De onde a pessoa veio, quando não foi do login: a frase diz o que já valeu e o foco vai ao título da tela nova. */
  after?: SecondStepState["after"];
  onDone: (session: SessionView) => void;
  onExpired: () => void;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  // Começa desmarcada a cada login; trocar entre o código do app e o de reserva mantém a escolha.
  const [trust, setTrust] = useState(false);
  const trustHelp = useId();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const ref = useRef<HTMLInputElement>(null);
  const support = platformContact().email;

  async function submit(value = code, e?: FormEvent) {
    e?.preventDefault();
    if (sending) return;
    if (!value) {
      setError(t("twoFactor.login.required"));
      return;
    }
    setError(null);
    setFailed(null);
    setSending(true);
    try {
      const body = { ticket, code: value, ...(canTrustComputer && trust ? { trustComputer: true } : {}) };
      onDone(await api<SessionView>("/auth/login/two-factor", { method: "POST", body }));
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const apiCode = err instanceof ApiError ? err.code : "";
      if (apiCode === "TWO_FACTOR_TICKET_INVALID") onExpired();
      else if (apiCode === "INVALID_TWO_FACTOR_CODE") {
        setError(t("twoFactor.login.invalid"));
        ref.current?.focus();
      } else if (status === 429) setError(t("twoFactor.errors.tooMany"));
      else setFailed(err);
    } finally {
      setSending(false);
    }
  }

  function swap() {
    setBackup((b) => !b);
    setCode("");
    setError(null);
  }

  return (
    <AuthShell
      title={t(backup ? "twoFactor.login.backupTitle" : "twoFactor.login.title")}
      subtitle={t(backup ? "twoFactor.login.introBackup" : after ? `twoFactor.login.introAfter.${after}` : "twoFactor.login.intro")}
      focusTitle={after !== undefined}
    >
        <form noValidate onSubmit={(e) => void submit(code, e)} className="space-y-4" aria-busy={sending}>
          {failed != null && <ActionError error={failed} action={{ label: t("states.retry"), onClick: () => void submit() }} />}
          {/* Acima do campo: o sexto dígito envia sozinho, e a escolha tem de vir antes. */}
          {canTrustComputer && (
            <div>
              <Checkbox label={t("twoFactor.login.trust")} checked={trust} onChange={(e) => setTrust(e.target.checked)} aria-describedby={trustHelp} />
              <p id={trustHelp} className="text-sm text-muted-foreground">
                {t("twoFactor.login.trustHelp")}
              </p>
            </div>
          )}
          <CodeField
            key={backup ? "backup" : "totp"}
            inputRef={ref}
            label={t(backup ? "twoFactor.login.backupLabel" : "twoFactor.login.codeLabel")}
            hideLabel={!backup}
            hint={backup ? t("twoFactor.login.backupHint") : undefined}
            kind={backup ? "any" : "totp"}
            value={code}
            onChange={setCode}
            onComplete={(v) => void submit(v)}
            error={error}
          />
          <Button type="submit" size="lg" className="w-full" loading={sending}>
            {sending ? t("twoFactor.login.sending") : t("twoFactor.login.submit")}
          </Button>
          <button type="button" className="text-sm font-medium underline" onClick={swap}>
            {t(backup ? "twoFactor.login.useApp" : "twoFactor.login.useBackup")}
          </button>
          {backup ? (
            <Banner tone="info">
              {backupCodesRemaining === undefined
                ? t("twoFactor.login.backupInfoNoCount")
                : t("twoFactor.login.backupInfo", { n: backupCodesRemaining })}
            </Banner>
          ) : (
            <p className="text-sm text-muted-foreground">{t("twoFactor.login.note")}</p>
          )}
          {/* RN-ACE-18: quem não tem o celular nem os códigos só volta pelo suporte. */}
          <p className="text-sm text-muted-foreground">
            {t("twoFactor.login.lost")}{" "}
            <a className="break-words underline" href={`mailto:${support}`}>
              {support}
            </a>
            {t("twoFactor.login.lostAfter")}
          </p>
        </form>
    </AuthShell>
  );
}
