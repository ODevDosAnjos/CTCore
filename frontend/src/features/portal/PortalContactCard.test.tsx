import { render, screen } from "@testing-library/react";
import { setDeviceNarrow } from "@/test/device";
import { PortalContactCard } from "./PortalContactCard";

const unit = { name: "Tijuca", address: null, phone: "(21) 97000-1200", email: "tijuca@exemplo.example" };

describe("PortalContactCard (RF-POR-05, RN-INA-08)", () => {
  it("CA4: mostra o telefone e o e-mail da unidade, sem botão de conversa", () => {
    render(<PortalContactCard unit={unit} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("(21) 97000-1200 · tijuca@exemplo.example")).toBeInTheDocument();
    expect(screen.getByText(/Quer combinar o pagamento ou voltar a treinar\? A equipe da Tijuca/)).toBeInTheDocument();
  });

  it("CA4: sem telefone só o e-mail; sem unidade não há cartão", () => {
    const { rerender } = render(<PortalContactCard unit={{ ...unit, phone: null }} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("tijuca@exemplo.example")).toBeInTheDocument();
    rerender(<PortalContactCard unit={null} />);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("CA4: no celular só o texto curto", () => {
    setDeviceNarrow(true);
    render(<PortalContactCard unit={unit} />);
    expect(screen.getByText("A equipe da Tijuca responde pelo telefone ou e-mail.")).toBeInTheDocument();
    expect(screen.queryByText(/tijuca@exemplo/)).not.toBeInTheDocument();
  });
});
