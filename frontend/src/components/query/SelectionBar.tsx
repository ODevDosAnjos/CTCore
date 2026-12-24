import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

/**
 * Barra de seleção (RNF-51, D5): só existe com linhas marcadas. `children` são as ações; `tooMany`, o texto do limite (a tela desabilita as ações);
 * `onClear` mostra "Limpar seleção"; `label` troca o texto da contagem.
 */
export function SelectionBar({ count, label, children, tooMany, onClear }: { count: number; label?: string; children?: ReactNode; tooMany?: string; onClear?: () => void }) {
  const { t } = useTranslation();
  if (count === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card px-3 py-2">
      <span className="text-sm font-medium" role="status">
        {label ?? t("query.selected", { count })}
      </span>
      {children}
      {onClear && (
        <Button type="button" variant="ghost" className="min-h-11" onClick={onClear}>
          {t("query.clearSelection")}
        </Button>
      )}
      {tooMany && <Banner tone="danger">{tooMany}</Banner>}
    </div>
  );
}
