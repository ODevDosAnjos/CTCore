import { UnitMenu, type UnitMenuProps } from "@/components/layout/UnitMenu";
import { useUnitScope } from "./UnitScopeProvider";

// RF-ORG-05: seletor do alto do menu lateral (RN-ORG-04), também com uma só unidade (rótulo sem lista). O servidor segue decidindo cada acesso.
export function UnitSwitcher({ variant, brand }: { variant?: UnitMenuProps["variant"]; brand?: boolean }) {
  const scope = useUnitScope();
  return <UnitMenu status={scope.status} units={scope.units} allUnits={scope.allUnits} selected={scope.selected} onSelect={scope.select} onRetry={scope.retry} variant={variant} brand={brand} />;
}
