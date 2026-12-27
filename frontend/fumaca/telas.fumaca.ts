/// <reference lib="dom" />
import { expect, test, type Page } from "@playwright/test";
import type { PermissionMap } from "../src/features/permissions/types";
import { canAccess, hasScreen, routes, type AppRoute } from "../src/routes";
import { abrir, chamar, daAgenda, PERFIS, type Perfil } from "./sessao";
import { quieta, vigiar } from "./vigia";

/* eslint-disable @typescript-eslint/no-explicit-any */
const FALHA = /Não foi possível carregar|Não conseguimos carregar|Página Não Encontrada|Você Não Tem Acesso|Esta área não está disponível/;

/** De onde sai o identificador de cada tela com parâmetro: a primeira linha que a própria API devolve ao perfil. */
const ORIGEM: Record<string, (ler: (caminho: string) => Promise<any>) => Promise<Record<string, string | undefined>>> = {
  studentRecord: async (ler) => ({ id: (await ler("/students")).items[0]?.id }),
  studentEdit: async (ler) => ({ id: (await ler("/students")).items[0]?.id }),
  teacherPanel: async (ler) => ({ id: (await ler("/teachers")).items[0]?.id }),
  teacherEdit: async (ler) => ({ id: (await ler("/teachers")).items[0]?.id }),
  administratorPanel: async (ler) => ({ id: (await ler("/users")).find((u: any) => u.role === "ADMINISTRATOR")?.linkId }),
  administratorEdit: async (ler) => ({ id: (await ler("/users")).find((u: any) => u.role === "ADMINISTRATOR")?.linkId }),
  classPanel: async (ler) => ({ id: (await ler("/classes")).items[0]?.id }),
  classEdit: async (ler) => ({ id: (await ler("/classes")).items[0]?.id }),
  lesson: async (ler) => ({ id: (await daAgenda(ler, "lessons"))[0]?.id }),
  recess: async (ler) => ({ id: (await daAgenda(ler, "noClassDays")).find((d: any) => d.origin === "COORDINATOR" || d.origin === "UNIT")?.id }),
  teacherRecord: async (ler) => {
    const aula = (await daAgenda(ler, "lessons"))[0]?.id;
    return { id: aula, studentId: (await ler(`/students/simple?lessonId=${aula}`)).items?.[0]?.id };
  },
  editAnnouncement: async (ler) => ({ id: (await ler("/announcements")).items.find((a: any) => a.editable)?.id }),
  chargePanel: async (ler) => ({ id: (await ler("/charges")).items[0]?.id }),
  chargeRenegotiate: async (ler) => ({ id: (await ler("/charges?quick=OVERDUE")).items[0]?.id }),
  planPanel: async (ler) => ({ id: (await ler("/plans")).items[0]?.id }),
  unitSettings: async (ler) => ({ id: (await ler("/units/mine"))[0]?.id }),
  permissionsTable: async (ler) => ({ id: (await ler("/units/mine"))[0]?.id }),
  platformOrganization: async (ler) => ({ id: (await ler("/platform/organizations")).items[0]?.id }),
};
const SEM_VISITA: Record<string, string> = {
  confirmEmail: "precisa do código de um pedido de troca de e-mail",
  agendaEvent: "o seed não cria evento na Agenda",
  noAccess: "é o aviso de quem não tem acesso",
};

/** Defeitos conhecidos vistos ao abrir a tela. Cada um precisa aparecer no perfil dele: corrigido o defeito, a fumaça reprova até a linha ser apagada. */
const EXCECOES: { issue: string; motivo: string; perfis: Perfil[]; achado: RegExp }[] = [
  {
    issue: "sem issue ainda",
    motivo: "Minha conta › Notificações mostra à equipe da plataforma a preferência do portal, que o servidor recusa a quem não é aluno nem responsável",
    perfis: ["dono", "suporte"],
    achado: /^\/conta › Notificações: (a tela mostra "Você Não Tem Acesso"|GET \/auth\/email-preferences respondeu 403)$/,
  },
  {
    issue: "sem issue ainda",
    motivo: "Minha conta › Privacidade mostra à equipe da plataforma a exclusão de conta do portal, que o servidor recusa a quem não é aluno nem responsável",
    perfis: ["dono", "suporte"],
    achado: /^\/conta › Privacidade: (a tela mostra "Você Não Tem Acesso"|GET \/portal\/(students|account-deletion) respondeu 403)$/,
  },
];

