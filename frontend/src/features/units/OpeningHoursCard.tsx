import { Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { MAX_PERIODS_PER_DAY, type OpeningPeriod } from "@/features/organization/publicData";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

// Novo período: o primeiro do dia é 08:00-12:00; os seguintes começam no fim do último e duram até 4 horas.
function nextPeriod(weekday: number, sameDay: OpeningPeriod[]): OpeningPeriod {
  const last = sameDay.at(-1);
  if (!last) return { weekday, start: "08:00", end: "12:00" };
  const [h, m] = last.end.split(":").map(Number);
  const end = Math.min(h * 60 + m + 240, 23 * 60 + 59);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { weekday, start: last.end, end: `${pad(Math.floor(end / 60))}:${pad(end % 60)}` };
}

// Issue 627 (RF-ORG-04): horário de funcionamento por dia da semana; dia sem período aparece como fechado. Faz parte do formulário da aba.
export function OpeningHoursCard({ hours, onChange, problems }: { hours: OpeningPeriod[]; onChange: (next: OpeningPeriod[]) => void; problems: Record<number, string | undefined> }) {
  const { t } = useTranslation();
  const update = (index: number, change: Partial<OpeningPeriod>) => onChange(hours.map((p, i) => (i === index ? { ...p, ...change } : p)));
  return (
    <Card heading="h2" title={t("unitSettings.hours.title")}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("unitSettings.hours.hint")}</p>
        <ul className="flex flex-col divide-y">
          {WEEKDAYS.map((weekday) => {
            const day = t(`unitSettings.hours.weekdays.${weekday}`);
            const indexes = hours.flatMap((p, i) => (p.weekday === weekday ? [i] : []));
            return (
              <li key={weekday} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
                <span className="text-sm font-medium sm:w-24 sm:pt-3">{day}</span>
                <div className="flex flex-1 flex-col gap-2">
                  {indexes.length === 0 && <span className="text-sm text-muted-foreground sm:pt-3">{t("unitSettings.hours.closed")}</span>}
                  {indexes.map((index, k) => {
                    const p = hours[index];
                    const labels = { n: k + 1, day };
                    const problem = problems[index];
                    const errorId = `hours-${index}-erro`;
                    const control = { "aria-invalid": problem ? (true as const) : undefined, "aria-describedby": problem ? errorId : undefined };
                    return (
                      <div key={index} className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <Input type="time" className="min-h-11 min-w-0" aria-label={t("unitSettings.hours.startOf", labels)} value={p.start} onChange={(e) => update(index, { start: e.target.value })} {...control} />
                          <span aria-hidden="true">–</span>
                          <Input type="time" className="min-h-11 min-w-0" aria-label={t("unitSettings.hours.endOf", labels)} value={p.end} onChange={(e) => update(index, { end: e.target.value })} {...control} />
                          <Button type="button" variant="ghost" size="icon" aria-label={t("unitSettings.hours.remove", labels)} onClick={() => onChange(hours.filter((_, i) => i !== index))}>
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                        {problem && (
                          <p id={errorId} className="text-xs text-danger-foreground">
                            {problem}
                          </p>
                        )}
                      </div>
                    );
                  })}
                  {indexes.length < MAX_PERIODS_PER_DAY && (
                    <div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        icon={<Plus aria-hidden="true" />}
                        aria-label={t("unitSettings.hours.addTo", { day })}
                        onClick={() => onChange([...hours, nextPeriod(weekday, indexes.map((i) => hours[i]))])}
                      >
                        {t("unitSettings.hours.add")}
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
