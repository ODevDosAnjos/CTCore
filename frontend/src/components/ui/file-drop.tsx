import * as React from "react";
import { useTranslation } from "react-i18next";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Área de anexo: arrastar e soltar ou escolher; com arquivo, prévia da imagem (ou nome do PDF), "Trocar" e "Remover". Quem usa confere tipo e
 * tamanho em `onFile` e passa o erro de volta; textos do pt-BR.json (`fields.fileDrop`).
 */
export function FileDrop({
  label,
  accept,
  fileName,
  previewUrl,
  busy,
  error,
  onFile,
  onRemove,
}: {
  label: string;
  accept: string;
  /** Nome do arquivo já anexado; sem ele a área fica vazia. */
  fileName?: string;
  /** Endereço da prévia quando o anexo é imagem. */
  previewUrl?: string | null;
  busy?: boolean;
  error?: string;
  onFile: (file: File) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const id = React.useId();
  const input = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);
  const choose = () => input.current?.click();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        disabled={busy}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-erro` : undefined}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      {fileName ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          {previewUrl ? <img src={previewUrl} alt="" className="size-16 rounded-md object-cover" /> : <FileText aria-hidden="true" className="size-8 text-muted-foreground" />}
          <span className="min-w-0 flex-1 break-words text-sm">{fileName}</span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={choose}>
              {t("fields.fileDrop.replace")}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={onRemove}>
              {t("fields.fileDrop.remove")}
            </Button>
          </div>
        </div>
      ) : (
        <div
          data-testid="file-drop-zone"
          className={cn("flex flex-col items-center gap-2 rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground", over && "border-ring bg-surface-soft")}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file && !busy) onFile(file);
          }}
        >
          <span>{busy ? t("fields.fileDrop.sending") : t("fields.fileDrop.drop")}</span>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={choose}>
            {t("fields.file.choose")}
          </Button>
        </div>
      )}
      {error && (
        <p id={`${id}-erro`} role="alert" className="text-sm text-danger-foreground">
          {error}
        </p>
      )}
    </div>
  );
}
