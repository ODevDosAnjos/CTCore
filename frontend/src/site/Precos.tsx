import { botaoContorno, botaoMarca } from "./Layout";
import type { Contexto } from "./contexto";
import precosInline from "./precos.inline.js?raw";
import { t, valor } from "./t";

const incluido = valor<string[]>("precos.incluido");

// RN-SIT-03: o HTML não traz valor. Os três estados saem escondidos e o precos.inline.js mostra um deles.
function Cartao({ chave }: { chave: "base" | "vaga" }) {
  return (
    <section className="rounded-card border border-border bg-card p-6">
      <h2 className="text-2xl">{t(`precos.${chave}Nome`)}</h2>
      <p data-estado="carregando" hidden className="mt-3 min-h-12 text-muted-foreground">{t("precos.carregando")}</p>
      <p data-estado="pronto" hidden className="mt-3">
        <span data-valor={chave === "base" ? "baseCents" : "seatCents"} className="font-heading text-5xl font-semibold" />{" "}
        <span className="text-muted-foreground">{t(`precos.${chave}Unidade`)}</span>
      </p>
      <p data-estado="falha" hidden className="mt-3 min-h-12 font-medium">{t("precos.indisponivel")}</p>
      <p className="mt-2 text-muted-foreground">{t(`precos.${chave}Texto`)}</p>
    </section>
  );
}

function Suporte({ frase }: { frase: string }) {
  const email = t("marca.emailSuporte");
  return (
    <>
      {t(frase)} <a className="font-medium text-brand underline" href={`mailto:${email}`}>{email}</a>
    </>
  );
}

export function Precos({ ctx }: { ctx: Contexto }) {
  return (
    <>
      <h1 className="text-4xl">{t("precos.h1")}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">{t("precos.texto")}</p>
      <div data-precos={`${ctx.appUrl}/api/v1/public/prices`} aria-live="polite" tabIndex={-1} className="mt-8 grid gap-4 md:grid-cols-2">
        <Cartao chave="base" />
        <Cartao chave="vaga" />
      </div>
      <div id="precos-falha" role="alert" hidden className="mt-4 rounded-card border border-border bg-card p-6">
        <p>{t("precos.falha")}</p>
        <p className="mt-3">
          <button type="button" className={botaoContorno}>{t("precos.tentar")}</button>
        </p>
        <p className="mt-3 text-muted-foreground">
          <Suporte frase="precos.ajuda" />
        </p>
      </div>
      <noscript>
        <p className="mt-4 text-muted-foreground">
          <Suporte frase="precos.semScript" />
        </p>
      </noscript>
      <script dangerouslySetInnerHTML={{ __html: precosInline }} />
      <section className="mt-10">
        <h2 className="text-2xl">{t("precos.incluidoTitulo")}</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          {incluido.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
        <p className="mt-4 text-muted-foreground">{t("precos.nota")}</p>
        <p className="mt-6">
          <a className={botaoMarca} href={`${ctx.appUrl}/cadastro`}>{t("precos.cta")}</a>
        </p>
      </section>
    </>
  );
}
