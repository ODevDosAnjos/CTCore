# 1286 — Aluno e responsável: continuar conectado e entrar com código por e-mail

Origem: issue #1286 (decisão do dono de 29/12/2026). Branch: `item/1286-continuar-conectado-codigo-email`, a partir da branch do PR #1309 (#1285).
Tempos: não medidos

## 1. Objetivo

Aluno, responsável e professor continuam conectados por 30 dias, mesmo fechando o navegador. Quem é só aluno ou responsável pode entrar com um código de 6 números recebido por e-mail, sem senha.

## 2. Requisitos

- RN-ACE-19: sem uso, a sessão vence em 30 dias para quem só tem vínculos de Aluno, Responsável ou Professor, e em 12 horas para Coordenador, Administrador e plataforma. A de 30 dias vale depois de fechar o navegador; a de 12 horas termina ao fechá-lo.
- RN-ACE-23: uma sessão de gestão por conta; a área do Professor não é gestão.
- RN-ACE-30: código de 6 números, 10 minutos, uso único, cancelado por outro pedido e por 5 erros (que contam na trava); mesma resposta para qualquer e-mail; conta com gestão, Professor ou plataforma recebe "entre com a senha"; com as duas etapas, o autenticador continua pedido; só o hash é guardado.
- RN-ACE-10, RN-ACE-11, RN-ACE-17, RN-ACE-20 e RN-ACE-25 aplicam-se às rotas novas.

O texto das regras é o do PR #1262; este item não edita `docs/especificacao`. A RN-ACE-25 ainda precisa ganhar o resultado "Código do E-mail Errado".

## 3. Critérios de aceite

- CA1: o cookie de aluno, responsável e professor dura 30 dias e é renovado com o uso; o de gestão, plataforma e conta sem vínculo some ao fechar o navegador.
- CA2: conta promovida à gestão não fica com 30 dias, por nenhum caminho: o servidor confere as 12 horas com os vínculos do momento.
- CA3: o pedido do código responde sem consultar a conta (mesmo corpo e mesmo tempo); o resto roda em segundo plano.
- CA4: o código não aparece em tabela, auditoria, log, assunto de e-mail nem mensagem de erro, também quando o envio falha.
- CA5: a tentativa é reservada numa instrução só; o código é consumido na mesma transação da sessão ou do bilhete, com a conta travada e conferida de novo.
- CA6: com as duas etapas, o autenticador é sempre pedido, também em computador confiável.
- CA7: trocar o e-mail ou a senha, encerrar sessões, desativar a conta e mudar as duas etapas derrubam o código aberto.
- CA8: quem tem vínculo de gestão ou de professor não recebe código.
- CA9: rotas no OpenAPI e no MSW; o código de uma conta não abre outra e a RLS esconde a linha.
- CA10: telas a partir de 360 px, nos dois temas, com carregando e erro. As rotas são públicas: não há estado vazio nem sem permissão.

## 4. Plano

