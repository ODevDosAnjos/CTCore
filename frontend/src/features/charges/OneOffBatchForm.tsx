import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Checkbox } from "@/components/ui/checkbox";
import { classLabel, type ClassChoice } from "@/features/students/modalityDialogSummary";
import { PickSelect } from "@/features/students/ModalityPickers";
import { useResource } from "@/features/students/useStudentRecord";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";

const k = "charges.creation.group.";

export type Person = { id: string; name: string };

/** Lista conferida antes de criar: todos entram marcados; desmarcar tira do pedido. */
export function PeopleList({ people, excluded, onChange }: { people: Person[]; excluded: Set<string>; onChange: (excluded: Set<string>) => void }) {
  const { t } = useTranslation();
  const toggle = (id: string) => {
    const next = new Set(excluded);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-1">
      <legend className="text-sm font-medium">{t(`${k}students`)}</legend>
      <ul className="flex max-h-56 flex-col divide-y divide-divider overflow-y-auto rounded-md border bg-card px-3">
        {people.map((p) => (
          <li key={p.id}>
            <Checkbox label={p.name} checked={!excluded.has(p.id)} onChange={() => toggle(p.id)} />
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

type Resource = { status: string; reload: () => void };
// Carregando, sem permissão e erro com nova tentativa, só no bloco que depende da leitura.
function Waiting({ of }: { of: Resource }) {
  if (of.status === "loading") return <LoadingState />;
  if (of.status === "forbidden") return <ForbiddenState />;
  if (of.status === "error" || of.status === "notFound") return <ErrorState onRetry={of.reload} />;
  return null;
}

/** Alvo "Uma turma": a unidade (a do topo; em "Todas", escolhida aqui), a turma ativa e o estado da lista de alunos dela. */
export function ClassTarget({ classId, onClass, roster, empty }: { classId: string; onClass: (id: string) => void; roster: Resource; empty: boolean }) {
  const { t } = useTranslation();
  const top = useSelectedUnit().unitId;
  const { units } = useUnitScope();
  const [chosen, setChosen] = useState("");
  const unitId = top ?? chosen;
  const classes = useResource<{ items: ClassChoice[] }>(unitId ? `/classes?unitId=${unitId}&status=ACTIVE&size=100` : null);
  const options = (classes.data?.items ?? []).map((c) => ({ id: c.id, name: classLabel(t, c) }));
  return (
    <>
      {!top && (
        <PickSelect
          label={t("charges.creation.unit")}
          required
          value={chosen}
          onChange={(v) => {
            setChosen(v);
            onClass("");
          }}
          options={units}
        />
      )}
      <Waiting of={classes} />
      {classes.status === "ready" &&
        (options.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t(`${k}noClasses`)}</p>
        ) : (
          <PickSelect label={t(`${k}class`)} required value={classId} onChange={onClass} options={options} />
        ))}
      <Waiting of={roster} />
      {empty && <p className="text-sm text-muted-foreground">{t(`${k}emptyClass`)}</p>}
    </>
  );
}
