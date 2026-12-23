import { useResource } from "@/features/students/useStudentRecord";
import type { DailyReceipts } from "./types";

// Sem unidade escolhida (ou com período recusado na tela) não há pedido; sem datas, o servidor responde com o hoje da unidade (issue 652).
export const useDailyReceipts = (unitId: string | null, from: string, to: string, enabled = true) =>
  useResource<DailyReceipts>(unitId && enabled ? `/billing/daily-receipts?unitId=${unitId}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}` : null);
