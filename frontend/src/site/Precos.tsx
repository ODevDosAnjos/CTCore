import { botaoMarca } from "./Layout";
import type { Contexto } from "./contexto";
import { t, valor } from "./t";

const incluido = valor<string[]>("precos.incluido");

function Cartao({ chave }: { chave: "base" | "vaga" }) {
  return (
    <section className="rounded-card border border-border bg-card p-6">
      <h2 className="text-2xl">{t(`precos.${chave}Nome`)}</h2>
      <p className="mt-3">
        <span className="font-heading text-5xl font-semibold">{t(`precos.${chave}Valor`)}</span>{" "}
        <span className="text-muted-foreground">{t(`precos.${chave}Unidade`)}</span>
      </p>
      <p className="mt-2 text-muted-foreground">{t(`precos.${chave}Texto`)}</p>
    </section>
  );
}

export function Precos({ ctx }: { ctx: Contexto }) {
  return (
    <>
      <h1 className="text-4xl">{t("precos.h1")}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">{t("precos.texto")}</p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Cartao chave="base" />
        <Cartao chave="vaga" />
      </div>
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
