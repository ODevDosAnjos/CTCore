import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { RowMenu } from "@/components/query/RowMenu";
import { NumberField } from "@/components/fields/fields";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { LIMITS } from "@/lib/limits";

// Linha da janela: números ficam em texto até salvar.
export type Row = {
  key: string;
  id?: string;
  name: string;
  color: string;
  secondaryColor: string;
  maxDegree: string;
  minAge: string;
  maxAge: string;
  kids: boolean;
};

export type Range = { id: string; name: string; minAge: number; maxAge: number | null };
export type Group = { range: Range | null; indices: number[] };

const TOP = 120;
const input = "min-h-11";
export const num = (s: string) => (s.trim() === "" ? null : Number(s));

/**
 * D4 (issue 633): cada nível vai para a faixa etária com que mais se sobrepõe, em anos inteiros; empate fica com a de menor idade mínima
 * (e depois a de nome menor). Sem idade nenhuma ou sem sobreposição: "Sem faixa etária", no fim. Grupo vazio não aparece.
 */
export function groupLevels(levels: { minAge: number | null; maxAge: number | null }[], ranges: Range[]): Group[] {
  const sorted = [...ranges].sort((a, b) => a.minAge - b.minAge || a.name.localeCompare(b.name));
  const groups: Group[] = [...sorted.map((range) => ({ range, indices: [] as number[] })), { range: null, indices: [] }];
  levels.forEach((l, i) => {
    let best = groups.length - 1;
    if (l.minAge !== null || l.maxAge !== null) {
      const lo = l.minAge ?? 0;
      const hi = l.maxAge ?? TOP;
      let most = 0;
      sorted.forEach((r, k) => {
        const overlap = Math.min(hi, r.maxAge ?? TOP) - Math.max(lo, r.minAge) + 1;
        if (overlap > most) [most, best] = [overlap, k];
      });
    }
    groups[best].indices.push(i);
  });
  return groups.filter((g) => g.indices.length > 0);
}

function useAges() {
  const { t } = useTranslation();
  return (min: number | null, max: number | null) =>
    min === null && max === null
      ? null
      : max === null
        ? t("ageRanges.openEnded", { count: min })
        : min === null
          ? t("modalities.graduation.agesUpTo", { count: max })
          : t("ageRanges.range", { min, max });
}

// A segunda cor como ponta da amostra (issue 1318); o pai precisa ser "relative overflow-hidden".
export function Tip({ color }: { color: string | null }) {
  return color ? <span aria-hidden data-testid="level-tip" className="absolute inset-y-0 right-0 w-2.5" style={{ backgroundColor: color }} /> : null;
}

// R10: a sequência das cores, na ordem gravada.
export function ColorSequence({ rows }: { rows: Row[] }) {
  const { t } = useTranslation();
  return (
    <ol aria-label={t("modalities.graduation.sequence")} className="flex flex-wrap gap-1">
      {rows.map((r) => (
        <li key={r.key}>
          <span role="img" aria-label={r.name || t("modalities.graduation.newLevel")} className="relative block h-2.5 w-8 overflow-hidden rounded-sm border" style={{ backgroundColor: r.color }}>
            <Tip color={r.secondaryColor} />
          </span>
        </li>
      ))}
    </ol>
  );
}

type Props = {
  rows: Row[];
  groups: Group[];
  errors: Record<string, string>;
  open: string | null;
  onOpen: (key: string | null) => void;
  onPatch: (key: string, change: Partial<Row>) => void;
  onMove: (group: Group, from: number, to: number) => void;
  onRemove: (key: string) => void;
  /** Um grupo só, sem o cabeçalho de faixa etária (o padrão do catálogo, RF-PNL-05). */
  flat?: boolean;
};

