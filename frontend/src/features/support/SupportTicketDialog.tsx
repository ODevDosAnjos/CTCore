import { useState, type FormEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { CHAR_COUNTER_FIELD, CharCounter } from "@/components/CharCounter";
import { ActionError } from "@/components/errors/ActionError";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { platformContact } from "@/features/auth/SupportContact";
import { useOptionalSession } from "@/features/auth/SessionProvider";
import { api, ApiError } from "@/lib/api";

const MAX = 2000;
const TEAM = ["COORDINATOR", "ADMINISTRATOR", "TEACHER"];

/** RN-SUP-03: a equipe da organização abre chamado; Aluno, Responsável, plataforma (mesmo em modo suporte) e quem não entrou, não. */
export function useTicketSender() {
  const state = useOptionalSession()?.state;
  if (state?.status !== "ready" || state.session.support) return null;
  const link = state.session.links.find((l) => l.id === state.session.activeLinkId);
  return link && TEAM.includes(link.role) ? { organization: link.organizationName, name: state.session.account.name || state.session.account.email } : null;
}

// RF-AJU-05 (issue 134): o chamado leva sozinho a tela (só o caminho) e o código do erro; a pessoa escreve só o que quiser.
export function SupportTicketDialog({ traceId, onClose, returnFocusRef }: { traceId?: string; onClose: () => void; returnFocusRef?: RefObject<HTMLElement | null> }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const sender = useTicketSender();
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState<unknown>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const email = platformContact().email;
  const limit = failure instanceof ApiError && failure.code === "SUPPORT_TICKET_LIMIT_REACHED";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    setSending(true);
    try {
      const screen = /^\/[A-Za-z0-9/_-]{0,199}$/.test(pathname) ? pathname : "/";
      await api("/support-tickets", { method: "POST", body: { screen, errorCode: traceId, message: message.trim() || undefined } });
      setSent(true);
    } catch (err) {
      setFailure(err);
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t("supportTicket.title")} size="sm" fullOnMobile returnFocusRef={returnFocusRef}>
      {sent ? (
        <div className="flex flex-col gap-3 text-sm">
          <p role="status" className="font-semibold">
            {t("supportTicket.sent")}
          </p>
          <p className="text-muted-foreground">{t("supportTicket.sentText")}</p>
          <Button type="button" className="self-end" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
      ) : (
        <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 text-sm">
          <Field label={t("supportTicket.message")} hint={t("supportTicket.messageHint")}>
            {(c) => <CharCounter {...c} rows={5} value={message} max={MAX} onChange={setMessage} className={CHAR_COUNTER_FIELD} />}
          </Field>
          <p>{t("supportTicket.deadline")}</p>
          <p className="text-muted-foreground">
            {t(traceId ? "supportTicket.sendsWithCode" : "supportTicket.sends", { organization: sender?.organization, name: sender?.name, code: traceId?.slice(0, 8) })}
          </p>
          {failure != null && (
            <div role="alert" className="text-danger-foreground">
              {limit ? (
                <p>
                  {t("apiErrors.SUPPORT_TICKET_LIMIT_REACHED.message")}{" "}
                  <a className="underline" href={`mailto:${email}`}>
                    {email}
                  </a>
                </p>
              ) : (
                <ActionError plain error={failure} />
              )}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={sending}>
              {t("supportTicket.submit")}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
