import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { formatCurrency, formatDate } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";

/** Espelha `ReturnLine` do OpenAPI (RN-INA-05): o que acontece com uma modalidade bloqueada quando volta. */
export interface ReturnLine {
  modalityRowId: string;
  studentName: string;
  modality: string;
  outcome: "CHARGED" | "COVERED" | "FREE" | "NOT_CHARGED";
  fullMonth: boolean;
  days: number;
  until: string;
  amountCents: number;
  dueOn: string | null;
  nextDueOn: string;
}

export const dayMonth = (iso: string) => formatDate(iso).slice(0, 5);

/**
 * RN-PLA-10: a conta à vista antes de confirmar. `moment`: "now" quando quem confirma traz a modalidade de volta na hora (gestão); "onPayment" quando a
 * volta depende de o pagamento ser confirmado (portal). Sem ninguém voltando, não mostra nada.
 */
export function ReturnNotice({ returns = [], moment = "now", showStudent }: { returns?: ReturnLine[]; moment?: "now" | "onPayment"; showStudent?: boolean }) {
  const { t } = useTranslation();
  const k = "payments.return.";
  if (returns.length === 0) return null;
  const detail = (r: ReturnLine) =>
    r.outcome === "CHARGED"
      ? t(`${k}${r.fullMonth ? "fullMonth" : "days"}`, { count: r.days, value: formatCurrency(r.amountCents), until: dayMonth(r.until) })
      : r.outcome === "COVERED"
        ? t(`${k}covered`, { until: dayMonth(r.until) })
        : t(`${k}noCharge`);
  return (
    <Banner tone="info">
      <ul className="flex flex-col gap-1">
        {returns.map((r) => {
          const who = showStudent ? t(`${k}of`, { modality: r.modality, student: r.studentName }) : r.modality;
          return <li key={r.modalityRowId}>{`${t(`${k}${moment}`, { who })} ${detail(r)}`}</li>;
        })}
      </ul>
    </Banner>
  );
}

/** A mesma conta para quem registra o pagamento destas cobranças; se não der para conferir, avisa sem impedir o pagamento. */
export function PaymentReturnNotice({ chargeIds, showStudent }: { chargeIds: string[]; showStudent?: boolean }) {
  const { t } = useTranslation();
  const { status, data } = useApiQuery<{ returns: ReturnLine[] }>(`/charges/return-preview?ids=${chargeIds.join(",")}`);
  if (status === "loading") return null;
  // Informativo, e não um alerta: quem registra segue, e o alerta da janela fica para a falha do próprio registro.
  if (status !== "ready" || !data) return <Banner tone="info">{t("payments.return.unknown")}</Banner>;
  return <ReturnNotice returns={data.returns} showStudent={showStudent} />;
}