// R11 a R14: grupos por faixa etária, linha compacta que abre para editar, arrastar e setas (no foco) dentro do grupo, "⋯ Excluir".
export function LevelGroups({ rows, groups, errors, open, onOpen, onPatch, onMove, onRemove, flat }: Props) {
  const { t } = useTranslation();
  const ages = useAges();
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState<{ group: number; from: number } | null>(null);
  // Posição do primeiro nível de cada grupo na ordem gravada (numera os rótulos e os erros "levels[i]").
  const firsts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.indices.length, 0));
  // Erro novo reabre o grupo recolhido em que ele está (R12); ajuste durante a renderização, para o grupo não fechar de novo ao digitar.
  const [seen, setSeen] = useState<Props["errors"] | null>(null);
  if (seen !== errors) {
    setSeen(errors);
    const failing = groups
      .filter((g, i) => g.indices.some((_, k) => Object.keys(errors).some((f) => f.startsWith(`levels[${firsts[i] + k}]`))))
      .map((g) => g.range?.id ?? "");
    if (failing.some((id) => closed.has(id))) setClosed(new Set([...closed].filter((id) => !failing.includes(id))));
  }

  const err = (field: string, id: string) =>
    errors[field] ? (
      <p id={id} role="alert" className="mt-1 text-sm text-danger-foreground">
        {errors[field]}
      </p>
    ) : null;

  return (
    <div className="flex flex-col gap-3">
      {groups.map((g, gi) => {
        const id = g.range?.id ?? "";
        const hidden = !flat && closed.has(id);
        const title = flat ? t("modalities.levels", { count: g.indices.length }) : [
          g.range?.name ?? t("modalities.graduation.noRange"),
          g.range ? ages(g.range.minAge, g.range.maxAge) : null,
          t("modalities.levels", { count: g.indices.length }),
        ]
          .filter(Boolean)
          .join(" · ");
        const first = firsts[gi];
        return (
          <section key={id} aria-label={title} className="rounded-lg border">
            {!flat && <button
              type="button"
              aria-expanded={!hidden}
              className="flex w-full min-h-11 items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() =>
                setClosed((s) => {
                  const next = new Set(s);
                  if (!next.delete(id)) next.add(id);
                  return next;
                })
              }
            >
              <ChevronDown aria-hidden className={hidden ? "size-4 -rotate-90" : "size-4"} />
              {title}
            </button>}
            {!hidden && (
              <ul className={flat ? "flex flex-col divide-y" : "flex flex-col divide-y border-t"}>
                {g.indices.map((index, k) => {
                  const r = rows[index];
                  const at = first + k;
                  const n = at + 1;
                  const nameField = `levels[${at}].name`;
                  const expanded = open === r.key;
                  const summary = [
                    t("modalities.graduation.degrees", { count: Number(r.maxDegree) || 0 }),
                    ages(num(r.minAge), num(r.maxAge)),
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li
                      key={r.key}
                      data-testid="graduation-row"
                      draggable={!expanded}
                      onDragStart={() => setDragging({ group: gi, from: k })}
                      onDragEnd={() => setDragging(null)}
                      onDragOver={(e) => dragging?.group === gi && e.preventDefault()}
                      onDrop={() => {
                        if (dragging?.group === gi) onMove(g, dragging.from, k);
                        setDragging(null);
                      }}
                      className="group px-3 py-1"
                    >
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={`level-panel-${r.key}`}
                          className="flex min-h-11 min-w-0 flex-1 cursor-grab items-center gap-3 rounded-md text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => onOpen(expanded ? null : r.key)}
                        >
                          <span aria-hidden className="relative h-2.5 w-11 shrink-0 overflow-hidden rounded-sm border" style={{ backgroundColor: r.color }}>
                            <Tip color={r.secondaryColor} />
                          </span>
                          <span className="flex min-w-0 flex-col gap-x-3 sm:flex-row sm:items-baseline">
                            <span className="break-words font-medium">{r.name || t("modalities.graduation.newLevel")}</span>
                            <span className="text-xs text-muted-foreground">{summary}</span>
                          </span>
                        </button>
                        {/* R13: as setas ficam escondidas até a linha receber foco (o Tab seguinte as alcança); o mouse arrasta. */}
                        <div className="hidden group-focus-within:flex">
                          <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t("modalities.graduation.up", { n })} disabled={k === 0} onClick={() => onMove(g, k, k - 1)}>
                            <ArrowUp aria-hidden />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t("modalities.graduation.down", { n })} disabled={k === g.indices.length - 1} onClick={() => onMove(g, k, k + 1)}>
                            <ArrowDown aria-hidden />
                          </Button>
                        </div>
                        <RowMenu
                          always
                          label={t("modalities.graduation.rowMenu", { n })}
                          actions={[{ key: "remove", label: t("modalities.graduation.remove"), danger: true, onSelect: () => onRemove(r.key) }]}
                        />
                      </div>
                      {expanded && (
                        <div id={`level-panel-${r.key}`} className="flex flex-wrap items-start gap-3 pb-3 pt-1">
                          <div className="flex w-full items-center gap-2">
                            <input
                              id={`level-color-${r.key}`}
                              type="color"
                              aria-label={t("modalities.graduation.color", { n })}
                              className="size-8 shrink-0 cursor-pointer rounded-md border border-input bg-card p-0.5"
                              value={r.color}
                              onChange={(e) => onPatch(r.key, { color: e.target.value })}
                            />
                            <div className="min-w-36 flex-1">
                              <Input
                                id={`level-name-${r.key}`}
                                aria-label={t("modalities.graduation.levelName", { n })}
                                className={input}
                                value={r.name}
                                autoComplete="off"
                                aria-invalid={errors[nameField] ? true : undefined}
                                aria-describedby={errors[nameField] ? `level-name-error-${r.key}` : undefined}
                                onChange={(e) => onPatch(r.key, { name: e.target.value })}
                              />
                              {err(nameField, `level-name-error-${r.key}`)}
                            </div>
                          </div>
                          <div className="w-32">
                            <NumberField
                              id={`level-degree-${r.key}`}
                              label={t("modalities.graduation.maxDegree", { n })}
                              min={LIMITS.maxDegree.min}
                              max={LIMITS.maxDegree.max}
                              className={input}
                              value={r.maxDegree === "" ? null : Number(r.maxDegree)}
                              onChange={(v) => onPatch(r.key, { maxDegree: v === null ? "" : String(v) })}
                            />
                            {err(`levels[${at}].maxDegree`, `level-degree-error-${r.key}`)}
                          </div>
                          <div className="w-32">
                            <NumberField
                              id={`level-min-${r.key}`}
                              label={t("modalities.graduation.minAge", { n })}
                              min={LIMITS.age.min}
                              max={LIMITS.age.max}
                              className={input}
                              value={num(r.minAge)}
                              onChange={(v) => onPatch(r.key, { minAge: v === null ? "" : String(v) })}
                            />
                            {err(`levels[${at}].minAge`, `level-min-error-${r.key}`)}
                          </div>
                          <div className="w-32">
                            <NumberField
                              id={`level-max-${r.key}`}
                              label={t("modalities.graduation.maxAge", { n })}
                              min={LIMITS.age.min}
                              max={LIMITS.age.max}
                              className={input}
                              value={num(r.maxAge)}
                              onChange={(v) => onPatch(r.key, { maxAge: v === null ? "" : String(v) })}
                            />
                            {err(`levels[${at}].maxAge`, `level-max-error-${r.key}`)}
                          </div>
                          <div className="self-end">
                            <Checkbox
                              className="min-h-11"
                              label={t("modalities.graduation.kidsShort")}
                              aria-label={t("modalities.graduation.kids", { n })}
                              checked={r.kids}
                              onChange={(e) => onPatch(r.key, { kids: e.target.checked })}
                            />
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
