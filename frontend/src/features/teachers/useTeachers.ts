import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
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
export function useTeacherFilterOptions() {
  const [options, setOptions] = useState<{ modalities: Choice[]; units: Choice[] }>({ modalities: [], units: [] });
  useEffect(() => {
    let alive = true;
    Promise.all([
      api<(Choice & { active: boolean })[]>("/modalities"),
      api<{ units: Choice[] }>("/units/reachable"),
    ]).then(
      ([m, u]) => alive && setOptions({ modalities: m.filter((x) => x.active), units: u.units }),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  return options;
}

// CPF e endereço opcionais do professor (RF-PRO-03, RN-PRO-04): só a gestão os vê, no detalhe e nas respostas de POST e PUT.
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
  management: TeacherManagement;
}

// RN-ACE-27: a chave "Também faz gestão nesta unidade", uma por unidade do professor ao alcance de quem lê; só o Coordenador muda (canChange).
export interface TeacherManagement {
  canChange: boolean;
  units: { unitId: string; name: string; enabled: boolean; invitePending: boolean }[];
}

export const grantAccess = (id: string, unitIds: string[]) => api<TeacherDetail>(`/teachers/${id}/access`, { method: "POST", body: { unitIds } });
export const resendTeacherInvite = (id: string) => api<void>(`/teachers/${id}/access/resend`, { method: "POST" });

type Loaded = { tick: number; id: string; teacher?: TeacherDetail; failure?: "forbidden" | "notFound" | "error" };

// Painel do professor. O servidor decide o alcance: 403 vira "sem permissão" e 404 "não encontrado".
export function useTeacher(id: string) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<Loaded>();
  useEffect(() => {
    let alive = true;
    api<TeacherDetail>(`/teachers/${id}`).then(
      (teacher) => alive && setDone({ tick, id, teacher }),
      (e) => alive && setDone({ tick, id, failure: e instanceof ApiError && e.status === 403 ? "forbidden" : e instanceof ApiError && e.status === 404 ? "notFound" : "error" }),
    );
    return () => {
      alive = false;
    };
  }, [id, tick]);
  const current = done?.tick === tick && done.id === id ? done : undefined;
  return {
    status: !current ? "loading" : (current.failure ?? "ready"),
    teacher: current?.teacher,
    retry: () => setTick((n) => n + 1),
    // Recarrega sem passar por "carregando" (depois de dar acesso ou reenviar).
    refresh: async () => setDone({ tick, id, teacher: await api<TeacherDetail>(`/teachers/${id}`) }),
  } as const;
}

// Espelham TeacherInput e TeacherOptions do OpenAPI (RF-PRO-03).
export interface TeacherInput extends Partial<TeacherPersonal> {
  name: string;
  email: string | null;
  phone: string | null;
  bio: string | null;
  directoryConsent: boolean;
  consentDeclaredByManagement: boolean;
  unitIds: string[];
  modalities: { modalityId: string; levelId: string | null; degree: number | null }[];
}
export interface TeacherOptions {
  modalities: { id: string; name: string; graduationEnabled: boolean; levels: { id: string; name: string; maxDegree: number }[] }[];
}

export const createTeacher = (input: TeacherInput) => api<TeacherDetail>("/teachers", { method: "POST", body: input });
export const updateTeacher = (id: string, input: TeacherInput) => api<TeacherDetail>(`/teachers/${id}`, { method: "PUT", body: input });
export const uploadTeacherPhoto = (id: string, photo: Blob) => {
  const form = new FormData();
  form.append("file", photo, "foto.png");
  return api<TeacherDetail>(`/teachers/${id}/photo`, { method: "PUT", body: form });
};
export const removeTeacherPhoto = (id: string) => api<TeacherDetail>(`/teachers/${id}/photo`, { method: "DELETE" });

// Opções do formulário (modalidades ativas e níveis). Só carrega com o formulário aberto.
export function useTeacherOptions(enabled: boolean) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<{ tick: number; options?: TeacherOptions }>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    api<TeacherOptions>("/teachers/options").then(
      (options) => alive && setDone({ tick, options }),
      () => alive && setDone({ tick }),
    );
    return () => {
      alive = false;
    };
  }, [enabled, tick]);
  const current = done?.tick === tick ? done : undefined;
  return { status: !current ? "loading" : current.options ? "ready" : "error", options: current?.options, retry: () => setTick((n) => n + 1) } as const;
}

// Espelha TeacherDeactivationPreview do OpenAPI (RF-PRO-04): turmas que ficarão sem titular (com os candidatos a novo titular), as de auxiliar e se quem chama pode inativar.
export interface DeactivationPreview {
  headClasses: { id: string; name: string; role: "HEAD"; unitName: string; candidates: { id: string; name: string }[] }[];
  assistantClasses: { id: string; name: string; role: "ASSISTANT"; unitName: string }[];
  canDeactivate: boolean;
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
