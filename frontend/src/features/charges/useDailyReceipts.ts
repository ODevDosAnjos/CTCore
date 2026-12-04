import { useResource } from "@/features/students/useStudentRecord";
import type { DailyReceipts } from "./types";

// Sem unidade escolhida não há pedido (a rota exige `unitId`); sem data, o servidor responde com o hoje da unidade (issue 652).
export const useDailyReceipts = (unitId: string | null, date: string) =>
  useResource<DailyReceipts>(unitId ? `/billing/daily-receipts?unitId=${unitId}${date ? `&date=${date}` : ""}` : null);
