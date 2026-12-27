// Prova de fila.mjs: node --test infra/scripts/fila.test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./fila.mjs", import.meta.url));
const pasta = mkdtempSync(join(tmpdir(), "fila-"));
after(() => rmSync(pasta, { recursive: true, force: true }));

const portaLivre = () =>
  new Promise((r) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => r(port));
    });
  });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function fila(porta, codigo, { env = {}, args = [], nome = "e2e" } = {}) {
  const base = { ...process.env, FILA_PORTA: String(porta) };
  delete base.CI;
  delete base.FILA_VEZ;
  const p = spawn(process.execPath, [script, nome, "--", process.execPath, "-e", codigo, ...args], { env: { ...base, ...env } });
  let saida = "";
  p.stdout.on("data", (d) => (saida += d));
  p.stderr.on("data", (d) => (saida += d));
  return { p, fim: new Promise((r) => p.on("close", (code) => r({ code, saida }))) };
}
async function ate(condicao) {
  for (let i = 0; i < 100; i++) {
    if (condicao()) return;
    await dormir(100);
  }
  assert.fail("tempo esgotado");
}
const le = (arq) => {
  try {
    return readFileSync(arq, "utf8");
  } catch {
    return "";
  }
};

test("quatro ao mesmo tempo rodam um por vez", async () => {
  const porta = await portaLivre();
  const log = join(pasta, "ordem.txt");
  writeFileSync(log, "");
  const codigo = `const fs=require("fs");fs.appendFileSync(${JSON.stringify(log)},"i");setTimeout(()=>fs.appendFileSync(${JSON.stringify(log)},"f"),300)`;
  const r = await Promise.all([1, 2, 3, 4].map(() => fila(porta, codigo).fim));
  assert.deepEqual(r.map((x) => x.code), [0, 0, 0, 0]);
  assert.equal(le(log), "ifififif");
});

test("devolve o código do comando e repassa os argumentos como vieram", async () => {
  const r = await fila(await portaLivre(), "console.log(JSON.stringify(process.argv.slice(1)));process.exit(3)", { args: ["agenda|recesso", "com espaço"] }).fim;
  assert.equal(r.code, 3);
  assert.match(r.saida, /\["agenda\|recesso","com espaço"\]/);
});

test("sem vez no prazo sai com 75, diz quem está rodando e não executa", async () => {
  const porta = await portaLivre();
  const pronto = join(pasta, "pronto75");
  const dono = fila(porta, `require("fs").writeFileSync(${JSON.stringify(pronto)},"x");setTimeout(()=>{},4000)`, { nome: "visual" });
  await ate(() => le(pronto));
  const r = await fila(porta, "console.log('RODOU')", { env: { FILA_ESPERA_MIN: "0.02" } }).fim;
  assert.equal(r.code, 75);
  assert.match(r.saida, /Rodando agora: visual, desde/);
  assert.doesNotMatch(r.saida, /RODOU/);
  assert.equal((await dono.fim).code, 0);
});

test("passou do limite: sai com 124, encerra também o neto e solta a vez", async () => {
  const porta = await portaLivre();
  const pid = join(pasta, "neto.pid");
  const codigo = `const n=require("child_process").spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});require("fs").writeFileSync(${JSON.stringify(pid)},String(n.pid));setInterval(()=>{},1000)`;
  const r = await fila(porta, codigo, { env: { FILA_LIMITE_MIN: "0.03" } }).fim;
  assert.equal(r.code, 124);
  const vivo = () => {
    try {
      process.kill(Number(le(pid)), 0);
      return true;
    } catch {
      return false;
    }
  };
  await ate(() => !vivo());
  assert.equal((await fila(porta, "").fim).code, 0);
});

test("a fumaça recebe o sinal e tem tempo de desmontar; os demais são encerrados na hora", async () => {
  for (const [nome, esperado] of [["fumaca", "desmontou"], ["e2e", ""]]) {
    const log = join(pasta, `sinal-${nome}`), pronto = join(pasta, `pronto-${nome}`);
    const codigo = `const fs=require("fs");process.on("SIGTERM",()=>setTimeout(()=>{fs.writeFileSync(${JSON.stringify(log)},"desmontou");process.exit(1)},500));fs.writeFileSync(${JSON.stringify(pronto)},"x");setInterval(()=>{},1000)`;
    const r = fila(await portaLivre(), codigo, { nome });
    await ate(() => le(pronto));
    r.p.kill("SIGINT");
    assert.equal((await r.fim).code, 130);
    assert.equal(le(log), esperado);
  }
});

test("quem tem a vez morre à força: o próximo entra sem limpeza manual", async () => {
  const porta = await portaLivre();
  const pronto = join(pasta, "prontoKill");
  const dono = fila(porta, `require("fs").writeFileSync(${JSON.stringify(pronto)},"x");setTimeout(()=>{},3000)`);
  await ate(() => le(pronto));
  dono.p.kill("SIGKILL");
  assert.equal((await fila(porta, "", { env: { FILA_ESPERA_MIN: "0.1" } }).fim).code, 0);
});

test("no CI e dentro de quem já tem a vez, roda direto", async () => {
  const porta = await portaLivre();
  const ocupada = net.createServer().listen(porta, "127.0.0.1");
  for (const env of [{ CI: "true" }, { FILA_VEZ: "1" }]) assert.equal((await fila(porta, "process.exit(0)", { env }).fim).code, 0);
  ocupada.close();
});
