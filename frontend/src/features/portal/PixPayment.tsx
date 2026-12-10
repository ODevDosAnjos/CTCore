import { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import QRCode from "qrcode";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { formatCurrency } from "@/lib/format";
import { usePaymentStatus, type PaymentStarted } from "./usePortalPayment";

type Props = {
  started: PaymentStarted;
  /** "Gerar novo" em andamento: o botão fica ocupado até a resposta. */
  renewing: boolean;
  /** Erro ao gerar novo (texto já traduzido). */
  failure?: string;
  onRenew: () => void;
  onOtherWay: () => void;
  onClose: () => void;
  /** Pagamento aprovado: o Financeiro recarrega. Chamado uma vez. */
  onConfirmed?: () => void;
  /** Relógio do contador; o teste o fixa. */
  now?: () => number;
};

const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

// RF-PAG-03, RN-PAG-06 (issue 99): passo "Pagar com Pix" da janela "Pagar". QR Code desenhado do código copia e cola, contador da validade de 30 min,
// "Gerar novo" a qualquer momento (D3) e confirmação sozinha pela consulta a cada 5 s (D5). A situação vem só do servidor (RN-PAG-10).
export function PixPayment({ started, renewing, failure, onRenew, onOtherWay, onClose, onConfirmed, now = Date.now }: Props) {
  const { t } = useTranslation();
  const [clock, setClock] = useState(now);
  const [qr, setQr] = useState<string>();
  const [copy, setCopy] = useState<"copied" | "failed">();
  const remaining = Math.max(0, Date.parse(started.expiresAt ?? "") - clock || 0);
  const seen = usePaymentStatus(started.id, remaining > 0);
  const status = seen?.status ?? started.status;
  const phase = status === "APPROVED" ? "confirmed" : status === "REFUSED" ? "refused" : status !== "CREATED" || remaining === 0 ? "expired" : "waiting";
  const waiting = phase === "waiting";
  const value = formatCurrency(started.amountCents);
  const told = useRef(false);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setClock(now()), 1000);
    return () => clearInterval(timer);
  }, [waiting, now]);

  useEffect(() => {
    let alive = true;
    if (started.pixCode) void QRCode.toDataURL(started.pixCode, { margin: 1, width: 192 }).then((url) => alive && setQr(url));
    return () => {
      alive = false;
    };
  }, [started.pixCode]);

  useEffect(() => {
    if (phase !== "confirmed" || told.current) return;
    told.current = true;
    onConfirmed?.();
  }, [phase, onConfirmed]);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(started.pixCode ?? "");
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  const footer =
    phase === "confirmed" ? (
      <Button type="button" className="min-h-11" onClick={onClose}>
        {t("portalPix.close")}
      </Button>
    ) : (
      <>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onOtherWay} disabled={renewing}>
          {t("portalPix.otherWay")}
        </Button>
        <Button type="button" variant={waiting ? "outline" : "primary"} className="min-h-11" loading={renewing} onClick={onRenew}>
          {t("portalPix.renew")}
        </Button>
      </>
    );

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("portalPix.title")} size="md" fullOnMobile footer={footer}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-sm text-muted-foreground">{t("portalPix.total")}</span>
          <span className="font-heading text-4xl font-semibold">{value}</span>
        </div>
        {failure && (
          <p role="alert" className="text-sm text-danger-foreground">
            {failure}
          </p>
        )}
        {phase === "confirmed" && (
          <div role="status" className="flex flex-col gap-2">
            <p className="font-heading text-2xl font-semibold">{t("portalPix.confirmedTitle")}</p>
            <p>{t("portalPix.confirmedText", { value })}</p>
          </div>
        )}
        {phase === "expired" && (
          <p role="status" className="font-medium">
            {t("portalPix.expired")}
          </p>
        )}
        {phase === "refused" && (
          <p role="status" className="font-medium">
            {t("portalPix.refused")}
          </p>
        )}
        {waiting && (
          <>
            <div className="flex justify-center">{qr && <img src={qr} alt={t("portalPix.qrAlt", { value })} width={192} height={192} />}</div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`pix-code-${started.id}`} className="text-sm text-muted-foreground">
                {t("portalPix.code")}
              </label>
              <div className="flex gap-2">
                <Input id={`pix-code-${started.id}`} readOnly value={started.pixCode ?? ""} onFocus={(e) => e.currentTarget.select()} />
                <Button type="button" variant="outline" className="min-h-11 shrink-0" onClick={() => void copyCode()}>
                  <Copy aria-hidden="true" />
                  {t("portalPix.copy")}
                </Button>
              </div>
              <span role="status" className="text-sm">
                {copy && t(copy === "copied" ? "portalPix.copied" : "portalPix.copyFailed")}
              </span>
            </div>
            <p role="timer" aria-live="off" className="font-medium">
              {t("portalPix.validFor", { time: mmss(remaining) })}
            </p>
            <p className="text-sm text-muted-foreground">{t("portalPix.autoConfirm")}</p>
          </>
        )}
        <p className="text-sm text-muted-foreground">{t("portalPayment.processor")}</p>
      </div>
    </Modal>
  );
}
