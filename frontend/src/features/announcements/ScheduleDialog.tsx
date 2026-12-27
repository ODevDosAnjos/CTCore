import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { toIso } from "@/features/agenda/agendaDates";

const pad = (n: number) => String(n).padStart(2, "0");

/** O instante (agora, sem argumento) no formato do campo de data e hora ("AAAA-MM-DDTHH:MM", hora do navegador). */
export function nowInput(d = new Date()) {
  return `${toIso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * RNF-53 (issue 658): a chave do erro do instante de envio, ou nulo. Precisa ser futuro e, com `max` (o início do fato de que o comunicado trata), até ele.
 * A hora é a do navegador; o servidor confere de novo no fuso da unidade.
 */
export function sendAtProblem(value: string, max?: string) {
  if (value && new Date(value).getTime() > Date.now() && (!max || value <= max)) return null;
  return max ? "announcements.new.fields.sendAtWindow" : "announcements.new.fields.sendAt";
}

// Janela de data e hora do envio (celular): "Voltar" desfaz e "Agendar" só confirma um instante entre agora e o fato; o servidor confere de novo.
export function ScheduleDialog({ error, busy, max, onConfirm, onClose }: { error?: string; busy?: boolean; max?: string; onConfirm: (sendAt: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [local, setLocal] = useState("");
  function confirm() {
    const problem = sendAtProblem(value, max);
    if (problem) {
      setLocal(t(problem));
      return;
    }
    setLocal("");
    onConfirm(new Date(value).toISOString());
  }
  return (
    <Modal
      open
      size="sm"
      scrim="canvas"
      title={t("announcements.new.scheduleTitle")}
      onOpenChange={(o) => !o && !busy && onClose()}
      footer={
        <>
          <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
            {t("announcements.new.scheduleBack")}
          </Button>
          <Button writes type="button" className="min-h-11" loading={busy} onClick={confirm}>
            {t("announcements.new.scheduleConfirm")}
          </Button>
        </>
      }
    >
      <Field label={t("announcements.new.sendAt")} error={local || error} hint={t("announcements.new.scheduleHint")}>
        {(c) => <DateField {...c} type="datetime-local" min={nowInput()} max={max} value={value} onChange={(e) => setValue(e.target.value)} />}
      </Field>
    </Modal>
  );
}
