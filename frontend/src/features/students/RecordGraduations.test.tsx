import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { RecordGraduations } from "./RecordGraduations";

function setup(canRegister: boolean) {
  queryClient.clear();
  server.use(
    http.get("/api/v1/auth/session", () =>
      HttpResponse.json({ account: { id: "a", email: "x@exemplo.com", name: "Carla" }, links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }], activeLinkId: "l1", twoFactor: { enabled: false, required: false } }),
    ),
    http.get("/api/v1/graduations/context", () => HttpResponse.json({ studentId: "s1", name: "Davi", birthDate: "2000-01-01", notifyDefault: true, modalities: [] })),
  );
  return render(
    <SessionProvider>
      <ToastProvider>
        <RecordGraduations studentId="s1" studentName="Davi Nogueira" canRegister={canRegister} onChanged={() => {}} />
      </ToastProvider>
    </SessionProvider>,
  );
}

describe("aba Graduações da ficha (RF-GRA-02)", () => {
  it("quem registra abre a janela com o aluno preenchido", async () => {
    const { container } = setup(true);
    expect(screen.getByText(/Um erro vira um registro de “Correção”/i)).toBeInTheDocument();
    const button = await screen.findByRole("button", { name: "Registrar Graduação" });
    expect(await axeViolations(container)).toEqual([]);
    await userEvent.setup().click(button);
    expect(await screen.findByText("Davi Nogueira")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("sem permissão de registrar não há botão", async () => {
    setup(false);
    await screen.findByText(/Um erro vira/);
    expect(screen.queryByRole("button", { name: "Registrar Graduação" })).toBeNull();
  });
});
