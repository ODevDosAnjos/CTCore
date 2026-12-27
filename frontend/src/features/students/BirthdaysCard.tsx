import { useTranslation } from "react-i18next";
import { ErrorState } from "@/components/states";
import { useBirthdays } from "./useBirthdays";

// RF-ALU-06, RF-INI-02 e 03: nos Inícios do Administrador e do Professor, uma linha só, e nada quando não há aniversariante. O servidor já entrega a lista
// com o corte do perfil.
export function BirthdaysLine() {
  const { t } = useTranslation();
  const { status, data, reload } = useBirthdays();
  if (status === "error" || status === "notFound") return <ErrorState onRetry={reload} />;
  if (status !== "ready" || !data?.length) return null;
  const names = data.map((b) => `${b.name} (${t("students.age", { count: b.age })})`).join(", ");
  return <p className="break-words text-sm">{t("home.teacher.birthdays", { names })}</p>;
}
