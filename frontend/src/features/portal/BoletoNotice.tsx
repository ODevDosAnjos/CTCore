import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { formatDate } from "@/lib/format";
import type { PendingBoleto } from "./usePortalPayment";

/** RN-PAG-07: boleto gerado não é pagamento; diz o vencimento e abre o boleto. `text` troca a frase (ex.: o aviso antes de pagar de novo). O que não quita mais só avisa. */
export function BoletoNotice({ boleto, text = "boleto.pending" }: { boleto: PendingBoleto; text?: "boleto.pending" | "boleto.payAgain" }) {
  const { t } = useTranslation();
  if (boleto.outdated || !boleto.url) return <Banner tone="warn">{t("boleto.outdated", { date: formatDate(boleto.dueOn) })}</Banner>;
  return (
    <Banner tone="info">
      {t(text, { date: formatDate(boleto.dueOn) })}{" "}
      <a className="inline-flex min-h-11 items-center font-medium underline" href={boleto.url} target="_blank" rel="noreferrer">
        {t("boleto.open")}
      </a>
    </Banner>
  );
}
