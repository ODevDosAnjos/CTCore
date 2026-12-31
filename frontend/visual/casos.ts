// Casos do teste visual (#416). Cada issue de tela da Sprint 10.5 acrescenta os seus.
// `perfil`: e-mail do login do MSW (senha segredo123); ausente = sem login.
// D4 (#419): passos antes do print, para chegar a janelas e estados. `preencher`: [rótulo exato, valor]; `clicar`: início do nome do botão.
// seExistir: o botão só aparece em parte das larguras (ex.: "Filtros" abaixo de 640 px)
// escolher: [rótulo exato do select, trecho do texto da opção] (select não aceita `fill`); papel "radio" marca o seletor segmentado (#469)
// rolarAte (#1281): rótulo exato do campo; rola até ele ficar na borda direita (coluna fora da vista numa grade larga, sem cair sob a coluna fixa)
// responder (issue 100): troca a resposta de uma rota do MSW no meio dos passos (ex.: o cartão recusado, depois do Pix do Financeiro do canvas)
export type Passo = { preencher: [string, string] } | { escolher: [string, string] } | { responder: { method: "get" | "post" | "put"; path: string; status: number; body: object } } | { rolarAte: string } | { clicar: string, seExistir?: boolean, papel?: "tab" | "radio" | "checkbox" | "switch" | "menuitem" | "link" };
export type Caso = {
  nome: string;
  rota: string;
  perfil?: string;
  fullPage?: boolean;
  matricula?: boolean; // #443: antes do print, matricula o aluno fictício na turma do Professor (o MSW começa sem matrículas)
  oferta?: boolean; // #469: antes do print, a unidade da academia passa a oferecer Jiu-Jitsu (o MSW começa sem modalidade ligada nas unidades)
  dias?: boolean; // #474, issue 657: antes do print, lança os recessos que o canvas mostra (o MSW começa sem recessos; os feriados são automáticos)
  titularInativo?: boolean; // #475: antes do print, a turma 607 (Jiu-Jitsu Manhã) responde com o titular inativo; só no caso, sem mexer no cenário compartilhado
  planosCanvas?: boolean; // #480: antes de abrir a tela, a lista só com os quatro planos ativos e o desativado do canvas e o resumo 4 e 14 (o cenário compartilhado tem mais planos)
  beneficios?: "lista" | "davi" | "marina"; // #481: antes de abrir a tela, os cinco benefícios do canvas (14 e 9); davi e marina põem o aluno, a matrícula e o resumo das janelas (marina já tem benefício)
  organizacaoCanvas?: boolean; // #482: antes de abrir a tela, a organização "Academia Leão" do canvas (Marcos Leão, regras 30, 12, 6, 2 e "Depende do plano") e a Administradora Carla Mendes na lista de quem pode receber a coordenação
  unidadeCanvas?: "conectada" | "desconectada" | "expirada"; // #483: antes de abrir a tela, a unidade "Tijuca" do canvas (dados e taxas) com a conta do Mercado Pago conectada ou desconectada
  faixasCanvas?: boolean; // #486: antes de abrir a tela, as três faixas do canvas com "Usada em" e a última alteração de Marcos Leão
  modalidadesCanvas?: "lista" | "administrador" | "desativar"; // #485: antes de abrir a tela, Jiu-Jitsu (19 níveis; 6 turmas, 84 alunos) e Muay Thai (8; graduação desligada na janela) ativas, Judô ativo sem turma (issue 633) e o resto do catálogo disponível; administrador mostra só as duas, em consulta; desativar recusa o Muay Thai (3 turmas, 63 alunos)
  usuariosCanvas?: boolean; // #487: antes de abrir a tela, a equipe do canvas que a regra permite à Coordenação (Carla Mendes e Diego Alves, Administradores, e o convite pendente de Paula Ribeiro)
  termosCanvas?: boolean; // #488: antes de abrir a tela, o termo de matrícula na versão 3 e as versões 3, 2 e 1 do canvas com 187, 142 e 96 aceites
  comunicadosCanvas?: "lista" | "curta" | "limite" | "novo" | "novo-celular"; // #491: antes de abrir a tela, a unidade "Tijuca" e os comunicados do canvas (lista: cinco, 0 hoje; curta: agendado e enviado, 3 de 20; limite: 20 de 20; novo e novo-celular: a turma e a prévia do canvas)
  termoCanvas?: "um" | "filhos"; // #494: antes de abrir a tela, o termo de matrícula na versão 3 do canvas pendente para o Theo (um) ou para Davi e Lia Nogueira (filhos)
  inicioCanvas?: "em-dia" | "confirmar"; // #493: antes de abrir a tela, o Início sem cobrança e com o próximo vencimento (em-dia) ou com uma modalidade nova pendente (confirmar)
  agendaCanvas?: boolean; // #495: antes de abrir a tela, a semana de 12 a 18 de outubro do canvas (hoje, sexta 16)
  avisosCanvas?: boolean; // #496: antes de abrir a tela, os 6 avisos do canvas e o aviso aberto "Aula de quinta cancelada"
  financeiroCanvas?: boolean; // #497: antes de abrir a tela, o Financeiro do canvas (Bruno Carvalho: 3 abertas, histórico de 2026 e chave Pix CNPJ da Tijuca)
  informacoesCanvas?: boolean; // #498: antes de abrir a tela, Meus dados e Minha conta do canvas (Bruno Carvalho: dados, Jiu-Jitsu e Muay Thai com plano, termos e duas sessões)
  pedidosAprovar?: boolean; // #661: antes de abrir a tela, um pedido de troca de plano e um de nova modalidade (Capoeira) do aluno adulto, além dos pedidos de sempre
  feriadoHoje?: boolean; // #688: antes de abrir a tela, hoje (29/10, o relógio do teste) é um dia sem aula "Feriado sintético" na unidade da academia
  reduzidoCanvas?: boolean; // #501: antes de abrir a tela, o Financeiro reduzido do canvas (Gabriel Rocha, Academia Leão, Tijuca: Muay Thai ago/2026 vencida e o recibo de jul/2026)
  pedidosCanvas?: "lista" | "turma" | "plano" | "modalidade" | "encerrar" | "bloqueado" | "desligado"; // desligado (issue 639): troca de turma desligada na Tijuca; #500: antes de abrir a tela, Bruno Carvalho com Jiu-Jitsu e Muay Thai (Tijuca), os três pedidos do canvas e a unidade Tijuca da Academia Leão; o variante decide o que a janela mostra (bloqueado: encerramento aberto no Muay Thai; modalidade: só o Jiu-Jitsu e a oferta do Muay Thai)
  naoLidas?: number; // #891: antes de abrir a tela, o sino da barra responde com este número de não lidas
  assinatura?: "OVERDUE" | "READ_ONLY" | "SUSPENDED"; // issue 131: antes de abrir a tela, a assinatura nesta situação (a faixa do topo)
  modoSuporte?: boolean; // issue 133: antes de abrir a tela, a equipe da plataforma entra em modo suporte na Team Rocha
  faixaAviso?: boolean; // issue 142: antes de abrir a tela, dois avisos da plataforma no ar (um importante) na faixa do topo
  precoDoSite?: "vigente" | "falha"; // issue 1146: o site não usa MSW; a rota do preço é simulada no navegador (preço de lançamento, ou 503)
  bloqueio?: "desligado" | "parado"; // #1275: antes de abrir a tela, a Coordenação desliga o bloqueio por atraso, ou Funções o mostra parado pela conta desconectada (o MSW começa com ele ligado)
  falha?: { path: string; status: number; body?: object }; // #476: antes de abrir a tela, o MSW responde com este status nesta rota (estado de erro)
  passos?: Passo[];
  aguardar?: string; // seletor do conteúdo final da janela aberta pelos passos (ex.: o QR); o print só sai com ele presente
};

// #895: a gaveta tem uma ação visível e as outras no "⋯" ("Ações de <título>"): estes dois passos abrem a ação pelo menu.
const viaMais = (acao: string): Passo[] => [{ clicar: "Ações de" }, { clicar: acao, papel: "menuitem" }];
// issue 954: a linha não tem mais botão solto. Na tabela a edição vem do "⋯"; no celular o cartão do plano é o próprio botão.
const abrirPlano = (nome: string): Passo[] => [{ clicar: `Ações do plano ${nome}`, seExistir: true }, { clicar: "Editar", papel: "menuitem", seExistir: true }, { clicar: `Editar o plano ${nome}`, seExistir: true }];
const abrirBeneficio = (nome: string): Passo[] => [{ clicar: `Ações do benefício de ${nome}` }, { clicar: "Editar", papel: "menuitem" }];

// issue 1265: período e mês com devolução; o MSW começa sem pagamentos, então o caso responde a rota pronta.
const recebimentosComDevolucao = {
  from: "2026-10-29", to: "2026-10-29", today: "2026-10-29", since: "2025-01-01", count: 3, totalCents: 60000, refundedCents: 15000, netCents: 45000,
  byMethod: [{ method: "CASH", count: 2, totalCents: 40000, refundedCents: 5000 }, { method: "PIX_KEY", count: 1, totalCents: 20000, refundedCents: 0 }, { method: "TRANSFER", count: 0, totalCents: 0, refundedCents: 10000 }],
  byRegistrar: [{ registeredBy: { id: "00000000-0000-0000-0000-000000001265", name: "Ana" }, count: 3, totalCents: 60000, byMethod: [{ method: "CASH", count: 2, totalCents: 40000 }, { method: "PIX_KEY", count: 1, totalCents: 20000 }] }],
};
// #1275: a mesma modalidade com 2 mensalidades em atraso; o cenário do MSW não tem, para as imagens de Atrasos não mudarem.
const mensalidadeEmAtraso = (n: number, referenceMonth: string, dueOn: string, daysLate: number) => ({
  id: `00000000-0000-0000-0000-0000000012${n}5`, student: { id: "00000000-0000-0000-0000-000000000701", name: "Aluno Adulto Fictício", photoUrl: null }, unit: { id: "00000000-0000-0000-0000-000000000021", name: "Tijuca" },
  modality: { id: "00000000-0000-0000-0000-000000000103", name: "Jiu-Jitsu" }, modalityRowId: "00000000-0000-0000-0000-000000001275", type: "MONTHLY", referenceMonth, description: "", amountCents: 18000,
  dueOn, daysLate, daysToBlock: null, blocked: false, lastReminder: null, payer: { name: "Aluno Adulto Fictício", phone: "21900000001" },
});
const atrasadosComDuasMensalidades = {
  items: [mensalidadeEmAtraso(1, "2026-09-01", "2026-09-10", 49), mensalidadeEmAtraso(2, "2026-10-01", "2026-10-10", 19)],
  page: 1, size: 25, total: 2, totalCents: 36000,
  totals: { count: 2, amountCents: 36000, students: 1, upTo30: { count: 1, amountCents: 18000 }, over30: { count: 1, amountCents: 18000 } },
};
const alunoBloqueadoNaAula = [
  { id: "00000000-0000-0000-0000-000000000701", name: "Aluno Adulto Fictício", photoUrl: null, belt: "Azul", beltColor: "#1D4ED8", beltSecondaryColor: null, degree: 2, blocked: false },
  { id: "00000000-0000-0000-0000-000000000702", name: "Paulo Exemplo", photoUrl: null, belt: "Branca", beltColor: "#FFFFFF", beltSecondaryColor: null, degree: 0, blocked: true },
];
const totaisDoMes = (month: string, receivedCents: number, refundedCents: number, receivedCount: number) => ({
  month, receivedCents, refundedCents, receivedCount, paidCents: 120000, paidCount: 1, paidByCategory: [{ category: "MATERIAL_EQUIPMENT", totalCents: 120000, count: 1 }],
  resultCents: receivedCents - 120000, toPayCents: 18000, toPayCount: 1, toConfirmCount: 0,
});
const resumoComDevolucao = {
  month: "2026-10", currentMonth: "2026-10", since: "2026-04", unitId: "00000000-0000-0000-0000-000000000021",
  current: totaisDoMes("2026-10", 90000, 130000, 2), previous: totaisDoMes("2026-09", 450000, 0, 11),
};

const ana = "ana@exemplo.com"; // Coordenador, todas as áreas
const admin = "admin@exemplo.com"; // Administrador
const prof = "prof@exemplo.com"; // Professor
const restrito = "restrito@exemplo.com"; // Administrador sem as liberações (issue 1287)
const aluno = "aluno@exemplo.com"; // Aluno adulto, portal completo
const familia = "familia@exemplo.com"; // Responsável com dois filhos
const reduzido = "reduzido@exemplo.com"; // Aluno sem modalidade ativa, portal reduzido
const pausado = "pausado@exemplo.com"; // Aluno com tudo pausado, portal reduzido com a data de volta

// #1277: a matrícula do Bruno (721) com a modalidade pausada, só na resposta desta rota.
const matriculaPausada = {
  path: "/students/00000000-0000-0000-0000-000000000721/enrollment", status: 200,
  body: {
    id: "00000000-0000-0000-0000-000000000a02", status: "PAUSED", enrolledAt: "2025-11-26T12:00:00Z", reopenedAt: null,
    modalities: [{
      id: "00000000-0000-0000-0000-000000000901", unit: { id: "00000000-0000-0000-0000-000000000021", name: "Academia Alfa" }, modality: { id: "00000000-0000-0000-0000-000000000103", name: "Jiu-Jitsu" },
      primaryClass: { id: "00000000-0000-0000-0000-000000000601", name: "Jiu-Jitsu Adulto" }, otherClasses: [], plan: { id: "00000000-0000-0000-0000-000000000602", name: "Jiu-Jitsu Livre" }, nextPlan: null,
      dueDay: 10, status: "PAUSED", startedAt: "2025-11-26", endedAt: null, canEdit: true, closureRequestedAt: null, blocksOn: null, blockedAt: null, returnsOn: "2026-11-30",
      pause: { startsOn: "2026-10-20", mode: "REDUCED", amountCents: 5000, reason: "TRAVEL", reasonText: null },
    }],
  },
};

