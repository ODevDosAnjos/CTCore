#!/usr/bin/env node
// #1194: teste de fumaça com o front e o servidor de verdade. Uso, de dentro de frontend/: npm run fumaca [-- <argumentos do Playwright>]
// Sobe um PostgreSQL próprio, o servidor (migra, aplica o seed e gera as aulas ao subir) e o build de produção do front; roda os testes e desmonta tudo.
// FUMACA_MANTER=1: deixa tudo de pé e mostra como desmontar. FUMACA_JAR: usa este jar em vez de compilar. `desmontar` como argumento: só desmonta.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const front = fileURLToPath(new URL("..", import.meta.url));
const raiz = resolve(front, "..");
const saida = join(front, ".fumaca");
const windows = process.platform === "win32";
const PROJETO = "ctcore-fumaca";
const PROTEGIDOS = ["ctcore_postgres-data", "ctcore_storage-data"];
const BANCO = 56432, API = 58180, GESTAO = 58181, ARQUIVOS = 58182, WEB = 5188;
// Só as credenciais públicas de desenvolvimento e só o banco daqui: o seed apaga o banco em que roda, então nada vem do ambiente de quem chama.
const banco = {
  COMPOSE_PROJECT_NAME: PROJETO, POSTGRES_PORT: String(BANCO), POSTGRES_DB: "ctcore", POSTGRES_USER: "ctcore", POSTGRES_PASSWORD: "ctcore_dev",
  DB_RUNTIME_USER: "ctcore_app", DB_RUNTIME_PASSWORD: "ctcore_app_dev",
};
const herdado = Object.fromEntries(["PATH", "Path", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "TMPDIR", "LANG", "JAVA_HOME"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));

const filhos = new Set();
let interrompido = false;

/** Roda um comando até o fim; falha com o código dele. */
function rodar(comando, args, { env = {}, cwd = raiz, entrada, shell = false } = {}) {
  return new Promise((ok, falha) => {
    if (interrompido) return falha(new Error("interrompido"));
    const p = spawn(comando, args, { cwd, env: { ...process.env, ...env }, shell, stdio: [entrada === undefined ? "ignore" : "pipe", "inherit", "inherit"] });
    filhos.add(p);
    if (entrada !== undefined) p.stdin.end(entrada);
    p.on("error", falha);
    p.on("exit", (codigo) => {
      filhos.delete(p);
      if (codigo === 0) ok();
      else falha(new Error(`${comando} ${args.slice(0, 3).join(" ")}… saiu com ${codigo}`));
    });
  });
}
const psql = (arquivo) => rodar("docker", compose("exec", "-T", "postgres", "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", banco.POSTGRES_USER, "-d", banco.POSTGRES_DB), {
  env: banco, entrada: readFileSync(join(raiz, arquivo)),
});
const compose = (...args) => ["compose", "-p", PROJETO, "-f", join(raiz, "infra/docker-compose.yml"), ...args];

/** Apaga contêiner, rede e volume da fumaça, e só dela: confere o que o compose resolveu antes de qualquer `down -v`. */
function desmontar() {
  const env = { ...process.env, ...banco };
  const r = spawnSync("docker", compose("config", "--format", "json"), { env, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`docker compose config falhou: ${r.stderr}`);
  const { name, volumes = {} } = JSON.parse(r.stdout);
  const nomes = Object.values(volumes).map((v) => v.name);
  if (name !== PROJETO || nomes.some((n) => PROTEGIDOS.includes(n) || !n.startsWith(`${PROJETO}_`))) {
    throw new Error(`NÃO desmontei: o compose apontou para o projeto "${name}" e os volumes ${nomes.join(", ")}, que não são só da fumaça.`);
  }
  if (spawnSync("docker", compose("down", "-v", "--remove-orphans"), { env, stdio: ["ignore", "ignore", "inherit"] }).status !== 0) throw new Error("docker compose down falhou");
}

const livre = (porta) =>
  new Promise((ok, falha) => {
    const s = net.createServer();
    s.once("error", () => falha(new Error(`a porta ${porta} está em uso; a fumaça precisa dela`)));
    s.listen(porta, "127.0.0.1", () => s.close(ok));
  });

function jar() {
  if (process.env.FUMACA_JAR) return resolve(process.env.FUMACA_JAR);
  const alvo = join(raiz, "backend/target");
  const nome = readdirSync(alvo).find((n) => /^ctcore-backend-.*\.jar$/.test(n) && !/-(sources|javadoc|plain)\.jar$/.test(n));
  if (!nome) throw new Error(`nenhum jar em ${alvo}`);
  return join(alvo, nome);
}

/** Processo que fica de pé até o fim. */
function manter(p) {
  filhos.add(p);
  p.on("exit", () => filhos.delete(p));
  return p;
}

function subirServidor() {
  manter(spawn(process.execPath, [join(front, "fumaca/arquivos.mjs"), String(ARQUIVOS)], { stdio: "ignore" }));
  const log = openSync(join(saida, "servidor.log"), "w");
  const p = manter(spawn(process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin/java") : "java", ["-Xmx512m", "-XX:TieredStopAtLevel=1", "-jar", jar()], {
    cwd: saida,
    stdio: ["ignore", log, log],
    env: {
      ...herdado, ...banco, DB_HOST: "localhost", DB_MIGRATION_USER: banco.POSTGRES_USER, DB_MIGRATION_PASSWORD: banco.POSTGRES_PASSWORD,
      SPRING_PROFILES_ACTIVE: "local", SERVER_PORT: String(API), MANAGEMENT_PORT: String(GESTAO), APP_BASE_URL: `http://localhost:${WEB}`, LOG_DIR: join(saida, "logs"),
      CTCORE_SEED: "homologacao", CTCORE_SEED_DIR: join(raiz, "infra/seed"),
      STORAGE_ENDPOINT: `http://127.0.0.1:${ARQUIVOS}`,
      MAILBOX_URL: "", // #1201: sem caixa de e-mail falsa aqui; não cair na de quem está desenvolvendo
    },
  }));
  closeSync(log);
  return p;
}

