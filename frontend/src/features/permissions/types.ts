// Espelha os enums Permission e Access do OpenAPI (docs/openapi.yaml). O front só consome níveis; a tabela é do servidor.
export type Access = "FULL" | "READ" | "OWN" | "NOTICE" | "NONE";
export type Permission =
  | "HOME" | "STUDENT_VIEW" | "STUDENT_RECORD" | "STUDENT_CONTACTS" | "STUDENT_MANAGE" | "BENEFITS" | "PLANS"
  | "COLLECTIONS" | "REFUND" | "CHARGE_CANCEL" | "RENEGOTIATION" | "REVENUE" | "CLASSES_MANAGE" | "AGENDA_VIEW" | "AGENDA_EDIT" | "NO_CLASS_DAYS" | "GRADUATION"
  | "ANNOUNCEMENTS" | "TRIAL_CLASSES" | "TEACHERS" | "STAFF_USERS" | "UNIT_SETTINGS" | "ORGANIZATION_SETTINGS"
  | "FUNCTIONS" | "SUBSCRIPTION" | "AUDIT" | "REPORTS" | "EXPORT_LISTS" | "EXPORT_FULL" | "IMPORT" | "SUPPORT_ACCESS"
  | "REQUIRE_ADMIN_TWO_FACTOR";
export type PermissionMap = Record<Permission, Access>;

/** Função que a academia liga e desliga (RN-ORG-18); vem em GET /permissions. Sem o campo, nada se esconde: a barreira é o servidor. */
export type FunctionKey = "pause" | "overdue-block" | "payables";
export type FunctionMap = Partial<Record<FunctionKey, boolean>>;
