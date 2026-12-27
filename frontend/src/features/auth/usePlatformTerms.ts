import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelha PlatformTerms do OpenAPI (RF-PNL-07).
export interface PlatformPending {
  kind: "TERMS" | "DPA";
  version: number;
  body: string;
}

export function usePlatformTerms(enabled = true) {
  const { status, data, reload } = useApiQuery<{ items: PlatformPending[] }>(enabled ? "/organization/platform-terms" : null);
  return {
    status: status === "idle" ? ("loading" as const) : status,
    data,
    retry: reload,
    accept: (pending: PlatformPending[]) =>
      api("/organization/platform-terms", { method: "POST", body: { accepted: Object.fromEntries(pending.map((p) => [p.kind, p.version])) } }),
  };
}
