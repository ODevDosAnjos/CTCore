// Orçamento de bytes do site (CA2, CA3; D7): o tempo de 2,5 s no celular é garantido pelo tamanho, não por cronômetro.
// Alvo: JS 10 kB gzip e CSS 40 kB gzip; reprova acima da faixa aceitável (30 kB e 60 kB). HTML + CSS crítico: até 100 kB por página.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const kb = (n) => (n / 1024).toFixed(1);
const gz = (s) => gzipSync(s).length;

function arquivos(dir) {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? arquivos(join(dir, n)) : [join(dir, n)]));
}

export async function conferir(saida) {
  const todos = arquivos(saida);
  const htmls = todos.filter((f) => f.endsWith(".html"));
  const erros = [];
  const avisos = [];
  const js = todos.filter((f) => f.endsWith(".js")).reduce((s, f) => s + gz(readFileSync(f)), 0);
  const primeiro = readFileSync(htmls[0], "utf8");
  const css = [...primeiro.matchAll(/<style>([\s\S]*?)<\/style>/g)].reduce((s, m) => s + gz(m[1]), 0);
  const inlineJs = Math.max(...htmls.map((f) => [...readFileSync(f, "utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)].reduce((s, m) => s + gz(m[1]), 0)));
  const limite = (nome, valor, alvo, max) => {
    if (valor > max * 1024) erros.push(`${nome}: ${kb(valor)} kB gzip, acima da faixa aceitável de ${max} kB (abrir issue técnica)`);
    else if (valor > alvo * 1024) avisos.push(`${nome}: ${kb(valor)} kB gzip, acima do alvo de ${alvo} kB (faixa aceitável até ${max} kB)`);
  };
  limite("JavaScript", js + inlineJs, 10, 30);
  limite("CSS", css, 40, 60);
  for (const f of htmls) {
    const html = readFileSync(f, "utf8");
    const bytes = Buffer.byteLength(html);
    if (bytes > 100 * 1024) erros.push(`${f}: HTML com CSS crítico tem ${kb(bytes)} kB, acima de 100 kB`);
    if (!/font-display:\s*swap/.test(html) && !/rel="preload"/.test(html)) erros.push(`${f}: sem font-display: swap nem preload de fonte`);
  }
  console.log(`site: JS ${kb(js + inlineJs)} kB gzip, CSS ${kb(css)} kB gzip, ${htmls.length} páginas HTML`);
  for (const a of avisos) console.warn(`aviso: ${a}`);
  if (erros.length) throw new Error(erros.join("\n"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await conferir(join(fileURLToPath(new URL("..", import.meta.url)), "dist-site"));
