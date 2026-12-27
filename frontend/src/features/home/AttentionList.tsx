import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { hrefOf } from "@/routes";

const LINK = "inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Os grupos de "Precisa de Atenção" dos Inícios, com a contagem por unidade e a lista filtrada que resolve.
export const GROUPS = [
  { key: "overdue", count: "overdueCount", screen: "overdue", query: "" },
  { key: "dueToday", count: "dueTodayCount", screen: "collections", query: "?quick=DUE_TODAY" },
  { key: "proofs", count: "pendingProofs", screen: "paymentProofs", query: "" },
  { key: "blocking", count: "blockingSoonCount", screen: "overdue", query: "?faixa=BLOCKING_SOON" },
  { key: "requests", count: "openRequests", screen: "requests", query: "" },
  { key: "termPending", count: "termPendingCount", screen: "students", query: "?seal=TERM_PENDING&status=ACTIVE" },
  { key: "incomplete", count: "incompleteCount", screen: "students", query: "?seal=INCOMPLETE_REGISTRATION&status=ACTIVE" },
  { key: "emailProblem", count: "emailProblemCount", screen: "students", query: "?seal=EMAIL_PROBLEM&status=ACTIVE" },
  { key: "withoutTeacher", count: "classesWithoutHeadCount", screen: "classes", query: "?withoutActiveHead=true" },
] as const;

type Count = (typeof GROUPS)[number]["count"];
type Unit = { id: string; name: string } & Partial<Record<Count, number>>;

// Os selos contam alunos, e o mesmo aluno aparece em mais de uma unidade: o total deles vem do servidor (`distinct`), não da soma.
// Só entram os grupos com contagem maior que zero.
export function attentionGroups(units: Unit[], distinct: Partial<Record<Count, number>>, skip: Count[] = []) {
  return GROUPS.filter((g) => !skip.includes(g.count))
    .map((g) => ({ ...g, href: `${hrefOf(g.screen)}${g.query}`, total: distinct[g.count] ?? units.reduce((n, u) => n + (u[g.count] ?? 0), 0) }))
    .filter((g) => g.total > 0);
}

export function AttentionList({ groups, units, byUnit }: { groups: ReturnType<typeof attentionGroups>; units: Unit[]; byUnit: boolean }) {
  const { t } = useTranslation();
  const scope = useUnitScope();
  const navigate = useNavigate();
  // O atalho da unidade a escolhe no menu e abre a lista filtrada que resolve.
  const go = (id: string, href: string) => {
    scope.select(id);
    navigate(href);
  };
  return (
    <ul className="flex flex-col divide-y divide-border">
      {groups.map((g) => {
        const label = t(`home.attention.${g.key}`);
        return (
          <li key={g.key} className="flex flex-col gap-x-4 py-1 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-2">
              <span>{label}</span>
              <button type="button" className={`${LINK} justify-center`} aria-label={t("home.attention.total", { group: label, value: g.total })} onClick={() => navigate(g.href)}>
                {g.total}
              </button>
            </span>
            {byUnit && (
              <span className="flex flex-wrap gap-x-4">
                {units
                  .filter((u) => (u[g.count] ?? 0) > 0)
                  .map((u) => (
                    <button key={u.id} type="button" className={LINK} aria-label={t("home.attention.unit", { group: label, unit: u.name, value: u[g.count] })} onClick={() => go(u.id, g.href)}>
                      {t("home.attention.perUnit", { name: u.name, value: u[g.count] })}
                    </button>
                  ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
