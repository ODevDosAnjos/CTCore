import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { casos } from "./casos";

const app = readFileSync("src/App.tsx", "utf8");
const mapa = readFileSync("src/routes.ts", "utf8"); // lido como texto: importar `src` traria os tipos de DOM ao projeto do e2e (typecheck)
// As rotas vêm do App (telas públicas) e do mapa de rotas (RNF-43, `src/routes.ts`).
const paths = [...[...app.matchAll(/<Route path="([^"]+)/g)].map((m) => m[1]), ...[...mapa.matchAll(/"(\/[^"]*)"/g)].map((m) => m[1])];
const casa = (rota: string) =>
  /^\/site\/[a-z]+$/.test(rota) || // item 168: o site é servido pelo plugin siteDev, fora do App
  paths.some((p) => p === "*" || new RegExp(`^${p.replace(/\/:\w+\??/g, "(/[^/]+)?")}/?$`).test(rota.split("?")[0]));

describe("casos do teste visual", () => {
  it("nomes únicos", () => expect(new Set(casos.map((c) => c.nome)).size).toBe(casos.length));
  it.each(casos)("$nome: rota está em App.tsx", (c) => {
    expect(casa(c.rota)).toBe(true);
  });
});
