// RF-PNL-08: avisos e notas de versão da plataforma, em memória, com as regras do servidor (só o Dono; a lista reflete a ação). Dados fictícios.
import { todayIso } from "@/lib/format";

const today = todayIso; // o mesmo relógio da tela (nos casos visuais ele é fixo)
const AUDIENCES = ["COORDINATOR", "ADMINISTRATOR", "TEACHER"];
const AREAS = ["home", "operation", "people", "finance", "reports", "settings"];

export type MockNotice = { id: string; title: string; text: string; audience: string[]; important: boolean; startsOn: string; endsOn: string; status: "SCHEDULED" | "LIVE" | "ENDED"; emailSent: boolean; createdAt: string };
export type MockNote = { id: string; publishedOn: string; area: string; title: string; text: string; createdAt: string };
export type MockActiveNotice = { id: string; title: string; text: string; important: boolean };
type Out = { status: number; body?: unknown };
type Body = Record<string, unknown>;

const initialNotices = (): MockNotice[] => [
  { id: "00000000-0000-0000-0000-00000000d002", title: "Manutenção programada", text: "O sistema fica fora do ar no sábado, das 2h às 3h.", audience: ["COORDINATOR", "ADMINISTRATOR"], important: true, startsOn: "2026-10-27", endsOn: "2026-11-05", status: "LIVE", emailSent: true, createdAt: "2026-10-26T12:00:00Z" },
  { id: "00000000-0000-0000-0000-00000000d001", title: "Novidades da chamada", text: "A chamada agora mostra os alunos com aniversário na semana.", audience: ["COORDINATOR", "ADMINISTRATOR", "TEACHER"], important: false, startsOn: "2026-10-01", endsOn: "2026-10-10", status: "ENDED", emailSent: false, createdAt: "2026-09-30T12:00:00Z" },
];
const initialNotes = (): MockNote[] => [
  { id: "00000000-0000-0000-0000-00000000e002", publishedOn: "2026-10-14", area: "finance", title: "Cobranças mais claras", text: "A tela de cobranças agora mostra o motivo de cada recusa.", createdAt: "2026-10-14T12:00:00Z" },
  { id: "00000000-0000-0000-0000-00000000e001", publishedOn: "2026-10-02", area: "people", title: "Ficha do aluno mais rápida", text: "A ficha abre mais rápido e guarda a aba escolhida.", createdAt: "2026-10-02T12:00:00Z" },
];

let notices = initialNotices();
let notes = initialNotes();
let active: MockActiveNotice[] = [];
let serial = 0;

export const resetPlatformNotices = () => {
  notices = initialNotices();
  notes = initialNotes();
  active = [];
  serial = 0;
};
/** Os avisos que a gestão enxerga no topo (lista vazia por padrão: os casos das outras telas não mudam). */
export const setMockActiveNotices = (list: MockActiveNotice[]) => void (active = list);
export const platformActiveNotices = () => active;
export const platformPublishedNotes = () => notes.filter((n) => n.publishedOn <= today()).map((n) => ({ ...n }));

const fail = (status: number, code: string, field?: string): Out => ({ status, body: { code, message: code, changed: false, fields: field ? [{ field, message: code }] : [], traceId: "t" } });
const newId = (kind: string) => `00000000-0000-0000-0000-${kind}${String(++serial).padStart(10, "0")}`;
const size = (v: unknown, min: number, max: number) => typeof v === "string" && v.trim().length >= min && v.trim().length <= max;

function noticeBody(b: Body, creating: boolean): { field?: string } & Partial<Omit<MockNotice, "id" | "status" | "emailSent" | "createdAt">> {
  if (!size(b.title, 3, 120)) return { field: "title" };
  if (!size(b.text, 5, 500)) return { field: "text" };
  const audience = b.audience;
  if (!Array.isArray(audience) || audience.length === 0 || !audience.every((a) => AUDIENCES.includes(String(a)))) return { field: "audience" };
  if (typeof b.important !== "boolean") return { field: "important" };
  if (typeof b.startsOn !== "string" || (creating && b.startsOn < today())) return { field: "startsOn" };
  if (typeof b.endsOn !== "string" || b.endsOn < b.startsOn) return { field: "endsOn" };
  return { title: String(b.title).trim(), text: String(b.text).trim(), audience: AUDIENCES.filter((a) => audience.includes(a)), important: b.important, startsOn: b.startsOn, endsOn: b.endsOn };
}

