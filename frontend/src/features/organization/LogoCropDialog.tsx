import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { LOGO_SIZE } from "./logoFile";
import { ActionError } from "@/components/errors/ActionError";

const PREVIEW = 256;
const clamp = (n: number) => Math.min(100, Math.max(0, n));

/** Saída do corte; a proporção do recorte segue a dela. */
export type CropOutput = { width: number; height: number; type: string };
const LOGO_OUTPUT: CropOutput = { width: LOGO_SIZE, height: LOGO_SIZE, type: "image/png" };

// Corte da logo (RF-ORG-01, D6): feito no navegador, saída 512 x 512 em PNG por padrão; o servidor só confere o resultado.
// Com `output` (ex.: foto da unidade 1200 x 900 em JPEG, issue 627), o recorte fica na proporção pedida.
export function LogoCropDialog({
  file,
  onCancel,
  onConfirm,
  labels,
  positionControls = true,
  output = LOGO_OUTPUT,
}: {
  file: File;
  onCancel: () => void;
  onConfirm: (logo: Blob) => Promise<void>;
  /** Textos próprios quando o corte serve a outra imagem (ex.: foto do professor); o padrão é o da logo. */
  labels?: { title: string; hint: string; preview: string; error: string };
  /** Sem os controles de posição, o ajuste é só por ampliação e arrastando a imagem (matrícula, D6 do item 659). */
  positionControls?: boolean;
  output?: CropOutput;
}) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [px, setPx] = useState(50);
  const [py, setPy] = useState(50);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setImage(img);
    img.onerror = () => setFailed(true);
    img.src = url;
    // Com o efeito repetido (StrictMode), a imagem anterior não pode marcar erro depois que a URL dela foi revogada.
    return () => {
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const ratio = output.width / output.height;
  const previewHeight = Math.round(PREVIEW / ratio);
  // Retângulo de origem na proporção da saída: o maior que cabe, dividido pela ampliação; a posição (0 a 100) anda dentro do que sobra.
  function source(img: HTMLImageElement) {
    const fitsWidth = img.width / img.height <= ratio;
    const w = (fitsWidth ? img.width : img.height * ratio) / zoom;
    return { w, h: w / ratio };
  }

  function draw(target: HTMLCanvasElement, width: number, height: number) {
    const ctx = target.getContext("2d");
    if (!ctx || !image) return;
    const { w, h } = source(image);
    target.width = width;
    target.height = height;
    ctx.drawImage(image, ((image.width - w) * px) / 100, ((image.height - h) * py) / 100, w, h, 0, 0, width, height);
  }

  useEffect(() => {
    if (canvas.current) draw(canvas.current, PREVIEW, previewHeight);
  });

  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current || !image) return;
    const { w, h } = source(image);
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    // Arrastar a imagem para a direita leva o recorte para a esquerda.
    setPx((p) => clamp(p - (dx / PREVIEW) * 100 * (w / Math.max(image.width - w, 1))));
    setPy((p) => clamp(p - (dy / previewHeight) * 100 * (h / Math.max(image.height - h, 1))));
  }

  async function confirm() {
    const out = document.createElement("canvas");
    draw(out, output.width, output.height);
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, output.type, 0.9));
    setBusy(true);
    try {
      if (!blob) throw new Error("crop");
      await onConfirm(blob);
    } catch (err) {
      setFailure(err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const slider = (label: string, value: number, set: (n: number) => void, min: number, max: number, step: number) => (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="min-h-11" />
    </label>
  );

  return (
    <Modal open onOpenChange={(open) => !open && onCancel()} title={labels?.title ?? t("organization.crop.title")}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{labels?.hint ?? t("organization.crop.hint")}</p>
        {failed && (
          <Banner tone="danger">{image ? (labels?.error ?? <ActionError plain error={failure} />) : t("organization.crop.loadError")}</Banner>
        )}
        <canvas
          ref={canvas}
          role="img"
          aria-label={labels?.preview ?? t("organization.crop.preview")}
          width={PREVIEW}
          height={previewHeight}
          className={`mx-auto max-w-full touch-none rounded-md border ${ratio === 1 ? "size-64" : "h-48 w-64"}`}
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        />
        {slider(t("organization.crop.zoom"), zoom, setZoom, 1, 4, 0.05)}
        {positionControls && slider(t("organization.crop.horizontal"), px, setPx, 0, 100, 1)}
        {positionControls && slider(t("organization.crop.vertical"), py, setPy, 0, 100, 1)}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!image || busy} onClick={confirm}>
            {busy ? t("organization.crop.sending") : t("organization.crop.confirm")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
