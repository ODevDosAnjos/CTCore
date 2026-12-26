import { api } from "@/lib/api";
import type { ChargeRow, OneOffInput } from "./types";

// RN-COB-11: cobrança avulsa; o requestId vira o id da cobrança, então repetir o envio não duplica.
export const createOneOff = (studentId: string, body: OneOffInput) => api<ChargeRow>(`/students/${studentId}/charges`, { method: "POST", body });
