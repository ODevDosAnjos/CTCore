import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import { NumberField } from "@/components/fields/fields";
import { formatMoney } from "@/components/fields/masks";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { RadioCard } from "@/components/ui/radio-card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";
import { hrefOf } from "@/routes";
import { FunctionCard, type FunctionView } from "./FunctionCard";

export interface BlockPreview {
  warnOn: string;
  blockOn: string;
  count: number;
  withoutContact: number;
  items: { id: string; label: string; date: string; amountCents: number }[];
}

// RN-INA-01: as faixas do prazo, as mesmas do servidor (OverdueBlockFunction.java).
const OPTIONS = [15, 30, 45, 60];
const MIN = 15;
const MAX = 90;
const KEY = "academyFunctions.overdue-block";

// RN-INA-01 (#1275): o cartão do bloqueio por atraso. Ligar e mudar o prazo abrem a janela com quem é alcançado; ligado, mostra o prazo e, sem conta, que está parado.
export function OverdueBlockCard({ fn, canEdit }: { fn: FunctionView; canEdit: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<"on" | "days" | null>(null);
  const stopped = fn.stopped === "ACCOUNT_DISCONNECTED";
  return (
    <>
      <FunctionCard fn={fn} canEdit={canEdit} onTurnOn={() => setOpen("on")}>
        <div className="mt-2 flex flex-col gap-3">
          {stopped && (
            <Banner tone="warn">
              <p>{t(`${KEY}.stopped`)}</p>
              {canEdit && (
                <Link className="font-medium underline underline-offset-4" to={`${hrefOf("academySettings")}?aba=recebimento`}>
                  {t(`${KEY}.openReceiving`)}
                </Link>
              )}
            </Banner>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">{t(`${KEY}.deadline`, { count: fn.days })}</p>
            {canEdit && (
              <Button variant="outline" size="sm" writes onClick={() => setOpen("days")}>
                {t(`${KEY}.change`)}
              </Button>
            )}
          </div>
        </div>
      </FunctionCard>
      {open && <DeadlineDialog mode={open} saved={fn.days ?? 30} stopped={stopped} onClose={() => setOpen(null)} />}
    </>
  );
}

function DeadlineDialog({ mode, saved, stopped, onClose }: { mode: "on" | "days"; saved: number; stopped: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [value, setValue] = useState<number | null>(saved);
  const [other, setOther] = useState(!OPTIONS.includes(saved));
  const valid = value !== null && Number.isInteger(value) && value >= MIN && value <= MAX;
  const q = useApiQuery<BlockPreview>(valid ? `/organization/functions/overdue-block/preview?days=${value}` : null);

  async function confirm() {
    try {
      if (value !== saved) await api("/organization/functions/overdue-block/days", { method: "PUT", body: { days: value } });
      if (mode === "on") await api("/organization/functions/overdue-block", { method: "PUT", body: { enabled: true } });
      toast.success(mode === "on" ? t("academyFunctions.turnedOn", { name: t(`${KEY}.name`) }) : t(`${KEY}.saved`));
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
      throw e;
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t(mode === "on" ? `${KEY}.turnOnTitle` : `${KEY}.changeTitle`)}
      summary={t(`${KEY}.description`)}
      confirmLabel={t(mode === "on" ? `${KEY}.turnOnConfirm` : `${KEY}.changeConfirm`)}
      // Sem a prévia ninguém confirma: é ela que diz quem vai ser alcançado.
      confirmDisabled={!q.data || (mode === "days" && value === saved)}
      onConfirm={confirm}
    >
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t(`${KEY}.daysLegend`)}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {OPTIONS.map((days) => (
            <RadioCard
              key={days}
              name="overdue-block-days"
              label={t(`${KEY}.daysOption`, { count: days })}
              checked={!other && value === days}
              onChange={() => {
                setOther(false);
                setValue(days);
              }}
            />
          ))}
          <RadioCard name="overdue-block-days" label={t(`${KEY}.other`)} checked={other} onChange={() => setOther(true)} />
        </div>
      </fieldset>
      {other && (
        <NumberField
          label={t(`${KEY}.otherDays`)}
          hint={valid ? t(`${KEY}.daysHint`) : undefined}
          error={valid ? undefined : t(`${KEY}.range`)}
          min={MIN}
          max={MAX}
          suffix={t(`${KEY}.daysSuffix`)}
          autoComplete="off"
          value={value}
          onChange={setValue}
        />
      )}
      {valid && <Preview preview={q.data} status={q.status} reload={q.reload} />}
      {stopped && <p className="text-sm">{t(`${KEY}.stoppedDialog`)}</p>}
      {mode === "on" && <p className="text-sm text-muted-foreground">{t(`${KEY}.term`)}</p>}
    </ConfirmDialog>
  );
}

function Preview({ preview, status, reload }: { preview: BlockPreview | undefined; status: string; reload: () => void }) {
  const { t } = useTranslation();
  if (!preview) return status === "loading" ? <LoadingState /> : <ErrorState onRetry={reload} />;
  const { warnOn, blockOn, count, withoutContact, items } = preview;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>{t(`${KEY}.reached`, { count, warnOn: formatDate(warnOn), blockOn: formatDate(blockOn) })}</p>
      {items.length > 0 && (
        <ul className="flex flex-col gap-0.5 pl-4 text-muted-foreground">
          {items.map((i) => (
            <li key={i.id}>{t(`${KEY}.due`, { name: i.label, date: formatDate(i.date), amount: formatMoney(i.amountCents) })}</li>
          ))}
          {count > items.length && <li>{t("academyFunctions.more", { count: count - items.length })}</li>}
        </ul>
      )}
      {withoutContact > 0 && <p className="font-medium">{t(`${KEY}.withoutContact`, { count: withoutContact })}</p>}
    </div>
  );
}
