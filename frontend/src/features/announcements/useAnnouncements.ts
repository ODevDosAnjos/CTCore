import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { Page, Query } from "@/components/query/QueryPage";
import type { AnnouncementCreated, AnnouncementDailyLimit, AnnouncementDraft, AnnouncementEditable, AnnouncementItem, AnnouncementList, AnnouncementPreview, AnnouncementTargets, AnnouncementTemplates } from "./types";

// Ordem da tela ("campo" ou "-campo") -> sort da rota; sem escolha vale o padrão do servidor (mais recente primeiro).
const sortOf = (ordem: string) => (ordem ? `${ordem.replace(/^-/, "")},${ordem.startsWith("-") ? "desc" : "asc"}` : "date,desc");

// Sem período escolhido vale "Últimos 30 dias" (canvas): o início é 30 dias antes de hoje; o fim fica aberto, para o agendado futuro aparecer.
const last30 = () => new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

// Query da tela (RNF-27) -> GET /announcements; erro sobe com o status (403 vira "sem permissão").
export async function fetchAnnouncements(q: Query): Promise<Page<AnnouncementItem>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho), sort: sortOf(q.ordem) });
  for (const k of ["from", "to", "authorId", "unitId", "modalityId", "classId", "type"]) if (q.filtros[k]) p.set(k, q.filtros[k]);
  if (!q.filtros.from && !q.filtros.to) p.set("from", last30());
  const data = await api<AnnouncementList>(`/announcements?${p}`);
  return { rows: data.items, total: data.total };
}

// RN-COM-06: só o agendado se cancela; o enviado volta 409.
export const cancelAnnouncement = (id: string) => api<void>(`/announcements/${id}`, { method: "DELETE" });

// Issue 1112 (RN-COM-06): o agendado para editar e a gravação que o substitui inteiro.
export const fetchAnnouncement = (id: string) => api<AnnouncementEditable>(`/announcements/${id}`);
export const updateAnnouncement = (id: string, draft: AnnouncementDraft) => api<AnnouncementPreview>(`/announcements/${id}`, { method: "PUT", body: draft });

// RF-COM-02: destinos que o perfil pode escolher, prévia (não grava), criação e imagem (enviada antes, o comunicado guarda só o nome).
export const fetchTargets = () => api<AnnouncementTargets>("/announcements/targets");
export const fetchTemplates = () => api<{ templates: AnnouncementTemplates }>("/announcements/templates").then((r) => r.templates);
// Issue 658 (D5): autores que a pessoa pode filtrar, no alcance da lista.
export const fetchAuthors = () => api<{ items: { id: string; name: string }[] }>("/announcements/authors").then((r) => r.items);
export const previewAnnouncement = (draft: AnnouncementDraft) => api<AnnouncementPreview>("/announcements/preview", { method: "POST", body: draft });
export const createAnnouncement = (draft: AnnouncementDraft) => api<AnnouncementCreated>("/announcements", { method: "POST", body: draft });

// RN-COM-07: quantos comunicados a unidade (e, só para o Coordenador, a organização) já usou hoje do limite diário.
export const fetchDailyLimit = (unitId?: string) => api<AnnouncementDailyLimit>(`/announcements/daily-limit${unitId ? `?unitId=${unitId}` : ""}`);

// Uso do limite do dia da unidade; sem unidade (todas) não consulta. A escrita (cancelar) invalida e a consulta é refeita. Erro: sem contagem, a tela segue sem faixa.
export function useDailyLimit(unitId: string | undefined) {
  const q = useApiQuery<AnnouncementDailyLimit>(unitId ? `/announcements/daily-limit?unitId=${unitId}` : null);
  return unitId && q.data?.unit.id === unitId ? q.data : null;
}
