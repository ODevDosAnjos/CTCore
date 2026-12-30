import { ChevronLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useBelowSm } from "@/components/query/useBelowSm";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import type { Tone } from "@/components/ui/status-tone";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { useUnitDetail, type TeacherKey } from "@/features/units/useUnitSettings";
import { hrefOf } from "@/routes";
import { AREAS, MATRIX, PROFILES, sealOf, teacherKeyOf, type MatrixRow, type Seal } from "./permissionMatrix";

type Profile = (typeof PROFILES)[number];
const TONE: Record<Seal, Tone> = { all: "ok", units: "ok", classes: "ok", read: "info", none: "neutral" };

// Selo com texto (D3), complemento de 02 quando houver (D4) e, na célula do Professor que depende de chave, o estado dela na unidade (D5).
function Cell({ row, profile, keys, teacherTab }: { row: MatrixRow; profile: Profile; keys: Record<TeacherKey, boolean>; teacherTab: string }) {
  const { t, i18n } = useTranslation();
  const grant = row.grants[PROFILES.indexOf(profile)];
  const seal = sealOf(grant);
  const noteKey = `permissionsTable.notes.${row.id}.${profile}`;
  const note = i18n.exists(noteKey) ? t(noteKey) : null;
  const key = teacherKeyOf(grant);
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge tone={TONE[seal]}>{t(`permissionsTable.seals.${seal}`)}</Badge>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
      {key && (
        <Link className="text-xs font-medium underline underline-offset-2" to={teacherTab}>
          {t(keys[key] ? "permissionsTable.keyOn" : "permissionsTable.keyOff")}
        </Link>
      )}
    </div>
  );
}

export function PermissionsTablePage() {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const scope = useUnitScope();
  const unit = useUnitDetail(scope.selected);
  const teacherTab = `${hrefOf("academySettings")}?aba=regras`;
  const roleName = (p: Profile) => t(`layout.roles.${p}`);
  const label = (r: MatrixRow) => t(`permissionsTable.rows.${r.id}.label`);
  const groups = AREAS.map((area) => ({ area, rows: MATRIX.filter((r) => r.area === area) }));

  const body = () => {
    if (scope.status === "forbidden" || (scope.status === "ready" && !scope.selected)) return <ForbiddenState />;
    if (scope.status === "error") return <ErrorState onRetry={scope.retry} />;
    if (unit.status === "loading") return <LoadingState />;
    if (unit.status === "forbidden") return <ForbiddenState />;
    if (unit.status === "notFound") return <EmptyState title={t("unitSettings.notFoundTitle")} text={t("unitSettings.notFoundText")} />;
    if (unit.status === "error" || !unit.detail) return <ErrorState onRetry={unit.retry} />;
    const keys = unit.detail.settings.teacherPermissions;
    const cell = (r: MatrixRow, p: Profile) => <Cell row={r} profile={p} keys={keys} teacherTab={teacherTab} />;
    if (narrow)
      return groups.map(({ area, rows }) => (
        <section key={area} className="flex flex-col gap-2">
          <h2 className="font-heading text-base font-semibold">{t(`permissionsTable.areas.${area}`)}</h2>
          <ul className="flex flex-col divide-y rounded-card border bg-card px-4">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3">
                <span className="font-semibold">{label(r)}</span>
                <dl className="flex flex-col gap-2 text-sm">
                  {PROFILES.map((p) => (
                    <div key={p} className="flex gap-2">
                      <dt className="w-28 shrink-0 text-muted-foreground">{roleName(p)}</dt>
                      <dd className="min-w-0 break-words">{cell(r, p)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </section>
      ));
    return (
      <div className="overflow-hidden rounded-card border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-soft text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3.5 py-2.5 font-semibold">
                {t("permissionsTable.area")}
              </th>
              {PROFILES.map((p) => (
                <th key={p} scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-semibold">
                  {roleName(p)}
                </th>
              ))}
            </tr>
          </thead>
          {groups.map(({ area, rows }) => (
            <tbody key={area}>
              <tr className="border-t border-divider bg-surface-soft">
                <th scope="rowgroup" colSpan={4} className="px-3.5 py-2 text-left font-heading font-semibold">
                  {t(`permissionsTable.areas.${area}`)}
                </th>
              </tr>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-divider">
                  <th scope="row" className="px-3.5 py-2.5 text-left font-semibold">
                    {label(r)}
                  </th>
                  {PROFILES.map((p) => (
                    <td key={p} className="px-3.5 py-2.5 align-top">
                      {cell(r, p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    );
  };

  // Só leitura (RF-ACE-09): quem não gere a unidade já não chega aqui (RequireArea) e o servidor segue como barreira (403/404).
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("permissionsTable.title")}
        actions={
          <Button asChild variant="ghost">
            <Link to={teacherTab}>
              <ChevronLeft aria-hidden="true" />
              {t("permissionsTable.back")}
            </Link>
          </Button>
        }
      />
      {body()}
    </div>
  );
}
