import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { hrefOf } from "@/routes";

// Etapas 5 e 6 (D4): os formulários de tela inteira abrem pelas próprias telas; voltar ao Início traz de novo ao assistente.
const SHORTCUTS = { teachers: ["teacherNew", "classNew"], students: ["enrollment", "studentQuick"] } as const;

export function ShortcutsStep({ kind }: { kind: keyof typeof SHORTCUTS }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {SHORTCUTS[kind].map((id) => (
          <Link key={id} to={hrefOf(id)} className={buttonVariants({ variant: "outline" })}>
            {t(`onboarding.shortcuts.${id}`)}
          </Link>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{t(`onboarding.${kind}.help`)}</p>
    </div>
  );
}
