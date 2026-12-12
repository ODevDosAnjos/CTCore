import { useRef } from "react";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { LastChangeValue } from "@/components/LastChange";

// Espelham AgeRange e AgeRangeList do OpenAPI (docs/openapi.yaml).
export interface AgeRange {
  id: string;
  name: string;
  minAge: number;
  maxAge: number | null;
  usedIn: { count: number; names: string[] };
}
export interface AgeRangeInput {
  name: string;
  minAge: number;
  maxAge: number | null;
}
interface Listing {
  canManage: boolean;
  items: AgeRange[];
  lastChange: LastChangeValue | null;
}

// Faixas etárias de Configurações › Faixas etárias (RF-MOD-04). O servidor decide quem acessa (403) e quem altera (canManage).
export function useAgeRanges() {
  // Depois de gravar, a lista ja reflete a mudanca; a busca que a escrita dispara so traz lastChange e canManage.
  const edited = useRef(false);
  const q = useApiQuery<Listing>("/age-ranges", false, {
    merge: (old, next) => {
      const keep = edited.current && old;
      edited.current = false;
      return keep ? { ...next, items: old.items } : next;
    },
  });
  const status = q.status === "ready" ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" || q.status === "idle" ? "loading" : "error";
  const sort = (items: AgeRange[]) => [...items].sort((a, b) => a.minAge - b.minAge || a.name.localeCompare(b.name));
  const change = (fn: (items: AgeRange[]) => AgeRange[]) => {
    q.setData((d) => (d ? { ...d, items: sort(fn(d.items)) } : d));
    edited.current = true; // depois do ajuste: setData também passa pelo merge
  };

  return {
    status,
    items: q.data?.items,
    canManage: q.data?.canManage ?? false,
    lastChange: q.data?.lastChange ?? null,
    retry: q.reload,
    // Erros sobem (ApiError) para a janela mostrar; a lista reflete a mudança na hora e a busca que a escrita dispara traz a última alteração.
    create: async (input: AgeRangeInput) => {
      const created = await api<AgeRange>("/age-ranges", { method: "POST", body: input });
      change((items) => [...items, created]);
    },
    update: async (id: string, input: AgeRangeInput) => {
      const updated = await api<AgeRange>(`/age-ranges/${id}`, { method: "PUT", body: input });
      change((items) => items.map((r) => (r.id === id ? updated : r)));
    },
    remove: async (id: string) => {
      await api<void>(`/age-ranges/${id}`, { method: "DELETE" });
      change((items) => items.filter((r) => r.id !== id));
    },
  } as const;
}
