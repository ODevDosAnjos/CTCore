import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".tsx") && !e.name.includes(".test.") ? [join(dir, e.name)] : []));

// Lista em cache (#889): o `cacheKey` é o que separa uma tela da outra; repetido, as listas se misturariam.
describe("cacheKey das listas", () => {
  it("cada tela tem o seu, sem repetir", () => {
    const keys = files("src/features").flatMap((f) => [...readFileSync(f, "utf8").matchAll(/cacheKey="([^"]+)"/g)].map((m) => m[1]));
    expect(keys.length).toBeGreaterThanOrEqual(13);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
