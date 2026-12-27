import { useMemo } from "react";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { Page, Query } from "@/components/query/QueryPage";

// Espelham TeacherRow do OpenAPI (docs/openapi.yaml). Telefone e e-mail nunca vêm na lista (RN-PRO-04).
export interface Teacher {
  id: string;
  name: string;
  photoUrl: string | null;
  modalities: { id: string; name: string; levelId: string | null; level: string | null; degree: number | null; levelColor: string | null; levelSecondaryColor: string | null }[];
  units: { id: string; name: string }[];
  classCount: number;
  status: "ACTIVE" | "INACTIVE";
  directoryConsent: boolean;
  access: "NONE" | "PENDING" | "ACTIVE" | "ENDED";
}
interface Choice {
  id: string;
  name: string;
}

export const ALL_STATUS = "ALL";

// Query da tela (RNF-27) -> GET /teachers. A ordem "name" ou "-name" vira sort=name,asc|desc; erro sobe com o status (403 vira "sem permissão").
export async function fetchTeachers(q: Query, unitId?: string): Promise<Page<Teacher>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  if (q.q) p.set("q", q.q);
  if (q.ordem) p.set("sort", q.ordem.startsWith("-") ? "name,desc" : "name,asc");
  // "ALL" é o "Todos" da situação (sem ele a tela abre em Ativos): não vai para a API.
  for (const [k, v] of Object.entries(q.filtros)) if (v !== ALL_STATUS) p.set(k, v);
  if (unitId) p.set("unitId", unitId);
  const data = await api<{ items: Teacher[]; total: number; counts: { active: number; withAccess: number } }>(`/teachers?${p}`);
  return { rows: data.items, total: data.total, counts: data.counts };
}

// Opções dos filtros: modalidades ativas da organização e unidades ao alcance. Falha deixa a lista vazia; a lista de professores segue.
const NO_CHOICES: Choice[] = [];
export function useTeacherFilterOptions() {
  const m = useApiQuery<(Choice & { active: boolean })[]>("/modalities").data;
  const u = useApiQuery<{ units: Choice[] }>("/units/reachable").data;
  return useMemo(() => ({ modalities: m?.filter((x) => x.active) ?? NO_CHOICES, units: u?.units ?? NO_CHOICES }), [m, u]);
}

export interface TeacherPersonal {
  cpf: string | null;
  postalCode: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
}

// Espelha TeacherDetail do OpenAPI (RF-PRO-02). Contato só vem aqui; classes (titular e auxiliar) e upcomingClasses (aula avulsa com classId nulo) vêm da agenda.
export interface TeacherDetail extends TeacherPersonal {
  id: string;
  name: string;
  photoUrl: string | null;
  bio: string | null;
  email: string | null;
  phone: string | null;
  directoryConsent: boolean;
  consentDeclaredByManagement: boolean;
  status: "ACTIVE" | "INACTIVE";
  modalities: Teacher["modalities"];
  units: Teacher["units"];
  classes: { id: string; name: string; role: "HEAD" | "ASSISTANT"; modalityId: string; unitName: string; schedule: { weekday: number; startsAt: string; endsAt: string }[] }[];
  upcomingClasses: { classId: string | null; name: string; startsAt: string }[];
  substitutions: { classId: string; name: string; startsAt: string }[];
  lastAccessAt: string | null;
  access: Teacher["access"];
  // Falso para quem não alcança todas as unidades dele: e-mail e CPF só de leitura.
  canChangeIdentity: boolean;
  management: TeacherManagement;
  // RN-PRO-10: nulo para quem não é Coordenador.
  remuneration: TeacherRemuneration | null;
  lastChange?: { at: string; by: string | null };
}

// RN-ACE-27: a chave "Também faz gestão nesta unidade", uma por unidade do professor ao alcance de quem lê; só o Coordenador muda (canChange).
export interface TeacherManagement {
  canChange: boolean;
  units: { unitId: string; name: string; enabled: boolean; invitePending: boolean }[];
}

export const grantAccess = (id: string, unitIds: string[]) => api<TeacherDetail>(`/teachers/${id}/access`, { method: "POST", body: { unitIds } });
export const resendTeacherInvite = (id: string) => api<void>(`/teachers/${id}/access/resend`, { method: "POST" });

