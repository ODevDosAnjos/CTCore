import { startTransition, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useSession, type SessionView } from "@/features/auth/SessionProvider";
import { api, setSupportHandler } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { hrefOf } from "@/routes";

// RF-PNL-04 e RN-PNL-02/03: o modo suporte. A barreira é o servidor; aqui ficam a entrada, a faixa e a pergunta do motivo.
const PATH = "/platform/support";

/** Entra ou sai do modo suporte. A sessão nova e o endereço mudam na mesma transição, para a moldura antiga não redirecionar no meio. */
function useSupportSwitch() {
  const { setSession } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function change(init: { method: "POST" | "DELETE"; body?: unknown }, to: string) {
    setBusy(true);
    try {
      const session = await api<SessionView>(PATH, init);
      startTransition(() => {
        setSession(session);
        void navigate(to);
      });
    } catch (e) {
      setBusy(false);
      toast.error(<ActionError plain error={e} />);
    }
  }
  return { busy, change };
}

export function EnterSupportButton({ organizationId }: { organizationId: string }) {
  const { t } = useTranslation();
  const { busy, change } = useSupportSwitch();
  return (
    <Button variant="secondary" loading={busy} onClick={() => void change({ method: "POST", body: { organizationId } }, "/")}>
      {t("support.enter")}
    </Button>
  );
}

export function SupportBanner({ support }: { support: NonNullable<SessionView["support"]> }) {
  const { t } = useTranslation();
  const { busy, change } = useSupportSwitch();
  return (
    <div role="region" aria-label={t("support.banner.label")} className="px-4 pt-4">
      <Banner tone={support.canWrite ? "warn" : "info"}>
        <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="min-w-0 break-words">
            <strong>{t("support.banner.mode", { organization: support.organizationName })}.</strong>{" "}
            {support.canWrite && support.until ? t("support.banner.canWrite", { until: formatDateTime(support.until) }) : t("support.banner.readOnly")}
          </span>
          <Button
            variant="secondary"
            size="sm"
            loading={busy}
            onClick={() => void change({ method: "DELETE" }, hrefOf("platformOrganization", { id: support.organizationId }))}
          >
            {t("support.leave")}
          </Button>
        </span>
      </Banner>
    </div>
  );
}

/** A janela "Motivo da alteração", uma por pedido de escrita (D6); também avisa quando o servidor diz que a liberação não vale. */
export function SupportReason({ organizationId }: { organizationId: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { setSession } = useSession();
  const [asking, setAsking] = useState<((reason: string | null) => void)[]>([]);
  const [text, setText] = useState("");
  useEffect(() => {
    setSupportHandler({
      reason: () => new Promise((answer) => setAsking((queue) => [...queue, answer])),
      denied: () => {
        toast.warn(t("support.denied"));
        // A faixa e os botões acompanham o que o servidor sabe agora.
        void api<SessionView>("/auth/session").then(setSession, () => undefined);
      },
    });
    return () => setSupportHandler(undefined);
  }, [organizationId, toast, t, setSession]);
  const answer = asking[0];
  if (!answer) return null;
  return (
    <ConfirmDialog
      open
      onOpenChange={() => {
        answer(null); // sem efeito depois de confirmar
        setText("");
        setAsking((queue) => queue.slice(1));
      }}
      title={t("support.reason.title")}
      summary={t("support.reason.summary")}
      confirmLabel={t("support.reason.confirm")}
      confirmDisabled={text.trim().length < 3}
      onConfirm={() => answer(text.trim())}
    >
      <Field label={t("support.reason.label")} hint={t("support.reason.hint")}>
        {(c) => <Textarea {...c} aria-required maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
    </ConfirmDialog>
  );
}
