import { api } from "@/lib/api";
import { useResource } from "@/features/students/useStudentRecord";
import { refreshPortalShell } from "./usePortalShell";

// Espelham PortalAnnouncements e PortalAnnouncementDetail do OpenAPI (docs/openapi.yaml). Sem contato do professor nem presença (RN-POR-06); dado financeiro só no
// aviso automático, que o servidor entrega a quem pode ver (#1288).
export type AnnouncementFilter = "ALL" | "UNREAD" | "MODALITY" | "ACADEMY" | "FINANCIAL";
export type NoticeCategory = "FINANCIAL" | "CLASS" | "REQUEST" | "GRADUATION" | "SITUATION";
/** Situação atual da cobrança do aviso automático. */
export type NoticeSituation = "OPEN" | "IN_REVIEW" | "PAID" | "CLOSED";
export interface NoticeAction {
  kind: "PAY" | "CHARGE" | "RECEIPT" | "FINANCE" | "LESSON" | "AGENDA" | "REQUESTS" | "GRADUATION" | "CONTACT";
  /** Nulo quando não há uma cobrança só (várias em aberto) ou a ação não é de cobrança. */
  chargeId: string | null;
  /** Dia da aula, só em `LESSON`. */
  date: string | null;
  studentId: string;
}
export interface AnnouncementItem {
  id: string;
  title: string;
  type: string;
  sentAt: string;
  pinned: boolean;
  unread: boolean;
  destination: { kind: "ORGANIZATION" | "UNIT" | "MODALITY" | "CLASS" | "CLASSES" | "STUDENTS"; names: string[] };
  /** Nulo no comunicado automático (a tela escreve "Sistema", RNF-46) e no aviso automático do portal (sem autor). */
  author: string | null;
  pinnedUntil: string | null;
  summary: string;
  modality: string | null;
  unit: string | null;
  origin: "ANNOUNCEMENT" | "AUTOMATIC";
  /** Só no aviso automático. */
  category: NoticeCategory | null;
}
export interface AnnouncementDetail extends AnnouncementItem {
  body: string;
  authorRole: "COORDINATOR" | "ADMINISTRATOR" | "TEACHER" | null;
  timeZone: string;
  situation: NoticeSituation | null;
  action: NoticeAction | null;
}
export interface PortalAnnouncementsData {
  reduced: boolean;
  students: { id: string; name: string; self: boolean; unreadCount: number }[];
  studentId: string;
  filter: AnnouncementFilter;
  modalityId: string | null;
  modalities: { id: string; name: string; count: number }[];
  unreadCount: number;
  allCount: number;
  academyCount: number;
  financialCount: number;
  items: AnnouncementItem[];
  page: number;
  size: number;
  total: number;
}

/** Lista de avisos do aluno escolhido (nulo: o primeiro cartão). Sem cópia local: o estado fica na URL e no servidor (D8). */
export function usePortalAnnouncements(studentId: string | null, filter: AnnouncementFilter, modalityId: string | null, page: number) {
  const q = new URLSearchParams();
  if (studentId) q.set("studentId", studentId);
  if (filter === "UNREAD" || filter === "ACADEMY" || filter === "FINANCIAL") q.set("filter", filter);
  if (filter === "MODALITY" && modalityId) {
    q.set("filter", filter);
    q.set("modalityId", modalityId);
  }
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return useResource<PortalAnnouncementsData>(`/portal/announcements${s ? `?${s}` : ""}`);
}

/** Abrir grava a leitura do aluno; o sino é relido. */
export async function openPortalAnnouncement(id: string, studentId: string | null) {
  const detail = await api<AnnouncementDetail>(`/portal/announcements/${id}/open${studentId ? `?studentId=${studentId}` : ""}`, { method: "POST" });
  refreshPortalShell();
  return detail;
}

/** Marca de "limpo" da conta (não é leitura); o sino é relido. */
export async function markAllPortalAnnouncementsRead() {
  const done = await api<{ dismissed: number }>("/portal/announcements/read-all", { method: "POST" });
  refreshPortalShell();
  return done.dismissed;
}
