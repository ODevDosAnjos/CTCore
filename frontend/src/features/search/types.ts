// Espelha SearchResult do OpenAPI (RF-BUS-01). O CPF nunca vem na resposta.
export type SearchPersonType = "STUDENT" | "GUARDIAN" | "TEACHER";

export interface SearchPerson {
  type: SearchPersonType;
  id: string;
  name: string;
  photoUrl: string | null;
  unitName: string | null;
  /** Só do aluno. */
  age: number | null;
  /** Só do responsável: o aluno a que ele está ligado. */
  studentId: string | null;
  studentName: string | null;
}

export interface SearchClass {
  id: string;
  name: string;
  unitName: string;
  modalityName: string;
}

export interface SearchCharge {
  id: string;
  studentName: string;
  description: string | null;
  referenceMonth: string | null;
  dueOn: string;
  amountCents: number;
  status: string;
  unitName: string;
}

export interface SearchResult {
  people: SearchPerson[];
  peopleTotal: number;
  classes: SearchClass[];
  classesTotal: number;
  charges: SearchCharge[];
  chargesTotal: number;
}
