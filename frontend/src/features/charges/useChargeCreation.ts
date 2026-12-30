import { api } from "@/lib/api";
import type { ChargeRow, OneOffBatchInput, OneOffBatchResult, OneOffInput } from "./types";

// RN-COB-11: cobrança avulsa; o requestId vira o id da cobrança, então repetir o envio não duplica.
export const createOneOff = (studentId: string, body: OneOffInput) => api<ChargeRow>(`/students/${studentId}/charges`, { method: "POST", body });

// Issue 1279: uma cobrança por aluno, tudo ou nada; o mesmo requestId com os mesmos dados não cria de novo.
export const createOneOffBatch = (body: OneOffBatchInput) => api<OneOffBatchResult>("/charges/one-off", { method: "POST", body });
