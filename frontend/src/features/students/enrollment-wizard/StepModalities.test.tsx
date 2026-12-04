import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { OtherClasses } from "../ModalityPickers";
import { StepModalities } from "./StepModalities";
import { newModality } from "./request";
import type { ModalityDraft } from "./types";

const ADULT_ID = "00000000-0000-0000-0000-000000000701";
const clean = (s: string | null) => (s ?? "").replace(/\u00a0/g, " ");

const onAgeBlock = vi.fn();
function Host({ age, initial }: { age?: number; initial?: Partial<ModalityDraft> }) {
  const [m, setM] = useState<ModalityDraft[]>([{ ...newModality(), ...initial }]);
  return <StepModalities studentId={ADULT_ID} activeCount={0} takenModalityIds={new Set()} modalities={m} errors={{}} age={age} onChange={setM} onAgeBlock={onAgeBlock} />;
}

const CENTRO = "00000000-0000-0000-0000-000000000021";
const BJJ = "00000000-0000-0000-0000-000000000103";
const slot = (weekday: number) => [{ weekday, startsAt: "19:00", endsAt: "20:00" }];
const kids = { id: "k1", name: "Jiu-Jitsu Kids", schedule: slot(1), activeStudents: 3, capacity: 20, ageRange: { name: "Infantil", minAge: 4, maxAge: 12 } };
const adults = { id: "a1", name: "Jiu-Jitsu Adulto", schedule: slot(2), activeStudents: 18, capacity: 25, ageRange: { name: "Adulto", minAge: 18, maxAge: null } };
const free = { id: "f1", name: "Jiu-Jitsu Livre", schedule: slot(4), activeStudents: 5, capacity: null, ageRange: null };
function classes(items: unknown[]) {
  server.use(http.get("/api/v1/classes", () => HttpResponse.json({ items, total: items.length, page: 0, size: 100 })));
}

async function mount(props: { age?: number; initial?: Partial<ModalityDraft> } = {}) {
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
  server.use(http.get("/api/v1/units/:id/modalities", () => HttpResponse.json({ canManage: true, items: [{ id: BJJ, name: "Jiu-Jitsu", offered: true }] })));
  render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <Host {...props} />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  const user = userEvent.setup();
  const pick = async (label: string, option: RegExp | string) => user.selectOptions(await screen.findByLabelText(label), await screen.findByRole("option", { name: option }));
  return { user, pick };
}

async function open() {
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
  server.use(http.get("/api/v1/units/:id/modalities", () => HttpResponse.json({ canManage: true, items: [{ id: "00000000-0000-0000-0000-000000000103", name: "Jiu-Jitsu", offered: true }] })));
  render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <Host />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  const user = userEvent.setup();
  const pick = async (label: string, option: RegExp | string) => user.selectOptions(await screen.findByLabelText(label), await screen.findByRole("option", { name: option }));
  await pick("Unidade", /Centro/);
  await pick("Modalidade", "Jiu-Jitsu");
  await pick("Turma principal", /^Jiu-Jitsu Adulto/);
  await pick("Plano", /Jiu-Jitsu Livre/);
  return { user, pick };
}

describe("etapa 2: cartão da modalidade (CA10 a CA12)", () => {
  it("CA10: ponto de cor com o nome, lixeira com nome acessível e Outros horários em popover", async () => {
    await open();
    expect(screen.getByRole("heading", { name: "Jiu-Jitsu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remover" })).toBeInTheDocument();
  });

  it("CA10: turma acima da capacidade mostra o banner âmbar e não bloqueia", async () => {
    server.use(http.get("/api/v1/students/:id/enrollment/class-warnings", () => HttpResponse.json({ studentAge: 30, ageRange: null, ageOutOfRange: false, capacity: 25, activeStudents: 25, overCapacity: true })));
    await open();
    expect(await screen.findByText("Turma acima da capacidade com esta matrícula: 26 de 25. Você pode seguir; a capacidade só avisa.")).toBeInTheDocument();
  });

  it("CA11 e CA12: benefício em porcentagem e em valor recalculam a mensalidade e pedem motivo, sem Decidido por", async () => {
    const { user, pick } = await open();
    expect(clean((await screen.findByText(/^Mensalidade:/)).textContent)).toBe("Mensalidade: R$ 200,00");
    await pick("Benefício (opcional)", "Bolsa em porcentagem");
    await user.type(screen.getByLabelText(/Porcentagem/), "10");
    expect(clean(screen.getByText(/^Mensalidade:/).textContent)).toBe("Mensalidade: R$ 200,00 − 10% = R$ 180,00");
    expect(screen.getByRole("combobox", { name: "Motivo" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Decidido por")).toBeNull();
    await pick("Benefício (opcional)", "Desconto em valor");
    await user.type(screen.getByLabelText("Valor do desconto"), "2000");
    expect(clean(screen.getByText(/^Mensalidade:/).textContent)).toBe("Mensalidade: R$ 200,00 − R$ 20,00 = R$ 180,00");
    await pick("Benefício (opcional)", "Nenhum");
    expect(clean(screen.getByText(/^Mensalidade:/).textContent)).toBe("Mensalidade: R$ 200,00");
  });

  it("CA6 e CA7: porcentagem não passa de 100 e o desconto em valor não passa do valor do plano", async () => {
    const { user, pick } = await open();
    await pick("Benefício (opcional)", "Bolsa em porcentagem");
    await user.type(screen.getByLabelText(/Porcentagem/), "999");
    expect(screen.getByLabelText(/Porcentagem/)).toHaveValue("99");
    await pick("Benefício (opcional)", "Desconto em valor");
    const valor = screen.getByLabelText("Valor do desconto");
    await user.type(valor, "20001");
    expect(valor).toHaveValue("R$ 20,00");
    await user.clear(valor);
    await user.type(valor, "20000");
    expect(valor).toHaveValue("R$ 200,00");
  });

  it("remover tira o cartão", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "Remover" }));
    expect(screen.queryByRole("heading", { name: "Jiu-Jitsu" })).toBeNull();
    expect(within(document.body).getByRole("button", { name: "Adicionar outra modalidade" })).toBeEnabled();
  });
});

