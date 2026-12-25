import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField } from "@/components/fields/fields";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { addDays } from "@/features/agenda/agendaDates";
import { todayIso } from "@/lib/format";
import { WriteError } from "./platformWrite";
import { usePlatformPriceActions } from "./usePlatformPrices";

const NOTICE_DAYS = 30;
const MAX_CENTS = 1_000_000;

// RF-PNL-06: janela "Programar Novo Preço" (RN-PNL-06: início a 30 dias ou mais).
export function PlatformPriceDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = usePlatformPriceActions();
  const [base, setBase] = useState<number | null>(null);
  const [seat, setSeat] = useState<number | null>(null);
  const [from, setFrom] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ReactNode>("");
  const [busy, setBusy] = useState(false);
  const e = (key: string) => t(`platform.prices.errors.${key}`);
  const min = addDays(todayIso(), NOTICE_DAYS);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const found: Record<string, string> = {};
    if (base === null || base < 1 || base > MAX_CENTS) found.baseCents = e("baseCents");
    if (seat === null || seat > MAX_CENTS) found.seatCents = e("seatCents");
    if (!from || from < min) found.effectiveFrom = e("effectiveFrom");
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await actions.schedule({ baseCents: base as number, seatCents: seat as number, effectiveFrom: from });
    } catch (err) {
      const w = err instanceof WriteError ? err : new WriteError(e("generic"));
      setErrors(w.fields);
      setFailure(Object.keys(w.fields).length > 0 ? "" : w.failure);
      setBusy(false);
      return;
    }
    toast.success(t("platform.prices.scheduledDone"));
    onSaved();
    onClose();
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("platform.prices.newTitle")}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("platform.prices.close")}
          </Button>
          <Button type="submit" form="platform-price-form" disabled={busy}>
            {t("platform.prices.submit")}
          </Button>
        </>
      }
    >
      <form id="platform-price-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {failure && <Banner tone="danger">{failure}</Banner>}
        <Banner tone="info">{t("platform.prices.notice")}</Banner>
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField label={t("platform.prices.base")} required max={MAX_CENTS} error={errors.baseCents} onChange={setBase} />
          <MoneyField label={t("platform.prices.seat")} required max={MAX_CENTS} error={errors.seatCents} onChange={setSeat} />
        </div>
        <Field label={t("platform.prices.effectiveFrom")} required hint={t("platform.prices.effectiveFromHint")} error={errors.effectiveFrom}>
          {(c) => <DateField {...c} min={min} value={from} onChange={(ev) => setFrom(ev.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