// #1274 (RN-ORG-18): a academia do Dono com Contas a Pagar desligada, só na resposta de /permissions.
const contasDesligada = {
  path: "/permissions", status: 200,
  body: {
    permissions: Object.fromEntries("HOME STUDENT_VIEW STUDENT_RECORD STUDENT_CONTACTS STUDENT_MANAGE BENEFITS PLANS COLLECTIONS REFUND CHARGE_CANCEL RENEGOTIATION REVENUE CLASSES_MANAGE AGENDA_VIEW AGENDA_EDIT NO_CLASS_DAYS GRADUATION ANNOUNCEMENTS TRIAL_CLASSES TEACHERS STAFF_USERS UNIT_SETTINGS ORGANIZATION_SETTINGS FUNCTIONS SUBSCRIPTION AUDIT REPORTS EXPORT_LISTS EXPORT_FULL IMPORT SUPPORT_ACCESS REQUIRE_ADMIN_TWO_FACTOR".split(" ").map((code) => [code, "FULL"])),
    functions: { payables: false },
  },
};

// #469: aluno fictício adulto (Carla, só com Judô, do MSW) e os passos que preenchem a etapa 2
// #1269: detalhe de uma mensalidade que cobra só 7 dias.
const cobrancaDeDias = {
  charge: { id: "00000000-0000-0000-0000-000000000c01", student: { id: "00000000-0000-0000-0000-000000000721", name: "Bruno Alves Fictício", photoUrl: null }, unit: { id: "00000000-0000-0000-0000-000000000021", name: "Academia Alfa" }, type: "MONTHLY", modality: { id: "00000000-0000-0000-0000-000000000104", name: "Judô" }, referenceMonth: "2026-10-01", description: null, amountCents: 3500, dueOn: "2026-10-29", status: "DUE_TODAY", payment: null, daysLate: null, createdBy: null },
  createdOn: "2026-10-29", toleranceDays: 5,
  composition: { plan: { id: "00000000-0000-0000-0000-000000000601", name: "Judô Mensal" }, planCents: 15000, benefitType: null, benefitCents: 0, amountCents: 3500, periodStart: "2026-10-29", periodEnd: "2026-11-05", proratedDays: 7, proratedCents: 3500 },
  payer: { id: "00000000-0000-0000-0000-000000000721", name: "Bruno Alves Fictício", kind: "STUDENT", email: "bruno.alves@alfa.test" },
  origin: null, replacedBy: [], reason: null, reasonText: null, canceledAt: null, canceledBy: null, renegotiatedBy: null, renegotiatedAt: null, payments: [], refunds: [], reminders: [],
  actions: { cancel: true, renegotiate: true, registerPayment: true, refund: false },
};
const matriculaRota = "/alunos/nova-matricula?aluno=00000000-0000-0000-0000-000000000722";
// #481: o aluno do canvas na janela Conceder benefício (o MSW do caso devolve só ele na busca)
const escolhaDavi: Passo[] = [{ preencher: ["Buscar aluno pelo nome (mínimo 2 letras)", "Davi"] }, { clicar: "Davi Nogueira" }, { escolher: ["Modalidade", "Jiu-Jitsu"] }];
const modalidade: Passo[] = [{ escolher: ["Modalidade", "Jiu-Jitsu"] }, { escolher: ["Turma principal", "Jiu-Jitsu Adulto"] }, { escolher: ["Plano", "Jiu-Jitsu Livre"] }, { clicar: "^Adicionar$" }];

// Issue 1268: a unidade "Tijuca" do `unidadeCanvas` é a da academia, mostrada nas abas de Configurações › Academia.
const UNIDADE = "/configuracoes/academia";

// RF-CAD-04 (issue 149): "novo@exemplo.com" é o Coordenador de organização recém-nascida, com o assistente em aberto.
const novo = "novo@exemplo.com";
const pular: Passo = { clicar: "Pular" };

