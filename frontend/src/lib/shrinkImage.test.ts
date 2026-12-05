import { ImageRejected, MAX_BYTES, shrinkImage } from "./shrinkImage";

// jsdom não decodifica imagem nem desenha: o decodificador e o canvas são simulados; o blob tem o tamanho que o teste pede.
let size: (type: string, quality?: number) => number;
const toBlob = vi.fn(function (this: HTMLCanvasElement, cb: BlobCallback, type: string, quality?: number) {
  cb(new Blob([new Uint8Array(size(type, quality))], { type }));
});
const drawImage = vi.fn();

beforeEach(() => {
  size = () => 1000;
  toBlob.mockClear();
  drawImage.mockClear();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as never;
  HTMLCanvasElement.prototype.toBlob = toBlob as never;
});
afterEach(() => vi.unstubAllGlobals());

const bitmap = (width: number, height: number) => vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width, height, close: vi.fn() })));
const file = (name: string, type: string, bytes = 10) => new File([new Uint8Array(bytes)], name, { type });

describe("shrinkImage (issue 658, CA19, CA20)", () => {
  it("PNG de 4000 x 3000 vira 1600 x 1200 no mesmo formato, até 5 MB", async () => {
    bitmap(4000, 3000);
    const out = await shrinkImage(file("faixa.png", "image/png", 9 * 1024 * 1024));
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 1200);
    expect(out.type).toBe("image/png");
    expect(out.name).toBe("faixa.png");
    expect(out.size).toBeLessThanOrEqual(MAX_BYTES);
  });

  it("800 x 600 de 200 kB vai como está", async () => {
    bitmap(800, 600);
    const original = file("foto.jpg", "image/jpeg", 200 * 1024);
    expect(await shrinkImage(original)).toBe(original);
    expect(toBlob).not.toHaveBeenCalled();
  });

  it("reduzida e ainda acima de 5 MB, recodifica em JPEG com qualidade menor até caber", async () => {
    bitmap(1200, 1200);
    size = (type, quality) => (type === "image/jpeg" && quality === 0.7 ? 1024 : 6 * 1024 * 1024);
    const out = await shrinkImage(file("grande.png", "image/png", 7 * 1024 * 1024));
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("grande.jpg");
    expect(toBlob.mock.calls.map((c) => c[2])).toEqual([undefined, 0.85, 0.7]);
  });

  it("nem em JPEG coube: recusa por tamanho", async () => {
    bitmap(1200, 1200);
    size = () => 6 * 1024 * 1024;
    await expect(shrinkImage(file("enorme.webp", "image/webp", 7 * 1024 * 1024))).rejects.toMatchObject({ reason: "size" });
  });

  it("GIF e PDF são recusados por formato, sem decodificar", async () => {
    const decode = vi.fn();
    vi.stubGlobal("createImageBitmap", decode);
    for (const f of [file("a.gif", "image/gif"), file("a.pdf", "application/pdf")]) {
      await expect(shrinkImage(f)).rejects.toBeInstanceOf(ImageRejected);
      await expect(shrinkImage(f)).rejects.toMatchObject({ reason: "format" });
    }
    expect(decode).not.toHaveBeenCalled();
  });
});
