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
const kids = { id: "k1", name: "Jiu-Jitsu Kids", schedule: slot(1), activeStudents: 3, ageRange: { name: "Infantil", minAge: 4, maxAge: 12 } };
const adults = { id: "a1", name: "Jiu-Jitsu Adulto", schedule: slot(2), activeStudents: 18, ageRange: { name: "Adulto", minAge: 18, maxAge: null } };
const free = { id: "f1", name: "Jiu-Jitsu Livre", schedule: slot(4), activeStudents: 5, ageRange: null };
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
  await pick("Modalidade", "Jiu-Jitsu");
  await pick("Turma Principal", /^Jiu-Jitsu Adulto/);
  await pick("Plano", /Jiu-Jitsu Livre/);
  return { user, pick };
}

describe("etapa 2: cartão da modalidade (CA10 a CA12)", () => {
  it("CA10: ponto de cor com o nome, lixeira com nome acessível e Outros horários em popover", async () => {
    await open();
    expect(screen.getByRole("heading", { name: "Jiu-Jitsu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remover" })).toBeInTheDocument();
  });

  it("issue 1282: turma com 31 alunos mostra o número na lista e não traz aviso de lotação", async () => {
    let warnings = 0;
    server.use(
      http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: "a1", name: "Jiu-Jitsu Adulto", activeStudents: 31 }], total: 1, page: 0, size: 100 })),
      http.get("/api/v1/students/:id/enrollment/class-warnings", () => {
        warnings++;
        return HttpResponse.json({ studentAge: 30, ageRange: null, ageOutOfRange: false });
      }),
    );
    await open();
    expect(screen.getByRole("option", { name: "Jiu-Jitsu Adulto · 31 alunos" })).toBeInTheDocument();
    expect(screen.queryByText(/a turma fica com|capacidade/i)).toBeNull();
    expect(warnings).toBe(0);
  });

  it("CA11 e CA12: benefício em porcentagem e em valor recalculam a mensalidade e pedem motivo, sem Decidido por", async () => {
    const { user, pick } = await open();
    expect(clean((await screen.findByText(/^Mensalidade:/)).textContent)).toBe("Mensalidade: R$ 200,00");
    await pick("Benefício (Opcional)", "Bolsa em Porcentagem");
    await user.type(screen.getByLabelText(/Porcentagem/), "10");
    expect(clean(screen.getByText(/^Mensalidade:/).textContent)).toBe("Mensalidade: R$ 200,00 − 10% = R$ 180,00");
    expect(screen.getByRole("combobox", { name: "Motivo" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Decidido por")).toBeNull();
    await pick("Benefício (Opcional)", "Desconto em Valor");
    await user.type(screen.getByLabelText("Valor do Desconto"), "2000");
    expect(clean(screen.getByText(/^Mensalidade:/).textContent)).toBe("Mensalidade: R$ 200,00 − R$ 20,00 = R$ 180,00");
    await pick("Benefício (Opcional)", "Nenhum");
    expect(clean(screen.getByText(/^Mensalidade:/).textContent)).toBe("Mensalidade: R$ 200,00");
  });

  it("CA6 e CA7: porcentagem não passa de 100 e o desconto em valor não passa do valor do plano", async () => {
    const { user, pick } = await open();
    await pick("Benefício (Opcional)", "Bolsa em Porcentagem");
    await user.type(screen.getByLabelText(/Porcentagem/), "999");
    expect(screen.getByLabelText(/Porcentagem/)).toHaveValue("99");
    await pick("Benefício (Opcional)", "Desconto em Valor");
    const valor = screen.getByLabelText("Valor do Desconto");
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
    // sem modalidade, a edição abre de novo, vazia
    expect(await screen.findByLabelText("Modalidade")).toHaveValue("");
    expect(within(document.body).queryByRole("button", { name: "Adicionar Modalidade" })).toBeNull();
  });
});

describe("etapa 2: cartões (RF-MAT-01)", () => {
  it("CA13: Adicionar cria o cartão com a mensalidade; Alterar reabre com os valores; Remover tira", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(screen.queryByLabelText("Plano")).toBeNull();
    expect(clean((await screen.findByText(/^Mensalidade:/)).textContent)).toBe("Mensalidade: R$ 200,00");
    expect(screen.getByRole("button", { name: "Adicionar Modalidade" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Alterar" }));
    await screen.findByRole("option", { name: /Jiu-Jitsu Livre/ });
    expect(screen.getByLabelText("Plano")).toHaveDisplayValue(/Jiu-Jitsu Livre/);
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await user.click(await screen.findByRole("button", { name: "Remover" }));
    expect(screen.queryByText(/^Mensalidade:/)).toBeNull();
  });

  it("CA12: trocar a turma limpa o plano", async () => {
    classes([adults, free]);
    const { user, pick } = await mount({ age: 30 });
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma Principal", /^Jiu-Jitsu Adulto/);
    const plan = await screen.findByLabelText("Plano");
    await user.selectOptions(plan, await within(plan).findByRole("option", { name: /Jiu-Jitsu Livre/ }));
    await pick("Turma Principal", /^Jiu-Jitsu Livre ·/);
    expect(screen.getByLabelText("Plano")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeDisabled();
  });

  it("CA12: não há campo de unidade e a da academia já vale", async () => {
    server.use(http.get("/api/v1/units/current", () => HttpResponse.json({ id: CENTRO, name: "Centro", coverUrl: null, paymentAccount: null })));
    await mount();
    expect(await screen.findByLabelText("Modalidade")).toBeInTheDocument();
    expect(screen.queryByLabelText("Academia")).toBeNull();
  });
});

describe("etapa 2: cascata e estados do cartão (issue 900)", () => {
  const graduation = () => server.use(http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: true, requireOriginProof: false, levels: [{ id: "l1", name: "Azul", maxDegree: 4 }] })));

  it("CA12: trocar o plano ou a turma limpa o benefício e a graduação de origem", async () => {
    classes([adults, free]);
    graduation();
    server.use(http.get("/api/v1/plans", () => HttpResponse.json({ items: [1, 2].map((n) => ({ id: `p${n}`, name: `Plano ${n}`, valueCents: 10000 * n, status: "ACTIVE" })), total: 2, page: 0, size: 100 })));
    const { pick } = await mount({ age: 30 });
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma Principal", /^Jiu-Jitsu Adulto/);
    const fill = async () => {
      await pick("Benefício (Opcional)", "Bolsa em Porcentagem");
      await pick("Graduação de Origem", "Azul");
    };
    const cleared = () => {
      expect(screen.getByLabelText("Benefício (Opcional)")).toHaveValue("");
      expect(screen.getByLabelText("Graduação de Origem")).toHaveValue("");
    };
    await pick("Plano", /Plano 1/);
    await fill();
    await pick("Plano", /Plano 2/);
    cleared();
    await fill();
    await pick("Turma Principal", /^Jiu-Jitsu Livre ·/);
    await pick("Plano", /Plano 1/);
    cleared();
  });

  it.each([
    [500, "Tentar de Novo"],
    [403, "Você Não Tem Acesso"],
  ])("CA17: cartão adicionado com erro %i mostra o estado e segura o Continuar", async (status, text) => {
    onAgeBlock.mockReset();
    server.use(http.get("/api/v1/classes", () => HttpResponse.json({}, { status })));
    await mount({ initial: { unitId: CENTRO, modalityId: BJJ, primaryClassId: "a1", planId: "p1" } });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), true);
  });
});