- Migração `V158__login_code.sql` (a V157 é da #1287): tabela `account_login_code` com RLS forçada por conta, limpeza diária, `account_session.cookie_until`, resultados `CODE_REQUEST` e `WRONG_EMAIL_CODE`, modelos de e-mail e a troca de área das sessões de Professor, com a RLS de `account_link` suspensa e religada.
- `Role.singleSession()` (Coordenador e Administrador), usado só por `SessionService`; `Role.management()` não muda.
- Cookie persistente e renovação só em `GET /auth/session`, com o mesmo token.
- `LoginCodes`, `LoginCodeQueue` (2 threads, fila de 100), `LoginCodeCleanupJob` e `EmailService.sendUnstored`, que envia da memória e grava a linha sem corpo.
- Rotas `POST /auth/login/code/request` e `POST /auth/login/code`.
- Telas: `/entrar/codigo` e os mesmos passos no login por cima da tela.

## 5. Tarefas

- [x] Etapa 1: sessão (`singleSession`, 30 dias, sessão única, D5, conferência das 12 horas).
- [x] Etapa 2: cookie persistente e renovação.
- [x] Etapa 3: código no servidor, e-mail sem corpo, rotas e contrato.
- [x] Etapa 4: derrubada, limpeza, anonimização, atividade e auditoria.
- [x] Etapa 5: telas, textos, MSW, testes, e2e e casos visuais.

## 6. Decisões

D1 a D7 do plano, aprovadas por `itallovidal`. São de produto e levam `decidido pelo agente`.

- D1: "Entrar com um Código" é um link em `/entrar` e um botão no login por cima da tela. Todos veem, porque antes de entrar o sistema não sabe quem é a pessoa.
- D2: 3 pedidos por e-mail em 15 minutos, 10 por e-mail por dia e 20 por IP em 15 minutos.
- D3: conta ativa sem vínculo ativo recebe o e-mail "entre com a senha".
- D4: convite não aceito recebe o convite de novo; conta desativada não recebe nada.
- D5: quem é Administrador e Professor e perde só a administração cai de todas as sessões.
- D6: falha no envio do código não é tentada de novo, para o código nunca ficar escrito no banco.
- D7: a Atividade Recente mostra "Código do E-mail Errado".

Desvios do plano:

- D8: a migração é a V158, e não a V157.
- D9: o teste do tempo da resposta está dentro de `LoginCodeIT` (precisa de banco), sem `LoginCodeTimingTest` à parte.
- D10: os limites de pedido usam trava consultiva por e-mail e por IP, para pedidos simultâneos não passarem do teto.
- D11: etapas 1 e 2 num commit, e 3 e 4 em outro.
- D12: na tela do código travada há "Criar Nova Senha", como no login: o aviso da trava manda criar a senha, que a encerra (R15).
- D13: `/entrar` ganhou o link, então a referência `entrar` também foi gerada de novo.
- D14: a janela das duas etapas passou a dizer "O código das duas etapas não chega por e-mail nem SMS.", e a referência `conta-duas-etapas` mudou. O aviso de etapa vencida virou "Entre de novo.".

Para saber: em aparelho emprestado, o aluno que não toca em "Sair" continua conectado por 30 dias.

## 7. Telas que este item pode mudar

`/entrar` (`entrar`, `login-travado`), `/entrar/codigo` (novos `login-codigo-pedir`, `login-codigo-digitar` e `login-codigo-travado`), o login por cima da tela (`sessao-vencida`), Minha conta › Segurança (rótulo na atividade e texto da janela das duas etapas, `conta-duas-etapas`).

## 8. Prova

- `test-compile` do back-end com os testes (Maven em Docker, pela trava `pesada.sh`), depois da etapa 4: passou. A etapa 5 não mexe no back-end.
- `npm run lint`, `npm run typecheck` e `bash infra/scripts/numeracao.sh`: passaram.
- Referências visuais geradas no container do CI (`test:visual:docker -- --update-snapshots`): 28 casos passaram; 28 imagens mudaram ou nasceram (12 novas, 16 alteradas), cada uma aberta e conferida. `login-codigo-travado` foi gerada de novo depois do botão "Criar Nova Senha" (4 casos, passaram).
- **Não rodou local; fica para o CI:** todos os testes do back-end (`SessionPersistenceIT`, `LoginCodeIT`, `LoginCodeConcurrencyIT`, `LoginCodeMigrationIT`, `TwoFactorDoorIT`, `SingleManagementSessionIT`, contrato e o restante), Vitest (inclusive `LoginCode.test.tsx`, `SessionExpired.test.tsx`, os de MSW e os de estrutura), build, e2e (`login-codigo.spec.ts`) e a conferência visual sem atualizar.

Arquivos contáveis: 58.

Antes do merge: a #1287 (V157) precisa entrar antes desta (V158), senão o Flyway recusa o número menor que chega depois.
