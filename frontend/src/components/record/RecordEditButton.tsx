import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

/** Botão visível do cabeçalho de toda ficha: sempre "Editar" (issue 954, RNF-59). O texto sai de `record.edit`; a ficha só diz para onde vai. */
export function RecordEditButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button type="button" variant="secondary" className="min-h-11" onClick={onClick}>
      {t("record.edit")}
    </Button>
  );
}
