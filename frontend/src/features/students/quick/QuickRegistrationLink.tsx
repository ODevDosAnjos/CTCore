import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function QuickRegistrationLink() {
  const { t } = useTranslation();
  return (
    <Link to="/alunos/cadastro-rapido" className={cn(buttonVariants({ variant: "secondary" }), "min-h-11")}>
      {t("students.quickRegistration.open")}
    </Link>
  );
}