/** Pronto só depois do seed e da geração das aulas: o Spring aceita tráfego quando as tarefas da partida terminam. */
async function esperarPronto(p) {
  for (const fim = Date.now() + 180_000; Date.now() < fim && !interrompido; await new Promise((r) => setTimeout(r, 500))) {
    if (p.exitCode !== null || p.signalCode !== null) break;
    const r = await fetch(`http://127.0.0.1:${GESTAO}/actuator/health/readiness`).catch(() => null);
    if (r?.ok) return;
  }
  throw new Error(`o servidor não ficou pronto; fim do log:\n${readFileSync(join(saida, "servidor.log"), "utf8").split("\n").slice(-15).join("\n")}`);
}

async function etapa(nome, fazer) {
  const inicio = Date.now();
  const r = await fazer();
  console.log(`[fumaca] ${nome}: ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  return r;
}

async function principal() {
  if (process.argv[2] === "desmontar") return desmontar();
  await Promise.all([BANCO, API, GESTAO, ARQUIVOS, WEB].map(livre));
  montou = true; // só daqui em diante há o que desmontar: com as portas ocupadas, o banco de pé é de outra rodada
  rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida);
  if (!process.env.FUMACA_JAR) await etapa("compilar o servidor", () => rodar(join(raiz, "backend", windows ? "mvnw.cmd" : "mvnw"), ["-B", "-q", "-f", "backend/pom.xml", "package", "-DskipTests"], { shell: windows }));
  await etapa("compilar o front", () => rodar(process.execPath, [join(front, "node_modules/vite/bin/vite.js"), "build", "--outDir", join(saida, "dist"), "--logLevel", "warn"], { cwd: front }));
  await etapa("banco", async () => {
    desmontar(); // sobra de uma rodada que morreu sem desmontar
    await rodar("docker", compose("up", "-d", "--wait", "postgres"), { env: banco });
    await rodar("bash", ["infra/scripts/prepare-runtime-db.sh"], { env: banco });
    await psql("infra/scripts/declarar-homologacao.sql"); // #1195: o seed só apaga banco declarado, e este é só da fumaça
  });
  await etapa("servidor, seed e aulas", () => esperarPronto(subirServidor()));
  // O seed de homologação pula os *-local.sql; este liga as duas etapas do Coordenador com o segredo público de teste.
  await psql("infra/seed/25-duas-etapas-local.sql");
  await etapa("testes", () => rodar(process.execPath, [join(front, "node_modules/@playwright/test/cli.js"), "test", "-c", "playwright.fumaca.config.ts", ...process.argv.slice(2)], {
    cwd: front, env: { API_PROXY: `http://localhost:${API}`, FUMACA_PORTA: String(WEB) },
  }));
}

const encerrarFilhos = () => Promise.all([...filhos].map((p) => new Promise((ok) => {
  p.once("exit", ok);
  p.kill("SIGTERM");
  setTimeout(() => p.kill("SIGKILL"), 15_000).unref();
})));
for (const sinal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sinal, () => {
  interrompido = true;
  void encerrarFilhos();
});

let codigo = 0;
let montou = false;
try {
  await principal();
} catch (e) {
  codigo = interrompido ? 130 : 1;
  console.error(`[fumaca] ${e.message}`);
}
if (filhos.size && process.env.FUMACA_MANTER && !interrompido) {
  console.log(`[fumaca] de pé: API em http://localhost:${API}, banco em localhost:${BANCO}. Para desmontar: encerre os processos ${[...filhos].map((p) => p.pid).join(", ")} e rode \`node fumaca/rodar.mjs desmontar\`.`);
  process.exit(codigo);
}
await encerrarFilhos();
if (montou) {
  try {
    desmontar();
  } catch (e) {
    codigo ||= 1;
    console.error(`[fumaca] ${e.message}`);
  }
}
process.exit(codigo);