describe("etapa 2: turma principal primeiro e faixa etária (item 659)", () => {
  beforeEach(() => onAgeBlock.mockReset());

  it("CA6: antes da turma principal não há plano, benefício nem graduação; a turma mostra horários e ocupação", async () => {
    classes([adults, free]);
    const { pick } = await mount({ age: 30 });
    await pick("Unidade", /Centro/);
    await pick("Modalidade", "Jiu-Jitsu");
    expect(await screen.findByRole("option", { name: /^Jiu-Jitsu Adulto \(Ter 19h\) · 18 de 25/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Plano")).toBeNull();
    expect(screen.queryByLabelText("Benefício (opcional)")).toBeNull();
    expect(screen.queryByText("Outros horários")).toBeNull();
    await pick("Turma principal", /^Jiu-Jitsu Adulto/);
    expect(await screen.findByLabelText("Plano")).toBeInTheDocument();
  });

  it("CA7: aluno de 30 anos vê a turma infantil desabilitada com o motivo; rascunho com ela mostra o erro e bloqueia", async () => {
    classes([kids, adults]);
    await mount({ age: 30, initial: { unitId: CENTRO, modalityId: BJJ, primaryClassId: "k1" } });
    const option = await screen.findByRole("option", { name: /^Jiu-Jitsu Kids .*fora da faixa etária \(Infantil\)/ });
    expect(option).toBeDisabled();
    expect(screen.getByRole("option", { name: /^Jiu-Jitsu Adulto/ })).toBeEnabled();
    expect(await screen.findByText("A idade do aluno está fora da faixa etária desta turma. Escolha outra turma.")).toBeInTheDocument();
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), true);
  });

  it("CA9: Outros horários só depois da turma, só com as que cabem na idade, e sem bloquear", async () => {
    classes([kids, adults, free]);
    const { user, pick } = await mount({ age: 30 });
    await pick("Unidade", /Centro/);
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma principal", /^Jiu-Jitsu Adulto/);
    await user.click(await screen.findByRole("button", { name: "Escolha" }));
    const dialog = screen.getByRole("dialog", { name: "Outros horários" });
    expect(within(dialog).getByLabelText(/Jiu-Jitsu Livre/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Jiu-Jitsu Kids/)).toBeNull();
    await user.click(within(dialog).getByLabelText(/Jiu-Jitsu Livre/));
    expect(onAgeBlock).not.toHaveBeenCalledWith(expect.any(String), true);
  });

  it("CA9: sem outra turma que caiba na idade, Outros horários não aparece", async () => {
    classes([kids, adults]);
    const { pick } = await mount({ age: 30 });
    await pick("Unidade", /Centro/);
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma principal", /^Jiu-Jitsu Adulto/);
    await screen.findByLabelText("Plano");
    expect(screen.queryByText("Outros horários")).toBeNull();
  });

  it.each([
    [false, 0],
    [true, 1],
  ])("CA12: comprovante exigido %s → área de anexo %i vez", async (required, count) => {
    classes([adults]);
    server.use(http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: true, requireOriginProof: required, levels: [{ id: "l1", name: "Azul", maxDegree: 4 }] })));
    const { pick } = await mount({ age: 30 });
    await pick("Unidade", /Centro/);
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma principal", /^Jiu-Jitsu Adulto/);
    await pick("Graduação de origem", "Azul");
    expect(screen.queryAllByText("Arraste o arquivo aqui ou escolha")).toHaveLength(count);
  });

  it("CA12: arquivo acima de 5 MB mostra o erro do arquivo e não envia", async () => {
    const user = userEvent.setup();
    classes([adults]);
    server.use(http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: true, requireOriginProof: true, levels: [{ id: "l1", name: "Azul", maxDegree: 4 }] })));
    const { pick } = await mount({ age: 30 });
    await pick("Unidade", /Centro/);
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma principal", /^Jiu-Jitsu Adulto/);
    await pick("Graduação de origem", "Azul");
    expect(screen.queryByText("Envie JPG, PNG, WebP ou PDF de até 5 MB.")).toBeNull();
    await user.upload(screen.getByLabelText("Comprovante da graduação (obrigatório)"), new File([new Uint8Array(5 * 1024 * 1024 + 1)], "grande.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Envie JPG, PNG, WebP ou PDF de até 5 MB.")).toBeInTheDocument();
  });
});

describe("Outros horários em popover", () => {
  it("abre o bloco com as demais turmas e conta as marcadas", async () => {
    const user = userEvent.setup();
    const Wrap = () => {
      const [v, setV] = useState<string[]>([]);
      return <OtherClasses popover options={[{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }]} primary="a" value={v} onChange={setV} />;
    };
    render(<Wrap />);
    await user.click(screen.getByRole("button", { name: "Escolha" }));
    await user.click(within(screen.getByRole("dialog", { name: "Outros horários" })).getByLabelText("B"));
    expect(screen.getByRole("button", { name: "Selecionados: 1" })).toBeInTheDocument();
  });
});
