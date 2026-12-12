import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SummaryBox } from "@/components/ui/summary-box";
import { ReasonSelect } from "@/components/ReasonSelect";
import { EMPTY_REASON, OTHER, reasonValid, type ReasonContext, type ReasonValue } from "@/features/reasons/reasons";
import { Modal } from "./Modal";

// Confirmação (RNF-26): resumo, motivo (nenhum, opcional ou obrigatório) e texto digitado opcional (D4).
// O motivo e o texto não ficam guardados; vão só para onConfirm. Se onConfirm falhar, a janela segue aberta.
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  summary,
  summaryItems,
  summaryLabel,
  reason = "none",
  reasonLabel,
  reasonContext,
  typedText,
  confirmLabel,
  confirmAriaLabel,
  onConfirm,
  tone,
  size,
  scrim,
  subtitle,
  cancelLabel,
  confirmDisabled,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  summary: string;
  summaryItems?: string[];
  summaryLabel?: string;
  reason?: "none" | "optional" | "required";
  /** Rótulo do campo de motivo, quando o canvas pede outro texto (ex.: "Motivo *"). */
  reasonLabel?: string;
  /** RNF-47: o motivo vem da lista deste contexto (com "Outro"); `onConfirm` recebe o código e, no "Outro", o texto. */
  reasonContext?: ReasonContext;
  typedText?: string;
  confirmLabel?: string;
  /** Rótulo completo para leitor de tela quando o botão é curto (C2). */
  confirmAriaLabel?: string;
  onConfirm: (reason: string, reasonText?: string) => void | Promise<void>;
  /** "danger": ação principal em vermelho e "Cancelar" fantasma (canvas). Sem ele, o visual de sempre. */
  tone?: "danger";
  /** Repassado à Modal (janela do canvas: título em caixa alta e rodapé fixo). */
  size?: "sm" | "md" | "lg";
  scrim?: "canvas";
  subtitle?: string;
  cancelLabel?: string;
  confirmDisabled?: boolean;
  /** Conteúdo extra do corpo, depois do resumo. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [motivo, setMotivo] = useState("");
  const [digitado, setDigitado] = useState("");
  const [lista, setLista] = useState<ReasonValue>(EMPTY_REASON);
  const [busy, setBusy] = useState(false);
  const sent = useRef(false);

  const reasonOk = reasonContext ? reasonValid(lista, reason !== "required") : reason !== "required" || motivo.trim() !== "";
  const typedOk = typedText === undefined || digitado === typedText;
  const missing = !reasonOk ? t("confirm.reasonMissing") : !typedOk ? t("confirm.typeMismatch") : "";

  function reset() {
    setMotivo("");
    setDigitado("");
    setLista(EMPTY_REASON);
  }

  async function confirm() {
    if (sent.current || !reasonOk || !typedOk || confirmDisabled) return;
    sent.current = true;
    setBusy(true);
    try {
      await (reasonContext ? onConfirm(lista.code, lista.code === OTHER ? lista.text.trim() : undefined) : onConfirm(motivo.trim()));
      reset();
      onOpenChange(false);
    } catch {
      // a tela que chamou mostra o erro; a janela fica aberta para tentar de novo
    } finally {
      sent.current = false;
      setBusy(false);
    }
  }

  // Todo fechamento (Cancelar, Esc, X, clique fora) limpa motivo e texto digitado.
  function handleOpenChange(o: boolean) {
    if (!o) reset();
    onOpenChange(o);
  }

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      size={size}
      scrim={scrim}
      footer={
        <>
          <Button variant={tone === "danger" ? "ghost" : "secondary"} onClick={() => handleOpenChange(false)}>
            {cancelLabel ?? t("common.cancel")}
          </Button>
          <Button variant={tone === "danger" ? "danger" : undefined} loading={busy} disabled={!reasonOk || !typedOk || confirmDisabled} onClick={confirm} aria-label={confirmAriaLabel}>
            {confirmLabel ?? t("common.confirm")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        <p>{summary}</p>
        {summaryItems && <SummaryBox items={summaryItems} label={summaryLabel} />}
        {children}
        {reason !== "none" && reasonContext && <ReasonSelect context={reasonContext} label={reasonLabel ?? t("confirm.reasonLabel")} value={lista} onChange={setLista} optional={reason === "optional"} />}
        {reason !== "none" && !reasonContext && (
          <Field label={reasonLabel ?? t("confirm.reasonLabel")}>
            {(c) => <Textarea {...c} aria-required={reason === "required" || undefined} value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
          </Field>
        )}
        {typedText !== undefined && (
          <Field label={t("confirm.typeLabel", { text: typedText })}>
            {(c) => <Input {...c} value={digitado} onChange={(e) => setDigitado(e.target.value)} autoComplete="off" />}
          </Field>
        )}
        <p role="status" className="text-sm text-muted-foreground">
          {missing}
        </p>
      </div>
    </Modal>

  );
}
