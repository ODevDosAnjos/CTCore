import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { ForbiddenState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import { hrefOf } from "@/routes";

// RN-ORG-18: endereço de uma função desligada, para quem tem a permissão. Só o Dono ganha o caminho para ligar; a recusa de dados é do servidor.
export function FunctionOffPage({ owner }: { owner: boolean }) {
  const { t } = useTranslation();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3">
      <ForbiddenState
        variant="card"
        level={1}
        titleRef={title}
        title={t("functionOff.title")}
        text={t(owner ? "functionOff.owner" : "functionOff.other")}
        action={
          <>
            {owner && (
              <Link to={`${hrefOf("academySettings")}?aba=funcoes`} className={buttonVariants({ size: "lg", className: "w-full" })}>
                {t("functionOff.open")}
              </Link>
            )}
            <Link to="/" className={buttonVariants({ size: "lg", variant: owner ? "outline" : undefined, className: "w-full" })}>
              {t("areaUnavailable.home")}
            </Link>
          </>
        }
      />
    </div>
  );
}
