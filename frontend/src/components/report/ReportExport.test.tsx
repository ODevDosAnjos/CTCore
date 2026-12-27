import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ReportExport } from "./ReportExport";

// Issue 163 (RN-REL-07, RN-EXP-01): confirmar, desistir e falhar.
describe("ReportExport", () => {
  let blob: Blob | undefined;
  let names: string[] = [];
  beforeEach(() => {
    blob = undefined;
    names = [];
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => ((blob = b as Blob), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const file = { fileName: "financeiro.csv", header: ["Mês", "Recebido"], rows: [["out/2026*", "=1+1"]] };
  const open = () => userEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));

  it("CA9: a janela diz o que sai; 'Não' não busca nada", async () => {
    const onExport = vi.fn().mockResolvedValue(file);
    render(<ReportExport summary="Os meses do filtro." onExport={onExport} />);
    await open();
    expect(screen.getByRole("dialog")).toHaveTextContent("Os meses do filtro.");
    await userEvent.click(screen.getByRole("button", { name: "Não" }));
    expect(onExport).not.toHaveBeenCalled();
    expect(names).toEqual([]);
  });

  it("CA9: 'Sim, Exportar' baixa com BOM, ';', CRLF e sem fórmula, e fecha", async () => {
    render(<ReportExport summary="x" onExport={vi.fn().mockResolvedValue(file)} />);
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Sim, Exportar" }));
    expect(names).toEqual(["financeiro.csv"]);
    const bytes = new Uint8Array(await blob!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe("Mês;Recebido\r\nout/2026*;'=1+1\r\n");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("CA9: na falha o erro aparece, a janela continua aberta e nada é baixado", async () => {
    render(<ReportExport summary="x" onExport={vi.fn().mockRejectedValue(new Error("falha"))} />);
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Sim, Exportar" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(names).toEqual([]);
  });
});
