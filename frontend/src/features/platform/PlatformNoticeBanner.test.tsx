import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { setup } from "@/features/subscription/testSetup";
import { axeViolations } from "@/test/axe";

// RF-PNL-08, CA5 e CA6: a faixa da gestão (sem fechar, importante em destaque, nada em erro).
const region = () => screen.findByRole("region", { name: "Avisos da plataforma" });
const none = () => screen.queryByRole("region", { name: "Avisos da plataforma" });
const active = (list: { id: string; title: string; text: string; important: boolean }[]) => server.use(http.get("/api/v1/notices/active", () => HttpResponse.json(list)));

describe("PlatformNoticeBanner (RF-PNL-08)", () => {
  it("mostra cada aviso, sem botão de fechar, com tom de alerta só no importante", async () => {
    active([
      { id: "1", title: "Manutenção programada", text: "Sábado, das 2h às 3h.", important: true },
      { id: "2", title: "Novidades da chamada", text: "A chamada mostra aniversários.", important: false },
    ]);
    setup("COORDINATOR", "/");
    const r = await region();
    expect(r).toHaveTextContent("Manutenção programada. Sábado, das 2h às 3h.");
    expect(r.querySelectorAll("[data-tone]")[0]).toHaveAttribute("data-tone", "warn");
    expect(r.querySelectorAll("[data-tone]")[1]).toHaveAttribute("data-tone", "info");
    expect(r.querySelector("button")).toBeNull();
    expect(await axeViolations(r)).toEqual([]);
  });

  it("sem aviso não mostra nada", async () => {
    active([]);
    setup("ADMINISTRATOR", "/");
    await new Promise((r) => setTimeout(r, 50));
    expect(none()).not.toBeInTheDocument();
  });

  it.each([500, 403])("erro %s na consulta não mostra faixa", async (code) => {
    let hits = 0;
    server.use(http.get("/api/v1/notices/active", () => { hits += 1; return new Response(null, { status: code }); }));
    setup("COORDINATOR", "/");
    await waitFor(() => expect(hits).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(none()).not.toBeInTheDocument();
  });
});
