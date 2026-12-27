// Gera public-site/og.png (1200x630) nas cores do tema, sem foto (D6). Uso (de dentro de frontend/): node scripts/gerar-og.mjs
import { createWriteStream, mkdirSync } from "node:fs";
import { PNG } from "pngjs";

const [L, A] = [1200, 630];
const png = new PNG({ width: L, height: A });
const retangulo = (x0, y0, w, h, [r, g, b]) => {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const i = (L * y + x) << 2;
      png.data[i] = r;
      png.data[i + 1] = g;
      png.data[i + 2] = b;
      png.data[i + 3] = 255;
    }
};
retangulo(0, 0, L, A, [0x1b, 0x1b, 0x1f]); // --primary
retangulo(120, 150, 150, 150, [0xc8, 0x46, 0x2c]); // --brand
retangulo(120, 360, 760, 28, [0xec, 0xe9, 0xe2]); // --foreground (escuro)
retangulo(120, 410, 560, 20, [0xa8, 0xa3, 0x98]); // --muted-foreground (escuro)
retangulo(0, A - 16, L, 16, [0xc8, 0x46, 0x2c]);
mkdirSync("public-site", { recursive: true });
png.pack().pipe(createWriteStream("public-site/og.png"));
