import { useEffect } from "react";
import { Minus, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "./button";

/** Grau de uma pessoa: de "Nenhum" (0) ao grau máximo do nível, com "−" e "+". Trocar o nível (`max`) limita o valor. */
export function DegreeCounter({ label, value, max, onChange, disabled }: { label: string; value: number; max: number; onChange: (v: number) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  useEffect(() => {
    if (value > max) onChange(max);
  }, [value, max, onChange]);
  const shown = Math.min(value, max);
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      <span aria-hidden="true" className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="secondary" size="icon" aria-label={t("fields.degreeDown")} disabled={disabled || shown <= 0} onClick={() => onChange(shown - 1)}>
          <Minus aria-hidden="true" />
        </Button>
        <output aria-live="polite" className="min-w-20 text-center text-sm font-medium">
          {shown === 0 ? t("fields.degreeNone") : t("fields.degreeLabel", { n: shown })}
        </output>
        <Button type="button" variant="secondary" size="icon" aria-label={t("fields.degreeUp")} disabled={disabled || shown >= max} onClick={() => onChange(shown + 1)}>
          <Plus aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
