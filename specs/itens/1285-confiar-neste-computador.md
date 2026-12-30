# 1285 — Login: confiar neste computador por 7 dias e texto certo do código

Origem: issue #1285 (decisão do dono de 29/12/2026). Branch: `item/1285-confiar-neste-computador`, a partir da `origin/dev`.
Tempos: não medidos

## 1. Objetivo

Quem marca "Confiar neste Computador por 7 Dias" e acerta o código entra, nos 7 dias seguintes, só com e-mail e senha naquele navegador. A tela do código deixa de dizer que o código vale 5 minutos.

## 2. Requisitos

- RN-ACE-31: caixa desmarcada; 7 dias; a senha é sempre pedida; a equipe da plataforma não tem a opção; a confiança acaba ao trocar a senha, trocar ou desligar as duas etapas, encerrar as sessões ou "Deixar de Confiar"; o navegador guarda um código aleatório e o servidor só o hash; ligar e usar vão para a auditoria. Texto da regra no PR #1262; este item não edita `docs/especificacao`.
- RN-ACE-17: a única dispensa do segundo passo é a do computador confiável.
- RF-ACE-01: a tela diz que o código está no app, muda a cada 30 segundos, e que há 5 minutos para terminar o login.
- RN-ACE-10, RN-ACE-21 e RN-ACE-23 não mudam.

## 3. Critérios de aceite

- CA1: trocar a senha (em Minha conta ou pelo link), trocar ou desligar as duas etapas, encerrar uma ou as outras sessões, desativar a conta e o suporte desligar as duas etapas acabam com a confiança na hora, também para o bilhete de login já aberto.
- CA2: na sessão aberta pela confiança, as ações críticas continuam pedindo o código.
- CA3: a equipe da plataforma não vê a caixa, não cria confiança e não é dispensada.
- CA4: rotas novas e alteradas com isolamento entre contas e perfis, no OpenAPI e no MSW.
- CA5: ligar, usar e deixar de confiar gravam na auditoria, sem código, hash ou cookie.
- CA6: caixa e cartão a partir de 360 px, nos dois temas, com carregando, vazio e erro; 401 cai no login por cima da tela.

## 4. Plano

- Migração `V155__trusted_computer.sql`: tabela `account_trusted_computer`, com RLS forçada por conta, e a função de limpeza diária.
- `TrustedComputers`, `TrustedComputerCookie` e `TrustedComputerCleanupJob`. A sessão pela confiança nasce em `SessionService.createAfterCode`, que agora recebe a prova e trava sempre a conta. Criar, usar e encerrar a confiança acontecem com a conta travada, como primeira trava.
- Contrato: `trustComputer` e `canTrustComputer`; `GET /auth/trusted-computers` e `DELETE /auth/trusted-computers/{id}`; `access.trustedComputers` em "Baixar meus dados".
- Tela: caixa acima do campo do código; cartão "Computadores Confiáveis" em Minha conta › Segurança.

## 5. Tarefas

- [x] Etapa 1: tabela, `TrustedComputers` e tudo que encerra a confiança.
- [x] Etapa 2: entrada pelo computador confiável, cookie, segundo passo e auditoria.
- [x] Etapa 3: rotas, exportação, limpeza diária e contrato.
- [x] Etapa 4: tela do código, cartão, textos, MSW, e2e e casos visuais.

## 6. Decisões

As do plano, aprovadas por `itallovidal`. D1 a D4 são de produto e levam `decidido pelo agente`.

- D1: encerrar **uma** sessão da lista acaba com todas as confianças da conta. Quem encerra uma sessão estranha quer aquele aparelho fora.
- D2: os 7 dias são fixos, sem renovar no uso.
- D3: convite de conta que já existe, aceito em computador confiável, não pede o código (a senha é conferida ali).
- D4: sair da conta não acaba com a confiança.
- D5: a caixa fica acima do campo, porque o sexto número envia sozinho.
- D6: os bilhetes de login abertos caem junto com a confiança.
- D7: a caixa aparece também com o código de reserva.
- D8: os computadores entram em "Baixar meus dados".
- D9: trocar o e-mail não acaba com a confiança.

Desvios do plano:

- D10: a conta também é travada primeiro na senha nova pelo link, no suporte que desliga as duas etapas e na anonimização, para a ordem das travas ser a mesma.
- D11: os textos das três ações na auditoria levam maiúsculas (regra M1), e não a frase do plano.
- D12: T1 a T4 entraram no commit da etapa 2, porque precisam das rotas de login.
- D13: o caso visual `conta-computadores-confiaveis` usa `fullPage` e responde a lista pelo passo `responder`, abrindo a aba Segurança depois (a 390 px, pela linha "Sessões Ativas" da lista de atalhos).

Sem estado "sem permissão" no cartão: a lista é sempre da própria conta.

## 7. Telas que este item pode mudar

`login-duas-etapas`, `login-codigo-reserva`, `redefinir-senha-duas-etapas`, `convite-duas-etapas`, `conta-seguranca-ligada`, `conta-trocar-aparelho`, `conta-codigos-reserva`, e os novos `login-duas-etapas-confiar` e `conta-computadores-confiaveis`.

## 8. Prova

- `test-compile` do back-end com os testes (Maven em Docker, pela trava `pesada.sh`): passou depois das etapas 2 e 3.
- `npm run lint`, `npm run typecheck` e `bash infra/scripts/numeracao.sh`: passaram.
- Referências visuais geradas no container do CI (`test:visual:docker -- --update-snapshots`): 36 casos passaram; 30 imagens mudaram ou nasceram, cada uma aberta e conferida. As 6 de 390 px de `conta-seguranca-ligada`, `conta-trocar-aparelho` e `conta-codigos-reserva` ficaram como estavam (o cartão fica fora da área fotografada). `conta-computadores-confiaveis` gerada mais 3 vezes, sem mudar. A 390 px ela mostra o ícone de busca na barra do topo e as demais referências de Minha conta não (a diferença é que esta chega à aba pelo toque na lista); causa não apurada, fora do escopo do item.
- **Não rodou local; fica para o CI:** testes do back-end (`TrustedComputerIT`, `SessionDoorTest`, `TwoFactorDoorIT`, `AccountDataExportIT`, `StudentAnonymizationAccessIT`, `DailyCatchUpIT`, contrato e o restante), Vitest (inclusive `TrustedComputersSection.test.tsx`, `TwoFactorLogin.test.tsx`, os de MSW e os de estrutura), build, e2e e a conferência visual sem atualizar.

Arquivos contáveis: 33.

Para a #1286: `AuthService.open` recebe `trustedCode`; a entrada por código de e-mail passa `null` e pede o autenticador. `SessionService.createAfterCode` recebe a prova e a roda na transação da sessão, com a conta travada, e serve para consumir o código de e-mail. O cookie `SESSION` não mudou.
