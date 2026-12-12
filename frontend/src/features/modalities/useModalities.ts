import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelham Modality e ModalityRequest do OpenAPI (docs/openapi.yaml).
export interface Modality {
  id: string;
  name: string;
  active: boolean;
  canManage: boolean;
  graduationEnabled: boolean;
  levelCount: number;
  offeredUnits: string[];
  activeClasses: number;
  activeStudents: number;
}
export interface ModalityRequest {
  id: string;
  name: string;
  note: string | null;
  status: "OPEN" | "ADDED" | "DISMISSED";
  createdAt: string;
}

// Catálogo com a situação da organização e pedidos de Configurações › Modalidades (RF-MOD-01). O servidor decide quem acessa (403).
export function useModalities() {
  const q = useApiQuery<Modality[]>("/modalities", false, { quiet: true }); // a escrita ajusta a linha na hora; refazer a lista por cima a desfaria
  const status = q.status === "ready" ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" || q.status === "idle" ? "loading" : "error";
  const patch = (fn: (items: Modality[]) => Modality[]) => q.setData((d) => (d ? fn(d) : d));

  return {
    status,
    items: q.data,
    retry: q.reload,
    // Erros sobem (ApiError) para a tela explicar; a lista passa a mostrar a situação nova.
    setActive: async (id: string, active: boolean) => {
      const updated = await api<Modality>(`/modalities/${id}/activation`, { method: "PUT", body: { active } });
      patch((items) => items.map((m) => (m.id === id ? updated : m)));
    },
    // Depois de salvar a graduação, a linha passa a refletir o interruptor sem recarregar a lista.
    setGraduationEnabled: (id: string, graduationEnabled: boolean, levelCount: number) =>
      patch((items) => items.map((m) => (m.id === id ? { ...m, graduationEnabled, levelCount } : m))),
    sendRequest: async (name: string, note: string) => {
      // RN-MOD-04: o pedido só é enviado; a plataforma o lê no painel dela (a tela não lista pedidos).
      await api<ModalityRequest>("/modalities/requests", { method: "POST", body: { name, note: note || null } });
    },
  } as const;
}
