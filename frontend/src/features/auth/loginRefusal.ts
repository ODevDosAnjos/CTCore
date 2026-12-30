import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";

/** RN-ACE-10: a hora em que a trava acaba; o aviso sai e o botão volta nela. */
export function useLockedUntil() {
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  useEffect(() => {
    if (lockedUntil === null) return;
    const id = setTimeout(() => setLockedUntil(null), Math.max(0, lockedUntil - Date.now()));
    return () => clearTimeout(id);
  }, [lockedUntil]);
  return [lockedUntil, setLockedUntil] as const;
}

/** A hora de liberação de um 429, quando é da trava; o limite de pedidos não traz hora (`NaN`). */
export const retryAtOf = (error: unknown) => (error instanceof ApiError ? Date.parse(error.fields.find((f) => f.field === "retryAt")?.message ?? "") : NaN);