const statusOf = (n: { startsOn: string; endsOn: string }) => (n.endsOn < today() ? "ENDED" : n.startsOn > today() ? "SCHEDULED" : "LIVE");

export function platformNotices(role: string | undefined, method: string, id: string | null, end: boolean, b: Body): Out {
  if (role !== "OWNER") return fail(403, "FORBIDDEN");
  if (method === "GET") return { status: 200, body: notices.map((n) => ({ ...n })) };
  if (method === "POST" && !id) {
    const c = noticeBody(b, true);
    if (c.field) return fail(400, "VALIDATION_ERROR", c.field);
    const n = { id: newId("d0"), ...(c as Required<typeof c>), status: statusOf(c as { startsOn: string; endsOn: string }), emailSent: c.important === true && statusOf(c as { startsOn: string; endsOn: string }) === "LIVE", createdAt: "2026-10-16T12:00:00Z" } as MockNotice;
    notices = [n, ...notices];
    return { status: 201, body: { id: n.id } };
  }
  const found = notices.find((n) => n.id === id);
  if (!found) return fail(404, "NOT_FOUND");
  if (found.status === "ENDED") return fail(409, "CONFLICT");
  if (end) {
    notices = notices.map((n) => (n === found ? { ...n, status: "ENDED" as const } : n));
    return { status: 204 };
  }
  const c = noticeBody(b, false);
  if (c.field) return fail(400, "VALIDATION_ERROR", c.field);
  notices = notices.map((n) => (n === found ? { ...n, ...c, status: statusOf(c as { startsOn: string; endsOn: string }), emailSent: n.emailSent || (c.important === true && statusOf(c as { startsOn: string; endsOn: string }) === "LIVE") } : n));
  return { status: 204 };
}

function noteBody(b: Body): { field?: string } & Partial<Omit<MockNote, "id" | "createdAt">> {
  if (typeof b.publishedOn !== "string" || b.publishedOn > today()) return { field: "publishedOn" };
  if (typeof b.area !== "string" || !AREAS.includes(b.area)) return { field: "area" };
  if (!size(b.title, 3, 120)) return { field: "title" };
  if (!size(b.text, 5, 1000)) return { field: "text" };
  return { publishedOn: b.publishedOn, area: b.area, title: String(b.title).trim(), text: String(b.text).trim() };
}

export function platformReleaseNotes(role: string | undefined, method: string, id: string | null, b: Body): Out {
  if (role !== "OWNER") return fail(403, "FORBIDDEN");
  const sorted = () => [...notes].sort((x, y) => (y.publishedOn + y.createdAt).localeCompare(x.publishedOn + x.createdAt));
  if (method === "GET") return { status: 200, body: sorted() };
  if (method === "POST") {
    const c = noteBody(b);
    if (c.field) return fail(400, "VALIDATION_ERROR", c.field);
    const n = { id: newId("e0"), ...(c as Required<typeof c>), createdAt: `2026-10-16T12:00:${String(serial % 60).padStart(2, "0")}Z` } as MockNote;
    notes = [n, ...notes];
    return { status: 201, body: { id: n.id } };
  }
  const found = notes.find((n) => n.id === id);
  if (!found) return fail(404, "NOT_FOUND");
  if (method === "DELETE") {
    notes = notes.filter((n) => n !== found);
    return { status: 204 };
  }
  const c = noteBody(b);
  if (c.field) return fail(400, "VALIDATION_ERROR", c.field);
  notes = notes.map((n) => (n === found ? { ...n, ...c } : n));
  return { status: 204 };
}
