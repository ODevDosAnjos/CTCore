import { expect, test, type Page } from "@playwright/test";
import { abrir, chamar } from "./sessao";
import { excecao, quieta, vigiar } from "./vigia";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Abre a tela e devolve o que o servidor respondeu à consulta que ela fez. */
async function aoAbrir(page: Page, endereco: string, rota: string): Promise<{ status: number; corpo: any }> {
  await page.goto("about:blank"); // o que a tela anterior ainda pedia não conta
  const [r] = await Promise.all([page.waitForResponse((x) => new URL(x.url()).pathname === `/api/v1${rota}`), page.goto(endereco)]);
  const corpo = await r.json();
  await quieta(page);
  return { status: r.status(), corpo };
}
const ler = async (page: Page, caminho: string) => {
  const r = await chamar(page, "GET", caminho);
  expect(r.status, `GET ${caminho}`).toBe(200);
  return r.corpo as any;
};

test("CA5 e CA12: cadastra um aluno pela tela, copia o convite, e ele cria a senha e entra no portal", async ({ browser }) => {
  let vigia!: ReturnType<typeof vigiar>;
  const { page } = await abrir(browser, "admin", (p) => (vigia = vigiar(p)));
  // Nome e e-mail novos a cada rodada, para valer também com o ambiente mantido de pé.
  const marca = [...String(Date.now())].map((n) => "abcdefghij"[Number(n)]).join("");
  const nome = `Fumaça ${marca}`, email = `${marca}@fumaca.test`;
  await page.goto("/alunos/cadastro-rapido");
  for (const [coluna, valor] of [["Nome", nome], ["Nascimento", "10/05/1990"], ["Telefone", "21987654321"], ["E-mail", email]]) {
    await page.getByLabel(`${coluna} da linha 1`, { exact: true }).fill(valor);
  }
  await quieta(page); // a linha é conferida no servidor ao sair dela
  await page.getByRole("button", { name: "Salvar 1 aluno" }).click();
  await expect(page.getByText("1 aluno cadastrado")).toBeVisible();
  const lista = await aoAbrir(page, `/alunos?q=${encodeURIComponent(nome)}`, "/students");
  expect(lista.corpo.total).toBe(1);
  await expect(page.getByText(nome).first()).toBeVisible();
  expect(await vigia.problemas()).toEqual([]);

  const convite = await chamar(page, "POST", `/students/${lista.corpo.items[0].id}/portal-invite/link`);
  expect(convite.status).toBe(200);
  const { pathname } = new URL(Object.values(convite.corpo as Record<string, string>).find((v) => /^https?:/.test(v))!);

  const pessoa = await (await browser.newContext()).newPage();
  const vigiaDaPessoa = vigiar(pessoa);
  await pessoa.goto(pathname);
  await quieta(pessoa);
  await pessoa.getByLabel("Senha", { exact: true }).fill("Tatame-Azul-2719");
  await pessoa.getByLabel("Repita a Senha", { exact: true }).fill("Tatame-Azul-2719");
  await pessoa.getByRole("button", { name: "Criar Senha e Entrar" }).click();
  await expect(pessoa).not.toHaveURL(/convite/);
  await quieta(pessoa);
  expect(await vigiaDaPessoa.problemas()).toEqual([]);
  await excecao("#1172", "o aluno adulto que aceita o convite não vê o próprio cadastro no portal", {
    hoje: 0,
    certo: 1,
    medir: async () => (await ler(pessoa, "/portal/students")).length,
  });
});

test("#1180: os filtros e a busca da gestão acham o que existe", async ({ browser }) => {
  const { page } = await abrir(browser, "coordenador");
  const alunos = (await ler(page, "/students?size=100")).items as any[];
  const comNivel = alunos.flatMap((a) => a.modalities).find((m) => m.level?.id);
  expect(comNivel, "o seed tem aluno graduado").toBeDefined();
  await excecao("#1180", 'o filtro "Nível" de Alunos sempre volta vazio', {
    hoje: false,
    certo: true,
    medir: async () => (await aoAbrir(page, `/alunos?modalityId=${comNivel.modality.id}&levelId=${comNivel.level.id}`, "/students")).corpo.total > 0,
  });
  let ficha: any;
  for (const a of alunos) if ((ficha = await ler(page, `/students/${a.id}`)).cpf && ficha.phone) break;
  for (const [campo, valor] of [["CPF", ficha.cpf], ["telefone", ficha.phone]]) {
    await excecao("#1180", `a busca de Alunos por ${campo} não acha ninguém`, {
      hoje: false,
      certo: true,
      medir: async () => (await aoAbrir(page, `/alunos?q=${valor}`, "/students")).corpo.total > 0,
    });
  }
  await excecao("#1180", "Benefícios com Bolsa e Desconto juntos é recusado", {
    hoje: 400,
    certo: 200,
    medir: async () => (await aoAbrir(page, "/beneficios?type=PERCENT,AMOUNT", "/benefits")).status,
  });
});

test("#1191: o painel mostra o último acesso da academia em que alguém acabou de entrar", async ({ browser }) => {
  await (await abrir(browser, "admin")).context.close();
  const { page } = await abrir(browser, "dono");
  await excecao("#1191", "o último acesso da academia não é gravado no login", {
    hoje: false,
    certo: true,
    medir: async () => {
      const { corpo } = await aoAbrir(page, "/plataforma/organizacoes", "/platform/organizations");
      return corpo.items.some((o: any) => o.lastAccessAt && Date.now() - Date.parse(o.lastAccessAt) < 86_400_000);
    },
  });
});

test("escrita junto com leituras: o servidor mantém o token que o navegador usa", async ({ browser }) => {
  const { context, page } = await abrir(browser, "admin");
  await quieta(page);
  const token = async () => (await context.cookies()).find((c) => c.name === "XSRF-TOKEN")?.value;
  await excecao("sem issue ainda", "cada leitura troca o XSRF-TOKEN, e a escrita simultânea recebe 403 ao acaso", {
    hoje: true,
    certo: false,
    medir: async () => {
      const antes = await token();
      await ler(page, "/auth/session");
      return (await token()) !== antes;
    },
  });
});
