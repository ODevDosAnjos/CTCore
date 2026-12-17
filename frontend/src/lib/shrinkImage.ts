// RF-COM-02 (issue 658, D7): a imagem do comunicado é reduzida no navegador antes de subir, sem cortar nada. É conveniência: o servidor confere de novo
// o formato pelos bytes e o limite de 5 MB.
const TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_SIDE = 1600;
export const MAX_BYTES = 5 * 1024 * 1024;

/** `format`: não é JPG, PNG nem WebP (ou não decodifica); `size`: nem recodificada coube em 5 MB. */
export class ImageRejected extends Error {
  constructor(readonly reason: "format" | "size") {
    super(reason);
  }
}

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new ImageRejected("format"))), type, quality));

/** Até 1600 px no lado maior, mantendo a proporção, e até 5 MB (recodifica em JPEG se preciso). Imagem que já cabe volta como está. */
export async function shrinkImage(file: File): Promise<File> {
  if (!TYPES.includes(file.type)) throw new ImageRejected("format");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new ImageRejected("format");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= MAX_BYTES) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let type = file.type;
  let blob = await encode(canvas, type);
  // ponytail: transparência do PNG vira fundo preto no JPEG; só acontece em PNG que nem reduzido cabe em 5 MB.
  for (const quality of [0.85, 0.7, 0.55]) {
    if (blob.size <= MAX_BYTES) break;
    type = "image/jpeg";
    blob = await encode(canvas, type, quality);
  }
  if (blob.size > MAX_BYTES) throw new ImageRejected("size");
  return new File([blob], type === file.type ? file.name : `${file.name.replace(/\.\w+$/, "")}.jpg`, { type });
}
