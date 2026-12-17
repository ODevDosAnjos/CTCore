import raw from "./novidades.json";
import { isCalendarDate } from "@/lib/format";
import { menuGroups } from "@/routes";

// RF-AJU-04: conteúdo de Novidades e Em breve, de um arquivo versionado (novidades.json), editado por PR até o Painel existir.
export interface NewsNote {
  id: string;
  date: string;
  area: string;
  title: string;
  text: string;
}
export interface UpcomingItem {
  id: string;
  area: string;
  title: string;
  text: string;
}
export interface NewsContent {
  novidades: NewsNote[];
  emBreve: UpcomingItem[];
}

/** Ids de área aceitos: os grupos do menu mais `other` (D6). */
export const NEWS_AREAS: string[] = [...menuGroups.map((g) => g.id), "other"];

const text = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** Valida o conteúdo e devolve as notas da mais recente para a mais antiga; lança se o arquivo estiver quebrado. */
export function parseContent(input: unknown): NewsContent {
  const c = input as { novidades?: Record<string, unknown>[]; emBreve?: Record<string, unknown>[] } | null;
  if (!c || !Array.isArray(c.novidades) || !Array.isArray(c.emBreve)) throw new Error("conteúdo inválido");
  const ids = new Set<string>();
  const check = (i: Record<string, unknown>, dated: boolean) => {
    if (!text(i.id) || ids.has(i.id)) throw new Error(`id inválido ou repetido: ${String(i.id)}`);
    ids.add(i.id);
    if (!text(i.title) || !text(i.text) || !NEWS_AREAS.includes(i.area as string)) throw new Error(`item inválido: ${i.id}`);
    if (dated && !(isCalendarDate(i.date) && new Date(`${i.date}T00:00:00Z`).toISOString().startsWith(i.date))) throw new Error(`data inválida: ${i.id}`);
  };
  c.novidades.forEach((i) => check(i, true));
  c.emBreve.forEach((i) => check(i, false));
  const novidades = [...(c.novidades as unknown as NewsNote[])].sort((a, b) => b.date.localeCompare(a.date));
  return { novidades, emBreve: c.emBreve as unknown as UpcomingItem[] };
}

export const newsContent: NewsContent = parseContent(raw);

/** Data da nota mais recente; vazio sem notas. */
export const latestDate = (content: NewsContent): string | null => content.novidades[0]?.date ?? null;

/** Há nota mais recente que a marca de visto da conta (datas AAAA-MM-DD comparam como texto). */
export function hasUnseen(content: NewsContent, seenUntil?: string | null): boolean {
  const latest = latestDate(content);
  return !!latest && (!seenUntil || seenUntil < latest);
}
