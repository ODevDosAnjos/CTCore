import { useState } from "react";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelham UnitModalities e UnitModality do OpenAPI (RF-MOD-03, docs/openapi.yaml).
export interface UnitModality {
  id: string;
  name: string;
  offered: boolean;
  classCount: number;
  planCount: number;
  graduationEnabled: boolean;
}
interface Listing {
  canManage: boolean;
  items: UnitModality[];
}

// Modalidades ativas da organização com a marcação da unidade escolhida. O servidor decide quem lê e quem marca (403).
export function useUnitModalities(unitId: string) {
  const q = useApiQuery<Listing>(`/units/${unitId}/modalities`);
  const status = q.status === "ready" ? "ready" : q.status === "forbidden" || q.status === "notFound" ? "forbidden" : q.status === "error" ? "error" : "loading";
  // O cache avisa a tela depois do clique; a caixa controlada precisa do valor novo no mesmo instante (o navegador a confere logo em seguida).
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const mark = (id: string, offered: boolean) => q.setData((d) => (d ? { ...d, items: d.items.map((m) => (m.id === id ? { ...m, offered } : m)) } : d));

  return {
    status,
    listing: q.data && { ...q.data, items: q.data.items.map((m) => (m.id in local ? { ...m, offered: local[m.id] } : m)) },
    retry: q.reload,
    // Efeito imediato: o interruptor muda na hora e volta ao valor anterior se o servidor recusar (o erro sobe).
    setOffered: async (id: string, offered: boolean) => {
      setLocal((l) => ({ ...l, [id]: offered }));
      mark(id, offered);
      try {
        await api<UnitModality>(`/units/${unitId}/modalities/${id}`, { method: "PUT", body: { offered } });
      } catch (e) {
        mark(id, !offered);
        throw e;
      } finally {
        setLocal((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== id)));
      }
    },
  } as const;
}