export function useTeacher(id: string) {
  const q = useApiQuery<TeacherDetail>(`/teachers/${id}`);
  return {
    status: q.status === "idle" ? "loading" : q.status,
    teacher: q.data,
    retry: q.reload,
    refresh: q.refresh,
  } as const;
}

export interface TeacherRemuneration {
  kind: "NONE" | "FIXED" | "VARIABLE";
  amountCents: number | null;
  dueDay: number | null;
  unitId: string | null;
}

export interface TeacherInput extends Partial<TeacherPersonal> {
  name: string;
  email: string | null;
  phone: string | null;
  bio: string | null;
  directoryConsent: boolean;
  consentDeclaredByManagement: boolean;
  unitIds: string[];
  // Só o Coordenador envia; ausente, não muda.
  remuneration?: TeacherRemuneration;
  modalities: { modalityId: string; levelId: string | null; degree: number | null }[];
}
export interface TeacherOptions {
  modalities: { id: string; name: string; graduationEnabled: boolean; levels: { id: string; name: string; maxDegree: number }[] }[];
}

export const createTeacher = (input: TeacherInput) => api<TeacherDetail>("/teachers", { method: "POST", body: input });
// 204 (sem corpo): o Administrador tirou o professor de todas as unidades dele e deixou de alcançar o cadastro (RN-PRO-05).
export const updateTeacher = (id: string, input: TeacherInput) => api<TeacherDetail | undefined>(`/teachers/${id}`, { method: "PUT", body: input });
export const uploadTeacherPhoto = (id: string, photo: Blob) => {
  const form = new FormData();
  form.append("file", photo, "foto.png");
  return api<TeacherDetail>(`/teachers/${id}/photo`, { method: "PUT", body: form });
};
export const removeTeacherPhoto = (id: string) => api<TeacherDetail>(`/teachers/${id}/photo`, { method: "DELETE" });

// Opções do formulário (modalidades ativas e níveis). Só carrega com o formulário aberto.
export function useTeacherOptions(enabled: boolean) {
  const q = useApiQuery<TeacherOptions>(enabled ? "/teachers/options" : null);
  return { status: q.status === "ready" ? "ready" : q.status === "loading" || q.status === "idle" ? "loading" : "error", options: q.data, retry: q.reload } as const;
}

export interface DeactivationPreview {
  headClasses: { id: string; name: string; role: "HEAD"; unitName: string; candidates: { id: string; name: string }[] }[];
  assistantClasses: { id: string; name: string; role: "ASSISTANT"; unitName: string }[];
  canDeactivate: boolean;
  blockedBy: "INACTIVE" | "OUT_OF_REACH" | "MANAGEMENT" | "LAST_ADMINISTRATOR" | null;
  managementUnits: Choice[];
  // De quem é o acesso de gestão, só quando ele foi achado pelo e-mail do cadastro.
  managementName: string | null;
  unitsWithoutAdministrator: Choice[];
  coordinator: boolean;
}
export const fetchDeactivationPreview = (id: string) => api<DeactivationPreview>(`/teachers/${id}/deactivation`);
export const deactivateTeacher = (id: string, body: { reason: string; reasonText?: string; replacements?: { classId: string; teacherId: string }[] }) => api<TeacherDetail>(`/teachers/${id}/deactivate`, { method: "POST", body });

// Espelha o resumo de GET /teachers/{id}/access-removal (RN-PRO-02): unidades que perdem o acesso, as que ficam e se o acesso acaba.
export interface AccessRemoval {
  removed: { id: string; name: string }[];
  kept: { id: string; name: string }[];
  endsAccess: boolean;
}
export const fetchAccessRemoval = (id: string) => api<AccessRemoval>(`/teachers/${id}/access-removal`);
export const removeTeacherAccess = (id: string) => api<TeacherDetail>(`/teachers/${id}/access`, { method: "DELETE" });

export const setTeacherManagement = (id: string, unitId: string, enabled: boolean) =>
  api<TeacherDetail>(`/teachers/${id}/units/${unitId}/management`, { method: "PUT", body: { enabled } });
