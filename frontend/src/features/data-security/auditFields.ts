import { formatMoney } from "@/components/fields/masks";
import { formatDate, formatDateTime } from "@/lib/format";
import ptBR from "@/i18n/pt-BR.json";

// RF-AUD-02 (R9): os campos gravados na auditoria viram rótulo e texto; nada de nome técnico, código ou identificador na tela.
type T = (key: string) => string;
type Exists = (key: string) => boolean;
export type Change = { field: string; before: unknown; after: unknown };

/** Chave de arquivo e identificadores internos sem nome: não aparecem. `test/auditoriaCampos.test.ts` cobra rótulo ou esta lista. */
export const HIDDEN_FIELDS = [
  "id", "accountId", "attemptId", "chargeId", "paymentId", "enrollmentId", "graduationId", "linkId", "modalityRowId", "noClassDayId", "originalIds",
  "newIds", "newAccount", "sourcePayableId", "holidayCode", "photo", "logo", "file", "image", "cover",
  // Aula experimental não é da 1.0 (RNF-57): a configuração gravada não aparece.
  "trialLimit", "trialLinkEnabled",
];
/** Só nestes campos o texto é um código: nome ou título nunca é confundido com um. */
const CODE_FIELDS = new Set([
  "status", "chargeStatus", "type", "kind", "method", "channel", "channels", "role", "origin", "source", "gender", "referral", "category", "trialDecision",
  "scope", "result", "action", "paymentAccount", "choice", "variation", "audience", "noticeMode", "target", "area", "step", "cycles", "unpaidCharges", "crossUnitTraining",
  "report", "documentKind", "mode",
]);
const REASON_FIELDS = new Set(["reason", "reasonCode", "endReason", "cancelReason"]);
/** Motivos gravados pelo servidor em inglês (desconto de assinatura encerrado). */
const SYSTEM_REASONS = ["cycles used", "ended by the platform"];
const ORDER = Object.keys(ptBR.audit.fields);

export const fieldLabel = (t: T, exists: Exists, field: string) => t(exists(`audit.fields.${field}`) ? `audit.fields.${field}` : "audit.fields.other");

/** Campos visíveis, na ordem dos rótulos (os desconhecidos no fim). */
export function visibleChanges(changes: Change[]): Change[] {
  const at = (f: string) => (ORDER.indexOf(f) + 1 || ORDER.length + 1);
  return changes.filter((c) => !HIDDEN_FIELDS.includes(c.field)).sort((a, b) => at(a.field) - at(b.field));
}

function code(t: T, exists: Exists, value: string): string {
  // "UNIT:Unidade Centro": o código antes dos dois-pontos, o nome depois.
  const [head, ...name] = value.split(":");
  const text = t(exists(`audit.values.${head}`) ? `audit.values.${head}` : "audit.values.other");
  return name.length ? `${text}: ${name.join(":")}` : text;
}

/** `type`: o tipo do mesmo registro, para saber se `value` é percentual ou dinheiro. */
export function formatValue(t: T, exists: Exists, field: string, value: unknown, type?: unknown): string {
  if (value === null || value === undefined || value === "") return t("format.empty");
  if (typeof value === "boolean") return t(value ? "audit.record.yes" : "audit.record.no");
  if (typeof value === "number") {
    if (field.endsWith("Cents") || (field === "value" && (type === "AMOUNT" || type === "FIXED"))) return formatMoney(value);
    return field === "value" && type === "PERCENT" ? `${value}%` : String(value);
  }
  if (Array.isArray(value)) {
    const items = value.map((v) => formatValue(t, exists, field, v, type)).filter((v) => v !== t("format.empty"));
    return items.length ? items.join(", ") : t("format.empty");
  }
  if (typeof value === "object") {
    return Object.entries(value)
      .filter(([k]) => !HIDDEN_FIELDS.includes(k))
      .map(([k, v]) => `${fieldLabel(t, exists, k)}: ${formatValue(t, exists, k, v)}`)
      .join("; ");
  }
  const text = String(value);
  if (REASON_FIELDS.has(field) && /^[A-Z_]+$/.test(text)) return t(exists(`reasons.${text}`) ? `reasons.${text}` : "audit.values.other");
  if (field === "reason" && SYSTEM_REASONS.includes(text)) return t(`audit.values.${text}`);
  if (field === "channels" || field === "audience") return text.split(",").map((v) => code(t, exists, v)).join(", ");
  // Área do filtro da exportação: os mesmos textos da lista.
  if (field === "area" && exists(`audit.areas.${text}`)) return t(`audit.areas.${text}`);
  if (CODE_FIELDS.has(field)) return code(t, exists, text);
  // "1 06:00-12:00": dia da semana e período (turma e unidade).
  if (field === "schedule" || field === "openingHours") {
    return text
      .split("; ")
      .map((p) => p.replace(/^([1-7]) (\d\d):(\d\d)(?::\d\d)?-(\d\d):(\d\d)(?::\d\d)?$/, (_, d, h, m, h2, m2) => `${t(`agenda.weekdays.${d}`)} ${h}h${m}-${h2}h${m2}`))
      .join("; ");
  }
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return formatDate(text);
  if (/^\d{4}-\d\d-\d\dT/.test(text)) return formatDateTime(text);
  if (/^\d\d:\d\d(:\d\d)?$/.test(text)) return text.slice(0, 5).replace(":", "h");
  // O que o registro guarda sem o valor (CPF, e-mail, telefone...).
  if (/^(informad[oa]|alterad[oa])$/.test(text)) return text[0].toUpperCase() + text.slice(1);
  return text;
}
