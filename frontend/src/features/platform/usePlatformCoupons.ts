import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/lib/useApiQuery";
import { writePlatform } from "./platformWrite";

// Espelha Coupon e CouponInput do OpenAPI (RF-PNL-12).
export type CouponStatus = "ACTIVE" | "INACTIVE" | "EXPIRED" | "EXHAUSTED";
export interface Coupon {
  id: string;
  code: string;
  kind: "PERCENT" | "FIXED";
  value: number;
  cyclesTotal: number | null;
  validUntil: string | null;
  maxUses: number | null;
  status: CouponStatus;
  locked: boolean;
  organizations: { id: string; name: string }[];
}
export type CouponInput = Pick<Coupon, "code" | "kind" | "value" | "cyclesTotal" | "validUntil" | "maxUses">;

export function usePlatformCoupons() {
  const q = useApiQuery<Coupon[]>("/platform/coupons");
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}

/** Cria, edita e desativa; o erro (WriteError) traz o texto da janela e o de cada campo. Quem chama recarrega a lista. */
export function usePlatformCouponActions() {
  const { t } = useTranslation();
  return {
    create: (body: CouponInput) => writePlatform(t, "coupon", "/platform/coupons", "POST", body),
    update: (id: string, body: CouponInput) => writePlatform(t, "coupon", `/platform/coupons/${id}`, "PUT", body),
    deactivate: (id: string) => writePlatform(t, "coupon", `/platform/coupons/${id}/deactivation`, "POST"),
  };
}
