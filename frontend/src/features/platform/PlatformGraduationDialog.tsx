import { useState } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { MAX_LEVELS, MAX_NAME, MIN_NAME, neutralColor, toRow } from "@/features/modalities/GraduationDialog";
import { ColorSequence, groupLevels, LevelGroups, num, type Row } from "@/features/modalities/LevelGroups";
import { ApiError } from "@/lib/api";
import { usePlatformCatalogActions, type PlatformModality } from "./usePlatformCatalog";
import { ActionError } from "@/components/errors/ActionError";

// RF-PNL-05 (RN-GRA-01): o padrão do catálogo, numa lista só (faixas etárias são de cada organização), gravado inteiro.
export function PlatformGraduationDialog({ modality, onClose, onSaved }: { modality: PlatformModality; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = usePlatformCatalogActions();
  const [rows, setRows] = useState<Row[]>(() => modality.levels.map(toRow));
  const [open, setOpen] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const change = (next: (all: Row[]) => Row[]) => {
    setErrors({});
    setRows(next);
  };
  // O erro de um nível abre a linha dele (R15). Devolve se há algum erro.
  const show = (found: Record<string, string>) => {
    setErrors(found);
    const at = Object.keys(found)
      .map((f) => /^levels\[(\d+)\]/.exec(f)?.[1])
      .find((i) => i !== undefined);
    if (at !== undefined && rows[Number(at)]) setOpen(rows[Number(at)].key);
    return Object.keys(found).length > 0;
  };

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const found: Record<string, string> = {};
    rows.forEach((r, i) => {
      const name = r.name.trim();
      if (name.length < MIN_NAME || name.length > MAX_NAME) found[`levels[${i}].name`] = t("modalities.graduation.nameInvalid");
    });
    if (show(found)) return;
    setBusy(true);
    setFailure(null);
    try {
      await actions.saveLevels(
        modality.id,
        rows.map((r) => ({ name: r.name.trim(), color: r.color, secondaryColor: r.secondaryColor || null, maxDegree: Number(r.maxDegree), minAge: num(r.minAge), maxAge: num(r.maxAge), kids: r.kids })),
      );
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : [];
      if (!fields.length) setFailure(e);
      const shown = /\.(name|maxDegree|minAge|maxAge)$/;
      show({
        ...Object.fromEntries(fields.map((f) => [f.field, f.message])),
        ...(fields.some((f) => !shown.test(f.field)) ? { form: t("modalities.graduation.saveError") } : {}),
      });
      setBusy(false);
      return;
    }
    toast.success(t("platform.catalog.graduation.done"));
    onSaved();
    onClose();
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("modalities.graduation.dialogTitle", { name: modality.name })}
      size="lg"
      scrim="canvas"
      className="max-w-[720px]"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="platform-graduation-form" loading={busy}>
            {t("modalities.graduation.save")}
          </Button>
        </>
      }
    >
      <form id="platform-graduation-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {failure != null && <ActionError error={failure} />}
        {errors.form && <Banner tone="danger">{errors.form}</Banner>}
        {rows.length === 0 ? (
          <p className="text-muted-foreground">{t("modalities.graduation.empty")}</p>
        ) : (
          <>
            <ColorSequence rows={rows} />
            <LevelGroups
              flat
              rows={rows}
              groups={groupLevels(
                rows.map(() => ({ minAge: null, maxAge: null })),
                [],
              )}
              errors={errors}
              open={open}
              onOpen={setOpen}
              onPatch={(key, patch) => change((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)))}
              onMove={(_, from, to) =>
                change((all) => {
                  if (to < 0 || to >= all.length || from === to) return all;
                  const next = [...all];
                  next.splice(to, 0, ...next.splice(from, 1));
                  return next;
                })
              }
              onRemove={(key) => change((all) => all.filter((r) => r.key !== key))}
            />
          </>
        )}
        <div className="self-center">
          <Button
            type="button"
            variant="ghost"
            disabled={rows.length >= MAX_LEVELS}
            onClick={() => {
              const row = toRow({ name: "", color: neutralColor(), secondaryColor: null, maxDegree: 4, minAge: null, maxAge: null, kids: false });
              change((all) => [...all, row]);
              setOpen(row.key);
            }}
          >
            <Plus aria-hidden />
            {t("modalities.graduation.add")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
