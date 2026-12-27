import { Link } from "react-router";
import { UnitMenu } from "@/components/layout/UnitMenu";
import { OrgMark } from "./OrgMark";

export interface PortalUnit {
  id: string;
  name: string;
  coverUrl: string | null;
}

// issue 954 (R15): a barra do portal mostra a unidade da pessoa (nome e foto, ou as iniciais), nunca o nome da organização.
// Com uma unidade é o link para o Início; com duas ou mais (aluno matriculado em duas sedes, professor com duas unidades) vira o seletor só com elas.
export function PortalUnitBrand({ units, selected, onSelect, home, fallback }: { units: PortalUnit[]; selected?: string; onSelect: (id: string) => void; home: string; fallback: string }) {
  const current = units.find((u) => u.id === selected) ?? units[0];
  if (units.length >= 2) {
    return (
      <div className="min-w-0 max-w-[55%] md:w-60">
        <UnitMenu status="ready" units={units} allUnits={false} selected={current.id} onSelect={onSelect} onRetry={() => undefined} variant="side" brand />
      </div>
    );
  }
  const name = current?.name ?? fallback;
  return (
    <Link to={home} className="flex min-h-11 min-w-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <OrgMark name={name} logoUrl={current?.coverUrl} />
      <span className="truncate font-heading text-lg font-semibold uppercase tracking-wide">{name}</span>
    </Link>
  );
}
