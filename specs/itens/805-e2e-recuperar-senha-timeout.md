# 805 — e2e recuperar-senha estoura 60 s em waitForResponse no CI

Origem: issue #805. Branch: `item/805-e2e-recuperar-senha-timeout`.
Tempos: especificar 6 · construir 8 · verificar 7 (regressão 6) · entregar 2

## 1. Objetivo

Acabar com o estouro de 60 s do e2e `@critical` "Recuperação de senha" no CI, corrigindo a causa no teste.

Fora do escopo: mudar a tela, o login, o MSW ou a configuração do Playwright; outros testes instáveis (#724).

## 2. Requisitos

- R1: o teste só preenche o e-mail depois que a tela "Esqueci Minha Senha" está montada.
- R2: o teste continua provando o mesmo fluxo (RF-ACE-03), sem tempo limite maior, nova tentativa extra ou espera fixa.

## 3. Critérios de aceite

- CA1 (R1): depois do clique no link "Esqueci Minha Senha", o spec espera o título "Esqueci Minha Senha" antes do `fill` do e-mail.
- CA2 (R2): o spec passa em 10 repetições seguidas (`--repeat-each=10`), com as demais asserções inalteradas.
- CA3 (R1): o job `e2e` do PR passa. A falha em si só apareceu no CI (AGENTS.md, "Autonomia" 2).

## 4. Plano técnico

- **Causa (lida no relatório do Playwright do CI, run 49356565198):** no fim dos 60 s a tela é "Esqueci Minha Senha" com o campo E-mail **vazio** e a mensagem "Informe o seu e-mail.". A tela de login também tem um campo "E-mail". A navegação do React Router 7 é aplicada em transição, então logo após o clique o `getByLabel("E-mail")` pode achar e preencher o campo do **login**, ainda montado. A tela nova monta vazia, o clique em "Enviar Link" cai na validação, nenhum POST sai e o `waitForResponse` espera até o fim. Não é lentidão do MSW (hipótese da #683).
- **Mudança:** uma linha em `frontend/e2e/recuperar-senha.spec.ts`, entre o clique no link e o `fill`: `await expect(page.getByRole("heading", { name: "Esqueci Minha Senha" })).toBeVisible();`, com comentário curto dizendo o porquê (escrever "issue 805", sem `#`). O `waitForResponse` fica.
- Dados, API, interface, segurança, textos: não mudam.
- **Telas que este item pode mudar:** nenhuma. Sem referências visuais.
- **Paralelo:** só `módulo: técnica`; o único arquivo de teste é o spec acima, que a #799 (listas) não toca.
- **Risco:** a causa foi conferida em uma ocorrência (as outras não têm relatório lido). Se voltar a estourar, comentar na #805/#724 com o `error-context` do relatório.

## 5. Tarefas

- [x] T1: acrescentar a espera do título no spec — cobre CA1, CA2 — prova: `cd frontend && npm run lint && npm run typecheck && npm run e2e:full -- e2e/recuperar-senha.spec.ts --repeat-each=10`
- [x] T2: comentar na issue a causa encontrada (atende o "Pronto quando") — cobre CA3 — prova: comentário na #805

## 6. Decisões

- D1: corrigir só o teste. Uma pessoa não digita no campo do login no intervalo entre o clique e a montagem da tela seguinte; desligar a transição do roteador mudaria o produto inteiro por causa de um teste.
- D2: esperar o título, não a URL: a URL muda antes de a tela nova ser desenhada.

## Construção

- T1: `frontend/e2e/recuperar-senha.spec.ts` (espera do título antes do `fill`, com comentário). `npm run lint` e `npm run typecheck`: ok. `npm run e2e:full -- e2e/recuperar-senha.spec.ts --repeat-each=10`: 10 passed (1,3 min), depois de 40 s na fila.
- T2: comentário com a causa na #805 (issuecomment-8005189279).
- Regressão: não rodada na construção (AGENTS.md, "Quem roda o quê"). Arquivos contáveis: 1.
- CA3 (job `e2e` do PR) se prova no CI.

## Verificação

### Rodada 1 — OK — 5be234f7d0f1ab34deda42afb7d1e77071fd39e1

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | diff: `expect(heading "Esqueci Minha Senha").toBeVisible()` entre o clique no link e o `fill` |
| CA2 | PASSOU | `--repeat-each=10`: 10 passed (50,8 s, 6 workers); o diff só acrescenta a espera e o comentário, sem tempo limite, nova tentativa ou espera fixa |
| CA3 | NÃO CONFERIDO (falha só no CI) | prova é o job `e2e` do PR (AGENTS.md, "Autonomia" 2); não impede o OK |

Comandos (em `frontend/`, base `512749b0`):

- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:estrutura`: saída 0.
- `npx vitest related e2e/recuperar-senha.spec.ts --run`: nenhum teste relacionado, saída 0.
- `npm run e2e:full -- e2e/recuperar-senha.spec.ts --repeat-each=10` (com `FILA_ESPERA_MIN=5`, `FILA_LIMITE_MIN=4`): 10 passed, saída 0.
- Sem mudança de tela: não há casos visuais. Back-end não tocado.

Achados obrigatórios: nenhum. Sugestões: nenhuma.

Resultado: OK.

## Entrega

- **O que muda:** o spec `frontend/e2e/recuperar-senha.spec.ts` espera o título "Esqueci Minha Senha" antes de preencher o e-mail. Sem isso o `fill` podia cair no campo "E-mail" do login, ainda montado; nenhum POST saía e o teste estourava os 60 s.
- **Verificação:** rodada 1 OK. `lint`, `typecheck`, `build`, `test:estrutura` e o spec com `--repeat-each=10` (10 de 10). Sem mudança de tela nem de referências visuais.
- **Decisões:** corrigir só o teste, sem mudar o produto (D1); esperar o título, não a URL (D2).
- **Limitações:** a falha só apareceu no CI e foi conferida em uma ocorrência; o job `e2e` do PR é a prova (CA3). Se voltar, anexar o `error-context` do relatório na issue.
