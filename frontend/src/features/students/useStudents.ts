import { useMemo } from "react";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { Page, Query } from "@/components/query/QueryPage";
import type { StudentList, StudentRow } from "./types";

interface Choice {
  id: string;
  name: string;
}

// Query da tela (RNF-27) -> GET /students. `ordem` é a coluna do endereço ("name", "-createdAt"); sem ela vale a criação, a mais recente primeiro (RNF-51).
// Erro sobe com o status (403 vira "sem permissão").
export async function fetchStudents(q: Query, unitId?: string): Promise<Page<StudentRow>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  if (q.ordem) p.set("sort", `${q.ordem.replace(/^-/, "")},${q.ordem.startsWith("-") ? "desc" : "asc"}`);
  if (q.q) p.set("q", q.q);
  for (const [k, v] of Object.entries(q.filtros)) p.set(k, v);
  if (unitId) p.set("unitId", unitId);
  const data = await api<StudentList>(`/students?${p}`);
  return { rows: data.items, total: data.total, counts: data.counts };
}

// Opções dos filtros: unidades ao alcance, faixas etárias, modalidades e turmas ativas. Cada uma falha sozinha (fica vazia); a lista de alunos segue.
export function useStudentFilterOptions() {
  const u = useApiQuery<{ units: Choice[] }>("/units/reachable").data;
  const r = useApiQuery<{ items: Choice[] }>("/age-ranges").data;
  const m = useApiQuery<(Choice & { active: boolean })[]>("/modalities").data;
  const c = useApiQuery<{ items: Choice[] }>("/classes?size=100&status=ACTIVE").data;
  return useMemo(() => ({ units: u?.units ?? [], ageRanges: r?.items ?? [], modalities: (m ?? []).filter((x) => x.active), classes: c?.items ?? [] }), [u, r, m, c]);
}
