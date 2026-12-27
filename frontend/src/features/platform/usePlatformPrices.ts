import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/lib/useApiQuery";
import { writePlatform } from "./platformWrite";

// Espelha PlatformPrices e PlatformPriceInput do OpenAPI (RF-PNL-06).
export interface PriceValues {
  baseCents: number;
  seatCents: number;
}
export interface ScheduledPrice extends PriceValues {
  id: string;
  effectiveFrom: string;
  announcedAt: string;
}
export interface PlatformPrices {
  current: PriceValues & { effectiveFrom: string | null };
  scheduled: ScheduledPrice | null;
}
export type PriceInput = PriceValues & { effectiveFrom: string };

export function usePlatformPrices() {
  const q = useApiQuery<PlatformPrices>("/platform/prices");
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}

/** Programa e cancela; o erro (WriteError) traz o texto da janela e o de cada campo. Quem chama recarrega a tela. */
export function usePlatformPriceActions() {
  const { t } = useTranslation();
  return {
    schedule: (body: PriceInput) => writePlatform(t, "price", "/platform/prices", "POST", body),
    cancel: (id: string) => writePlatform(t, "price", `/platform/prices/${id}`, "DELETE"),
  };
}
