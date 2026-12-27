import { botaoMarca } from "./Layout";
import reciboInline from "./recibo.inline.js?raw";
import { t } from "./t";

// D5: só o formulário do código; o resultado em /recibo/<código> é a tela do app. O erro vem dos atributos para o script não ter texto.
export function ConferirRecibo() {
  return (
    <>
      <h1 className="text-4xl">{t("recibo.h1")}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">{t("recibo.texto")}</p>
      <form id="recibo-form" noValidate className="mt-8 max-w-md space-y-3">
        <label htmlFor="recibo-codigo" className="block font-medium">{t("recibo.campo")}</label>
        <input
          id="recibo-codigo"
          name="codigo"
          autoComplete="off"
          autoCapitalize="characters"
          aria-describedby="recibo-ajuda recibo-erro"
          className="h-10 w-full rounded-md border border-input bg-card px-3 text-base"
        />
        <p id="recibo-ajuda" className="text-sm text-muted-foreground">{t("recibo.ajuda")}</p>
        <p id="recibo-erro" role="alert" hidden data-vazio={t("recibo.erro")} data-formato={t("recibo.erroFormato")} className="text-sm text-destructive" />
        <button type="submit" className={botaoMarca}>{t("recibo.enviar")}</button>
      </form>
      <script dangerouslySetInnerHTML={{ __html: reciboInline }} />
    </>
  );
}
