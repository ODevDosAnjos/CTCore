import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { SupportLink } from "@/features/auth/SupportContact";
import { usePermissions } from "@/features/permissions/usePermissions";
import { ALL, useUnitScope } from "@/features/units/UnitScopeProvider";
import { formatCurrency } from "@/lib/format";
import { ChargePreviewRows, useSigned } from "./ChargePreviewRows";
import { useChargePreview } from "./useChargePreview";

const monthName = (iso: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 7)}-15T12:00:00Z`));
const previousMonthName = (iso: string) => monthName(new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 2, 15)).toISOString());

function Content() {
  const { t } = useTranslation();
  const scope = useUnitScope();
  const signed = useSigned();
  const { permissions } = usePermissions();
  const [picked, setPicked] = useState("");
  // R10: com "todas as unidades" a rota não tem o que consultar; a pessoa escolhe uma da lista ao alcance.
  const all = scope.selected === ALL;
  const unitId = all ? picked || null : scope.selected;
  const { status, data, reload } = useChargePreview(unitId);
  const full = permissions?.COLLECTIONS === "FULL";

  // RN-COB-02: o mês da tela é o que nasce no próximo dia 1º (`referenceMonth`); a comparação é com o mês corrente.
  const month = data ? monthName(data.referenceMonth) : "";
  const previous = data ? previousMonthName(data.referenceMonth) : "";

  let body;
  if (!unitId) body = <EmptyState variant="card" title={t("charges.preview.pickUnit")} text={t("charges.preview.pickUnitText")} />;
  else if (status === "loading" || status === "idle") body = <LoadingState variant="card" />;
  else if (status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (status === "error" || status === "notFound" || !data) body = <ErrorState variant="card" onRetry={reload} secondary={<SupportLink />} />;
  else if (data.count === 0 && data.skipped.length === 0) body = <EmptyState variant="card" title={t("charges.preview.empty", { month })} text={t("charges.preview.emptyText")} />;
  else {
    const diff = data.totalCents - data.previousMonthTotalCents;
    body = (
      <>
        <p className="text-sm text-muted-foreground">{t("charges.preview.birth", { month })}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Stat
            label={t("charges.preview.total")}
            value={formatCurrency(data.totalCents)}
            note={diff === 0 ? t("charges.preview.sameAs", { month: previous }) : t("charges.preview.diffNote", { diff: signed(diff), month: previous })}
            tone={diff > 0 ? "ok" : diff < 0 ? "warn" : "neutral"}
          />
          <Stat
            label={t("charges.preview.count")}
            value={data.count}
            note={data.skipped.length > 0 ? t("charges.preview.skippedNote", { count: data.skipped.length }) : t("charges.preview.allCharged")}
            tone={data.skipped.length > 0 ? "warn" : "neutral"}
          />
        </div>
        <ChargePreviewRows data={data} canAdjust={full} previousMonth={previous} onChanged={reload} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("charges.preview.title")} />
      {all && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          {t("charges.preview.unit")}
          <Select className="w-auto" value={picked} onChange={(e) => setPicked(e.target.value)}>
            <option value="">{t("charges.preview.chooseUnit")}</option>
            {scope.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      {body}
    </div>
  );
}

// RF-COB-03: prévia do que nasce no próximo dia 1º, com ajustes antes de gerar (RN-COB-02); sem período, sem gerar adiantado e sem trocar
// vencimento (RN-COB-01, RN-COB-06 retirada). A barreira de dados e de ações é o servidor.
export function ChargePreviewPage() {
  return <Content />;
}
