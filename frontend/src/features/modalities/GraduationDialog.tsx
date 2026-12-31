import { useMemo, useState } from "react";
import { ChevronDown, Plus, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import {
  useGraduation,
  type Graduation,
  type GraduationLevel,
  type GraduationUpdate,
} from "./useGraduation";
import { Banner } from "@/components/ui/banner";
import { SwitchRow } from "@/features/units/SwitchRow";
import type { AgeRange } from "@/features/age-ranges/useAgeRanges";
import { ColorSequence, groupLevels, LevelGroups, num, Tip, type Group, type Row } from "./LevelGroups";
import { ActionError } from "@/components/errors/ActionError";

// Cor inicial de um nível novo: o token neutro do tema; o valor final é a cor que a pessoa escolhe.
export const neutralColor = () => getComputedStyle(document.documentElement).getPropertyValue("--subtle").trim();

export const MAX_LEVELS = 30;
export const MIN_NAME = 2;
export const MAX_NAME = 40;
const LEVELS_ERROR = "graduation-levels-error";
const LEVELS = "levels";
const EDITOR = "graduation-levels-editor";
const NO_AGE = { minAge: null, maxAge: null };

export const toRow = (l: Omit<GraduationLevel, "id"> & { id?: string }): Row => ({
  key: l.id ?? crypto.randomUUID(),
  id: l.id,
  name: l.name,
  color: l.color,
  secondaryColor: l.secondaryColor ?? "",
  maxDegree: String(l.maxDegree),
  minAge: l.minAge === null ? "" : String(l.minAge),
  maxAge: l.maxAge === null ? "" : String(l.maxAge),
  kids: l.kids,
});

function ReadOnly({ data }: { data: Graduation }) {
  const { t } = useTranslation();
  // R6: desligada, só a situação e a frase; nenhum nível nem comprovante.
  if (!data.enabled)
    return (
      <div className="flex flex-col gap-3">
        <p>{t("modalities.graduation.statusOff")}</p>
        <p className="text-sm text-muted-foreground">{t("modalities.graduation.offHint")}</p>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <p>{t("modalities.graduation.statusOn")}</p>
      <p>
        {data.requireOriginProof
          ? t("modalities.graduation.proofOn")
          : t("modalities.graduation.proofOff")}
      </p>
      <ol className="flex flex-col divide-y">
        {data.levels.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
            <span
              aria-hidden="true"
              className="relative inline-block size-5 overflow-hidden rounded border"
              style={{ backgroundColor: l.color }}
            >
              <Tip color={l.secondaryColor} />
            </span>
            <span className="min-w-0 break-words font-medium">{l.name}</span>
            <span className="text-sm text-muted-foreground">
              {t("modalities.graduation.summary", {
                degrees: l.maxDegree,
                kind: l.kids
                  ? t("modalities.graduation.kidsShort")
                  : t("modalities.graduation.adultShort"),
              })}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Editor({
  data,
  ageRanges,
  save,
  onSaved,
  onClose,
}: {
  data: Graduation;
  ageRanges: AgeRange[];
  save: (body: GraduationUpdate) => Promise<Graduation>;
  onSaved: (g: Graduation) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  // D6 (issue 1318): sem nenhum nível, "Criar graduação" já abre ligada e na edição; nada é gravado até salvar.
  const bare = data.levels.length === 0;
  const [enabled, setEnabled] = useState(data.enabled || bare);
  const [custom, setCustom] = useState(false);
  const [proof, setProof] = useState(data.requireOriginProof);
  const [rows, setRows] = useState<Row[]>(() => data.levels.map(toRow));
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // A linha aberta fica no grupo em que estava ao abrir, para mudar a idade sem a linha pular de grupo no meio da digitação.
  const [opened, setOpened] = useState<{ key: string; minAge: number | null; maxAge: number | null } | null>(null);
  const open = opened?.key ?? null;
  const setOpen = (key: string | null, all = rows) => {
    const r = all.find((x) => x.key === key);
    setOpened(r ? { key: r.key, minAge: num(r.minAge), maxAge: num(r.maxAge) } : null);
  };

  // D2 (issue 1318): se o agrupamento por idade mudaria a ordem salva (ou a do padrão), a lista fica única; abrir e salvar não muda a ordem.
  // Decide ao abrir e em "Voltar ao padrão", não no meio da edição.
  const reorders = (levels: { minAge: number | null; maxAge: number | null }[]) =>
    groupLevels(levels, ageRanges).flatMap((g) => g.indices).some((i, k) => i !== k);
  const [flat, setFlat] = useState(() => reorders(data.levels));

  // D4 e D5: grupos pelas faixas etárias; a ordem gravada é a mostrada (grupos e, dentro de cada um, a ordem da pessoa).
  const groups = useMemo(
    () =>
      flat
        ? groupLevels(rows.map(() => NO_AGE), [])
        : groupLevels(rows.map((r) => (r.key === opened?.key ? opened : { minAge: num(r.minAge), maxAge: num(r.maxAge) })), ageRanges),
    [rows, ageRanges, opened, flat],
  );
  const ordered = groups.flatMap((g) => g.indices.map((i) => rows[i]));

  const change = (next: (all: Row[]) => Row[]) => {
    setErrors({});
    setRows(next);
  };
  const patch = (key: string, c: Partial<Row>) => change((all) => all.map((r) => (r.key === key ? { ...r, ...c } : r)));
  // Mesmo caminho do arrastar (mouse) e das setas (teclado): só dentro do grupo (D5).
  const move = (g: Group, from: number, to: number) =>
    change((all) => {
      if (to < 0 || to >= g.indices.length || from === to) return all;
      const members = g.indices.map((i) => all[i]);
      members.splice(to, 0, ...members.splice(from, 1));
      const next = [...all];
      g.indices.forEach((i, k) => (next[i] = members[k]));
      return next;
    });

  async function submit() {
    if (busy) return;
    const found: Record<string, string> = {};
    ordered.forEach((r, i) => {
      const name = r.name.trim();
      if (name.length < MIN_NAME || name.length > MAX_NAME)
        found[`levels[${i}].name`] = t("modalities.graduation.nameInvalid");
    });
    if (enabled && rows.length === 0)
      found[LEVELS] = t("modalities.graduation.needLevel");
    setErrors(found);
    if (openFirst(found)) return;
    setBusy(true);
    setFailure(null);
    try {
      const saved = await save({
        enabled,
        requireOriginProof: proof,
        // R7: desligada, os níveis vão sem mudança.
        levels: ordered.map((r) => ({
          ...(r.id ? { id: r.id } : {}),
          name: r.name.trim(),
          color: r.color,
          secondaryColor: r.secondaryColor || null,
          maxDegree: Number(r.maxDegree),
          minAge: num(r.minAge),
          maxAge: num(r.maxAge),
          kids: r.kids,
        })),
      });
      onSaved(saved);
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : [];
      if (!fields.length) setFailure(e);
      const shown = /\.(name|maxDegree|minAge|maxAge)$|^levels$/;
      const next = {
        ...Object.fromEntries(fields.map((f) => [f.field, f.message])),
        ...(fields.some((f) => !shown.test(f.field))
          ? { form: t("modalities.graduation.saveError") }
          : {}),
      };
      setErrors(next);
      openFirst(next);
    } finally {
      setBusy(false);
    }
  }

  // R12: o erro de um nível abre a linha dele. Devolve se há algum erro.
  function openFirst(found: Record<string, string>) {
    const at = Object.keys(found)
      .map((f) => /^levels\[(\d+)\]/.exec(f)?.[1])
      .find((i) => i !== undefined);
    if (at !== undefined && ordered[Number(at)]) {
      setCustom(true);
      setOpen(ordered[Number(at)].key);
    }
    return Object.keys(found).length > 0;
  }

  // Com o padrão pronto, a janela mostra só as cores e o aviso; a edição fica atrás de "Personalizar níveis".
  const summarized = !bare && rows.length > 0;
  const editing = !summarized || custom;

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <SwitchRow
        label={t("modalities.graduation.enabled")}
        description={t("modalities.graduation.enabledHelp")}
        checked={enabled}
        onChange={(v) => {
          setErrors({});
          setEnabled(v);
        }}
      />
      {errors[LEVELS] && (
        <p id={LEVELS_ERROR} role="alert" className="text-sm text-danger-foreground">
          {errors[LEVELS]}
        </p>
      )}
      {!enabled ? (
        <p className="text-sm text-muted-foreground">{t("modalities.graduation.offHint")}</p>
      ) : (
        <>
          {ordered.length > 0 && <ColorSequence rows={ordered} />}
          {summarized && (
            <>
              <Banner tone="info">{t("modalities.graduation.check")}</Banner>
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-expanded={custom}
                  aria-controls={custom ? EDITOR : undefined}
                  onClick={() => setCustom(!custom)}
                >
                  <ChevronDown aria-hidden className={custom ? "size-4" : "size-4 -rotate-90"} />
                  {t("modalities.graduation.customize")}
                </Button>
              </div>
            </>
          )}
          {editing && (
            <div id={EDITOR} className="flex flex-col gap-4">
              {data.catalogLevels.length > 0 && (
                <div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setOpen(null);
                      setFlat(reorders(data.catalogLevels));
                      change(() => data.catalogLevels.map(toRow));
                    }}
                  >
                    <RotateCcw aria-hidden />
                    {t("modalities.graduation.backToDefault")}
                  </Button>
                </div>
              )}
              {rows.length === 0 ? (
                <p className="text-muted-foreground">{t("modalities.graduation.empty")}</p>
              ) : (
                <LevelGroups
                  flat={flat}
                  rows={rows}
                  groups={groups}
                  errors={errors}
                  open={open}
                  onOpen={setOpen}
                  onPatch={patch}
                  onMove={move}
                  onRemove={(key) => change((all) => all.filter((r) => r.key !== key))}
                />
              )}
              <div className="self-center">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={rows.length >= MAX_LEVELS}
                  onClick={() => {
                    const row = toRow({ name: "", color: neutralColor(), secondaryColor: null, maxDegree: 4, minAge: null, maxAge: null, kids: false });
                    change((all) => [...all, row]);
                    setOpen(row.key, [row]);
                  }}
                >
                  <Plus aria-hidden />
                  {t("modalities.graduation.add")}
                </Button>
              </div>
            </div>
          )}
          <SwitchRow
            label={t("modalities.graduation.requireProof")}
            description={t("modalities.graduation.requireProofHelp")}
            checked={proof}
            onChange={setProof}
          />
        </>
      )}
      {failure != null && <ActionError error={failure} />}
      {errors.form && <Banner tone="danger">{errors.form}</Banner>}
      <div className="sticky -bottom-6 -mx-6 -mb-6 mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-divider bg-surface-soft px-6 py-4">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" className="min-h-11" loading={busy}>
          {busy ? t("modalities.graduation.saving") : t("modalities.graduation.save")}
        </Button>
      </div>
    </form>
  );
}

// Carrega ao abrir: fechar desmonta, então reabrir sempre lê o estado atual do servidor.
function Body({
  modality,
  onClose,
  onSaved,
}: {
  modality: { id: string; name: string };
  onClose: () => void;
  onSaved: (modalityId: string, g: Graduation) => void;
}) {
  const g = useGraduation(modality.id, { withAgeRanges: true });
  return (
    <>
      {g.status === "loading" && <LoadingState />}
      {g.status === "forbidden" && <ForbiddenState />}
      {g.status === "error" && <ErrorState onRetry={g.retry} />}
      {g.data &&
        (g.data.canManage ? (
          <Editor
            data={g.data}
            ageRanges={g.ageRanges}
            save={g.save}
            onClose={onClose}
            onSaved={(saved) => onSaved(modality.id, saved)}
          />
        ) : (
          <ReadOnly data={g.data} />
        ))}
    </>
  );
}

// RF-MOD-02: janela "Sistema de graduação". Coordenador edita (canManage); Administrador só consulta.
export function GraduationDialog({
  modality,
  onClose,
  onSaved,
}: {
  modality: { id: string; name: string } | null;
  onClose: () => void;
  onSaved: (modalityId: string, g: Graduation) => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={modality !== null}
      onOpenChange={(o) => !o && onClose()}
      title={t("modalities.graduation.dialogTitle", { name: modality?.name ?? "" })}
      size="lg"
      scrim="canvas"
      className="max-w-[720px]"
    >
      {modality && (
        <Body modality={modality} onClose={onClose} onSaved={onSaved} />
      )}
    </Modal>
  );
}
