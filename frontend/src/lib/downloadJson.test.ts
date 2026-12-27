import { http, HttpResponse } from "msw";
import { vi } from "vitest";
import { server } from "@/mocks/server";
import { downloadJson } from "./downloadJson";

describe("downloadJson (issue 117)", () => {
  let blob: Blob | undefined;
  const names: string[] = [];
  beforeEach(() => {
    blob = undefined;
    names.length = 0;
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => ((blob = b as Blob), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("salva a resposta com o nome dado", async () => {
    server.use(http.get("/api/v1/x", () => HttpResponse.json({ students: [] })));
    await downloadJson("/x", "a.json");
    expect(names).toEqual(["a.json"]);
    expect(JSON.parse(await blob!.text())).toEqual({ students: [] });
  });

  it("erro da API sobe e nada é salvo", async () => {
    server.use(http.get("/api/v1/x", () => new HttpResponse(null, { status: 500 })));
    await expect(downloadJson("/x", "a.json")).rejects.toMatchObject({ status: 500 });
    expect(names).toEqual([]);
  });
});
