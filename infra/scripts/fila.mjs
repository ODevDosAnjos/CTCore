#!/usr/bin/env node
// Fila dos testes pesados (visual e e2e): um por vez na máquina, somando todas as worktrees.
// Uso: node infra/scripts/fila.mjs <nome> -- <comando> [argumentos...]
//
// A vez é uma porta local: só um processo consegue abri-la, e o sistema a solta sozinho se ele morrer
// (não sobra arquivo de trava para limpar). No CI, e dentro de um comando que já tem a vez, roda direto.
//
// FILA_ESPERA_MIN (30): espera máxima pela vez; passou, sai com 75 sem rodar o comando.
// FILA_LIMITE_MIN (20): tempo máximo do comando, contado depois que a vez chega; passou, encerra e sai com 124.
// FILA_PORTA (5190): porta usada como vez.
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";

const [nome, separador, comando, ...args] = process.argv.slice(2);
if (!nome || separador !== "--" || !comando) {
  console.error("Uso: node infra/scripts/fila.mjs <nome> -- <comando> [argumentos...]");
  process.exit(2);
}

const numero = (chave, padrao) => (Number(process.env[chave]) > 0 ? Number(process.env[chave]) : padrao);
const esperaMs = numero("FILA_ESPERA_MIN", 30) * 60_000;
const limiteMs = numero("FILA_LIMITE_MIN", 20) * 60_000;
const porta = numero("FILA_PORTA", 5190);
const windows = process.platform === "win32";
const MARCA = "ctcore-fila ";
const container = nome === "visual" ? "ctcore-visual" : undefined;
// A fumaça desmonta banco e servidor ao receber o sinal; os demais não têm o que desmontar.
const despedidaMs = nome === "fumaca" ? 60_000 : 0;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const minutos = (ms) => Math.round(ms / 60_000);

/** Abre a porta (a vez) ou devolve null se outro processo já a tem. */
function tentar() {
  return new Promise((resolve, reject) => {
    const desde = new Date().toLocaleTimeString("pt-BR");
    const servidor = net.createServer((s) => {
      s.on("error", () => {});
      s.end(`${MARCA}${nome}, desde ${desde}, em ${process.cwd()}`);
    });
    servidor.once("error", (e) => (e.code === "EADDRINUSE" ? resolve(null) : reject(e)));
    servidor.listen({ port: porta, host: "127.0.0.1", exclusive: true }, () => resolve(servidor));
  });
}

/** Pergunta a quem está com a vez o que ele roda. */
function quemEsta() {
  return new Promise((resolve) => {
    let texto = "";
    const s = net.connect({ port: porta, host: "127.0.0.1" });
    const fim = () => {
      s.destroy();
      resolve(texto.startsWith(MARCA) ? texto.slice(MARCA.length) : `outro programa na porta ${porta} (troque com FILA_PORTA)`);
    };
    s.setTimeout(2000, fim);
    s.on("data", (d) => (texto += d));
    s.on("end", fim);
    s.on("error", fim);
  });
}

async function esperarVez() {
  const inicio = Date.now();
  let aviso = 0;
  for (;;) {
    const servidor = await tentar();
    if (servidor) {
      const esperou = Date.now() - inicio;
      if (esperou > 1000) console.error(`[fila] ${nome}: a vez chegou depois de ${Math.round(esperou / 1000)} s.`);
      return servidor;
    }
    if (Date.now() - inicio >= esperaMs) return null;
    if (Date.now() >= aviso) {
      console.error(`[fila] ${nome}: esperando. Rodando agora: ${await quemEsta()}`);
      aviso = Date.now() + 60_000;
    }
    await dormir(Math.min(1000 + Math.random() * 1000, Math.max(50, esperaMs - (Date.now() - inicio))));
  }
}

function rodar(env, limite) {
  return new Promise((resolve) => {
    // Fora do Windows o comando ganha grupo próprio, para encerrar também os processos que ele abriu.
    const filho = spawn(comando, args, { stdio: "inherit", env, detached: !windows });
    let motivo;
    const encerrar = (codigo) => {
      if (motivo !== undefined) return;
      motivo = codigo;
      if (windows) spawnSync("taskkill", ["/PID", String(filho.pid), "/T", "/F"], { stdio: "ignore" });
      else {
        const matar = (sinal) => {
          try {
            process.kill(-filho.pid, sinal);
          } catch {
            // já terminou
          }
        };
        if (despedidaMs) setTimeout(() => matar("SIGKILL"), despedidaMs).unref();
        matar(despedidaMs ? "SIGTERM" : "SIGKILL");
      }
      // Encerrar o cliente do Docker não para o container.
      if (limite && container) spawnSync("docker", ["rm", "-f", container], { stdio: "ignore" });
    };
    const relogio = limite && setTimeout(() => {
      console.error(`[fila] ${nome}: passou de ${minutos(limite)} min e foi encerrado.`);
      encerrar(124);
    }, limite);
    for (const [sinal, codigo] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.on(sinal, () => encerrar(codigo));
    filho.on("error", (e) => {
      console.error(`[fila] não consegui rodar "${comando}": ${e.message}`);
      clearTimeout(relogio);
      resolve(127);
    });
    filho.on("exit", (codigo) => {
      clearTimeout(relogio);
      resolve(motivo ?? codigo ?? 1);
    });
  });
}

if (process.env.CI || process.env.FILA_VEZ) process.exit(await rodar(process.env, 0));

const vez = await esperarVez();
if (!vez) {
  console.error(`[fila] ${nome}: a vez não chegou em ${minutos(esperaMs)} min; o comando NÃO rodou.`);
  process.exit(75);
}
const codigo = await rodar({ ...process.env, FILA_VEZ: "1", ...(container && { FILA_CONTAINER: container }) }, limiteMs);
vez.close();
process.exit(codigo);
