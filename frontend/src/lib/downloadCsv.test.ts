import { vi } from "vitest";
import { downloadCsv } from "./downloadCsv";

describe("downloadCsv (issue 116)", () => {
  let blob: Blob | undefined;
  const names: string[] = [];
  beforeEach(() => {
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => ((blob = b as Blob), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("CA7: BOM, ponto e vírgula, CRLF, aspas e fórmula neutralizada", async () => {
    downloadCsv("a.csv", ["Quem", "Onde"], [["Ana; a \"B\"", "um\ndois"], ["=1+1", "+55"], ["-x", "@y"], ["\tz", "\nw"]]);
    expect(names).toEqual(["a.csv"]);
    const bytes = new Uint8Array(await blob!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe(
      "Quem;Onde\r\n\"Ana; a \"\"B\"\"\";\"um\ndois\"\r\n'=1+1;'+55\r\n'-x;'@y\r\n'\tz;\"'\nw\"\r\n",
    );
  });
});
