import { fold } from "@/features/search/searchScreens";
import type { SearchCharge, SearchClass, SearchPerson, SearchResult } from "@/features/search/types";

// RF-BUS-01: dados fictícios da busca global. Os ids de aluno, professor e turma são os do simulado, para a ficha abrir de verdade.
const CENTRO = { id: "00000000-0000-0000-0000-000000000021", name: "Unidade Centro" };
const NORTE = { id: "00000000-0000-0000-0000-000000000022", name: "Unidade Norte" };
const LIMIT = 5;

type Unit = typeof CENTRO;
const person = (type: SearchPerson["type"], id: string, name: string, unit: Unit, extra: Partial<SearchPerson> = {}): SearchPerson & { unitId: string } => ({
  type, id, name, photoUrl: null, unitName: unit.name, unitId: unit.id, age: null, studentId: null, studentName: null, ...extra,
});

const PEOPLE = [
  person("STUDENT", "00000000-0000-0000-0000-000000000701", "Aluno Adulto Fictício", CENTRO, { age: 35 }),
  person("STUDENT", "00000000-0000-0000-0000-000000000702", "Aluno Menor Fictício", CENTRO, { age: 12 }),
  person("STUDENT", "00000000-0000-0000-0000-000000000731", "João Silva", CENTRO, { age: 30 }),
  person("STUDENT", "00000000-0000-0000-0000-000000000732", "João Silva", NORTE, { age: 41 }),
  ...[3, 4, 5, 6, 7].map((n) => person("STUDENT", `00000000-0000-0000-0000-00000000073${n}`, `Aluno Silva ${n}`, CENTRO, { age: 20 + n })),
  person("GUARDIAN", "00000000-0000-0000-0000-000000000801", "Responsável Fictícia", CENTRO, { studentId: "00000000-0000-0000-0000-000000000702", studentName: "Aluno Menor Fictício" }),
  person("TEACHER", "00000000-0000-0000-0000-000000000501", "Ana Professora", CENTRO),
];

const CLASSES: (SearchClass & { unitId: string })[] = [
  { id: "00000000-0000-0000-0000-000000000601", name: "Jiu-Jitsu Adulto", unitName: CENTRO.name, unitId: CENTRO.id, modalityName: "Jiu-Jitsu" },
];

const charge = (n: number, due: string): SearchCharge & { unitId: string } => ({
  id: `00000000-0000-0000-0000-00000000094${n}`, studentName: "Aluno Adulto Fictício", description: null, referenceMonth: due.slice(0, 8) + "01", dueOn: due,
  amountCents: 15000, status: n === 1 ? "OVERDUE" : "PENDING", unitName: CENTRO.name, unitId: CENTRO.id,
});
const CHARGES = [charge(1, "2027-01-10"), charge(2, "2027-02-10")];

function strip<T extends { unitId: string }>(item: T): Omit<T, "unitId"> {
  const copy: Partial<T> = { ...item };
  delete copy.unitId;
  return copy as Omit<T, "unitId">;
}
const first = <T extends { unitId: string }>(list: T[], unitId: string | null) => (unitId ? [...list].sort((a, b) => Number(b.unitId === unitId) - Number(a.unitId === unitId)) : list);

/** Resposta da busca: nome só (CPF, e-mail e telefone são do servidor); a unidade escolhida vem primeiro. */
export function mockSearch(q: string | null, unitId: string | null): SearchResult {
  const term = fold(q ?? "");
  if (term.length < 2) return { people: [], peopleTotal: 0, classes: [], classesTotal: 0, charges: [], chargesTotal: 0 };
  const people = first(PEOPLE.filter((p) => fold(p.name).includes(term)), unitId);
  const classes = first(CLASSES.filter((c) => fold(c.name).includes(term)), unitId);
  const charges = first(CHARGES.filter((c) => fold(c.studentName).includes(term)), unitId);
  return {
    people: people.slice(0, LIMIT).map(strip), peopleTotal: people.length,
    classes: classes.slice(0, LIMIT).map(strip), classesTotal: classes.length,
    charges: charges.slice(0, LIMIT).map(strip), chargesTotal: charges.length,
  };
}
