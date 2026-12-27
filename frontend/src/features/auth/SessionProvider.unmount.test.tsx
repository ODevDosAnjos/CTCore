import { render } from "@testing-library/react";
import { SessionProvider } from "./SessionProvider";

// Se a resposta chega depois do fim do ambiente de teste (sem `window`), atualizar o estado vira erro não tratado.
describe("sessão que responde depois de desmontar", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("não atualiza o estado", async () => {
    const pending: (() => void)[] = [];
    vi.stubGlobal("fetch", () => new Promise((_, reject) => pending.push(() => reject(new TypeError("fora")))));
    render(<SessionProvider>tela</SessionProvider>).unmount();
    vi.stubGlobal("window", undefined);
    for (let attempt = 0; attempt < 3; attempt++) {
      pending[attempt]?.();
      await new Promise((done) => setTimeout(done, 5));
    }
    expect(pending).toHaveLength(3);
  });
});
