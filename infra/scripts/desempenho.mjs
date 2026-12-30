#!/usr/bin/env node
// Mede as rotas de leitura das telas contra a base de referência (issue 112, RNF-01): 3 chamadas por rota, vale a mediana; sai com 1 se alguma
// passar do limite ou não responder 200. Passo a passo (banco ctcore_perf e back-end apontado para ele): README, "Medição de desempenho".
// Variáveis: API_URL (http://localhost:8080), LIMITE_MS (2000), PERF_DB (ctcore_perf). --sem-gerar pula o gerador (infra/scripts/referencia.sql).
import { spawnSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const API = `${process.env.API_URL ?? "http://localhost:8080"}/api/v1`;
const LIMIT = Number(process.env.LIMITE_MS ?? 2000);
const DB = process.env.PERF_DB ?? "ctcore_perf";
// Segredo de teste das duas etapas e senhas de teste: os do seed local (README, "Dados fictícios"); as contas vêm do referencia.sql.
const TOTP_SECRET = "MN2GG33SMUWXGZLFMQWTEZTBFV2GK43U"; // gitleaks:allow (fictício, do seed local)

const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (DB === "ctcore") fail("Recusado: a medição usa um banco separado do de desenvolvimento.");

const md5Uuid = (text) => createHash("md5").update(text).digest("hex").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");

if (!process.argv.includes("--sem-gerar")) {
  console.log(`Gerando a base de referência em ${DB} (a primeira vez leva alguns minutos)...`);
  const compose = new URL("../docker-compose.yml", import.meta.url);
  const run = spawnSync("docker", ["compose", "-f", compose.pathname.replace(/^\/([A-Za-z]:)/, "$1"), "exec", "-T", "postgres", "sh", "-c",
    `psql -U "$POSTGRES_USER" -d "${DB}" -v ON_ERROR_STOP=1 --single-transaction -q`],
    { input: readFileSync(new URL("referencia.sql", import.meta.url)), stdio: ["pipe", "inherit", "inherit"] });
  if (run.status !== 0) fail("O gerador falhou.");
}

function totp() {
  const bits = [...TOTP_SECRET].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", key).update(step).digest();
  return String((mac.readUInt32BE(mac[19] & 0xf) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

function client() {
  const cookies = new Map();
  return async (path, body) => {
    const headers = { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") };
    if (body) Object.assign(headers, { "Content-Type": "application/json", "X-XSRF-TOKEN": cookies.get("XSRF-TOKEN") ?? "" });
    const response = await fetch(API + path, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) });
    for (const line of response.headers.getSetCookie()) {
      const [name, ...value] = line.split(";")[0].split("=");
      cookies.set(name, value.join("="));
    }
    const text = await response.text();
    return { status: response.status, body: text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
  };
}

async function login(email, password) {
  for (let attempt = 0; ; attempt++) {
    const call = client();
    await call("/auth/session"); // só para receber o XSRF-TOKEN
    let answer = await call("/auth/login", { email, password });
    if (answer.body?.twoFactorRequired) answer = await call("/auth/login/two-factor", { ticket: answer.body.ticket, code: totp() });
    if (answer.status === 200) return call;
    if (attempt > 0) fail(`Não foi possível entrar com ${email} (status ${answer.status}). O back-end está apontado para ${DB}?`);
    // O mesmo código de duas etapas não vale duas vezes: espera o próximo.
    await new Promise((resolve) => setTimeout(resolve, 30000 - (Date.now() % 30000) + 500));
  }
}

let slow = 0;
/** Mede a rota e devolve o corpo; `label` é o que aparece na tabela. */
async function measure(who, call, path) {
  const times = [];
  let answer;
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    answer = await call(path);
    times.push(performance.now() - start);
  }
  const ms = Math.round(times.sort((a, b) => a - b)[1]);
  const bad = answer.status !== 200 || ms > LIMIT;
  if (bad) slow++;
  console.log(`${bad ? "FALHOU" : "ok    "} ${String(answer.status)} ${String(ms).padStart(6)} ms  ${who}  ${path}`);
  return answer.body;
}

/** A primeira página e, se houver mais, a última. */
async function measureList(who, call, path) {
  const join = path.includes("?") ? "&" : "?";
  const first = await measure(who, call, `${path}${join}page=1&size=100`);
  const last = Math.ceil((first?.total ?? 0) / 100);
  if (last > 1) await measure(who, call, `${path}${join}page=${last}&size=100`);
}

const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const yearAgo = new Date(Date.parse(today) - 365 * 86_400_000).toISOString().slice(0, 10);
const unit = md5Uuid("ctcore-perf-unit-1");
const student = md5Uuid("ctcore-perf-student-1");
const week = `/agenda?from=${today}&to=${new Date(Date.parse(today) + 6 * 86_400_000).toISOString().slice(0, 10)}`;

const coordinator = await login("perf.coordenador@ctcore.test", "coordenador123");
for (const path of ["/auth/session", "/permissions", "/home/coordinator", "/home/getting-started", "/units/current", "/notifications/unread-count",
  "/charges/overdue", `/billing/daily-receipts?unitId=${unit}&from=${yearAgo}&to=${today}`, "/billing/payment-cases", "/classes", "/plans/summary",
  week, "/graduations/options", "/audit/filters", "/payables/summary", "/search?q=Aluno", `/students/${student}/record`,
  `/students/${student}/enrollment`, `/students/${student}/graduations`, `/charges?studentId=${student}&size=25`, "/modalities",
  "/subscription"]) {
  await measure("coordenador", coordinator, path);
}
for (const path of ["/notifications", "/students", "/students?q=sintetico", "/charges", "/charges?sort=student,asc", "/charges/overdue?sort=student,asc",
  "/payment-proofs", "/teachers", "/plans", "/graduations", "/announcements", "/audit", "/emails", "/portal-requests", "/payables",
  `/students/${student}/history?period=all`, `/students/${student}/emails`]) {
  await measureList("coordenador", coordinator, path);
}

const administrator = await login("perf.admin@ctcore.test", "admin123");
for (const path of ["/home/administrator", "/charges/overdue", "/students/birthdays"]) await measure("administrador", administrator, path);
for (const path of ["/notifications", "/students", "/charges", "/payment-proofs"]) await measureList("administrador", administrator, path);

const teacher = await login("perf.professor@ctcore.test", "professor123");
for (const path of ["/home/teacher", week, "/notifications"]) await measure("professor", teacher, path);

const portal = await login("perf.aluno@ctcore.test", "aluno123");
for (const path of ["/portal/shell", "/portal/students", "/portal/home", "/portal/finance", "/portal/announcements", "/portal/schedule", "/portal/info"]) {
  await measure("aluno", portal, path);
}

const owner = await login("perf.dono@ctcore.test", "admin123");
await measure("plataforma", owner, "/platform/overview");
await measureList("plataforma", owner, "/platform/organizations");

if (slow > 0) fail(`${slow} rota(s) acima de ${LIMIT} ms ou sem resposta 200.`);
console.log(`Todas as rotas responderam 200 em até ${LIMIT} ms.`);
