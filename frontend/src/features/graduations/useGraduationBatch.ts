import { api } from "@/lib/api";
import type { BatchAction } from "./graduationStep";

interface Choice {
  id: string;
  name: string;
}
export interface BatchLevel extends Choice {
  color: string;
  secondaryColor: string | null;
  position: number;
  maxDegree: number;
}
export interface BatchStudent {
  id: string;
  name: string;
  current: { levelId: string; degree: number; achievedOn: string | null };
}
// Espelha GraduationBatchContext do OpenAPI (RF-GRA-03).
export interface BatchContext {
  class: Choice & { unitId: string };
  modality: Choice;
  today: string;
  notifyDefault: boolean;
  levels: BatchLevel[];
  teachers: Choice[];
  students: BatchStudent[];
}
export interface BatchBody {
  classId: string;
  achievedOn: string;
  teacherId: string;
  notify: boolean;
  items: { studentId: string; fromLevelId: string; fromDegree: number; action: BatchAction }[];
}

/** Grava o lote inteiro ou nada (RN-GRA-13). */
export const registerBatch = (body: BatchBody) => api<{ ids: string[] }>("/graduations/batch", { method: "POST", body });
