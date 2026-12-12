import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

export type TextGroup = "REMINDERS" | "WELCOME" | "ANNOUNCEMENTS";

// Espelham TextModel, TextModelList e TextModelInput do OpenAPI (docs/openapi.yaml).
export interface TextPair {
  subject: string;
  body: string;
}
export interface TextModel {
  key: string;
  group: TextGroup;
  fields: string[];
  platform: TextPair;
  custom: TextPair | null;
  updatedAt: string | null;
  updatedBy: string | null;
}
export interface TextModelList {
  canManage: boolean;
  models: TextModel[];
}

// Configurações › Textos (RF-COM-03). O servidor decide quem acessa (403) e quem altera (canManage).
export function useTexts() {
  const q = useApiQuery<TextModelList>("/organization/texts");
  const status = q.status === "ready" ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" ? "loading" : "error";
  const replace = (model: TextModel) => q.setData((d) => (d ? { ...d, models: d.models.map((m) => (m.key === model.key ? model : m)) } : d));

  return {
    status,
    data: q.data,
    retry: q.reload,
    // Erros sobem (ApiError) para a tela mostrar junto do campo.
    save: async (key: string, input: TextPair) => replace(await api<TextModel>(`/organization/texts/${key}`, { method: "PUT", body: input })),
    reset: async (key: string) => {
      await api<void>(`/organization/texts/${key}`, { method: "DELETE" });
      q.setData((d) => (d ? { ...d, models: d.models.map((m) => (m.key === key ? { ...m, custom: null, updatedAt: null, updatedBy: null } : m)) } : d));
    },
  } as const;
}
