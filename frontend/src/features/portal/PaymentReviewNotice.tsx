import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";

/** RN-PAG-19 (issue 1187): a academia recebeu um pagamento desta cobrança que não deu baixa. Só avisa; pagar continua possível. `of`: qual cobrança, quando há mais de uma. */
export function PaymentReviewNotice({ of }: { of?: string }) {
  const { t } = useTranslation();
  return (
    <Banner tone="warn">
      {of && <span className="font-medium">{of}: </span>}
      {t("portalPayment.underReview")}
    </Banner>
  );
}
