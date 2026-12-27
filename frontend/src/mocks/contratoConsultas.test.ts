import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { ParametroDeConsulta, TabelaDeConsultas } from "./consultaInvalida";

// #1194: este teste gera e confere contratoConsultas.json. O mock não lê o contrato direto porque docs/ não chega ao contêiner do teste visual nem ao navegador.
/* eslint-disable @typescript-eslint/no-explicit-any */
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const deref = (x: any): any => (x?.$ref ? deref(x.$ref.slice(2).split("/").reduce((n: any, k: string) => n[k], openapi)) : x);
const REGRAS = ["type", "format", "enum", "minimum", "maximum", "pattern"] as const;

function tabela(): TabelaDeConsultas {
  const saida: TabelaDeConsultas = {};
  for (const [rota, item] of Object.entries<any>(openapi.paths)) {
    if (!item.get) continue;
    const params: Record<string, ParametroDeConsulta> = {};
    for (const p of [...(item.parameters ?? []), ...(item.get.parameters ?? [])].map(deref)) {
      if (p.in !== "query") continue;
      const schema = deref(p.schema), valor = schema.type === "array" ? deref(schema.items) : schema;
      const regra: Record<string, unknown> = {};
      for (const k of REGRAS) if (valor[k] !== undefined) regra[k] = k === "enum" ? valor.enum.map(String) : valor[k];
      if (schema.type === "array") regra.lista = p.explode === false ? "," : "&";
      if (schema.maxItems !== undefined) regra.maxItems = schema.maxItems;
      if (Object.keys(regra).some((k) => k !== "type") || regra.type === "integer") params[p.name] = regra;
    }
    if (Object.keys(params).length) saida[rota] = { status: item.get["x-invalid-query-status"] ?? 400, params };
  }
  return saida;
}

it("CA9: a tabela do mock é a do contrato", async () => {
  const linhas = Object.entries(tabela()).map(([rota, regra]) => `  ${JSON.stringify(rota)}: ${JSON.stringify(regra)}`);
  await expect(`{\n${linhas.join(",\n")}\n}\n`, "docs/openapi.yaml mudou: rode `npm run contrato:mock` em frontend/").toMatchFileSnapshot("./contratoConsultas.json");
});
