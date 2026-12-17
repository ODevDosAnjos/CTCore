import { t } from "./t";

export function Contato() {
  const link = "font-medium text-brand underline";
  return (
    <>
      <h1 className="text-4xl">{t("contato.h1")}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">{t("contato.texto")}</p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <section className="rounded-card border border-border bg-card p-6">
          <h2 className="text-2xl">{t("contato.suporteTitulo")}</h2>
          <p className="mt-2">
            {t("contato.suporteTexto")} <a className={link} href={`mailto:${t("marca.emailSuporte")}`}>{t("marca.emailSuporte")}</a>
          </p>
        </section>
        <section className="rounded-card border border-border bg-card p-6">
          <h2 className="text-2xl">{t("contato.privacidadeTitulo")}</h2>
          <p className="mt-2">
            {t("contato.privacidadeTexto")} <a className={link} href={`mailto:${t("marca.emailPrivacidade")}`}>{t("marca.emailPrivacidade")}</a>
          </p>
          <p className="mt-2 text-muted-foreground">{t("contato.privacidadeAluno")}</p>
        </section>
      </div>
    </>
  );
}