export const casos: Caso[] = [
  { nome: "assistente", rota: "/assistente", perfil: novo, fullPage: true },
  { nome: "assistente-pagamento", rota: "/assistente", perfil: novo, fullPage: true, passos: [pular, pular, pular, pular, pular, pular], aguardar: "#onboarding-form" },
  { nome: "vitrine", rota: "/dev/vitrine", fullPage: true },
  { nome: "vitrine-avisos", rota: "/dev/vitrine", passos: [{ clicar: "Mostrar avisos" }] }, // #774: Toast aberto; sem tela no canvas, o caso só guarda a referência
  { nome: "entrar", rota: "/entrar" },
  // issue 155 (RF-AEX-01): página pública da aula experimental: formulário, enviado e link desligado
  { nome: "aula-experimental", rota: "/aula/unidade-centro", fullPage: true },
  { nome: "aula-experimental-enviado", rota: "/aula/unidade-centro", passos: [{ preencher: ["Seu nome *", "Visitante Sintético"] }, { preencher: ["Celular *", "21900000155"] }, { clicar: "Li e aceito a política de privacidade", papel: "checkbox" }, { clicar: "Pedir Aula Experimental" }] },
  { nome: "aula-experimental-fechada", rota: "/aula/unidade-fechada" },
  // issue 1290 (RN-COB-21): o link de pagamento do e-mail, sem login; cada código do MSW é uma situação.
  { nome: "pagar-link-aberto", rota: "/pagar/link-aberto", fullPage: true, aguardar: "h1:text('Cobrança de Lia')" },
  { nome: "pagar-link-pago", rota: "/pagar/link-pago", fullPage: true, aguardar: "[data-tone=ok]" },
  { nome: "pagar-link-antigo", rota: "/pagar/link-antigo", aguardar: "h2:text('Este Link Não Vale Mais')" },
  { nome: "pagar-link-indisponivel", rota: "/pagar/link-indisponivel", aguardar: "h2:text('Pagamento Indisponível no Momento')" },
  { nome: "pagar-link-nao-encontrado", rota: "/pagar/nao-existe", aguardar: "h2:text('Link Não Encontrado')" },
  { nome: "pagar-link-confirmando", rota: "/pagar/link-aberto?resultado=sucesso", aguardar: "h1:text('Confirmando o pagamento')" },
  { nome: "cadastro", rota: "/cadastro" }, // issue 146 (RF-CAD-01): etapa "Seus dados", pública
  { nome: "cadastro-cupom", rota: "/cadastro", passos: [{ preencher: ["Cupom (opcional)", "bemvindo10"] }, { clicar: "Enviar Cadastro" }] }, // cupom válido e erros de campo no mesmo print
  // issue 147 (RF-CAD-02): etapa "E-mail" (reenvio liberado, para o print não depender do relógio) e o link inválido
  { nome: "cadastro-email", rota: "/cadastro", passos: [{ preencher: ["Nome da academia *", "Academia Fictícia"] }, { preencher: ["CNPJ ou CPF do titular *", "52998224725"] }, { preencher: ["Nome do responsável *", "Maria Teste"] }, { preencher: ["E-mail *", "maria@exemplo.test"] }, { preencher: ["Celular *", "11912345678"] }, { preencher: ["Senha *", "Zq7wertyuiop"] }, { clicar: "Boxe", papel: "checkbox" }, { preencher: ["Cidade *", "São Paulo"] }, { escolher: ["UF *", "SP"] }, { escolher: ["Como conheceu *", "Google"] }, { clicar: "Enviar Cadastro" }] },
  { nome: "cadastro-email-link", rota: "/cadastro/confirmar-email/vencido" },
  // issue 148 (RF-CAD-03): etapa "Aceite e pagamento" com cupom (desconto) e o boleto pendente na volta da página do provedor
  { nome: "cadastro-aceite", rota: "/cadastro/aceite/00000000-0000-0000-0000-0000000005b2" },
  { nome: "cadastro-aceite-boleto", rota: "/cadastro/aceite/00000000-0000-0000-0000-0000000005b1", passos: [{ clicar: "Li e aceito os Termos de uso", papel: "checkbox" }, { clicar: "Li e aceito o contrato de tratamento de dados", papel: "checkbox" }, { clicar: "Li e aceito a política de privacidade", papel: "checkbox" }, { clicar: "Pagar R\\$" }, { clicar: "Gerar boleto" }, { clicar: "Voltar ao Sistema", papel: "link" }], aguardar: "text=Ainda Não Confirmado" },
  { nome: "inicio", rota: "/", perfil: ana },
  { nome: "inicio-administrador", rota: "/", perfil: admin }, // issue 123 (RF-INI-02)
  { nome: "plataforma-inicio", rota: "/plataforma", perfil: "plataforma@exemplo.com" }, // issue 135 (RF-PNL-01): a equipe da plataforma entra com as duas etapas e cai no painel
  { nome: "plataforma-organizacoes", rota: "/plataforma/organizacoes", perfil: "plataforma@exemplo.com" }, // issue 136 (RF-PNL-02): lista de organizações da plataforma
  { nome: "plataforma-recuperar-acesso", rota: "/plataforma/organizacoes", perfil: "plataforma@exemplo.com", passos: [{ clicar: "Recuperar Acesso" }, { preencher: ["E-mail da Conta *", "duas@exemplo.com"] }, { clicar: "Buscar" }] }, // issue 1176 (RF-PNL-14): conta achada, com motivo, documento e o que acontece
  { nome: "plataforma-organizacao", rota: "/plataforma/organizacoes/00000000-0000-0000-0000-0000000e0001", perfil: "plataforma@exemplo.com", fullPage: true }, // issue 137 (RF-PNL-03): ficha da organização (Team Rocha: CNPJ, cupom, convite pendente, faturas)
  { nome: "plataforma-organizacao-acoes", rota: "/plataforma/organizacoes/00000000-0000-0000-0000-0000000e0001", perfil: "plataforma@exemplo.com", passos: [{ clicar: "Suspender" }] }, // issue 138 (RF-PNL-04): janela de suspensão aberta na ficha
  { nome: "plataforma-sugestoes", rota: "/plataforma/sugestoes", perfil: "plataforma@exemplo.com" }, // issue 800 (RF-PNL-13): sugestões das gestões com a situação em seletor
  { nome: "plataforma-sugestoes-vazio", rota: "/plataforma/sugestoes?situacao=WONT_DO&area=finance", perfil: "plataforma@exemplo.com" }, // issue 800: filtro sem resultado
  { nome: "plataforma-avisos", rota: "/plataforma/avisos", perfil: "plataforma@exemplo.com" }, // issue 142 (RF-PNL-08): avisos da plataforma
  { nome: "plataforma-avisos-notas", rota: "/plataforma/avisos?aba=notas", perfil: "plataforma@exemplo.com" }, // issue 142: notas de versão
  { nome: "plataforma-avisos-novo", rota: "/plataforma/avisos", perfil: "plataforma@exemplo.com", passos: [{ clicar: "Novo aviso" }] }, // issue 142: janela Novo aviso
  { nome: "plataforma-cupons", rota: "/plataforma/cupons", perfil: "plataforma@exemplo.com" }, // issue 1011 (RF-PNL-12): cupons da plataforma
  { nome: "plataforma-cupons-novo", rota: "/plataforma/cupons", perfil: "plataforma@exemplo.com", passos: [{ clicar: "Novo cupom" }] }, // issue 1011: janela Novo cupom
  { nome: "plataforma-precos", rota: "/plataforma/precos", perfil: "plataforma@exemplo.com" }, // issue 140 (RF-PNL-06): preços da assinatura
  { nome: "plataforma-precos-novo", rota: "/plataforma/precos", perfil: "plataforma@exemplo.com", passos: [{ clicar: "Programar novo preço" }] }, // issue 140: janela Programar Novo Preço
  { nome: "plataforma-catalogo", rota: "/plataforma/catalogo", perfil: "plataforma@exemplo.com", fullPage: true }, // issue 139 (RF-PNL-05): catálogo de modalidades e pedidos
  { nome: "plataforma-catalogo-graduacao", rota: "/plataforma/catalogo", perfil: "plataforma@exemplo.com", passos: [{ clicar: "Editar graduação de Jiu-Jitsu" }] }, // issue 139: graduação padrão
  { nome: "plataforma-equipe", rota: "/plataforma/equipe", perfil: "plataforma@exemplo.com" }, // issue 145 (RF-PNL-11): equipe da plataforma
  { nome: "plataforma-equipe-convidar", rota: "/plataforma/equipe", perfil: "plataforma@exemplo.com", passos: [{ clicar: "Convidar" }] }, // issue 145: janela Convidar para a equipe
  { nome: "plataforma-modelos", rota: "/plataforma/modelos", perfil: "plataforma@exemplo.com", fullPage: true }, // issue 141 (RF-PNL-07): modelos de termos e e-mails
  { nome: "plataforma-modelos-editar", rota: "/plataforma/modelos", perfil: "plataforma@exemplo.com", passos: [{ clicar: "Editar Termo de matrícula" }] }, // issue 141: janela de edição
  { nome: "aceite-documentos", rota: "/aceite-documentos", perfil: ana, falha: { path: "/organization/platform-terms", status: 200, body: { items: [{ kind: "TERMS", version: 2, body: "Texto novo." }, { kind: "DPA", version: 2, body: "Texto novo." }] } } }, // issue 141: novo aceite do Coordenador
  { nome: "gestao-faixa-aviso", rota: "/", perfil: ana, faixaAviso: true }, // issue 142: faixa dos avisos da plataforma na gestão
  // Moldura da gestão (#417): menu, barra de cima, abas e menu de celular por perfil
  { nome: "moldura-coordenacao", rota: "/alunos", perfil: ana },
  // #624: menu recolhido (só os ícones dos grupos) e o painel flutuante de um grupo
  { nome: "moldura-recolhido", rota: "/alunos", perfil: ana, passos: [{ clicar: "Recolher menu", seExistir: true }] },
  { nome: "moldura-painel-grupo", rota: "/alunos", perfil: ana, passos: [{ clicar: "Recolher menu", seExistir: true }, { clicar: "Operação", seExistir: true }] },
  { nome: "moldura-administrador", rota: "/alunos", perfil: admin },
  { nome: "moldura-professor", rota: "/agenda", perfil: prof, feriadoHoje: true },
  // #786: o menu do avatar aberto (Minha conta, Trocar academia ou área, Tema e Sair); no celular da gestão ele fica dentro do menu em tela cheia
  { nome: "moldura-menu-avatar", rota: "/alunos", perfil: ana, passos: [{ clicar: "Menu da conta", seExistir: true }] },
  // issue 134 (RF-AJU-05): a janela do chamado, aberta pelo menu da conta (no celular, pelo menu em tela cheia)
  { nome: "falar-com-suporte", rota: "/alunos", perfil: ana, passos: [{ clicar: "Menu$", seExistir: true }, { clicar: "Menu da conta", seExistir: true }, { clicar: "Falar com o Suporte", papel: "menuitem", seExistir: true }, { clicar: "Falar com o Suporte", seExistir: true }] },
  { nome: "moldura-celular-menu", rota: "/alunos", perfil: ana, passos: [{ clicar: "Menu" }] },
  // #891: o sino com número de dois dígitos e "99+"
  { nome: "moldura-sino-dois-digitos", rota: "/alunos", perfil: ana, naoLidas: 12 },
  // issue 131 (RF-ASS-04): a faixa de situação da assinatura, no Início, por situação; o Administrador vê só o aviso
  { nome: "assinatura-faixa-atraso", rota: "/", perfil: ana, assinatura: "OVERDUE" },
  { nome: "assinatura-faixa-somente-leitura", rota: "/", perfil: ana, assinatura: "READ_ONLY" },
  { nome: "assinatura-faixa-suspensa", rota: "/", perfil: ana, assinatura: "SUSPENDED" },
  { nome: "assinatura-faixa-administrador", rota: "/", perfil: admin, assinatura: "OVERDUE" },
  { nome: "novidades", rota: "/novidades", perfil: ana }, // issue 175 (RF-AJU-04): notas por data e área
  { nome: "novidades-em-breve", rota: "/novidades?aba=em-breve", perfil: ana },
  // issue 797 (RF-AJU-06): Sugestões com as cinco situações (Coordenador), lista vazia (Administrador) e erro da lista
  { nome: "novidades-sugestoes", rota: "/novidades?aba=sugestoes", perfil: ana },
  { nome: "novidades-sugestoes-vazio", rota: "/novidades?aba=sugestoes", perfil: admin },
  { nome: "novidades-sugestoes-erro", rota: "/novidades?aba=sugestoes", perfil: ana, falha: { path: "/suggestions", status: 500 } },
  { nome: "moldura-sino-99-mais", rota: "/alunos", perfil: ana, naoLidas: 120 },
  // Moldura do portal (#418): barra com a marca, abas, sino, rodapé e faixa de acesso reduzido; a 390 px, barra de cima e abas embaixo
  { nome: "portal-aluno", rota: "/", perfil: aluno },
  { nome: "portal-menu-avatar", rota: "/", perfil: aluno, passos: [{ clicar: "Menu da conta" }] }, // #786
  { nome: "portal-responsavel", rota: "/portal/financeiro", perfil: familia },
  { nome: "portal-reduzido", rota: "/portal/financeiro", perfil: reduzido, reduzidoCanvas: true },
  { nome: "portal-pausado", rota: "/portal/financeiro", perfil: pausado }, // #1277: portal reduzido por pausa
  { nome: "portal-carteirinha-pausado", rota: "/portal/carteirinha", perfil: pausado },
  { nome: "portal-celular-topo", rota: "/conta?aba=meus-dados", perfil: aluno },
  { nome: "portal-celular-abas", rota: "/portal/agenda", perfil: familia },
  // Páginas do portal do aluno e do responsável (#423). Janelas e estados que o MSW não alcança (comprovante com envio, pedidos por id gerado) ficam sem caso (D2).
  { nome: "portal-inicio-responsavel", rota: "/", perfil: familia },
  { nome: "portal-inicio-em-dia", rota: "/", perfil: aluno, inicioCanvas: "em-dia" },
  { nome: "portal-confirmar-modalidade", rota: "/", perfil: aluno, inicioCanvas: "confirmar" },
  { nome: "portal-termo", rota: "/portal/termo", perfil: familia, termoCanvas: "um" },
  { nome: "portal-termo-filhos", rota: "/portal/termo", perfil: familia, termoCanvas: "filhos", passos: [{ clicar: "Aceitar todos" }] },
  { nome: "portal-agenda", rota: "/portal/agenda", perfil: aluno, agendaCanvas: true },
  { nome: "portal-avisos", rota: "/portal/avisos", perfil: aluno, avisosCanvas: true },
  { nome: "portal-aviso-aberto", rota: "/portal/avisos?aviso=00000000-0000-0000-0000-0000000007d2", perfil: aluno, avisosCanvas: true },
  { nome: "portal-aviso-automatico", rota: "/portal/avisos?aviso=00000000-0000-0000-0000-0000000007a1", perfil: aluno, avisosCanvas: true },
  { nome: "portal-financeiro", rota: "/portal/financeiro", perfil: aluno, financeiroCanvas: true, passos: [{ clicar: "Selecionar Muay Thai · set/2026", papel: "checkbox" }, { clicar: "Selecionar Jiu-Jitsu · out/2026", papel: "checkbox" }] },
  { nome: "portal-pix-chave", rota: "/portal/financeiro", perfil: aluno, financeiroCanvas: true, passos: [{ clicar: "Selecionar Muay Thai · set/2026", papel: "checkbox" }, { clicar: "Selecionar Jiu-Jitsu · out/2026", papel: "checkbox" }, { clicar: "Enviar comprovante de Pix" }], aguardar: "[role=dialog] button[aria-label='Copiar chave' i], [role=dialog] button:has-text('Copiar chave')" },
  { nome: "portal-pagamento", rota: "/portal/financeiro", perfil: aluno, financeiroCanvas: true, passos: [{ clicar: "Selecionar Muay Thai · set/2026", papel: "checkbox" }, { clicar: "Selecionar Jiu-Jitsu · out/2026", papel: "checkbox" }, { clicar: "Pagar R\\$" }], aguardar: "[role=dialog] button:has-text('Pagar R')" }, // issue 98: janela Pagar (a 390 px é página cheia)
  { nome: "portal-pagamento-volta", rota: "/portal/financeiro", perfil: aluno, financeiroCanvas: true, passos: [{ clicar: "Selecionar Muay Thai · set/2026", papel: "checkbox" }, { clicar: "Selecionar Jiu-Jitsu · out/2026", papel: "checkbox" }, { responder: { method: "get", path: "/portal/payments/options", status: 200, body: {"online": true, "unit": {"id": "00000000-0000-0000-0000-000000000021", "name": "Tijuca"}, "totalCents": 34000, "pendingBoleto": null, "charges": [{"chargeId": "00000000-0000-0000-0000-0000000007e1", "studentId": "00000000-0000-0000-0000-000000000701", "studentName": "Bruno Carvalho", "referenceLabel": "Muay Thai · set/2026", "dueOn": "2026-09-10", "amountCents": 16000, "paymentUnderReview": false}, {"chargeId": "00000000-0000-0000-0000-0000000007e2", "studentId": "00000000-0000-0000-0000-000000000701", "studentName": "Bruno Carvalho", "referenceLabel": "Jiu-Jitsu · out/2026", "dueOn": "2026-10-10", "amountCents": 18000, "paymentUnderReview": false}], "returns": [{"modalityRowId": "m2", "studentName": "Bruno Carvalho", "modality": "Muay Thai", "outcome": "CHARGED", "fullMonth": false, "days": 22, "until": "2026-11-05", "amountCents": 11733, "dueOn": "2026-10-07", "nextDueOn": "2026-11-05"}]} } }, { clicar: "Pagar R\\$" }], aguardar: "[role=dialog] button:has-text('Pagar R')" }, // issue 1276: o aviso de quem volta
  // issue 1005: a volta da página do provedor (o Pagar da janela leva a ?pagamento=, e a situação vem do servidor)
  { nome: "portal-pagamento-confirmado", rota: "/portal/financeiro", perfil: aluno, financeiroCanvas: true, passos: [{ clicar: "Selecionar Muay Thai · set/2026", papel: "checkbox" }, { clicar: "Selecionar Jiu-Jitsu · out/2026", papel: "checkbox" }, { clicar: "Pagar R\\$" }, { responder: { method: "get", path: "/portal/payments/00000000-0000-0000-0000-0000000007e9", status: 200, body: { id: "00000000-0000-0000-0000-0000000007e9", amountCents: 34000, checkoutUrl: "/portal/financeiro", expiresAt: null, boleto: null, status: "APPROVED", result: "PAID", method: "CREDIT_CARD", paidAt: "2026-10-07T12:00:00Z", timezone: "America/Sao_Paulo", receipts: [{ chargeId: "00000000-0000-0000-0000-0000000007c1", reference: "Muay Thai · set/2026", number: 7, code: "RC-MOCK-visual" }] } } }, { clicar: "Pagar R\\$" }], aguardar: "[role=dialog] :text('Pagamento Confirmado')" },
  { nome: "portal-pagamento-sem-baixa", rota: "/portal/financeiro", perfil: aluno, financeiroCanvas: true, passos: [{ clicar: "Selecionar Muay Thai · set/2026", papel: "checkbox" }, { clicar: "Selecionar Jiu-Jitsu · out/2026", papel: "checkbox" }, { clicar: "Pagar R\\$" }, { responder: { method: "get", path: "/portal/payments/00000000-0000-0000-0000-0000000007e9", status: 200, body: { id: "00000000-0000-0000-0000-0000000007e9", amountCents: 34000, checkoutUrl: "/portal/financeiro", expiresAt: null, boleto: null, status: "APPROVED", result: "UNDER_REVIEW", method: "CREDIT_CARD", paidAt: null, timezone: null, receipts: [] } } }, { clicar: "Pagar R\\$" }], aguardar: "[role=dialog] :text('Pagamento Recebido, Sem Baixa')" },
  { nome: "portal-pagamento-nao-confirmado", rota: "/portal/financeiro", perfil: aluno, financeiroCanvas: true, passos: [{ clicar: "Selecionar Muay Thai · set/2026", papel: "checkbox" }, { clicar: "Selecionar Jiu-Jitsu · out/2026", papel: "checkbox" }, { clicar: "Pagar R\\$" }, { responder: { method: "get", path: "/portal/payments/00000000-0000-0000-0000-0000000007e9", status: 200, body: { id: "00000000-0000-0000-0000-0000000007e9", status: "CREATED", method: null, amountCents: 34000, checkoutUrl: "/portal/financeiro", expiresAt: null, paidAt: null, timezone: null, receipts: [], result: "WAITING", boleto: { dueOn: "2026-10-13", url: "/simulador/pagamento/demo", outdated: false } } } }, { clicar: "Pagar R\\$" }], aguardar: "[role=dialog] :text('Ainda Não Confirmado')" },
  { nome: "portal-pagamento-nao-concluido", rota: "/portal/financeiro", perfil: aluno, financeiroCanvas: true, passos: [{ clicar: "Selecionar Muay Thai · set/2026", papel: "checkbox" }, { clicar: "Selecionar Jiu-Jitsu · out/2026", papel: "checkbox" }, { clicar: "Pagar R\\$" }, { responder: { method: "get", path: "/portal/payments/00000000-0000-0000-0000-0000000007e9", status: 200, body: { id: "00000000-0000-0000-0000-0000000007e9", status: "CREATED", method: null, amountCents: 34000, checkoutUrl: "/portal/financeiro", expiresAt: null, boleto: null, paidAt: null, timezone: null, receipts: [], result: "NOT_COMPLETED" } } }, { clicar: "Pagar R\\$" }], aguardar: "[role=dialog] :text('Não Concluído')" },
  { nome: "simulador-pagamento", rota: "/simulador/pagamento/demo", aguardar: "input[type=radio]" }, // issue 1005: a página do provedor no modo simulado
  { nome: "portal-informacoes", rota: "/conta?aba=meus-dados", perfil: aluno, informacoesCanvas: true },
  { nome: "portal-informacoes-aviso", rota: "/conta?aba=meus-dados", perfil: aluno, informacoesCanvas: true, passos: [{ clicar: "Preferências de e-mail", seExistir: true }, { clicar: "Comunicados Importantes", papel: "switch" }] }, // #778: o aviso de sucesso aberto depois de desligar os comunicados por e-mail (MSW); sem canvas do aviso, o Toast está em docs/design/README.md
  { nome: "portal-carteirinha", rota: "/portal/carteirinha", perfil: aluno },
  { nome: "portal-carteirinha-filhos", rota: "/portal/carteirinha", perfil: familia },
  { nome: "portal-pedidos", rota: "/portal/pedidos", perfil: aluno, pedidosCanvas: "lista" },
  // #500: janelas dos pedidos
  { nome: "portal-pedido-turma", rota: "/portal/pedidos", perfil: aluno, pedidosCanvas: "turma", passos: [{ clicar: "Pedir: Trocar de turma" }, { escolher: ["Nova turma principal *", "Adulto · Manhã"] }, { preencher: ["Mensagem para a academia (opcional)", "Mudei de horário no trabalho."] }] },
  { nome: "portal-pedido-plano", rota: "/portal/pedidos", perfil: aluno, pedidosCanvas: "plano", passos: [{ clicar: "Pedir: Trocar de plano" }] },
  { nome: "portal-pedido-modalidade", rota: "/portal/pedidos", perfil: aluno, pedidosCanvas: "modalidade", passos: [{ clicar: "Pedir: Nova modalidade" }, { escolher: ["Modalidade *", "Muay Thai"] }, { preencher: ["Mensagem para a academia (opcional)", "Queria começar no horário da noite."] }] },
  { nome: "portal-pedido-encerrar", rota: "/portal/pedidos", perfil: aluno, pedidosCanvas: "encerrar", passos: [{ clicar: "Pedir: Solicitar encerramento" }, { escolher: ["Modalidade *", "Muay Thai"] }, { escolher: ["Motivo *", "Horário"] }, { preencher: ["Quer contar mais? (opcional)", "Mudei de emprego e não consigo mais às 19h."] }] },
  { nome: "portal-pedido-bloqueado", rota: "/portal/pedidos", perfil: aluno, pedidosCanvas: "bloqueado", passos: [{ clicar: "Pedir: Trocar de turma" }] },
  { nome: "portal-pedido-desligado", rota: "/portal/pedidos", perfil: aluno, pedidosCanvas: "desligado", passos: [{ clicar: "Pedir: Trocar de turma" }] },
  { nome: "alunos", rota: "/alunos", perfil: ana },
  { nome: "alunos-selecao", rota: "/alunos", perfil: ana, matricula: true, passos: [{ clicar: "Selecionar(?! Todas)", papel: "checkbox" }] }, // issue 799: a barra de seleção
  { nome: "alunos-selecao-bloquear", rota: "/alunos", perfil: ana, matricula: true, passos: [{ clicar: "Selecionar(?! Todas)", papel: "checkbox" }, { clicar: "^Bloquear$" }] }, // issue 110
  // #1277 (RNF-63): pausar e reativar vários pela barra de seleção.
  { nome: "alunos-selecao-pausar", rota: "/alunos", perfil: ana, matricula: true, passos: [{ clicar: "Selecionar(?! Todas)", papel: "checkbox" }, { clicar: "^Pausar$" }, { preencher: ["Data de Volta *", "2026-11-30"] }], aguardar: "text=/Nenhuma cobrança em aberto|Cobranças que Vencem na Pausa/" },
  { nome: "alunos-selecao-reativar", rota: "/alunos?q=Diego", perfil: ana, passos: [{ clicar: "Selecionar(?! Todas)", papel: "checkbox" }, { clicar: "^Reativar$" }], aguardar: "[role=dialog] li" },
  { nome: "alunos-filtros", rota: "/alunos", perfil: ana, passos: [{ clicar: "Filtros", seExistir: true }] }, // #457: folha de filtros do celular (no 1440 os filtros ficam na linha)
  // issue 796: cadastro rápido em grade; o erro aparece ao sair do campo (nome curto, nascimento no futuro, telefone sem DDD).
  { nome: "alunos-cadastro-rapido", rota: "/alunos/cadastro-rapido", perfil: ana },
  { nome: "alunos-cadastro-rapido-erro", rota: "/alunos/cadastro-rapido", perfil: ana, passos: [{ preencher: ["Nome da linha 1", "A"] }, { preencher: ["Nascimento da linha 1", "10/10/2030"] }, { preencher: ["Telefone da linha 1", "123"] }, { clicar: "Adicionar linha" }] },
  // #1281: criança em turma de adultos; o aviso e a confirmação ficam na célula da turma.
  { nome: "alunos-cadastro-rapido-fora-da-faixa", rota: "/alunos/cadastro-rapido", perfil: ana, oferta: true, passos: [{ preencher: ["Nome da linha 1", "Criança Fictícia"] }, { preencher: ["Nascimento da linha 1", "12/04/2016"] }, { preencher: ["Responsável da linha 1", "Responsável Fictício"] }, { preencher: ["Telefone do Responsável da linha 1", "21990000000"] }, { escolher: ["Modalidade da linha 1", "Jiu-Jitsu"] }, { escolher: ["Plano da linha 1", "Jiu-Jitsu Livre"] }, { escolher: ["Turma da linha 1", "Jiu-Jitsu Adulto"] }, { rolarAte: "Turma da linha 1" }], aguardar: "td label:has-text('Confirmo a entrada')" },
  // #1270 (RN-MAT-26): o resumo do que vai nascer, antes de salvar.
  { nome: "alunos-cadastro-rapido-resumo", rota: "/alunos/cadastro-rapido", perfil: ana, oferta: true, passos: [{ preencher: ["Nome da linha 1", "Aluno Antigo Fictício"] }, { preencher: ["Nascimento da linha 1", "05/03/1990"] }, { escolher: ["Modalidade da linha 1", "Jiu-Jitsu"] }, { escolher: ["Plano da linha 1", "Jiu-Jitsu Livre"] }, { escolher: ["Turma da linha 1", "Jiu-Jitsu Adulto"] }, { preencher: ["Próximo Vencimento da linha 1", "10/11/2026"] }, { clicar: "Salvar 1 aluno" }], aguardar: "[role=dialog] li" },
  { nome: "professores", rota: "/professores", perfil: ana },
  { nome: "agenda", rota: "/agenda", perfil: ana },
  { nome: "agenda-painel", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000601-2026-11-09-19:00", perfil: ana, matricula: true },
  { nome: "turmas", rota: "/turmas", perfil: ana },
  { nome: "planos", rota: "/planos", perfil: ana, planosCanvas: true },
  { nome: "beneficios", rota: "/beneficios", perfil: ana, beneficios: "lista" },
  // RF-CPG-02 (issue 793): contas a pagar do cenário do MSW (uma em cada situação); o vazio é a categoria sem conta; as janelas abrem pelo "⋯" da linha
  { nome: "contas-a-pagar", rota: "/contas-a-pagar", perfil: ana },
  { nome: "contas-a-pagar-vazio", rota: "/contas-a-pagar?category=PROPERTY_TAX", perfil: ana },
  { nome: "contas-a-pagar-nova", rota: "/contas-a-pagar", perfil: ana, passos: [{ clicar: "Nova conta" }] },
  { nome: "contas-a-pagar-pagar", rota: "/contas-a-pagar", perfil: ana, passos: [{ clicar: "Ações de Aluguel do tatame" }, { clicar: "Pagar", papel: "menuitem" }] },
  { nome: "contas-a-pagar-confirmar", rota: "/contas-a-pagar", perfil: ana, passos: [{ clicar: "Ações de Conta de energia" }, { clicar: "Confirmar Valor", papel: "menuitem" }] },
  // RN-CPG-07 (issue 1278): a janela Desfazer Pagamento e a gaveta do histórico, com o pagamento que vale e um desfeito
  { nome: "contas-a-pagar-desfazer", rota: "/contas-a-pagar?view=PAID", perfil: ana, passos: [{ clicar: "Ações de Tatames novos" }, { clicar: "Desfazer Pagamento", papel: "menuitem" }] },
  { nome: "contas-a-pagar-historico", rota: "/contas-a-pagar/00000000-0000-0000-0000-0000000c0004", perfil: ana },
  // RF-CPG-03 (issue 794): o resumo do mês corrente (hoje no teste é 29/10/2026); o vazio é abril/2026, o primeiro mês da unidade no mock, sem movimento
  { nome: "contas-a-pagar-resumo", rota: "/contas-a-pagar/resumo", perfil: ana },
  { nome: "contas-a-pagar-resumo-devolvido", rota: "/contas-a-pagar/resumo", perfil: ana, falha: { path: "/payables/summary", status: 200, body: resumoComDevolucao } },
  { nome: "contas-a-pagar-resumo-vazio", rota: "/contas-a-pagar/resumo?mes=2026-04", perfil: ana },
  { nome: "graduacoes", rota: "/graduacao", perfil: ana }, // issue 105 (RF-GRA-01)
  { nome: "graduacoes-registrar", rota: "/graduacao", perfil: ana, passos: [{ clicar: "Registrar Graduação" }, { preencher: ["Buscar aluno pelo nome (mínimo 2 letras)", "Aluno Adulto"] }, { clicar: "Aluno Adulto" }, { escolher: ["Modalidade *", "Jiu-Jitsu"] }, { escolher: ["Nível *", "Roxa"] }] }, // issue 106: janela com o aviso de pulo
  { nome: "graduacoes-lote", rota: "/graduacao/lote?turma=00000000-0000-0000-0000-000000000601", perfil: ana, passos: [{ escolher: ["Graduação de Aluno Adulto Fictício", "Mais um Grau"] }, { escolher: ["Graduação de Paulo Exemplo", "Próximo Nível"] }] }, // issue 107: lote com marcações
  { nome: "cobrancas", rota: "/cobrancas", perfil: ana },
  { nome: "cobrancas-totais", rota: "/cobrancas", perfil: ana, matricula: true }, // #892: com cobranças, os totais do filtro ficam acima da tabela
  { nome: "cobrancas-selecao", rota: "/cobrancas", perfil: ana, matricula: true, passos: [{ clicar: "Selecionar(?! Todas)", papel: "checkbox" }] }, // issue 799
  // issue 1279: a janela do pagamento em grupo, com as atrasadas marcadas (a tabela marca todas; no cartão, uma a uma)
  { nome: "cobrancas-selecao-pagar", rota: "/cobrancas?status=OVERDUE", perfil: ana, passos: [{ clicar: "Selecionar Todas", papel: "checkbox", seExistir: true }, { clicar: "Selecionar cobrança de Gabriela", papel: "checkbox", seExistir: true }, { clicar: "Selecionar cobrança de Heitor", papel: "checkbox", seExistir: true }, { clicar: "Registrar Pagamento$" }] },
  { nome: "cobrancas-pagamento-grupo-volta", rota: "/cobrancas?status=OVERDUE", perfil: ana, passos: [{ responder: { method: "get", path: "/charges/return-preview", status: 200, body: {"returns": [{"modalityRowId": "m1", "studentName": "Gabriela Fictícia", "modality": "Jiu-Jitsu", "outcome": "CHARGED", "fullMonth": false, "days": 22, "until": "2026-11-05", "amountCents": 11733, "dueOn": "2026-10-07", "nextDueOn": "2026-11-05"}, {"modalityRowId": "m2", "studentName": "Heitor Fictício", "modality": "Judô", "outcome": "COVERED", "fullMonth": false, "days": 0, "until": "2026-11-05", "amountCents": 0, "dueOn": null, "nextDueOn": "2026-11-05"}]} } }, { clicar: "Selecionar Todas", papel: "checkbox", seExistir: true }, { clicar: "Selecionar cobrança de Gabriela", papel: "checkbox", seExistir: true }, { clicar: "Selecionar cobrança de Heitor", papel: "checkbox", seExistir: true }, { clicar: "Registrar Pagamento$" }], aguardar: "[role=dialog] :text('volta hoje')" }, // issue 1276
  { nome: "cobrancas-totais-filtro", rota: "/cobrancas?status=PENDING,DUE_TODAY,OVERDUE,IN_REVIEW", perfil: ana, matricula: true }, // issue 912: o cartão Em aberto marcado e a lista filtrada
  { nome: "cobrancas-atrasados-faixa", rota: "/cobrancas/atrasados?faixa=OVER_30", perfil: ana }, // issue 912: o cartão Mais de 30 dias marcado
  { nome: "cobrancas-somente-leitura", rota: "/cobrancas", perfil: ana, assinatura: "READ_ONLY" }, // issue 132 (RF-ASS-05): Nova cobrança desabilitada com o motivo
  { nome: "cobrancas-erro", rota: "/cobrancas", perfil: ana, falha: { path: "/charges", status: 500 } },
  { nome: "cobrancas-atrasados", rota: "/cobrancas/atrasados", perfil: ana },
  // issue 916: linha marcada (caixa da tabela ou do cartão, nunca "Selecionar Todas as Linhas") e o resumo do envio do lembrete por e-mail
  { nome: "cobrancas-atrasados-selecao", rota: "/cobrancas/atrasados", perfil: ana, passos: [{ clicar: "Selecionar(?! Todas)", papel: "checkbox" }] },
  { nome: "cobrancas-atrasados-envio", rota: "/cobrancas/atrasados", perfil: ana, passos: [{ clicar: "Selecionar(?! Todas)", papel: "checkbox" }, { clicar: "Enviar Lembrete por E-mail" }, { clicar: "Enviar$" }], aguardar: "[role=dialog] [role=status]" },
  { nome: "cobrancas-conferencia", rota: "/cobrancas/conferencia", perfil: ana },
  { nome: "cobrancas-conferencia-janela", rota: "/cobrancas/conferencia", perfil: ana, passos: [{ clicar: "Conferir comprovante de Lucas" }] },
  { nome: "cobrancas-conferencia-volta", rota: "/cobrancas/conferencia", perfil: ana, passos: [{ responder: { method: "get", path: "/charges/return-preview", status: 200, body: {"returns": [{"modalityRowId": "m1", "studentName": "Lucas Fictício", "modality": "Jiu-Jitsu", "outcome": "CHARGED", "fullMonth": false, "days": 22, "until": "2026-11-05", "amountCents": 11733, "dueOn": "2026-10-07", "nextDueOn": "2026-11-05"}]} } }, { clicar: "Conferir comprovante de Lucas" }, { clicar: "Confirmar " }], aguardar: "[role=dialog] :text('volta hoje')" }, // issue 1276
  { nome: "cobrancas-recebimentos", rota: "/cobrancas/recebimentos", perfil: admin },
  { nome: "cobrancas-recebimentos-devolvido", rota: "/cobrancas/recebimentos", perfil: admin, falha: { path: "/billing/daily-receipts", status: 200, body: recebimentosComDevolucao } },
  { nome: "cobrancas-sem-faturamento", rota: "/cobrancas", perfil: restrito, matricula: true }, // issue 1287: sem Total, Pago nem caixas de seleção; fica o Em aberto
  { nome: "cobrancas-recebimentos-so-hoje", rota: "/cobrancas/recebimentos", perfil: restrito }, // issue 1287: sem o filtro de período
  { nome: "cobrancas-previa", rota: "/cobrancas/proximas-mensalidades", perfil: admin },
  { nome: "cobrancas-previa-alunos", rota: "/cobrancas/proximas-mensalidades", perfil: admin, passos: [{ clicar: "Dia ", papel: "link" }], aguardar: 'button[aria-label*="Dia 10"]' }, // issue 915: os alunos do dia, com os valores alinhados
  { nome: "cobrancas-previa-nao-cobrados", rota: "/cobrancas/proximas-mensalidades?lista=nao-cobrados", perfil: admin }, // issue 915: quem não vai ser cobrado, com o motivo
  { nome: "pedidos", rota: "/operacao/pedidos", perfil: ana },
  { nome: "pedidos-selecao", rota: "/operacao/pedidos", perfil: ana, passos: [{ clicar: "Selecionar(?! Todas)", papel: "checkbox" }] }, // issue 799
  { nome: "pedido-recusar", rota: "/operacao/pedidos", perfil: ana, passos: [{ clicar: "Ações do pedido de" }, { clicar: "Recusar", papel: "menuitem" }] }, // #471: primeira linha (troca de turma)
  // #661: Aprovar abre o fluxo já preenchido numa janela sobre a lista (turma, plano e o assistente da nova modalidade).
  // o filtro vai no endereço: clicando no chip, o menu abria a linha da lista ainda sem filtro
  // #1281: o pedido leva um adulto à turma infantil; a janela avisa e pede a confirmação (RN-MAT-23).
  { nome: "pedido-aprovar-turma", rota: "/operacao/pedidos?kind=CLASS_CHANGE", perfil: ana, passos: [{ clicar: "Ações do pedido de" }, { clicar: "Aprovar", papel: "menuitem" }], aguardar: "[role=dialog] label:has-text('Confirmo a entrada')" },
  { nome: "pedido-aprovar-plano", rota: "/operacao/pedidos?kind=PLAN_CHANGE", perfil: ana, pedidosAprovar: true, passos: [{ clicar: "Ações do pedido de" }, { clicar: "Aprovar", papel: "menuitem" }], aguardar: "[role=dialog] button:has-text('Sim, trocar de plano')" },
  { nome: "pedido-aprovar-modalidade", rota: "/operacao/pedidos?kind=NEW_MODALITY", perfil: ana, pedidosAprovar: true, passos: [{ clicar: "Ações do pedido de" }, { clicar: "Aprovar", papel: "menuitem" }], aguardar: "[role=dialog] :text('Não há turma ativa')" },
  { nome: "pedidos-aviso", rota: "/operacao/pedidos", perfil: ana, passos: [{ clicar: "Ações do pedido de" }, { clicar: "Recusar", papel: "menuitem" }, { escolher: ["Motivo da recusa *", "Sem vaga"] }, { clicar: "Recusar pedido" }] }, // #777: o aviso de sucesso aberto depois de recusar o primeiro pedido (MSW); sem canvas do aviso, o Toast está em docs/design/README.md
  // Comunicados (#491): lista, formulário, janelas de cancelar e da academia inteira, faixa do limite e os dois de celular (390 px)
  { nome: "comunicados", rota: "/operacao/comunicados", perfil: ana, comunicadosCanvas: "lista" },
  { nome: "comunicados-novo", rota: "/operacao/comunicados/novo?classId=00000000-0000-0000-0000-000000000c91&type=CANCELED_CLASS&date=2026-10-15&time=19:00", perfil: ana, comunicadosCanvas: "novo" },
  { nome: "comunicados-cancelar", rota: "/operacao/comunicados", perfil: ana, comunicadosCanvas: "curta", passos: [{ clicar: "Ações do comunicado" }, { clicar: "Cancelar", papel: "menuitem" }], aguardar: "[role=dialog]" },
  { nome: "comunicados-editar", rota: "/operacao/comunicados/00000000-0000-0000-0000-000000000a03/editar", perfil: ana }, // issue 1112: editar o agendado da unidade (MSW)
  { nome: "comunicados-limite", rota: "/operacao/comunicados", perfil: ana, comunicadosCanvas: "limite" },
  { nome: "comunicados-celular", rota: "/operacao/comunicados", perfil: ana, comunicadosCanvas: "curta" },
  { nome: "comunicados-envios", rota: "/operacao/comunicados?aba=envios", perfil: ana }, // issue 925 (RF-COM-04): aba Envios com os e-mails fictícios do MSW
  { nome: "comunicados-novo-celular", rota: "/operacao/comunicados/novo?classId=00000000-0000-0000-0000-000000000c93&type=GENERAL", perfil: ana, comunicadosCanvas: "novo-celular" },
  { nome: "configuracoes-assinatura", rota: "/configuracoes/assinatura", perfil: ana }, // issue 128: Resumo
  { nome: "configuracoes-assinatura-faturas", rota: "/configuracoes/assinatura?aba=faturas", perfil: ana },
  { nome: "configuracoes-assinatura-pagamento", rota: "/configuracoes/assinatura?aba=pagamento", perfil: ana },
  { nome: "configuracoes-organizacao", rota: "/configuracoes/academia", perfil: ana, organizacaoCanvas: true },
  { nome: "configuracoes-organizacao-regras", rota: "/configuracoes/academia?aba=regras", perfil: ana, organizacaoCanvas: true }, // issue 798: aba Regras agrupada por tema
  { nome: "configuracoes-lembretes-sem-bloqueio", rota: "/configuracoes/academia?aba=regras", perfil: ana, bloqueio: "desligado", fullPage: true }, // issue 1289: sem bloqueio, os quatro lembretes; com ele (caso acima), o segundo depois sai
  { nome: "configuracoes-organizacao-recebimento", rota: "/configuracoes/academia?aba=recebimento", perfil: ana, organizacaoCanvas: true }, // issue 1006: contas de recebimento
  { nome: "configuracoes-faixas-aviso", rota: "/configuracoes/academia?aba=faixas-etarias", perfil: ana, faixasCanvas: true, passos: [{ clicar: "Nova faixa etária" }, { preencher: ["Nome da faixa", "Master"] }, { preencher: ["Idade mínima", "50"] }, { clicar: "Salvar" }] }, // #778: o aviso de sucesso aberto depois de salvar uma faixa etária (MSW); sem canvas do aviso, o Toast está em docs/design/README.md
  { nome: "configuracoes", rota: "/configuracoes", perfil: admin }, // GMConfig e GMConfigUnidade são de 360 px: a comparação é feita à mão (D5 da #435)
  { nome: "configuracoes-unidade", rota: UNIDADE, perfil: ana, unidadeCanvas: "conectada" },
  { nome: "configuracoes-unidade-dados", rota: UNIDADE, perfil: ana, unidadeCanvas: "conectada", fullPage: true }, // issue 627: fotos, horário e apresentação na aba Dados inteira
  { nome: "configuracoes-unidade-pagamentos", rota: UNIDADE, perfil: ana, unidadeCanvas: "conectada", passos: [{ clicar: "Recebimento", papel: "tab" }] },
  { nome: "configuracoes-unidade-pagamentos-desconectado", rota: UNIDADE, perfil: ana, unidadeCanvas: "desconectada", passos: [{ clicar: "Recebimento", papel: "tab" }] },
  // issue 97: acesso expirado, com a faixa vermelha da moldura e Reconectar; sem canvas (a tela nasceu depois do desenho)
  { nome: "configuracoes-unidade-pagamentos-expirado", rota: UNIDADE, perfil: ana, unidadeCanvas: "expirada", fullPage: true, passos: [{ clicar: "Recebimento", papel: "tab" }], aguardar: "text=Enquanto estiver desconectado" },
  { nome: "configuracoes-unidade-regras", rota: UNIDADE, perfil: ana, unidadeCanvas: "conectada", fullPage: true, passos: [{ clicar: "Regras", papel: "tab" }] },
  // issue 638: um lembrete desligado, com o dia guardado no campo; o canvas não tem esse estado (sem comparação)
  { nome: "configuracoes-unidade-regras-desligado", rota: UNIDADE, perfil: ana, unidadeCanvas: "conectada", fullPage: true, passos: [{ clicar: "Regras", papel: "tab" }, { clicar: "3 dias depois", papel: "switch" }] },
  // Recebimento visto pelo Administrador, na unidade da academia.
  { nome: "configuracoes-unidade-pagamentos-admin", rota: "/configuracoes/academia", perfil: admin, fullPage: true, passos: [{ clicar: "Recebimento", papel: "tab" }] },
  { nome: "configuracoes-modalidades", rota: "/configuracoes/academia?aba=modalidades", perfil: ana, modalidadesCanvas: "lista" },
  { nome: "configuracoes-faixas-etarias", rota: "/configuracoes/academia?aba=faixas-etarias", perfil: ana, faixasCanvas: true },
  { nome: "administradores", rota: "/administradores", perfil: ana, usuariosCanvas: true }, // #611: sem canvas (a tela nasceu depois do desenho: o canvas ConfigUsuarios é a tela antiga, com cartões de perfil e sem custo; segue a especificação e os componentes base)
  { nome: "configuracoes-permissoes", rota: "/configuracoes/academia/permissoes", perfil: ana, fullPage: true },
  { nome: "configuracoes-dados-seguranca", rota: "/configuracoes/dados-e-seguranca", perfil: ana }, // issue 114: aba Auditoria; sem canvas comparável, o caso só guarda a referência do teste visual
  { nome: "configuracoes-auditoria-painel", rota: "/configuracoes/dados-e-seguranca/registros/00000000-0000-0000-0000-000000000a02", perfil: ana }, // RF-AUD-02: gaveta do registro
  { nome: "configuracoes-duas-etapas", rota: "/configuracoes/dados-e-seguranca?aba=duas-etapas", perfil: ana }, // #628
  { nome: "configuracoes-acesso-suporte", rota: "/configuracoes/dados-e-seguranca?aba=acesso-suporte", perfil: ana, fullPage: true }, // issue 133 (RN-PNL-03): aba Acesso do suporte com os acessos anteriores
  { nome: "modo-suporte-faixa", rota: "/", perfil: "plataforma@exemplo.com", modoSuporte: true }, // issue 133 (RN-PNL-02): faixa do modo suporte na moldura da gestão
  { nome: "modo-suporte-motivo", rota: "/configuracoes/dados-e-seguranca?aba=duas-etapas", perfil: "plataforma@exemplo.com", modoSuporte: true, passos: [{ responder: { method: "put", path: "/organization/admin-two-factor", status: 422, body: { code: "SUPPORT_REASON_REQUIRED", message: "m", fields: [], traceId: "t" } } }, { clicar: "Exigir Duas Etapas", papel: "switch" }, { clicar: "Sim, exigir" }] }, // issue 133: janela Motivo da alteração
  { nome: "configuracoes-importar-exportar", rota: "/configuracoes/dados-e-seguranca?aba=importar-exportar", perfil: admin, fullPage: true }, // issue 152: o Administrador alcança uma unidade só
  { nome: "configuracoes-termos", rota: "/configuracoes/academia?aba=termos", perfil: ana, termosCanvas: true },
  // #1274 (RF-ORG-11): a aba Funções, a janela de desligar e o que muda com Contas a Pagar desligada.
  { nome: "configuracoes-funcoes", rota: "/configuracoes/academia?aba=funcoes", perfil: ana },
  { nome: "configuracoes-funcoes-auxiliar", rota: "/configuracoes/academia?aba=funcoes", perfil: admin },
  // #1275: bloqueio por atraso opcional: as janelas de ligar e desligar, o cartão parado, o alerta de 2 mensalidades sem pagar e o aviso neutro ao Professor.
  { nome: "funcoes-bloqueio-ligar", rota: "/configuracoes/academia?aba=funcoes", perfil: ana, bloqueio: "desligado", passos: [{ clicar: "Bloqueio por Atraso", papel: "switch" }], aguardar: "[role=dialog] li" },
  { nome: "funcoes-bloqueio-desligar", rota: "/configuracoes/academia?aba=funcoes", perfil: ana, passos: [{ clicar: "Bloqueio por Atraso", papel: "switch" }], aguardar: "[role=dialog] li" },
  { nome: "funcoes-bloqueio-parado", rota: "/configuracoes/academia?aba=funcoes", perfil: ana, bloqueio: "parado" },
  { nome: "inicio-duas-mensalidades", rota: "/", perfil: ana, bloqueio: "desligado" },
  { nome: "cobrancas-atrasados-sem-bloqueio", rota: "/cobrancas/atrasados", perfil: ana, bloqueio: "desligado" },
  { nome: "cobrancas-atrasados-duas-mensalidades", rota: "/cobrancas/atrasados?faixa=TWO_UNPAID", perfil: ana, bloqueio: "desligado", falha: { path: "/charges/overdue", status: 200, body: atrasadosComDuasMensalidades } },
  { nome: "agenda-painel-professor-bloqueado", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000601-2026-11-09-19:00", perfil: prof, matricula: true, falha: { path: "/students/simple", status: 200, body: alunoBloqueadoNaAula } },
  { nome: "configuracoes-funcoes-desligar", rota: "/configuracoes/academia?aba=funcoes", perfil: ana, passos: [{ clicar: "Contas a Pagar", papel: "switch" }], aguardar: "[role=dialog] li" },
  { nome: "configuracoes-funcoes-desligar-sem-pendencia", rota: "/configuracoes/academia?aba=funcoes", perfil: ana, passos: [{ responder: { method: "get", path: "/organization/functions/payables/pending", status: 200, body: { groups: [] } } }, { clicar: "Contas a Pagar", papel: "switch" }], aguardar: "text=Nada fica pendente." },
  { nome: "contas-a-pagar-desligada", rota: "/contas-a-pagar", perfil: ana, falha: contasDesligada },
  { nome: "professor-editar-sem-remuneracao", rota: "/professores/00000000-0000-0000-0000-000000000501/editar", perfil: ana, falha: contasDesligada },
  { nome: "conta", rota: "/conta?aba=seguranca", perfil: ana },
  // Acesso, conta, organização, unidades e usuários (#419). Estados e janelas abrem pelos passos.
  // Escolha de organização (#489): o login de "varios@" entra sem vínculo ativo e cai na página de escolha.
  { nome: "escolha-organizacao", rota: "/entrar", passos: [{ preencher: ["E-mail", "varios@exemplo.com"] }, { preencher: ["Senha", "segredo123"] }, { clicar: "Entrar" }] },
  { nome: "login-travado", rota: "/entrar", passos: [{ preencher: ["E-mail", "limite@exemplo.com"] }, { preencher: ["Senha", "segredo123"] }, { clicar: "Entrar" }] },
  // issue 1286 (RN-ACE-30): entrar com um código por e-mail
  { nome: "login-codigo-pedir", rota: "/entrar/codigo" },
  { nome: "login-codigo-digitar", rota: "/entrar/codigo", passos: [{ preencher: ["E-mail", "aluno@exemplo.com"] }, { clicar: "Enviar Código" }, { preencher: ["Código do E-mail", "482"] }] },
  { nome: "login-codigo-travado", rota: "/entrar/codigo", passos: [{ preencher: ["E-mail", "limite@exemplo.com"] }, { clicar: "Enviar Código" }] },
  { nome: "login-duas-etapas", rota: "/entrar", passos: [{ preencher: ["E-mail", "duas@exemplo.com"] }, { preencher: ["Senha", "segredo123"] }, { clicar: "Entrar" }, { preencher: ["Código", "482"] }] },
  // issue 1285 (RN-ACE-31): a caixa "Confiar neste Computador" marcada antes de o código completar
  { nome: "login-duas-etapas-confiar", rota: "/entrar", passos: [{ preencher: ["E-mail", "duas@exemplo.com"] }, { preencher: ["Senha", "segredo123"] }, { clicar: "Entrar" }, { clicar: "Confiar neste Computador", papel: "checkbox" }, { preencher: ["Código", "482"] }] },
  {
    nome: "login-codigo-reserva",
    rota: "/entrar",
    passos: [{ preencher: ["E-mail", "duas@exemplo.com"] }, { preencher: ["Senha", "segredo123"] }, { clicar: "Entrar" }, { clicar: "Usar um código de reserva" }],
  },
  { nome: "esqueci-senha", rota: "/esqueci-senha" },
  { nome: "esqueci-senha-enviado", rota: "/esqueci-senha", passos: [{ preencher: ["E-mail", ana] }, { clicar: "Enviar link" }] },
  { nome: "redefinir-senha", rota: "/redefinir-senha/valido" },
  {
    nome: "redefinir-senha-vencida",
    rota: "/redefinir-senha/vencido",
    passos: [{ preencher: ["Nova senha", "Senhaforte1"] }, { preencher: ["Repita a nova senha", "Senhaforte1"] }, { clicar: "Criar senha e entrar" }],
  },
  {
    nome: "redefinir-senha-duas-etapas",
    rota: "/redefinir-senha/duas-etapas",
    passos: [{ preencher: ["Nova senha", "Senhaforte1"] }, { preencher: ["Repita a nova senha", "Senhaforte1"] }, { clicar: "Criar senha e entrar" }, { preencher: ["Código", "482"] }],
  },
  { nome: "convite", rota: "/convite/valido" },
  { nome: "convite-conta-existente", rota: "/convite/existente" },
  { nome: "convite-duas-etapas", rota: "/convite/duas-etapas", passos: [{ preencher: ["Sua senha atual", "segredo123"] }, { clicar: "Aceitar e entrar" }, { preencher: ["Código", "482"] }] },
  { nome: "convite-vencido", rota: "/convite/vencido" },
  { nome: "pagina-nao-encontrada", rota: "/pagina-que-nao-existe", perfil: ana }, // #675: sem canvas (D6); segue a especificação e os estados base
  { nome: "sem-acesso", rota: "/administradores", perfil: admin },
  // issue 1010 (RNF-61, nível 5): servidor fora (503 sem o corpo da API), depois das novas tentativas
  { nome: "sessao-vencida", rota: "/alunos", perfil: ana, falha: { path: "/students", status: 401, body: { code: "UNAUTHENTICATED", message: "m", fields: [], traceId: "t" } }, aguardar: "text=Sua Sessão Venceu" }, // issue 1192: o login por cima da tela
  { nome: "sistema-servidor-fora", rota: "/agenda", perfil: ana, falha: { path: "/agenda", status: 503, body: {} }, aguardar: "text=Falar com o Servidor" },
  { nome: "conta-aluno", rota: "/conta?aba=seguranca", perfil: aluno, informacoesCanvas: true, passos: [{ clicar: "Trocar e-mail" }] },
  { nome: "conta-duas-etapas", rota: "/conta?aba=seguranca", perfil: ana, passos: [{ clicar: "Ativar duas etapas" }], aguardar: '[role="dialog"] img' },
  { nome: "conta-codigos-reserva", rota: "/conta?aba=seguranca", perfil: "duas@exemplo.com", passos: [{ clicar: "Ver códigos de reserva novos" }, { clicar: "Guardei os códigos em lugar seguro", papel: "checkbox" }], aguardar: '[role="dialog"] ul li:nth-child(10)' },
  // #490: aba Notificações (Administrador: Receber tudo desabilitado) e a lista de atalhos do celular (GMConta é de 390 px: a 1440 não há comparação, o 390 é conferido nas capturas)
  { nome: "conta-notificacoes", rota: "/conta?aba=notificacoes", perfil: admin, aguardar: '[role="switch"]' },
  { nome: "conta-celular", rota: "/conta", perfil: ana },
  // #762: abas sem tela no canvas (decisão 24); o caso só guarda a referência do teste visual
  { nome: "conta-perfil", rota: "/conta?aba=perfil", perfil: ana },
  { nome: "conta-privacidade", rota: "/conta?aba=privacidade", perfil: ana },
  // issue 764: duas etapas ligadas (contagem e "Trocar de aparelho") e a janela no passo de senha e código; o canvas não tem nenhum dos dois (D11)
  { nome: "conta-seguranca-ligada", rota: "/conta?aba=seguranca", perfil: "duas@exemplo.com" },
  { nome: "conta-trocar-aparelho", rota: "/conta?aba=seguranca", perfil: "duas@exemplo.com", passos: [{ clicar: "Trocar de aparelho" }], aguardar: "#two-factor-replace" },
  { nome: "conta-atividade", rota: "/conta?aba=seguranca", perfil: ana, fullPage: true }, // issue 631: Atividade recente inteira, abaixo das sessões
  // issue 1285 (RN-ACE-31): o cartão Computadores Confiáveis com dois, um deles o deste navegador; a resposta entra antes de a aba Segurança abrir
  {
    nome: "conta-computadores-confiaveis",
    rota: "/conta",
    perfil: "duas@exemplo.com",
    fullPage: true,
    passos: [
      {
        responder: {
          method: "get",
          path: "/auth/trusted-computers",
          status: 200,
          body: [
            { id: "00000000-0000-0000-0000-0000000000c1", device: "Chrome em Windows", createdAt: "2026-10-28T12:00:00Z", expiresAt: "2026-11-04T12:00:00Z", lastUsedAt: "2026-10-29T12:00:00Z", current: true },
            { id: "00000000-0000-0000-0000-0000000000c2", device: "Safari em iOS", createdAt: "2026-10-25T12:00:00Z", expiresAt: "2026-11-01T12:00:00Z", lastUsedAt: null, current: false },
          ],
        },
      },
      // larga: a aba; abaixo de 768 px: a linha "Sessões" da lista de atalhos, que abre a mesma aba
      { clicar: "Segurança", papel: "tab", seExistir: true },
      { clicar: "Sessões", papel: "link", seExistir: true },
    ],
    aguardar: "text=Este Computador",
  },
  { nome: "conta-aluno-perfil", rota: "/conta?aba=perfil", perfil: aluno },
  { nome: "conta-aluno-notificacoes", rota: "/conta?aba=notificacoes", perfil: aluno, aguardar: '[role="switch"]' },
  { nome: "conta-aluno-privacidade", rota: "/conta?aba=privacidade", perfil: aluno },
  // issue 118: janela de Excluir minha conta (canvas PortalExcluir) e, no segundo caso, a mesma janela com os erros de confirmação e senha
  { nome: "conta-aluno-excluir", rota: "/conta?aba=privacidade", perfil: aluno, passos: [{ clicar: "Excluir Minha Conta" }], aguardar: "#delete-account" },
  { nome: "conta-aluno-excluir-celular", rota: "/conta?aba=privacidade", perfil: aluno, passos: [{ clicar: "Excluir Minha Conta" }, { clicar: "Pedir Exclusão" }], aguardar: "#delete-account" },
  { nome: "configuracoes-transferir-coordenacao", rota: "/configuracoes/academia", perfil: "duas@exemplo.com", organizacaoCanvas: true, passos: [{ clicar: "Transferir para outro Dono" }, { escolher: ["Novo Dono", "Carla Mendes"] }, { preencher: ["Sua senha", "segredo123"] }] },
  { nome: "administrador-ficha", rota: "/administradores/00000000-0000-0000-0000-0000000004b1", perfil: ana, usuariosCanvas: true }, // #902: ficha no modelo, sem custo (Carla Mendes, ativa)
  { nome: "administrador-ficha-pendente", rota: "/administradores/00000000-0000-0000-0000-0000000004b3", perfil: ana, usuariosCanvas: true }, // #902: convite pendente (Paula Ribeiro), com Reenviar convite no "⋯"
  { nome: "administrador-editar", rota: "/administradores/00000000-0000-0000-0000-0000000004b1/editar", perfil: ana, usuariosCanvas: true }, // #902: edição, com as liberações
  { nome: "administrador-editar-liberacoes", rota: "/administradores/00000000-0000-0000-0000-0000000004b1/editar", perfil: ana, usuariosCanvas: true, fullPage: true, passos: [{ clicar: "Estornar", papel: "switch" }] }, // issue 1287: o cartão O que está liberado, com uma desligada
  { nome: "administradores-desativar", rota: "/administradores", perfil: ana, usuariosCanvas: true, passos: [{ clicar: "Ações de Carla Mendes" }, { clicar: "Desativar", papel: "menuitem" }] },
  { nome: "administradores-convidar", rota: "/administradores", perfil: ana, usuariosCanvas: true, passos: [{ clicar: "Convidar" }, { preencher: ["Nome *", "Fernanda Rocha"] }, { preencher: ["E-mail *", "fernanda@academialeao.example"] }] },
  { nome: "administradores-aviso", rota: "/administradores", perfil: ana, passos: [{ clicar: "Ações de Carla" }, { clicar: "Reenviar convite", papel: "menuitem" }] }, // #775: o aviso de sucesso aberto depois de reenviar o convite de Carla (lista do MSW); sem canvas do aviso, o Toast está em docs/design/README.md
  { nome: "busca-global", rota: "/configuracoes", perfil: ana, passos: [{ clicar: "Abrir busca|Buscar pessoa" }, { preencher: ["Buscar", "silva"] }], aguardar: "[role=option]" }, // RF-BUS-01 (issue 125): a janela com os cinco primeiros resultados e "Ver todos"; a barra com o campo aparece em todos os casos da moldura
  { nome: "busca-global-vazia", rota: "/configuracoes", perfil: ana, passos: [{ clicar: "Abrir busca|Buscar pessoa" }, { preencher: ["Buscar", "zzzz"] }], aguardar: "text=Nada encontrado" }, // RF-BUS-01: nada encontrado
  { nome: "busca-global-inicial", rota: "/configuracoes", perfil: ana, passos: [{ clicar: "Abrir busca|Buscar pessoa" }], aguardar: "[role=option]" }, // RF-BUS-02 (issue 126): a janela com o campo vazio, telas mais usadas e ações rápidas
  { nome: "modalidades-aviso", rota: "/configuracoes/academia?aba=modalidades", perfil: ana, modalidadesCanvas: "lista", passos: [{ clicar: "Ativar Capoeira" }] }, // #776: o aviso de sucesso aberto depois de ativar Capoeira; sem canvas do aviso, o Toast está em docs/design/README.md
  // Modalidades, faixas, professores, turmas, agenda e dias sem aula (#420). Janelas abrem pelos passos.
  // Sem caso: painel da aula, editar, cancelar e corrigir aula (o id da aula é gerado pelo MSW, sem rota fixa); GM* são as mesmas telas a 390 px (D1).
  { nome: "configuracoes-modalidades-administrador", rota: "/configuracoes/academia?aba=modalidades", perfil: admin, modalidadesCanvas: "administrador" },
  { nome: "configuracoes-modalidade-desativar", rota: "/configuracoes/academia?aba=modalidades", perfil: ana, modalidadesCanvas: "desativar", passos: [{ clicar: "Ações de Muay Thai" }, { clicar: "Desativar", papel: "menuitem" }] },
  { nome: "configuracoes-modalidades-graduacao", rota: "/configuracoes/academia?aba=modalidades", perfil: ana, modalidadesCanvas: "lista", passos: [{ clicar: "Graduação.?Jiu-Jitsu" }] }, // issue 633: pelo botão do cartão
  { nome: "configuracoes-modalidades-graduacao-desligada", rota: "/configuracoes/academia?aba=modalidades", perfil: ana, modalidadesCanvas: "lista", passos: [{ clicar: "Graduação.?Muay Thai" }] }, // issue 633: desligada, só a chave e a frase
  { nome: "configuracoes-modalidades-graduacao-nivel", rota: "/configuracoes/academia?aba=modalidades", perfil: ana, modalidadesCanvas: "lista", passos: [{ clicar: "Graduação.?Jiu-Jitsu" }, { clicar: "Azul" }] }, // issue 633: o editor com a linha do Azul aberta
  { nome: "configuracoes-modalidades-pedido", rota: "/configuracoes/academia?aba=modalidades", perfil: ana, modalidadesCanvas: "lista", passos: [{ clicar: "Não achei minha modalidade" }] }, // D7: o canvas não desenha esta janela; o caso só guarda a referência do teste visual
  { nome: "configuracoes-faixa-nova", rota: "/configuracoes/academia?aba=faixas-etarias", perfil: ana, faixasCanvas: true, passos: [{ clicar: "Nova faixa etária" }] }, // #486: o canvas ConfigFaixas não desenha esta janela (só a lista), como na modalidades-pedido; o caso só guarda a referência do teste visual
  { nome: "configuracoes-faixa-editar", rota: "/configuracoes/academia?aba=faixas-etarias", perfil: ana, faixasCanvas: true, passos: [{ clicar: "Editar Infantil" }] }, // issue 817: a janela com Excluir no rodapé, à esquerda
  { nome: "professor-novo", rota: "/professores/novo", perfil: ana }, // issue 801: modelo Formulário em tela (era janela)
  { nome: "formulario-professor-endereco", rota: "/professores/novo", perfil: ana, passos: [{ clicar: "Adicionar Endereço" }, { preencher: ["CEP", "01001-000"] }], aguardar: "input[value=\"Praça da Sé\"]" }, // issue 894: CEP completo preenche rua, bairro, cidade e UF
  { nome: "professor-painel", rota: "/professores/00000000-0000-0000-0000-000000000502", perfil: ana }, // issue 801: ficha em tela, aba Resumo
  { nome: "professor-painel-turmas", rota: "/professores/00000000-0000-0000-0000-000000000501?aba=turmas", perfil: ana }, // issue 801: aba Turmas e aulas; sem canvas
  { nome: "professor-painel-gestao-ligar", rota: "/professores/00000000-0000-0000-0000-000000000501", perfil: ana, passos: [{ clicar: "Também faz gestão", papel: "switch" }] }, // issue 790: RN-ACE-27, a janela de ligar; sem canvas
  { nome: "professor-inativar", rota: "/professores/00000000-0000-0000-0000-000000000502", perfil: ana, passos: [{ clicar: "Ações de João Pereira" }, { clicar: "Inativar", papel: "menuitem" }] },
  { nome: "professor-inativar-gestao", rota: "/professores/00000000-0000-0000-0000-000000000501", perfil: ana, passos: [{ clicar: "Também faz gestão", papel: "switch" }, { clicar: "Sim, ligar" }, { clicar: "Ações de Ana Souza" }, { clicar: "Inativar", papel: "menuitem" }] }, // issue 1184: o que acaba na gestão
  { nome: "professor-remover-acesso", rota: "/professores/00000000-0000-0000-0000-000000000501", perfil: ana, passos: [{ clicar: "Remover acesso" }] }, // #610: sem canvas (a janela nasceu depois do desenho; segue a especificação e os componentes base, D-610)
  { nome: "professor-modalidade-recusa", rota: "/professores/00000000-0000-0000-0000-000000000502/editar", perfil: ana, passos: [{ clicar: "Judô", papel: "checkbox" }] }, // issue 660: a edição é tela, não mais janela
  { nome: "professor-editar", rota: "/professores/00000000-0000-0000-0000-000000000501/editar", perfil: ana }, // issue 660: modelo Formulário, sem canvas
  { nome: "professor-editar-remuneracao", rota: "/professores/00000000-0000-0000-0000-000000000501/editar", perfil: ana, passos: [{ clicar: "Valor Fixo Mensal", papel: "radio" }, { preencher: ["Dia do Vencimento *", "15"] }, { preencher: ["Valor Mensal *", "180000"] }] }, // issue 926: RN-PRO-10, o cartão Remuneração no fixo
  { nome: "portal-revogar-imagem", rota: "/conta?aba=meus-dados", perfil: aluno, passos: [{ clicar: "Termos e uso de imagem", seExistir: true }, { clicar: "Revogar" }], informacoesCanvas: true },
  { nome: "turma-desativar", rota: "/turmas/00000000-0000-0000-0000-000000000602", perfil: ana, passos: [{ clicar: "Desativar" }] },
  // issue 801: Nova turma e Editar turma são telas (modelo Formulário); a ficha da turma é tela com abas.
  { nome: "turma-nova", rota: "/turmas/nova", perfil: ana },
  { nome: "turma-editar", rota: "/turmas/00000000-0000-0000-0000-000000000601/editar", perfil: ana, passos: [{ preencher: ["Término de Segunda-feira", "21:00"] }], fullPage: true },
  { nome: "turma-titular-inativo", rota: "/turmas/00000000-0000-0000-0000-000000000607/editar", perfil: ana, titularInativo: true },
  { nome: "turmas-sem-professor", rota: "/turmas?withoutActiveHead=true", perfil: ana, titularInativo: true }, // #1185
  { nome: "turma-painel-sem-professor", rota: "/turmas/00000000-0000-0000-0000-000000000607", perfil: ana, titularInativo: true }, // #1185
  { nome: "turma-painel", rota: "/turmas/00000000-0000-0000-0000-000000000601", perfil: ana },
  { nome: "turma-painel-alunos", rota: "/turmas/00000000-0000-0000-0000-000000000601?aba=alunos", perfil: ana }, // sem canvas
  { nome: "agenda-novo-evento", rota: "/agenda", perfil: ana, passos: [{ clicar: "Novo evento" }] },
  { nome: "agenda-novo-evento-seminario", rota: "/agenda", perfil: ana, passos: [{ clicar: "Novo evento" }, { clicar: "Seminário", papel: "radio" }] },
  // Janelas da aula (#473). Hoje no teste é 29/10/2026: a futura é a de segunda, 02/11; a concluída, a de quarta, 28/10; a cancelada, a da Judô Infantil de hoje. GMAulaPainel, GMAulaCancelar e GMAulaEditar têm 360 px (D5 da #435).
  { nome: "aula-cancelar", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000601-2026-11-09-19:00", perfil: ana, passos: viaMais("Cancelar aula") },
  { nome: "aula-editar", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000601-2026-11-09-19:00", perfil: ana, passos: viaMais("Editar") },
  { nome: "aula-editar-seguintes", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000601-2026-11-09-19:00", perfil: ana, passos: [...viaMais("Editar"), { clicar: "Esta e as seguintes", papel: "radio" }] },
  { nome: "aula-corrigir", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000601-2026-10-28-19:00", perfil: ana, passos: viaMais("Corrigir professor") },
  { nome: "aula-avisar-turma", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000602-2026-10-29-18:00", perfil: ana, feriadoHoje: true, passos: [{ clicar: "Avisar turma" }] },
  { nome: "recesso-novo", rota: "/agenda", perfil: ana, dias: true, passos: [{ clicar: "Novo evento" }, { clicar: "Recesso", papel: "radio" }, { preencher: ["De *", "2026-12-24"] }, { preencher: ["Até (opcional)", "2027-01-03"] }, { escolher: ["Motivo *", "Recesso de fim de ano"] }] },
  { nome: "recesso-algumas-turmas", rota: "/agenda", perfil: ana, dias: true, passos: [{ clicar: "Novo evento" }, { clicar: "Recesso", papel: "radio" }, { preencher: ["De *", "2026-12-24"] }, { preencher: ["Até (opcional)", "2027-01-03"] }, { escolher: ["Motivo *", "Recesso de fim de ano"] }, { clicar: "Só Algumas Turmas", papel: "radio" }, { clicar: "Jiu-Jitsu Adulto", papel: "checkbox" }] }, // issue 817: a lista de turmas recuada sob a escolha
  // Planos, alunos, matrícula, benefícios e termos (#421). Janelas abrem pelos passos.
  // Sem caso: trocar turma/plano, encerrar e passos da matrícula (id gerado ou fluxo longo no MSW); GM* são as mesmas telas a 390 px (D1).
  { nome: "plano-novo", rota: "/planos", perfil: ana, passos: [{ clicar: "Novo plano" }] },
  { nome: "plano-editar", rota: "/planos", perfil: ana, passos: [...abrirPlano("Jiu-Jitsu · 3x por semana · Adulto"), { preencher: ["Novo valor *", "19500"] }], aguardar: "#plan-form" }, // #480: com valor novo, como no canvas, para mostrar o aviso e as escolhas do reajuste
  { nome: "plano-desativar", rota: "/planos", perfil: ana, passos: [...abrirPlano("Jiu-Jitsu · Livre · Adulto"), { clicar: "Desativar plano" }] },
  { nome: "plano-desativado", rota: "/planos", perfil: ana, passos: [...abrirPlano("Jiu-Jitsu · 2x por semana · Adulto")], aguardar: "#plan-history-title" },
  { nome: "beneficio-conceder", rota: "/beneficios", perfil: ana, beneficios: "davi", passos: [{ clicar: "Conceder benefício" }, ...escolhaDavi, { preencher: ["Percentual", "70"] }, { preencher: ["Validade", "2026-12-31"] }, { escolher: ["Motivo *", "Bolsa atleta"] }] },
  { nome: "beneficio-ja-tem", rota: "/beneficios", perfil: ana, beneficios: "marina", passos: [{ clicar: "Conceder benefício" }, { preencher: ["Buscar aluno pelo nome (mínimo 2 letras)", "Marina"] }, { clicar: "Marina Teixeira" }, { escolher: ["Modalidade", "Jiu-Jitsu"] }] },
  { nome: "beneficio-editar", rota: "/beneficios", perfil: ana, beneficios: "marina", passos: [...abrirBeneficio("Marina Teixeira")] },
  { nome: "beneficio-encerrar", rota: "/beneficios", perfil: ana, beneficios: "marina", passos: [...abrirBeneficio("Marina Teixeira"), { clicar: "Encerrar benefício" }, { escolher: ["Motivo *", "Mudança de condição"] }] },
  // Cobranças, comunicação, notificações e pedidos (#422). Janelas abrem pelos passos.
  // Sem caso: recusar pedido e recusar comprovante (o MSW não tem pedido nem comprovante em aberto), recibo público (o MSW começa sem recibo, o código nasce no pagamento), painel da cobrança, registrar pagamento, cancelar, alterar vencimento e renegociar (id gerado ou fluxo longo), lembrete (seleção em lote) e imagem do comprovante; GM* são as mesmas telas a 390 px (D1).
  { nome: "cobranca-avulsa", rota: "/cobrancas", perfil: ana, passos: [{ clicar: "Nova cobrança" }] },
  // issue 1279: cobrança em grupo pela turma (lista para conferir, contagem e total) e pelos marcados em Alunos
  // (na tabela, "Selecionar Todas"; no cartão do celular, o segundo da lista antes do primeiro: com a barra de seleção na tela ele desce para trás da barra de baixo)
  { nome: "cobranca-avulsa-turma", rota: "/cobrancas", perfil: ana, passos: [{ clicar: "Nova cobrança" }, { clicar: "Uma turma", papel: "radio" }, { escolher: ["Turma *", "Jiu-Jitsu Adulto"] }, { preencher: ["Descrição *", "Exame de faixa"] }, { preencher: ["Valor *", "12000"] }], aguardar: "fieldset li" },
  { nome: "cobranca-avulsa-varios", rota: "/alunos?classId=00000000-0000-0000-0000-000000000601", perfil: ana, passos: [{ clicar: "Selecionar Todas", papel: "checkbox", seExistir: true }, { clicar: "Selecionar João", papel: "checkbox", seExistir: true }, { clicar: "Selecionar Lucas", papel: "checkbox", seExistir: true }, { clicar: "Nova Cobrança$" }, { preencher: ["Descrição *", "Exame de faixa"] }, { preencher: ["Valor *", "12000"] }], aguardar: "fieldset li" },
  { nome: "notificacoes", rota: "/alunos", perfil: ana, passos: [{ clicar: "Notificações" }] },
  // Janelas de ação com os blocos Resumo, Motivo e cartões de escolha (#461). Bruno (cenário do MSW) tem cobrança em aberto ligada à modalidade.
  { nome: "cobranca-cancelar", rota: "/cobrancas", perfil: ana, passos: [{ clicar: "Abrir cobrança de" }, ...viaMais("Cancelar cobrança")] },
  { nome: "cobranca-painel", rota: "/cobrancas", perfil: ana, passos: [{ clicar: "Abrir cobrança de" }] },
  // #1269: a cobrança só de dias (modalidade a mais), com os dias e o período na composição.
  { nome: "cobranca-painel-dias", rota: "/cobrancas", perfil: ana, passos: [{ responder: { method: "get", path: "/charges/:id", status: 200, body: cobrancaDeDias } }, { clicar: "Abrir cobrança de" }], aguardar: "[role=dialog] :text('Período:')" },
  { nome: "cobranca-painel-avulsa", rota: "/cobrancas/00000000-0000-0000-0000-000000000c05", perfil: ana }, // issue 913: item da avulsa, avisos enviados e nome do aluno como link
  { nome: "cobranca-registrar", rota: "/cobrancas", perfil: ana, passos: [{ clicar: "Abrir cobrança de" }, { clicar: "Registrar pagamento" }] },
  { nome: "cobranca-registrar-volta", rota: "/cobrancas", perfil: ana, passos: [{ responder: { method: "get", path: "/charges/return-preview", status: 200, body: {"returns": [{"modalityRowId": "m1", "studentName": "Aluno Fictício", "modality": "Jiu-Jitsu", "outcome": "CHARGED", "fullMonth": false, "days": 22, "until": "2026-11-05", "amountCents": 11733, "dueOn": "2026-10-07", "nextDueOn": "2026-11-05"}]} } }, { clicar: "Abrir cobrança de" }, { clicar: "Registrar pagamento" }], aguardar: "[role=dialog] :text('volta hoje')" }, // issue 1276: quem volta ao registrar
  // RF-PAG-08 (issue 104): paga no balcão (dinheiro, o meio padrão), fecha o recibo e abre Estornar no Parcial.
  { nome: "cobranca-estornar", rota: "/cobrancas", perfil: ana, passos: [{ clicar: "Abrir cobrança de" }, { clicar: "Registrar pagamento" }, { clicar: "Registrar pagamento" }, { clicar: "Fechar" }, ...viaMais("Estornar"), { clicar: "Parcial", papel: "radio" }] },
  { nome: "cobranca-renegociar", rota: "/cobrancas", perfil: ana, passos: [{ clicar: "Abrir cobrança de" }, ...viaMais("Renegociar")] },
  { nome: "aluno-encerrar-modalidade", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "Ações de Jiu-Jitsu" }, { clicar: "Encerrar", papel: "menuitem" }] },
  { nome: "aluno-encerrar-modalidade-sem-cancelar", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: restrito, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "Ações de Jiu-Jitsu" }, { clicar: "Encerrar", papel: "menuitem" }] }, // issue 1287: sem a opção Cancelar
  { nome: "aluno-trocar-turma", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "Ações de Jiu-Jitsu" }, { clicar: "Trocar Turma", papel: "menuitem" }] },
  // #1281: turma fora da faixa etária só avisa e pede a confirmação (Carla tem 33 anos no relógio do teste).
  { nome: "aluno-trocar-turma-fora-da-faixa", rota: "/alunos/00000000-0000-0000-0000-000000000722", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "Ações de Judô" }, { clicar: "Trocar Turma", papel: "menuitem" }, { escolher: ["Nova turma principal", "Judô Juvenil"] }], aguardar: "[role=dialog] label:has-text('Confirmo a entrada')" },
  { nome: "aluno-trocar-plano", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "Ações de Jiu-Jitsu" }, { clicar: "Trocar Plano", papel: "menuitem" }] },
  { nome: "aluno-desligar-responsavel", rota: "/alunos/00000000-0000-0000-0000-000000000727", perfil: ana, passos: [{ clicar: "Responsáveis", papel: "tab" }, { clicar: "Desligar" }] },
  { nome: "aluno-corrigir-responsavel", rota: "/alunos/00000000-0000-0000-0000-000000000727", perfil: ana, passos: [{ clicar: "Responsáveis", papel: "tab" }, { clicar: "Corrigir Dados" }] }, // issue 1178
  // Telas do canvas já construídas que o MSW alcança por rota (#435).
  { nome: "inicio-professor", rota: "/", perfil: prof },
  { nome: "matricula-aluno", rota: "/alunos/nova-matricula", perfil: ana },
  { nome: "matricula-modalidades", rota: matriculaRota, perfil: ana, oferta: true, passos: modalidade },
  // Item 659: sem a etapa Vencimento (RN-MAT-22), Continuar em Modalidades leva direto ao Resumo.
  { nome: "matricula-resumo", rota: matriculaRota, perfil: ana, oferta: true, passos: [...modalidade, { clicar: "Continuar" }] },
  { nome: "matricula-concluida", rota: matriculaRota, perfil: ana, oferta: true, passos: [...modalidade, { clicar: "Continuar" }, { clicar: "Concluir matrícula" }] },
  // #1270 (RN-MAT-26): quem já treina não paga nada agora.
  { nome: "matricula-resumo-ja-treina", rota: matriculaRota, perfil: ana, oferta: true, passos: [...modalidade, { clicar: "Continuar" }, { clicar: "Já Treina Aqui", papel: "switch" }, { preencher: ["Próximo Vencimento *", "2026-11-10"] }], aguardar: "text=Vai nascer 1 cobrança" },
  { nome: "matricula-concluida-ja-treina", rota: matriculaRota, perfil: ana, oferta: true, passos: [...modalidade, { clicar: "Continuar" }, { clicar: "Já Treina Aqui", papel: "switch" }, { preencher: ["Próximo Vencimento *", "2026-11-10"] }, { clicar: "Concluir matrícula" }] },
  // #1281: o Heitor (10 anos no relógio do teste) na turma de adultos.
  { nome: "matricula-fora-da-faixa", rota: "/alunos/nova-matricula?aluno=00000000-0000-0000-0000-000000000727", perfil: ana, oferta: true, passos: [{ escolher: ["Modalidade", "Jiu-Jitsu"] }, { escolher: ["Turma principal", "Jiu-Jitsu Adulto"] }, { escolher: ["Plano", "Jiu-Jitsu Livre"] }], aguardar: "label:has-text('Confirmo a entrada')" },
  { nome: "conta-aluno-pagina", rota: "/conta?aba=seguranca", perfil: aluno, informacoesCanvas: true },
  { nome: "conta-aluno-sessoes", rota: "/conta?aba=seguranca", perfil: aluno, informacoesCanvas: true, fullPage: true }, // issue 817: a página inteira, com "Encerrar todas" no fim das sessões a 390 px
  { nome: "portal-editar-contato", rota: "/conta?aba=meus-dados", perfil: aluno, informacoesCanvas: true, passos: [{ clicar: "Editar(?: contato)?$" }] },
  { nome: "portal-familia", rota: "/portal/financeiro", perfil: familia },
  { nome: "portal-reduzido-info", rota: "/conta?aba=meus-dados", perfil: reduzido },
  // Professor (#443): painel da aula e ficha pela aula, com STUDENT_RECORD ligada no MSW. Aula de segunda, 02/11/2026, da turma Jiu-Jitsu Adulto.
  { nome: "agenda-painel-professor", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000601-2026-11-09-19:00", perfil: prof, matricula: true },
  { nome: "ficha-professor", rota: "/agenda/aulas/00000000-0000-0000-0000-000000000601-2026-11-02-19:00/alunos/00000000-0000-0000-0000-000000000701", perfil: prof, matricula: true },
  // Issue 789: Avisos do Professor, na moldura do portal (a tela de envio saiu na issue 904). Sem canvas (a tela nasceu da decisão do dono); segue a vitrine.
  { nome: "professor-avisos", rota: "/avisos", perfil: prof },
  { nome: "professor-aviso-aberto", rota: "/avisos", perfil: prof, passos: [{ clicar: ".*Aula de sexta cancelada" }] }, // issue 1188: o texto do comunicado, na própria linha
  // Ficha do aluno e Editar dados pessoais (#466), como telas desde a RNF-59 (issue 788). GMFicha e GMAlunoEditar têm 360 px: a comparação a 390 px é pelas capturas (D5 da #435).
  { nome: "ficha-aluno", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana },
  // Issue 893: o "⋯" aberto (Nova cobrança avulsa, Adicionar modalidade) e o menor, com a aba e o cartão Responsáveis (o adulto, acima, não os tem).
  { nome: "ficha-aluno-acoes", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Ações de" }] },
  { nome: "ficha-aluno-menor", rota: "/alunos/00000000-0000-0000-0000-000000000727", perfil: ana },
  { nome: "aluno-editar", rota: "/alunos/00000000-0000-0000-0000-000000000721/editar", perfil: ana },
  // Abas da ficha do aluno (#467): AlunoMatricula, AlunoFinanceiro, AlunoGraduacoes, AlunoHistorico e AlunoResponsaveis. GMFicha* têm 360 px (D5 da #435).
  { nome: "ficha-aluno-matricula", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }] },
  // Issue 110 (RF-INA-02): o cartão Situação do aluno (Diego, bloqueado por atraso) e as três janelas.
  { nome: "ficha-mudar-dia", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "Mudar Dia" }, { preencher: ["Novo Dia *", "20"] }], aguardar: "[role=dialog] :text('Próximo vencimento')" }, // #1269: o que muda, antes de confirmar
  { nome: "ficha-aluno-situacao", rota: "/alunos/00000000-0000-0000-0000-000000000723", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }] },
  { nome: "ficha-aluno-bloquear", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "^Bloquear$" }] },
  { nome: "ficha-aluno-reativar", rota: "/alunos/00000000-0000-0000-0000-000000000723", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "^Reativar$" }] },
  // #1277 (RN-INA-13): pausar na ficha e a ficha do pausado.
  { nome: "ficha-aluno-pausar", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "Mais ações da situação" }, { clicar: "^Pausar$", papel: "menuitem" }, { preencher: ["Data de Volta *", "2026-11-30"] }], aguardar: "text=/Nenhuma cobrança em aberto|Cobranças que Vencem na Pausa/" },
  { nome: "ficha-aluno-pausada", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, falha: matriculaPausada, passos: [{ clicar: "Matrícula", papel: "tab" }] },
  { nome: "ficha-aluno-reativar-ja-paga", rota: "/alunos/00000000-0000-0000-0000-000000000723", perfil: ana, passos: [{ responder: { method: "get", path: "/students/00000000-0000-0000-0000-000000000723/reactivation", status: 200, body: {"lines": [{"modalityRowId": "m1", "studentName": "Diego Fictício", "modality": "Jiu-Jitsu", "outcome": "COVERED", "fullMonth": false, "days": 0, "until": "2026-11-05", "amountCents": 0, "dueOn": null, "nextDueOn": "2026-11-05"}], "totalCents": 0} } }, { clicar: "Matrícula", papel: "tab" }, { clicar: "^Reativar$" }] }, // issue 1276: já cobrada, nada a cobrar
  { nome: "ficha-aluno-cancelar-acumuladas", rota: "/alunos/00000000-0000-0000-0000-000000000723", perfil: ana, passos: [{ clicar: "Matrícula", papel: "tab" }, { clicar: "Mais ações da situação" }, { clicar: "Cancelar Cobranças Acumuladas", papel: "menuitem" }] },
  { nome: "ficha-aluno-financeiro", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Financeiro", papel: "tab" }] },
  { nome: "ficha-aluno-graduacoes", rota: "/alunos/00000000-0000-0000-0000-000000000701", perfil: ana, passos: [{ clicar: "Graduações", papel: "tab" }] },
  { nome: "ficha-aluno-graduacoes-corrigir", rota: "/alunos/00000000-0000-0000-0000-000000000701", perfil: ana, passos: [{ clicar: "Graduações", papel: "tab" }, { clicar: "Corrigir a graduação" }] },
  { nome: "ficha-aluno-responsaveis", rota: "/alunos/00000000-0000-0000-0000-000000000727", perfil: ana, passos: [{ clicar: "Responsáveis", papel: "tab" }] },
  // Issue 120 (RF-LGP-04): a janela Anonimizar aluno com a palavra digitada e a ficha depois de anonimizada (selo, sem Editar nem ⋯).
  { nome: "ficha-aluno-anonimizar", rota: "/alunos/00000000-0000-0000-0000-000000000724", perfil: ana, passos: [{ clicar: "Ações de" }, { clicar: "Anonimizar Aluno", papel: "menuitem" }, { preencher: ["Digite ANONIMIZAR para Confirmar", "ANONIMIZAR"] }] },
  { nome: "ficha-aluno-anonimizado", rota: "/alunos/00000000-0000-0000-0000-000000000724", perfil: ana, passos: [{ clicar: "Ações de" }, { clicar: "Anonimizar Aluno", papel: "menuitem" }, { preencher: ["Digite ANONIMIZAR para Confirmar", "ANONIMIZAR"] }, { clicar: "Anonimizar aluno" }, { preencher: ["Senha", "segredo123"] }, { clicar: "Confirmar" }], aguardar: "h1:has-text('Aluno anonimizado')" },
  { nome: "ficha-aluno-envios", rota: "/alunos/00000000-0000-0000-0000-000000000721?aba=envios", perfil: ana }, // issue 925: aba Envios só com os endereços do aluno
  { nome: "ficha-aluno-historico", rota: "/alunos/00000000-0000-0000-0000-000000000721", perfil: ana, passos: [{ clicar: "Histórico", papel: "tab" }] },
  // Item 168: site pré-renderizado (sem MSW nem app), servido em /site/<página> só no desenvolvimento.
  { nome: "site-inicio", rota: "/site/inicio", fullPage: true },
  { nome: "site-funcionalidades", rota: "/site/funcionalidades", fullPage: true },
  { nome: "site-precos", rota: "/site/precos", fullPage: true, precoDoSite: "vigente", aguardar: "[data-estado='pronto']" },
  { nome: "site-precos-falha", rota: "/site/precos", fullPage: true, precoDoSite: "falha", aguardar: "#precos-falha" },
  { nome: "site-contato", rota: "/site/contato", fullPage: true },
  { nome: "site-termos", rota: "/site/termos", fullPage: true },
  { nome: "site-privacidade", rota: "/site/privacidade", fullPage: true },
  { nome: "site-recibo", rota: "/site/recibo", fullPage: true },
];

export const larguras = [
  { nome: "1440", width: 1440, height: 1000 },
  { nome: "390", width: 390, height: 844 },
] as const;
export const temas = [
  { nome: "claro", colorScheme: "light" },
  { nome: "escuro", colorScheme: "dark" },
] as const;
