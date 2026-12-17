import { useTranslation } from "react-i18next";

/** Barra de seleção (RNF-51, D5): só existe com linhas marcadas e, por ora, sem ações (entram com a issue 799). */
export function SelectionBar({ count }: { count: number }) {
  const { t } = useTranslation();
  if (count === 0) return null;
  return (
    <div role="status" className="flex items-center gap-3 rounded-md border bg-card px-3 py-2 text-sm font-medium">
      {t("query.selected", { count })}
    </div>
  );
}