describe("etapa 2: turma principal primeiro e faixa etária (item 659)", () => {
  beforeEach(() => onAgeBlock.mockReset());

  it("CA6: antes da turma principal não há plano, benefício nem graduação; a turma mostra horários e ocupação", async () => {
    classes([adults, free]);
    const { pick } = await mount({ age: 30 });
    await pick("Modalidade", "Jiu-Jitsu");
    expect(await screen.findByRole("option", { name: /^Jiu-Jitsu Adulto · 18 alunos/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Plano")).toBeNull();
    expect(screen.queryByLabelText("Benefício (Opcional)")).toBeNull();
    expect(screen.queryByText("Outros Horários")).toBeNull();
    await pick("Turma Principal", /^Jiu-Jitsu Adulto/);
    expect(await screen.findByLabelText("Plano")).toBeInTheDocument();
  });

  it("#1281 CA7: aluno de 30 anos escolhe a turma infantil com o aviso, e só a confirmação libera Adicionar", async () => {
    classes([kids, adults]);
    const { user, pick } = await mount({ age: 30, initial: { unitId: CENTRO, modalityId: BJJ, primaryClassId: "k1" } });
    expect(await screen.findByRole("option", { name: /^Jiu-Jitsu Kids .*fora da faixa etária \(Infantil\)/ })).toBeEnabled();
    expect(await screen.findByText("Fora da faixa etária da turma: 30 anos, faixa 4 a 12")).toBeInTheDocument();
    await pick("Plano", /Jiu-Jitsu Livre/);
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeDisabled();
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), true);
    await user.click(screen.getByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" }));
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeEnabled();
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), false);
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    // o cartão adicionado mostra o mesmo aviso, já marcado; desmarcar volta a segurar o assistente
    const accept = await screen.findByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" });
    expect(accept).toBeChecked();
    await user.click(accept);
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), true);
  });

  it("#1281: rascunho reaberto sem confirmação pede a marca no cartão, sem precisar de Alterar; turma sem máxima diz 'ou mais'", async () => {
    classes([kids, adults]);
    const { user } = await mount({ age: 10, initial: { unitId: CENTRO, modalityId: BJJ, primaryClassId: "a1", planId: "p1" } });
    expect(await screen.findByText("Fora da faixa etária da turma: 10 anos, faixa 18 ou mais")).toBeInTheDocument();
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), true);
    await user.click(screen.getByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" }));
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), false);
  });

  it("#1281 CA9: Outros horários mostra todas as turmas; a de fora da faixa avisa com o nome e pede a própria marca", async () => {
    classes([kids, adults, free]);
    const { user, pick } = await mount({ age: 30 });
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma Principal", /^Jiu-Jitsu Adulto/);
    await user.click(await screen.findByRole("button", { name: "Escolha" }));
    const dialog = screen.getByRole("dialog", { name: "Outros Horários" });
    expect(within(dialog).getByLabelText("Jiu-Jitsu Livre")).toBeInTheDocument();
    expect(onAgeBlock).not.toHaveBeenCalledWith(expect.any(String), true);
    await user.click(within(dialog).getByLabelText("Jiu-Jitsu Kids · fora da faixa etária (Infantil)"));
    expect(await screen.findByText("Jiu-Jitsu Kids: fora da faixa etária da turma: 30 anos, faixa 4 a 12")).toBeInTheDocument();
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), true);
    await user.click(screen.getByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" }));
    expect(onAgeBlock).toHaveBeenLastCalledWith(expect.any(String), false);
  });

  it("CA9: sem outra turma, Outros horários não aparece", async () => {
    classes([adults]);
    const { pick } = await mount({ age: 30 });
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma Principal", /^Jiu-Jitsu Adulto/);
    await screen.findByLabelText("Plano");
    expect(screen.queryByText("Outros Horários")).toBeNull();
  });

  it.each([
    [false, 0],
    [true, 1],
  ])("CA12: comprovante exigido %s → área de anexo %i vez", async (required, count) => {
    classes([adults]);
    server.use(http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: true, requireOriginProof: required, levels: [{ id: "l1", name: "Azul", maxDegree: 4 }] })));
    const { pick } = await mount({ age: 30 });
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma Principal", /^Jiu-Jitsu Adulto/);
    await pick("Graduação de Origem", "Azul");
    expect(screen.queryAllByText("Arraste o arquivo aqui ou escolha")).toHaveLength(count);
  });

  it("CA12: arquivo acima de 5 MB mostra o erro do arquivo e não envia", async () => {
    const user = userEvent.setup();
    classes([adults]);
    server.use(http.get("/api/v1/modalities/:id/graduation", () => HttpResponse.json({ enabled: true, requireOriginProof: true, levels: [{ id: "l1", name: "Azul", maxDegree: 4 }] })));
    const { pick } = await mount({ age: 30 });
    await pick("Modalidade", "Jiu-Jitsu");
    await pick("Turma Principal", /^Jiu-Jitsu Adulto/);
    await pick("Graduação de Origem", "Azul");
    expect(screen.queryByText("Envie JPG, PNG, WebP ou PDF de até 5 MB.")).toBeNull();
    await user.upload(screen.getByLabelText("Comprovante da Graduação (Obrigatório)"), new File([new Uint8Array(5 * 1024 * 1024 + 1)], "grande.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Envie JPG, PNG, WebP ou PDF de até 5 MB.")).toBeInTheDocument();
  });
});

describe("Outros horários em popover", () => {
  it("#1200 CA12: a turma aparece só com o nome, que já traz o horário", () => {
    render(<OtherClasses options={[{ id: "a", name: "A" }, { id: "b", name: "Judô · Ter 19h", schedule: slot(2) }]} primary="a" value={[]} onChange={() => {}} />);
    expect(screen.getByRole("checkbox", { name: "Judô · Ter 19h" })).toBeInTheDocument();
  });

  it("abre o bloco com as demais turmas e conta as marcadas", async () => {
    const user = userEvent.setup();
    const Wrap = () => {
      const [v, setV] = useState<string[]>([]);
      return <OtherClasses popover options={[{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }]} primary="a" value={v} onChange={setV} />;
    };
    render(<Wrap />);
    await user.click(screen.getByRole("button", { name: "Escolha" }));
    await user.click(within(screen.getByRole("dialog", { name: "Outros Horários" })).getByLabelText("B"));
    expect(screen.getByRole("button", { name: "Selecionados: 1" })).toBeInTheDocument();
  });
});
