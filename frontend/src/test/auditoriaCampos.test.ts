import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { HIDDEN_FIELDS, formatValue } from "@/features/data-security/auditFields";
import i18n from "@/i18n";
import ptBR from "@/i18n/pt-BR.json";

// RF-AUD-02, CA6 (R9): todo campo gravado pelo servidor na auditoria tem rótulo, ou está marcado como oculto.
const java = join(__dirname, "..", "..", "..", "backend", "src", "main", "java");
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : n.endsWith(".java") ? [join(dir, n)] : []));
// Quem grava auditoria, mais as regras da organização, que só devolvem o mapa gravado por OrganizationProfile.
const sources = files(java)
  .map((f) => [f, readFileSync(f, "utf8")] as const)
  .filter(([f, s]) => s.includes("AuditEntry") || f.endsWith("OrganizationRules.java"))
  // A leitura da auditoria tem parâmetros de consulta: dela, só o que a exportação (RF-AUD-03) grava.
  .map(([f, s]) => [f, f.endsWith("AuditLog.java") ? [...s.matchAll(/used\.put\([^;]*/g)].join(";") : s] as const);

// Chaves de parâmetros de consulta, de e-mail e de mapas internos desses mesmos arquivos: não são campos gravados.
const NOT_FIELDS = [
  "APPROVED", "BLOCKING_SOON", "CHARGED_BACK", "DISPUTED", "EXPIRED", "OVER_30", "REFUNDED", "REFUSED", "TWO_UNPAID", "UP_TO_30",
  "acc", "emailArgs", "mod", "now", "offset", "org", "q", "reach", "sid", "since", "unit",
  // Dados da notificação de turma sem professor (TeacherDeactivation).
  "classId", "className", "teacherName",
];

/** Chaves literais: `put("x"`, `Map.of("x", …)`, `entry("x"` e os apelidos SQL `as \"x\"`. */
export function keys(source: string): string[] {
  const found = [...source.matchAll(/\.put(?:IfAbsent)?\(\s*"([A-Za-z_]\w*)"|as \\"([A-Za-z_]\w*)\\"/g)].map((m) => m[1] ?? m[2]);
  for (const m of source.matchAll(/(?:Map\.of|Map\.entry|\bentry)\(/g)) {
    const parts: string[] = [""];
    let depth = 1;
    let quoted = false;
    for (let i = m.index + m[0].length; depth && i < source.length; i++) {
      const c = source[i];
      if (quoted) {
        if (c === "\\") parts[parts.length - 1] += c + source[++i];
        else {
          quoted = c !== '"';
          parts[parts.length - 1] += c;
        }
        continue;
      }
      if (c === '"') quoted = true;
      else if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) depth--;
      if (c === "," && depth === 1) parts.push("");
      else if (depth) parts[parts.length - 1] += c;
    }
    const names = m[0] === "Map.of(" ? parts.filter((_, i) => i % 2 === 0) : parts.slice(0, 1);
    for (const p of names) {
      const name = /^"([A-Za-z_]\w*)"$/.exec(p.trim());
      if (name) found.push(name[1]);
    }
  }
  return found;
}

export const missing = (fields: string[]) => fields.filter((f) => !(f in ptBR.audit.fields) && !HIDDEN_FIELDS.includes(f) && !NOT_FIELDS.includes(f));

// Códigos: constraints das migrações, conjuntos fixos e enums do servidor.
const migrations = join(java, "..", "resources", "db", "migration");
const sql = readdirSync(migrations).map((n) => readFileSync(join(migrations, n), "utf8").replace(/--.*$/gm, "")).join("\n");
const code = files(java).map((f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")).join("\n");
const quoted = (lists: Iterable<RegExpMatchArray>, q: RegExp) => [...lists].flatMap((m) => [...m[1].matchAll(q)].map((x) => x[1]));
const COLUMNS = "status|type|kind|method|role|origin|source|gender|referral|category|variation|target_kind|notice_mode|lost_reason|payment_lost_reason|result|state|cross_unit_training";
const ENUMS = "NotificationType|SubscriptionSituation|PaymentMethod|PaymentStatus|PaymentAccount|PaymentChoice|Kind|Result|Status|Role";
const codes = [
  ...new Set([
    ...quoted(sql.matchAll(new RegExp(`check \\(\\s*(?:${COLUMNS}) in \\(([^)]*)\\)`, "g")), /'([^']+)'/g),
    ...quoted(code.matchAll(/\b(?:TYPES|(?:DOCUMENT_)?KINDS|METHODS|STATUSES|AUDIENCES|STEPS|CHANNELS|CROSS_UNIT)\s*=\s*(?:Set|List)\.of\(([^)]*)\)/g), /"([^"]+)"/g),
    ...[...code.matchAll(new RegExp(`enum (?:${ENUMS}) \\{([^;}]*)`, "g"))].flatMap((m) =>
      m[1].replace(/\([^)]*\)/g, "").split(",").map((v) => v.trim()).filter((v) => /^[A-Z_0-9]+$/.test(v))),
    // Literais passados direto a quem grava (forma de pagamento da fatura) ou comparados antes de gravar (reajuste).
    ...quoted(code.matchAll(/(invoicePaid\([^;]*?"[A-Z_]+"|unpaid\.equals\("[A-Z_]+")/g), /"([A-Z_]+)"/g),
    // Literais em minúsculas: canal do reenvio de convite (argumento) e origem gravada direto.
    ...quoted(code.matchAll(/(auditResend\w*\(who,[^;]*?"[a-z]+"|put\("origin", "[a-z]+")/g), /"([a-z]+)"(?!, ")/g),
    // Fora dessas listas: origem da geração de aulas, desconto sem prazo e tipo do arquivo enviado (`FileKind`).
    "DAILY_JOB", "CLASS_CREATED", "none", "image/jpeg", "image/png", "image/webp", "application/pdf",
  ]),
];
// Não chegam à auditoria: tentativas de acesso e de cadastro, simulador de pagamento, funil, e-mail e filtros de tela.
const NOT_AUDITED = [
  "SUCCESS", "WRONG_PASSWORD", "LOCKED", "IP_LIMITED", "CHALLENGE_FAILED", "RESET_REQUEST", "CODE_REQUEST", "WRONG_CODE", "WRONG_EMAIL_CODE", "SIGNED_IN", "SESSION_REPLACED", "EMAIL_LOCKED",
  "CONFIRM", "PAY", "APPROVE", "REFUSE", "REFUND", "RESOLVE_PAYER", "RESOLVE_RECEIVER", "DEMO_OPENED", "SIGNUP_CLICKED", "ALWAYS", "ANNOUNCEMENT",
  "DUE_TODAY", "PAID_LATE",
  // Item do lote de importação (`import_item.kind`): a auditoria grava só o tipo do lote.
  "ENROLLMENT_MODALITY", "CHARGE", "GRADUATION", "TRAINING_CLASS", "PLAN",
  // Situações do pedido de aula experimental que nada grava ainda, e a tentativa de envio dele.
  "NO_SHOW", "ENROLLED", "NO_RESPONSE", "TRIAL",
  // Limite de tentativas por IP da página de pagamento pelo link (`SignupRateLimit.Kind`, issue 1290).
  "PAY_LINK", "PAY_LINK_START",
  // Cobrança automática não é da 1.0 (RNF-57): nada a grava.
  "AUTO_DEBIT",
  // Tipos e categorias do aviso automático do portal (#1288, `portal_notice`): a gravação do aviso não vai para a auditoria, só o fato que o gerou.
  "REMINDER_BEFORE", "REMINDER_DUE", "REMINDER_OVERDUE", "PAYMENT_CONFIRMED", "PROOF_REFUSED", "PLAN_PRICE_CHANGED", "LESSON_CANCELED", "CLASS_CHANGED",
  "CLASS_CLOSED", "REQUEST_APPROVED", "REQUEST_REFUSED", "REQUEST_EXPIRED", "REQUEST_CLOSED", "MODALITY_BLOCKED", "MODALITY_ENDED", "FINANCIAL", "REQUEST",
  "SITUATION",
  // Avisos da pausa (RN-INA-13): a restrição já os aceita.
  "MODALITY_PAUSED", "PAUSE_CHANGED", "PAUSE_EVE", "PAUSE_ENDED",
];

describe("auditoria: todo campo gravado tem rótulo ou é oculto (CA6)", () => {
  // Fora dos literais: as colunas sem apelido de `PayableWrite.SNAPSHOT` e os componentes dos registros gravados como objeto.
  const BY_HAND = ["description", "category", "kind", "observation", "status", "color", "secondaryColor", "maxDegree", "kids", "minAge", "maxAge", "studentAge"];
  const fields = [...new Set([...sources.flatMap(([, s]) => keys(s)), ...BY_HAND])];

  it("campo do servidor sem rótulo reprova", () => {
    expect(fields.length).toBeGreaterThan(150);
    expect(missing(fields)).toEqual([]);
  });

  it("código gravado sem texto reprova", () => {
    expect(codes.length).toBeGreaterThan(150);
    expect(codes.filter((c) => !(c in ptBR.audit.values) && !NOT_AUDITED.includes(c))).toEqual([]);
  });

  it("código em campo de texto é traduzido, nunca cru nem genérico", () => {
    const written: [string, string[]][] = [
      ["unpaidCharges", ["KEEP", "ADJUST"]],
      ["crossUnitTraining", ["plan", "allowed", "denied"]],
      ["method", ["FREE"]],
      ["channel", ["email", "copy"]],
      ["reason", ["cycles used", "ended by the platform", "OTHER"]],
      ["area", ["STUDENTS", "FINANCIAL", "AGENDA", "COMMUNICATION", "SETTINGS", "ACCESS"]],
      ["type", ["STUDENTS", "OLD_DEBTS", "TEACHERS", "CLASSES", "PLANS", "GRADUATIONS"]],
      ["source", ["LINK"]],
      ["documentKind", ["PASSPORT"]],
      ["report", ["financial"]],
    ];
    for (const [field, values] of written) {
      for (const value of values) expect([value, i18n.t("audit.values.other")]).not.toContain(formatValue(i18n.t, i18n.exists, field, value));
    }
    // Motivo escrito continua como foi escrito.
    expect(formatValue(i18n.t, i18n.exists, "reason", "Pedido da academia")).toBe("Pedido da academia");
  });

  it("caso negativo: campo novo sem rótulo é pego", () => {
    expect(missing(keys('after.put("campoNovo", 1); Map.of("name", x, "outroNovo", y); "select a as \\"apelidoNovo\\""'))).toEqual(["campoNovo", "apelidoNovo", "outroNovo"]);
  });
});
