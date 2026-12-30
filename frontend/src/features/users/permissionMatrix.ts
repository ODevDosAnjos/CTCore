import { TEACHER_KEYS, type TeacherKey } from "@/features/units/useUnitSettings";

// Matriz fixa da Tabela de permissões (RF-ACE-09): uma linha por linha da tabela "Permissões" de
// docs/especificacao/02-contas-e-acesso.md, cada uma com a permissão do servidor (`key`, enum `Permission`) e o nível/escopo
// de cada perfil no formato do CSV de testes do back-end (backend/src/test/resources/permission-table.csv). Na célula,
// `#n` é a chave do Professor na unidade e `@nome` é a chave que o Coordenador libera a cada Administrador (RN-ACE-32).
// permissionMatrix.test.ts reprova se um dos três lados mudar sem os outros. Textos em pt-BR.json (`permissionsTable`).
export type Grants = [coordinator: string, administrator: string, teacher: string];
export const AREAS = ["students", "finance", "operation", "communication", "people", "settings"] as const;
export type Area = (typeof AREAS)[number];
export type MatrixRow = { id: string; key: string; area: Area; grants: Grants };

const STAFF: Grants = ["FULL/ALL", "FULL/UNITS", "NONE"];
const COORD_ONLY: Grants = ["FULL/ALL", "NONE", "NONE"];
const row = (id: string, key: string, area: Area, grants: Grants = STAFF): MatrixRow => ({ id, key, area, grants });

export const MATRIX: MatrixRow[] = [
  row("home", "HOME", "operation", ["FULL/ALL", "FULL/UNITS", "FULL/CLASSES"]),
  row("consolidated", "ALL_UNITS_CONSOLIDATED", "operation", ["READ/ALL", "NONE", "NONE"]),
  row("studentsSimple", "STUDENT_VIEW", "students", ["FULL/ALL", "FULL/UNITS", "FULL/CLASSES"]),
  row("studentRecord", "STUDENT_RECORD", "students", ["FULL/ALL", "FULL/UNITS", "FULL/CLASSES#4"]),
  row("studentContacts", "STUDENT_CONTACTS", "students", ["FULL/ALL", "FULL/UNITS", "READ/CLASSES#2"]),
  row("studentManage", "STUDENT_MANAGE", "students"),
  row("benefits", "BENEFITS", "finance"),
  row("plans", "PLANS", "finance"),
  row("collections", "COLLECTIONS", "finance"),
  row("refund", "REFUND", "finance", ["FULL/ALL", "FULL/UNITS@refund", "NONE"]),
  row("chargeCancel", "CHARGE_CANCEL", "finance", ["FULL/ALL", "FULL/UNITS@cancelCharge", "NONE"]),
  row("renegotiation", "RENEGOTIATION", "finance"),
  row("revenue", "REVENUE", "finance", ["FULL/ALL", "FULL/UNITS@revenue", "NONE"]),
  row("classes", "CLASSES_MANAGE", "operation"),
  row("agendaView", "AGENDA_VIEW", "operation", ["FULL/ALL", "FULL/UNITS", "FULL/CLASSES"]),
  row("agendaEdit", "AGENDA_EDIT", "operation", ["FULL/ALL", "FULL/UNITS", "FULL/CLASSES#1"]),
  row("noClassDays", "NO_CLASS_DAYS", "operation"),
  row("graduation", "GRADUATION", "students", ["FULL/ALL", "FULL/UNITS", "READ/CLASSES"]),
  row("announcements", "ANNOUNCEMENTS", "communication", ["FULL/ALL", "FULL/UNITS", "NONE"]),
  row("trial", "TRIAL_CLASSES", "students", ["FULL/ALL", "FULL/UNITS", "READ/CLASSES#3"]),
  row("teachers", "TEACHERS", "people"),
  row("staffUsers", "STAFF_USERS", "people", COORD_ONLY),
  row("unitSettings", "UNIT_SETTINGS", "settings"),
  row("orgSettings", "ORGANIZATION_SETTINGS", "settings", ["FULL/ALL", "READ/ALL", "NONE"]),
  row("units", "UNITS", "settings", COORD_ONLY),
  row("subscription", "SUBSCRIPTION", "settings", ["FULL/ALL", "NOTICE/ALL", "NONE"]),
  row("audit", "AUDIT", "settings"),
  row("reports", "REPORTS", "operation", ["FULL/ALL", "FULL/UNITS", "OWN/CLASSES"]),
  row("exportLists", "EXPORT_LISTS", "settings"),
  row("exportFull", "EXPORT_FULL", "settings", COORD_ONLY),
  row("import", "IMPORT", "settings"),
  row("support", "SUPPORT_ACCESS", "settings", COORD_ONLY),
  row("requireAdminTwoFactor", "REQUIRE_ADMIN_TWO_FACTOR", "settings", COORD_ONLY),
];

export const PROFILES = ["COORDINATOR", "ADMINISTRATOR", "TEACHER"] as const;

export type Seal = "all" | "read" | "units" | "classes" | "none";
const SCOPE_SEAL: Record<string, Seal> = { ALL: "all", UNITS: "units", CLASSES: "classes" };

/** Selo da célula (D3): NONE e NOTICE não acessam; READ só consulta; FULL e OWN pelo escopo. */
export function sealOf(grant: string): Seal {
  const [level, scope = ""] = grant.replace(/[#@].*$/, "").split("/");
  if (level === "READ") return "read";
  if (level === "FULL" || level === "OWN") return SCOPE_SEAL[scope] ?? "none";
  return "none";
}

/** Chave da unidade de que a célula depende (`#n` é a posição em teacher_permissions do servidor; a 0 está reservada desde a issue 904, por isso n - 1 em TEACHER_KEYS), ou null. */
export function teacherKeyOf(grant: string): TeacherKey | null {
  const n = /#(\d+)$/.exec(grant)?.[1];
  return n === undefined ? null : (TEACHER_KEYS[Number(n) - 1] ?? null);
}
