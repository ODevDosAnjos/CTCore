import { expect, test, type Page } from "@playwright/test";
import { conferir, contrato } from "./contrato";
import { abrir, chamar, daAgenda, dia, PERFIS, type Perfil } from "./sessao";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** GETs que nenhum perfil do seed consegue ler com 200; a recusa deles também é conferida. */
const SEM_200: Record<string, string> = {
  "/public/charges/{code}": "precisa do código do link de pagamento, que só sai no e-mail de cobrança",
  "/auth/invitations/{code}": "precisa do código de um convite, que só aparece uma vez",
  "/subscription/payments/{attemptId}": "precisa de uma tentativa de pagamento da assinatura",
  "/portal/payments/{id}": "precisa de um pagamento em andamento",
  "/public/signup/{signupId}/email-status": "precisa de um cadastro de academia em andamento",
  "/public/signup/{signupId}/first-invoice": "precisa de um cadastro de academia em andamento",
  "/simulator/checkouts/{id}": "precisa de um pagamento em andamento",
  "/portal/charges/pix-instructions": "precisa de chave Pix na unidade, guardada no armazenamento de arquivos",
  "/portal/charges/{id}/pix-instructions": "precisa de chave Pix na unidade, guardada no armazenamento de arquivos",
  "/students/{id}/modalities/{modalityRowId}/pause/preview": "precisa de uma modalidade pausada e da função Pausa ligada, que o seed não tem",
};
const INEXISTENTE = "00000000-0000-0000-0000-000000000000";

