import { useApiQuery } from "@/lib/useApiQuery";

// Espelha ActivePlatformNotice do OpenAPI (RF-PNL-08): só o que a faixa precisa.
export interface ActiveNotice {
  id: string;
  title: string;
  text: string;
  important: boolean;
}

export const useActiveNotices = () => useApiQuery<ActiveNotice[]>("/notices/active");
