# 1266 — Assinatura de preço único: retirar a vaga paga de Auxiliar

Origem: issue #1266 (épico #1296). Branch: `item/1266-assinatura-preco-unico`, a partir da `dev`. Regras: RN-ASS-20, 24 e 25, RN-ACE-27, RF-ACE-06, RF-ASS-01, RF-PNL-02 e 06, RN-PNL-05 e 06, na versão do PR #1262.
Tempos: especificar 0 (plano já pronto) · construir 21 (com a geração das referências) · verificar e entregar: pendentes

## 1. Objetivo

A assinatura é um valor só por mês por organização. O número de Administradores deixa de mudar a fatura, e nenhuma tela fala em vaga, pico ou no custo por Administrador.

## 2. Critérios de aceite

- CA1: convidar, ligar a gestão do professor, trocar unidades, transferir a coordenação ou desativar um Administrador não muda a próxima fatura (`SubscriptionBillingIT`).
- CA2: nenhum texto do app ou do site fala em vaga paga, pico ou R$ 50 (`src/i18n/precoUnico.test.ts`, com lista fechada de exceções de outro assunto).
- CA3: fatura já emitida não muda e aparece como um valor só, mais desconto e total.
- CA4: o painel mostra um preço único e a quantidade de Administradores (pessoas ativas, sem o Coordenador), com isolamento entre organizações.
- CA5: rotas alteradas no OpenAPI e no MSW; `GET /organization/admin-seat-price` deixa de existir.

## 3. Plano

1. Banco e servidor: `V154`, preço único na fatura, no painel e na auditoria.
2. Contrato e simulado.
3. Telas, textos, site e e2e.
4. Referências visuais e registro.

A `V154` só para de usar a vaga: desliga os três gatilhos, dá valor padrão 0 às colunas, cria `platform_administrator_counts()` e `platform_alerts` sem a troca de vagas e publica a versão 2 dos Termos. Não apaga tabela, coluna nem função de dados. O modo de desfazer está no cabeçalho dela.

## 4. Decisões

Aprovadas pelo usuário antes da construção.

- D1: parar de usar a vaga no banco, sem apagar (apagar não tem volta, a versão antiga ainda lê e o seed insere as colunas).
- D2: o campo continua `baseCents` e passa a ser o valor da assinatura; na fatura é o valor antes do desconto (`total + desconto`).
- D3: fatura antiga com vaga aparece como um valor só, já somado.
- D4: vagas usadas no ciclo aberto não são cobradas.
- D5: preço já programado vale só o valor; a parte da vaga é ignorada.
- D6: o painel conta pessoas com vínculo de Administrador ativo, não pessoa × unidade.
- D7: versão 2 dos Termos de uso pela migração, sem novo aceite. É texto legal: o dono confere no PR.
- D8: os textos do site mudam neste item.
- D9: os rótulos antigos da auditoria (`seatCents`, `seats`) ficam.
- D10: a rota `admin-seat-price` foi removida.

Na construção:

- `Subscriptions.openCycle` deixou de receber a linha da assinatura, que só servia ao pico.
- A janela "Tirar a gestão" ficou sem a caixa de resumo, porque o único item dela era a não devolução.

## 5. Telas que este item pode mudar

`configuracoes-assinatura`, `configuracoes-assinatura-faturas`, `administrador-editar`, `administradores-convidar`, `administradores-desativar`, `professor-painel`, `professor-painel-gestao-ligar`, `professor-inativar`, `professor-inativar-gestao`, `professor-remover-acesso`, `configuracoes-transferir-coordenacao`, `cadastro-aceite`, `cadastro-aceite-boleto`, `plataforma-inicio`, `plataforma-organizacoes`, `plataforma-recuperar-acesso`, `plataforma-organizacao`, `plataforma-organizacao-acoes`, `plataforma-precos`, `plataforma-precos-novo`, `site-inicio`, `site-precos`, `site-termos`.

Sem caso visual, mas mudam: o passo do convite em Nova unidade e o recibo da assinatura.

## 6. Fica para depois

- Apagar `admin_seat`, `admin_seat_log`, `admin_seat_count`, `admin_seat_log_record`, as versões antigas das funções e `subscription_price.seat_cents`. As colunas da fatura ficam, por serem histórico.

## 7. Prova

Na construção:

| Prova | Resultado |
| --- | --- |
| `bash infra/scripts/numeracao.sh` | Numeração sem repetição |
| `test-compile` do back-end (Maven em Docker) | compilou |
| `npm ci` | ok |
| `npm run lint` e `npm run typecheck` | ok (a primeira vez depois das telas reprovou por dois imports sem uso, retirados) |
| `npm run test:visual:docker -- --update-snapshots` nos 23 casos da seção 5 | 92 capturas, 76 imagens mudaram, abertas e conferidas |

As 16 capturas sem mudança: `cadastro-aceite-boleto` e `plataforma-inicio` (todas) e a largura de 390 px de `plataforma-recuperar-acesso`, `professor-painel`, `professor-inativar` e `professor-remover-acesso`.

Não rodou local; fica para o CI: Vitest, testes do Maven (rápidos e de integração), JaCoCo, build, e2e, conferência visual sem atualizar, gitleaks e OSV-Scanner.
