import { useRef, useState } from "react";
import { Plus, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { LogoCropDialog } from "@/features/organization/LogoCropDialog";
import { checkLogoFile, LOGO_TYPES } from "@/features/organization/logoFile";
import type { PhotoApi, UnitDetail } from "./useUnitSettings";
import { ActionError } from "@/components/errors/ActionError";

export const MAX_PHOTOS = 6;
// D4 da issue 627: o navegador corta em 4:3 e envia 1200 x 900 JPEG; o servidor confere a proporção.
const PHOTO_OUTPUT = { width: 1200, height: 900, type: "image/jpeg" };

type Removing = { cover: true } | { cover: false; id: string; n: number };

// Issue 627 (RF-ORG-04): capa e até 6 fotos da estrutura. Gravam na hora, fora do Descartar/Salvar (D5), como a logo.
export function UnitPhotosCard({ detail, photos }: { detail: UnitDetail; photos: PhotoApi }) {
  const { t } = useTranslation();
  const toast = useToast();
  const coverInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = useState<{ file: File; cover: boolean } | null>(null);
  const [removing, setRemoving] = useState<Removing | null>(null);

  function pick(file: File | undefined, cover: boolean) {
    if (!file) return;
    const problem = checkLogoFile(file);
    if (problem) {
      toast.error(t(problem === "type" ? "unitSettings.photos.typeError" : "unitSettings.photos.sizeError"));
      return;
    }
    setCropping({ file, cover });
  }

  const fileInput = (ref: React.RefObject<HTMLInputElement | null>, cover: boolean) => (
    <input
      ref={ref}
      type="file"
      hidden
      aria-label={t("unitSettings.photos.file")}
      accept={LOGO_TYPES.join(",")}
      onChange={(e) => {
        pick(e.target.files?.[0], cover);
        e.target.value = "";
      }}
    />
  );

  return (
    <Card heading="h2" title={t("unitSettings.photos.title")}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t("unitSettings.photos.hint")}</p>
        <section className="flex flex-col gap-2" aria-labelledby="unit-cover-title">
          <h3 id="unit-cover-title" className="text-sm font-medium">
            {t("unitSettings.photos.cover")}
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            {detail.coverPhoto ? (
              <img src={detail.coverPhoto.url} alt={t("unitSettings.photos.coverAlt")} width={192} height={144} className="aspect-[4/3] w-48 rounded-card border object-cover" />
            ) : (
              <span className="flex aspect-[4/3] w-48 items-center justify-center rounded-card border border-dashed text-sm text-muted-foreground">
                {t("unitSettings.photos.coverEmpty")}
              </span>
            )}
            <div className="flex flex-wrap gap-2">
              {fileInput(coverInput, true)}
              <Button type="button" variant="secondary" size="sm" icon={<Upload aria-hidden="true" />} onClick={() => coverInput.current?.click()}>
                {detail.coverPhoto ? t("unitSettings.photos.coverReplace") : t("unitSettings.photos.coverUpload")}
              </Button>
              {detail.coverPhoto && (
                <Button writes type="button" variant="secondary" size="sm" onClick={() => setRemoving({ cover: true })}>
                  {t("unitSettings.photos.coverRemove")}
                </Button>
              )}
            </div>
          </div>
        </section>
        <section className="flex flex-col gap-2" aria-labelledby="unit-structure-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="unit-structure-title" className="text-sm font-medium">
              {t("unitSettings.photos.structure")}
            </h3>
            <span className="text-xs text-muted-foreground">{t("unitSettings.photos.structureCount", { n: detail.photos.length, max: MAX_PHOTOS })}</span>
          </div>
          {detail.photos.length === 0 && <p className="text-sm text-muted-foreground">{t("unitSettings.photos.structureEmpty")}</p>}
          {detail.photos.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {detail.photos.map((photo, i) => (
                <li key={photo.id} className="flex flex-col gap-1">
                  <img src={photo.url} alt={t("unitSettings.photos.photoAlt", { n: i + 1 })} width={192} height={144} className="aspect-[4/3] w-full rounded-card border object-cover" />
                  <Button writes type="button" variant="ghost" size="sm" onClick={() => setRemoving({ cover: false, id: photo.id, n: i + 1 })}>
                    {t("unitSettings.photos.remove", { n: i + 1 })}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {detail.photos.length < MAX_PHOTOS && (
            <div>
              {fileInput(photoInput, false)}
              <Button type="button" variant="secondary" size="sm" icon={<Plus aria-hidden="true" />} onClick={() => photoInput.current?.click()}>
                {t("unitSettings.photos.add")}
              </Button>
            </div>
          )}
        </section>
      </div>
      {cropping && (
        <LogoCropDialog
          file={cropping.file}
          output={PHOTO_OUTPUT}
          labels={{
            title: t("unitSettings.photos.cropTitle"),
            hint: t("unitSettings.photos.cropHint"),
            preview: t("unitSettings.photos.cropPreview"),
            error: t("unitSettings.photos.error"),
          }}
          onCancel={() => setCropping(null)}
          onConfirm={async (photo) => {
            await (cropping.cover ? photos.uploadCover(photo) : photos.add(photo));
            setCropping(null);
            toast.success(t("unitSettings.photos.uploaded"));
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={removing?.cover ? t("unitSettings.photos.coverRemove") : t("unitSettings.photos.removeTitle")}
        summary={removing?.cover ? t("unitSettings.photos.coverRemoveSummary") : t("unitSettings.photos.removeSummary")}
        confirmLabel={removing?.cover ? t("unitSettings.photos.coverRemoveYes") : t("unitSettings.photos.removeYes")}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await (removing.cover ? photos.removeCover() : photos.remove(removing.id));
            toast.success(t("unitSettings.photos.removed"));
          } catch (e) {
            toast.error(<ActionError plain error={e} />);
            throw e;
          }
        }}
      />
    </Card>
  );
}
