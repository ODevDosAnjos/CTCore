# 1290 — Pagar a mensalidade pelo link do e-mail, sem login

Origem: issue #1290 (RN-COB-21, decisão do dono de 29/12/2026). Branch: `item/1290-pagar-pelo-link-sem-login`.
Tempos: construir 22

## 1. Objetivo

O botão "Pagar agora" dos e-mails de cobrança abre aquela cobrança sem pedir login: nome da academia, primeiro nome do aluno, referência, vencimento, valor e Pagar. Cobrança paga mostra "Pagamento confirmado" e o recibo.

Fora do escopo: comprovante de Pix sem login; outras cobranças, histórico ou dados da conta; mudança no recibo público; links antigos (`/portal/financeiro?cobranca=`, que seguem pedindo login); mudança em `docs/especificacao` e em `infra/seed`.

## 2. Requisitos

- R1: os modelos de e-mail de cobrança (cobrança criada, diferença de reajuste, lembretes, aviso de bloqueio e recusa de pagamento sem conta) levam `/pagar/{código}`, o mesmo em todos os envios da cobrança.
- R2: o banco guarda só o SHA-256 do código; o código não vai a log, auditoria nem mensagem de erro, e o texto do e-mail é apagado ao enviar e na falha final.
- R3: a página e a API devolvem só o mínimo; código malformado, inexistente e de quem já não paga a cobrança dão o mesmo 404.
- R4: o pagamento usa a mesma tentativa, as mesmas travas e o mesmo tratamento de duplicidade do portal; o id é gerado no servidor e nada do corpo é aceito.
- R5: limite por IP de 30 códigos errados e 20 pagamentos iniciados por hora.
- R6: o segredo `PAYMENT_LINK_KEY` é obrigatório fora do local ([Ambientes](../../docs/operacao/ambientes.md#link-de-pagamento-sem-login-payment_link_key)).
- R7: a página não aparece em buscadores nem passa o endereço como referência a outro site.

## 3. Critérios de aceite

- CA1 (R3): em aberto, a resposta tem exatamente as chaves do contrato, sem CPF, contato, sobrenome, id interno nem outras cobranças.
- CA2 (R3): código inventado, malformado ou de pagador trocado dá 404 igual; cancelada, renegociada e estornada mostram só "Este link não vale mais".
- CA3 (R4): pagar pelo link e pelo portal ao mesmo tempo gera uma tentativa, um pagamento e um recibo; dois pagamentos aprovados viram uma baixa e uma duplicidade.
- CA4 (R4): a auditoria grava o ator `SITE` com o IP, sem o código.
- CA5 (R3, isolamento): sem sessão, com cada perfil e com sessão de outra academia, a resposta é a mesma; a RLS esconde a linha de outra academia.
- CA6 (R2, R5): o banco não tem o código; o 31º erro e o 21º início dão 429; outro IP não é afetado.
- CA7: academia suspensa não mostra dado nem paga; em somente leitura, paga; sem pagamento online, mostra os dados sem Pagar.
- CA8: anonimizar o aluno faz os links dele darem 404.
- CA9: a tela tem carregando, erro com nova tentativa, não encontrado, muitas tentativas e as situações da cobrança, a partir de 360 px e sem violações no axe nos dois temas. "Sem permissão" não existe em página pública: o equivalente é o link que não vale mais.

## 4. Plano técnico

- Dados: V153 cria `charge_pay_link` (RLS forçada) e a função `public_charge_link`, que devolve só organização e cobrança; dois tipos novos em `signup_attempt`.
- Back-end: `billing/PayLinks` (código HMAC-SHA256 da cobrança e de quem paga); `payment/PublicChargeController` e `PublicCharges` (`GET /api/v1/public/charges/{code}` e `POST .../payments`, com CSRF); máscara do código nos logs; `EnvironmentGuard`; revogação na anonimização; volta do simulador.
- Front-end: `features/payments/PayByLinkPage` em `/pagar/:codigo`, fora da moldura; MSW em `mocks/payByLink.ts`; redirect no site e `Referrer-Policy: no-referrer` no aplicativo.

## Telas que este item pode mudar

Só a nova `/pagar/:codigo`. Nenhuma referência visual existente muda. Fora de tela, o texto do e-mail de recusa perde "pelo portal".

## 5. Tarefas

- [x] T1 Segredo, V153, `PayLinks`, conferência de ambiente e documentação da hospedagem.
- [x] T2 Rotas públicas, limite por IP, máscara nos logs, volta do simulador e OpenAPI.
- [x] T3 Link nos e-mails, recusa e anonimização.
- [x] T4 Página, rota, textos, MSW, publicação, e2e e casos visuais.

## 6. Decisões

Decisões do plano, aprovadas pelas recomendações:

- D1: o código é um HMAC com segredo do servidor; sorteio por envio contrariaria "um por cobrança".
- D2: sem o segredo, a produção não sobe e o staging segue com o link do portal.
- D3: trocado quem paga, o link antigo para de abrir; o próximo e-mail leva outro.
- D4: cancelada não mostra nem o nome da academia.
- D5: estornada é tratada como cancelada.
- D6: o recibo é o PDF público de hoje, que traz os nomes do aluno e do pagador, com o CPF mascarado.
- D7: 30 erros e 20 inícios por hora por IP, ajustáveis por configuração.
- D8: a recusa de tentativa sem conta leva o link sem login.
- D9: se o link reaproveitar uma tentativa criada no portal, a volta do provedor cai no portal.

Decisões tomadas na construção:

- A chave estrangeira de `charge_pay_link` apaga junto com a cobrança, porque desfazer uma importação apaga cobranças.
- Para desligar todos os links, a documentação manda `truncate`, não `delete`: com RLS forçada, o dono do banco sem `BYPASSRLS` não apagaria linha nenhuma.
- A conferência de ambiente também recusa o segredo fora do formato. Fora do formato, a aplicação não sobe em ambiente nenhum.
- Conta desativada por trás da tentativa recusada conta como sem conta.
- A leitura pública da cobrança entra nas consultas por relógio (RN-ACE-19): quem está logado e deixa a página confirmando não renova a sessão.
- A página busca por conta própria, sem `useApiQuery`, porque precisa do código 429 e da consulta a cada 5 segundos.
- O HMAC fica em `identity/Codes.derived`.

## Construção

Rodado no local:

- `bash infra/scripts/numeracao.sh`: sem repetição.
- `test-compile` do back-end (JDK 21 em container): sem erro.
- `npm run lint`, `npm run typecheck` e `npm run build`: sem erro.
- Referências visuais novas geradas no container (24 imagens) e abertas uma a uma: `pagar-link-aberto`, `pagar-link-pago`, `pagar-link-antigo`, `pagar-link-indisponivel`, `pagar-link-nao-encontrado` e `pagar-link-confirmando`. Nenhuma referência existente mudou.
- A primeira geração reprovou os três casos sem cobrança, que não tinham título `h1`; a página ganhou um, só para leitor de tela.

Não rodou local; fica para o CI: testes do back-end (unitários e `*IT`), Vitest, e2e, fumaça e conferência visual sem `--update-snapshots`.