async function conferirTela(page: Page) {
  await quieta(page);
  const problemas: string[] = [];
  if (!(await page.locator("h1").count())) problemas.push("sem título (h1)");
  const falha = (await page.locator("body").innerText()).match(FALHA);
  if (falha) problemas.push(`a tela mostra "${falha[0]}"`);
  return problemas;
}

for (const perfil of PERFIS) {
  test(`${perfil}: entra e abre todas as telas dele sem erro do servidor`, async ({ browser }) => {
    let vigia!: ReturnType<typeof vigiar>;
    const { context, page } = await abrir(browser, perfil, (p) => (vigia = vigiar(p)));
    const erros: string[] = [];
    const anotar = (onde: string, lista: string[]) => erros.push(...lista.map((p) => `${onde}: ${p}`));
    anotar("entrada", [...(await conferirTela(page)), ...(await vigia.problemas())]);

    const ler = async (caminho: string) => {
      const r = await chamar(page, "GET", caminho);
      expect(r.status, `GET ${caminho}`).toBe(200);
      return r.corpo as any;
    };
    const sessao = await ler("/auth/session");
    const papel: string | undefined = sessao.links.find((l: any) => l.id === sessao.activeLinkId)?.role;
    const permissoes: PermissionMap | undefined = papel && (await ler("/permissions")).permissions;
    const menu = await page.getByRole("navigation").getByRole("link").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    // A equipe da plataforma não tem permissões por tela no front: o menu diz o que o Dono e o Suporte abrem.
    const alcanca = (r: AppRoute) => (sessao.platform ? r.id === "account" || r.id === "platformOrganization" || menu.includes(r.path) : canAccess(r, papel, permissoes) && !(r.permission && permissoes?.[r.permission] === "NOTICE")); // NOTICE é só a faixa de aviso (buildMenu)
    const telas = routes.filter((r) => hasScreen(r) && !r.redirect && !SEM_VISITA[r.id] && alcanca(r));
    expect(telas.length).toBeGreaterThan(4);

    let visitas = 0;
    for (const r of telas) {
      let endereco = r.path;
      if (r.path.includes(":")) {
        expect(ORIGEM[r.id], `a rota "${r.id}" tem parâmetro: diga em ORIGEM de onde ele sai`).toBeDefined();
        const ids = await ORIGEM[r.id](ler);
        if (Object.values(ids).some((v) => !v)) {
          erros.push(`${r.path}: o seed não tem registro para abrir esta tela`);
          continue;
        }
        endereco = r.path.replace(/:(\w+)/g, (_, k: string) => ids[k]!);
      }
      await vigia.problemas(); // o que veio das leituras de identificador já foi conferido
      await page.goto(endereco);
      anotar(endereco, [...(await conferirTela(page)), ...(await vigia.problemas())]);
      visitas++;
      const abas = await page.getByRole("tab").count();
      for (let i = 1; i < abas; i++) {
        const aba = page.getByRole("tab").nth(i);
        const nome = await aba.innerText();
        await aba.click();
        anotar(`${endereco} › ${nome}`, [...(await conferirTela(page)), ...(await vigia.problemas())]);
        visitas++;
      }
    }
    console.log(`  ${perfil}: ${visitas} telas e abas`);
    const conhecidos = EXCECOES.filter((x) => x.perfis.includes(perfil));
    for (const x of conhecidos) {
      expect(erros.some((e) => x.achado.test(e)), `A exceção "${x.issue}" não é mais necessária: apague-a (${x.motivo}).`).toBe(true);
      test.info().annotations.push({ type: `exceção ${x.issue}`, description: x.motivo });
      console.log(`  exceção ${x.issue}: ${x.motivo}`);
    }
    expect([...new Set(erros)].filter((e) => !conhecidos.some((x) => x.achado.test(e)))).toEqual([]);
    await context.close();
  });
}
