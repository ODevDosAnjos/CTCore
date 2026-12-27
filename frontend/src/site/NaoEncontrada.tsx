import { botaoMarca } from "./Layout";
import { href, type Contexto } from "./contexto";
import { t } from "./t";

export function NaoEncontrada({ ctx }: { ctx: Contexto }) {
  return (
    <>
      <h1 className="text-4xl">{t("naoEncontrada.h1")}</h1>
      <p className="mt-2 text-muted-foreground">{t("naoEncontrada.texto")}</p>
      <p className="mt-6">
        <a className={botaoMarca} href={href(ctx, "")}>{t("naoEncontrada.link")}</a>
      </p>
    </>
  );
}
