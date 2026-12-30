import { fold } from "@/features/search/searchScreens";
import type { SearchCharge, SearchClass, SearchPerson, SearchResult } from "@/features/search/types";

// RF-BUS-01: dados fictícios da busca global. Os ids de aluno, professor e turma são os do simulado, para a ficha abrir de verdade.
const UNIT_NAME = "Unidade Centro";
const LIMIT = 5;

const person = (type: SearchPerson["type"], id: string, name: string, extra: Partial<SearchPerson> = {}): SearchPerson => ({
  type, id, name, photoUrl: null, unitName: UNIT_NAME, age: null, studentId: null, studentName: null, ...extra,
});

const PEOPLE = [
  person("STUDENT", "00000000-0000-0000-0000-000000000701", "Aluno Adulto Fictício", { age: 35 }),
  person("STUDENT", "00000000-0000-0000-0000-000000000702", "Aluno Menor Fictício", { age: 12 }),
  person("STUDENT", "00000000-0000-0000-0000-000000000731", "João Silva", { age: 30 }),
  person("STUDENT", "00000000-0000-0000-0000-000000000732", "João Silva", { age: 41 }),
  ...[3, 4, 5, 6, 7].map((n) => person("STUDENT", `00000000-0000-0000-0000-00000000073${n}`, `Aluno Silva ${n}`, { age: 20 + n })),
  person("GUARDIAN", "00000000-0000-0000-0000-000000000801", "Responsável Fictícia", { studentId: "00000000-0000-0000-0000-000000000702", studentName: "Aluno Menor Fictício" }),
  person("TEACHER", "00000000-0000-0000-0000-000000000501", "Ana Professora"),
];

const CLASSES: SearchClass[] = [
  { id: "00000000-0000-0000-0000-000000000601", name: "Jiu-Jitsu Adulto", unitName: UNIT_NAME, modalityName: "Jiu-Jitsu" },
];

const charge = (n: number, due: string): SearchCharge => ({
  id: `00000000-0000-0000-0000-00000000094${n}`, studentName: "Aluno Adulto Fictício", description: null, referenceMonth: due.slice(0, 8) + "01", dueOn: due,
  amountCents: 15000, status: n === 1 ? "OVERDUE" : "PENDING", unitName: UNIT_NAME,
});
const CHARGES = [charge(1, "2027-01-10"), charge(2, "2027-02-10")];

/** Resposta da busca: nome só (CPF, e-mail e telefone são do servidor). */
export function mockSearch(q: string | null): SearchResult {
  const term = fold(q ?? "");
  if (term.length < 2) return { people: [], peopleTotal: 0, classes: [], classesTotal: 0, charges: [], chargesTotal: 0 };
  const people = PEOPLE.filter((p) => fold(p.name).includes(term));
  const classes = CLASSES.filter((c) => fold(c.name).includes(term));
  const charges = CHARGES.filter((c) => fold(c.studentName).includes(term));
  return {
    people: people.slice(0, LIMIT), peopleTotal: people.length,
    classes: classes.slice(0, LIMIT), classesTotal: classes.length,
    charges: charges.slice(0, LIMIT), chargesTotal: charges.length,
  };
}