/** Endereços de cada rota com parâmetro. As demais são chamadas como estão no contrato. */
async function enderecos(paginas: Record<Perfil, Page>): Promise<Record<string, string[]>> {
  const ler = async (perfil: Perfil, caminho: string) => {
    const r = await chamar(paginas[perfil], "GET", caminho);
    expect(r.status, `${perfil}: GET ${caminho}`).toBe(200);
    return r.corpo as any;
  };
  const ids = (linhas: any[], n = 3): string[] => linhas.slice(0, n).map((x) => x.id);
  const daGestao = (campo: "lessons" | "events" | "noClassDays") => daAgenda((c) => ler("coordenador", c), campo).then((x) => ids(x));
  const alunosPortal = [...ids(await ler("aluno", "/portal/students")), ...ids(await ler("responsavel", "/portal/students"))];
  const financeiros = [await ler("aluno", "/portal/finance"), await ler("responsavel", "/portal/finance?scope=FAMILY")];
  const cobrancasPortal = financeiros.flatMap((f) => [...ids(f.open), ...ids(f.history, 2)]);
  const recibos = ["SEEDRECEIPT00001", ...financeiros.flatMap((f) => f.history.flatMap((h: any) => (h.receipt ? [h.receipt.code] : []))).slice(0, 3)];
  const linhas = (await ler("coordenador", "/students?size=100")).items as any[];
  const alunos = [...ids(linhas, 4), ...ids(linhas.filter((a) => a.minor), 2)];
  const modalidadesDoAluno = linhas.filter((a) => a.modalities.length).slice(0, 2).map((a) => [a.id, a.modalities[0].id]);
  const fichas = (await Promise.all(alunos.map((a) => ler("coordenador", `/students/${a}`)))) as any[];
  const cpf = fichas.find((a) => a.cpf)?.cpf ?? "52998224725";
  const unidades = ids([await ler("coordenador", "/units/current")]);
  const turmas = ids((await ler("coordenador", "/classes?size=100")).items, 30);
  const planos = ids((await ler("coordenador", "/plans")).items);
  const professores = ids((await ler("coordenador", "/teachers")).items);
  const cobrancas = ids((await ler("coordenador", "/charges?size=100")).items, 8);
  const com = (rota: string, valores: string[]) => valores.map((v) => rota.replace(/\{\w+\}/, v));
  const u = unidades[0];
  const tabela: Record<string, string[]> = {
    "/agenda": [`/agenda?from=${dia(0)}&to=${dia(6)}`],
    "/organization/functions/{key}/pending": ["/organization/functions/payables/pending"],
    "/organization/functions/overdue-block/preview": ["/organization/functions/overdue-block/preview?days=30"],
    "/no-class-days/preview": [`/no-class-days/preview?unitIds=${u}&startsOn=${dia(20)}&endsOn=${dia(22)}`],
    "/billing/daily-receipts": [`/billing/daily-receipts?unitId=${u}`, `/billing/daily-receipts?unitId=${u}&from=${dia(-60)}&to=${dia(0)}`],
    "/graduations/context": alunos.map((a) => `/graduations/context?studentId=${a}`),
    "/graduations/batch-context": turmas.map((t) => `/graduations/batch-context?classId=${t}`),
    "/students/simple": turmas.slice(0, 5).map((t) => `/students/simple?classId=${t}`),
    "/students/lookup": [`/students/lookup?cpf=${cpf}`, "/students/lookup?cpf=52998224725"],
    "/enrollment-drafts": ["/enrollment-drafts?cpf=16899535009"],
    "/guardians/lookup": ["/guardians/lookup?cpf=98765432100", "/guardians/lookup?cpf=12345678909"],
    "/search": ["/search?q=ma", "/search?q=silva"],
    "/portal/charges/pix-instructions": cobrancasPortal.map((c) => `/portal/charges/pix-instructions?ids=${c}`),
    "/portal/payments/options": cobrancasPortal.map((c) => `/portal/payments/options?ids=${c}`),
    "/charges/return-preview": cobrancas.map((c) => `/charges/return-preview?ids=${c}`),
    "/imports/batches": [`/imports/batches?unitId=${u}`],
    "/imports/templates/{type}": [`/imports/templates/STUDENTS?format=csv&unitId=${u}`],
    "/plans/{id}/value-impact": planos.map((p) => `/plans/${p}/value-impact?valueCents=20000`),
    "/students/{id}/enrollment/class-warnings": alunos.map((a) => `/students/${a}/enrollment/class-warnings?classId=${turmas[0]}`),
    // Dois dias: o que o aluno já usa responde 422.
    "/students/{id}/enrollment/due-day": alunos.flatMap((a) => [3, 4].map((d) => `/students/${a}/enrollment/due-day?day=${d}`)),
    "/students/{id}/modalities/{modalityRowId}/end-preview": modalidadesDoAluno.map(([a, m]) => `/students/${a}/modalities/${m}/end-preview`),
    // Sem aluno pausado no seed, aqui se confere a recusa do contrato.
    "/students/{id}/modalities/{modalityRowId}/pause/preview": modalidadesDoAluno.map(([a, m]) => `/students/${a}/modalities/${m}/pause/preview?returnsOn=${dia(20)}`),
    "/students/{id}/guardians/{guardianId}/data": fichas.flatMap((a) => a.guardians.map((g: any) => `/students/${a.id}/guardians/${g.guardianId}/data`)),
    "/postal-codes/{cep}": ["/postal-codes/01001000", "/postal-codes/20511000", "/postal-codes/123"],
    "/public/trial/{shortName}": ["/public/trial/mare-alta-tijuca"],
  };
  const porPrefixo: [string, string[]][] = [
    ["/platform/organizations/", ids((await ler("dono", "/platform/organizations")).items)],
    ["/platform/documents/", ["TERMS", "DPA", "PRIVACY"]],
    ["/public/documents/", ["TERMS", "DPA", "PRIVACY"]],
    ["/organization/terms/", contrato.components.schemas.TermsKind.enum],
    ["/modalities/", ids(await ler("coordenador", "/modalities"), 50)],
    ["/units/", unidades],
    ["/announcements/", ids((await ler("coordenador", "/announcements")).items, 5)],
    ["/agenda/events/", await daGestao("events")],
    ["/agenda/lessons/", await daGestao("lessons")],
    ["/no-class-days/", await daGestao("noClassDays")],
    ["/classes/", turmas.slice(0, 5)],
    ["/teachers/", professores],
    ["/plans/", planos],
    ["/students/", alunos],
    ["/charges/", cobrancas],
    ["/portal/charges/", cobrancasPortal],
    ["/portal/students/", alunosPortal],
    ["/portal-requests/", ids((await ler("coordenador", "/portal-requests?status=ALL")).items)],
    ["/payment-proofs/", ids((await ler("coordenador", "/payment-proofs")).items)],
    ["/payables/", ids((await ler("coordenador", "/payables")).items)],
    ["/audit/", ids((await ler("coordenador", "/audit")).items, 5)],
    ["/public/receipts/", recibos],
    ["/receipts/", recibos],
    ["/portal/receipts/", recibos],
  ];
  for (const rota of Object.keys(contrato.paths).filter((r) => contrato.paths[r].get)) {
    if (tabela[rota]) continue;
    const valores = porPrefixo.find(([p]) => rota.startsWith(`${p}{`))?.[1];
    tabela[rota] = !rota.includes("{") ? [rota] : com(rota, valores?.length ? valores : [INEXISTENTE]);
  }
  return tabela;
}

test("CA10: o que o servidor responde a cada GET é o que o contrato diz", async ({ browser }) => {
  const paginas = {} as Record<Perfil, Page>;
  for (const perfil of PERFIS) paginas[perfil] = (await abrir(browser, perfil)).page;
  const tabela = await enderecos(paginas);

  const diferencas = new Map<string, string>();
  const com200 = new Set<string>();
  let chamadas = 0;
  await Promise.all(
    PERFIS.map(async (perfil) => {
      for (const [rota, lista] of Object.entries(tabela)) {
        for (const caminho of lista) {
          const { status, corpo } = await chamar(paginas[perfil], "GET", caminho);
          chamadas++;
          if (status === 200) com200.add(rota);
          for (const d of conferir("GET", caminho, status, corpo)) if (!diferencas.has(d)) diferencas.set(d, `${d} (${perfil}, ${caminho})`);
        }
      }
    }),
  );
  console.log(`  ${chamadas} chamadas, ${com200.size} de ${Object.keys(tabela).length} rotas com 200`);
  expect([...diferencas.values()]).toEqual([]);
  expect(Object.keys(tabela).filter((r) => !com200.has(r) && !SEM_200[r]), "sem 200 para nenhum perfil: diga de onde sai o parâmetro ou ponha em SEM_200 com o motivo").toEqual([]);
  expect(Object.keys(SEM_200).filter((r) => com200.has(r)), "já respondem 200: tire de SEM_200").toEqual([]);
});
