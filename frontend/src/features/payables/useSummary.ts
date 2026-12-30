import { api, ApiError } from "@/lib/api";
import { useScopedQuery, type ApiQueryStatus } from "@/lib/useApiQuery";
import type { PayableSummary } from "./types";

// GET /payables/summary (RF-CPG-03). Sem `unitId` vale o alcance do vínculo. Mês fora do que o servidor aceita (422) vale o corrente (R10).
export function useSummary(unitId: string | undefined, month: string) {
  const path = (m: string) => `/payables/summary?${new URLSearchParams({ ...(unitId ? { unitId } : {}), ...(m ? { month: m } : {}) })}`;
  const q = useScopedQuery<PayableSummary>(
    ["payables-summary", unitId ?? "all", month],
    async () => {
      try {
        return await api<PayableSummary>(path(month));
      } catch (e) {
        if (month && e instanceof ApiError && e.status === 422) return api<PayableSummary>(path(""));
        throw e;
      }
    },
    true,
    true,
  );
  const code = q.error instanceof ApiError ? q.error.status : 0;
  const status: ApiQueryStatus = q.data !== undefined ? "ready" : q.isError ? (code === 403 ? "forbidden" : "error") : "loading";
  return { status, data: q.data, stale: q.isPlaceholderData, reload: () => void q.refetch() };
}
