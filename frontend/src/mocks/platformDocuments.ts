// RF-PNL-07: modelos de termos e políticas em memória, com as regras do servidor (só o Dono; versões imutáveis; aceite do Coordenador a partir da versão 2).
import textos from "@/site/textos.pt-BR.json";
import { EMAIL_KINDS, LEGAL_KINDS, type DocumentKind, type PlatformDocument } from "@/features/platform/usePlatformDocuments";

type Out = { status: number; body?: unknown };

const sections = (key: "termos" | "privacidade") => textos[key].secoes.map((s) => `## ${s.titulo}\n\n${s.texto}`).join("\n\n");
const SEEDED = "2026-09-01T15:00:00Z";
const EMAIL_FIELDS: Record<string, string[]> = {
  WELCOME: ["nome", "unidade"],
  ANNOUNCEMENT_CANCELED_CLASS: ["unidade", "turma", "data", "horario"],
  ANNOUNCEMENT_TEACHER_CHANGE: ["unidade", "turma", "data"],
  ANNOUNCEMENT_SCHEDULE_CHANGE: ["unidade", "turma", "data", "horario"],
  ANNOUNCEMENT_NO_CLASS_DAY: ["unidade", "periodo", "motivo"],
  ANNOUNCEMENT_GENERAL: ["unidade"],
};

const initial = (): Record<DocumentKind, PlatformDocument> => {
  const bodies: Record<string, string> = {
    TERMS: sections("termos"),
    DPA: "## 1. Partes e papéis\n\nA academia é a controladora dos dados dos seus alunos; o ctcore é o operador.",
    PRIVACY: sections("privacidade"),
    ENROLLMENT: "TERMO DE MATRÍCULA\n\nAo matricular-se, o aluno declara conhecer e aceitar o regulamento da academia.",
    IMAGE_USE: "TERMO DE USO DE IMAGEM\n\nO aluno autoriza a academia a registrar e usar fotos e vídeos das aulas.",
  };
  return Object.fromEntries(
    [...LEGAL_KINDS, ...EMAIL_KINDS].map((kind) => {
      const email = kind in EMAIL_FIELDS;
      const seeded = kind === "TERMS" || kind === "DPA" || kind === "PRIVACY";
      return [kind, { kind, version: 1, publishedAt: seeded ? SEEDED : null, subject: email ? "Aviso" : null, body: email ? "Aviso da {unidade}." : bodies[kind], fields: EMAIL_FIELDS[kind] ?? [] }];
    }),
  ) as Record<DocumentKind, PlatformDocument>;
};

let documents = initial();
let accepted = new Set<string>();

export const resetPlatformDocuments = () => {
  documents = initial();
  accepted = new Set();
};
export const documentVersion = (kind: DocumentKind) => documents[kind].version;
/** Publica direto (testes e cenários). */
export function setMockDocumentVersion(kind: DocumentKind, version: number, body = documents[kind].body) {
  documents[kind] = { ...documents[kind], version, body, publishedAt: new Date().toISOString() };
}

const fail = (status: number, code: string, field?: string): Out => ({ status, body: { code, message: code, changed: false, fields: field ? [{ field, message: code }] : [], traceId: "t" } });

export function platformDocuments(role: string | undefined, method: string, kind: string | null, body: Record<string, unknown>): Out {
  if (role !== "OWNER") return fail(403, "FORBIDDEN");
  if (!kind) return { status: 200, body: { items: Object.values(documents).map(({ kind, version, publishedAt }) => ({ kind, version, publishedAt })) } };
  const current = documents[kind as DocumentKind];
  if (!current) return fail(404, "NOT_FOUND");
  if (method === "GET") return { status: 200, body: current };
  if (body.baseVersion !== current.version) return fail(409, "TERMS_VERSION_CONFLICT");
  const text = String(body.body ?? "").trim();
  const subject = current.subject === null ? null : String(body.subject ?? "").trim();
  if (subject === "") return fail(400, "VALIDATION_ERROR", "subject");
  if ((current.subject === null && text.length < 20) || (text === current.body && subject === current.subject)) return fail(400, "VALIDATION_ERROR", "body");
  documents[current.kind] = { ...current, version: current.version + 1, publishedAt: new Date().toISOString(), body: text, subject };
  return { status: 201, body: documents[current.kind] };
}

export function publicDocument(kind: string): Out {
  if (kind !== "TERMS" && kind !== "DPA" && kind !== "PRIVACY") return fail(404, "NOT_FOUND");
  const { version, publishedAt, body } = documents[kind];
  return { status: 200, body: { kind, version, publishedAt, body } };
}

export function platformTerms(role: string | undefined, account: string, method: string, body: Record<string, unknown>): Out {
  if (role !== "COORDINATOR") return fail(403, "FORBIDDEN");
  const pending = () =>
    (["TERMS", "DPA"] as const)
      .filter((k) => documents[k].version > 1 && !accepted.has(`${account}:${k}:${documents[k].version}`))
      .map((k) => ({ kind: k, version: documents[k].version, body: documents[k].body }));
  if (method === "POST") {
    const sent = (body.accepted ?? {}) as Record<string, number>;
    const items = pending();
    const missing = items.find((p) => sent[p.kind] === undefined);
    if (missing) return fail(400, "VALIDATION_ERROR", `accepted.${missing.kind}`);
    if (Object.entries(sent).some(([k, v]) => documents[k as DocumentKind]?.version !== v)) return fail(409, "TERMS_VERSION_CONFLICT");
    items.forEach((p) => accepted.add(`${account}:${p.kind}:${p.version}`));
  }
  return { status: 200, body: { items: pending() } };
}
