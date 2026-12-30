# 1243 — Técnica: seed.sh --url falha em banco de homologação

Origem: issue #1243 (achado da #1201, épico #1170). Branch: `item/1243-seed-sem-url`.
Tempos: especificar — (plano feito antes desta construção) · construir 2 · verificar 1 (regressão 1) · entregar —

## 1. Objetivo

Tirar o `--url` do `infra/scripts/seed.sh`, que falha em banco de homologação, e deixar a recriação só na API (`CTCORE_SEED`), que já faz o mesmo pelas migrações e não mexe na proteção da auditoria. O `seed.sh` fica só para o banco local.

Fora do escopo: código Java, migrações, `ci.yml`, `docs/desenvolvimento/ci.md`, `suggestion-status.sh` (outra função, com `--url` próprio) e specs antigas.

## 2. Requisitos

- R1: o `seed.sh` aplica o seed só no PostgreSQL do compose local, sem mudança de comportamento nesse caminho.
- R2: quem chamar com `--url` é recusado antes de qualquer chamada a banco, com saída 2, mensagem que aponta `docs/operacao/homologacao.md` e sem repetir a URL.
- R3: a documentação não descreve o comando removido e diz como recriar a homologação quando o seed não mudou.
- R4: o hash do seed de homologação não muda (o staging não é recriado no merge).

## 3. Critérios de aceite

- CA1 (R1): sem argumentos, o script usa o Docker, não usa o `psql` da máquina, aplica todos os arquivos de `infra/seed/`, inclusive os `-local.sql`, sem `truncate`.
- CA2 (R2): `--url X`, `--url` sem valor e `--url=X` saem com 2, sem chamar `psql` nem `docker`, com o caminho certo na mensagem e sem a URL.
- CA3 (R2): o teste reprova se a recusa for desfeita.
- CA4 (R3): fora de `specs/`, `--url` só aparece na recusa, no teste dela e no `suggestion-status*`; os links relativos dos documentos alterados abrem.
- CA5 (R4): o hash na branch é igual ao de `origin/dev`.

## 4. Plano técnico

- `infra/scripts/seed.sh`: sai o ramo remoto (trava de produção, declaração, recriação e o `PGCLIENTENCODING`, que só servia ao `psql` da máquina); entra a recusa.
- `infra/scripts/seed.test.sh`: reescrito para CA1 e CA2. A regra de declaração segue provada no `HomologationSeedIT`.
- `docs/operacao/homologacao.md`: sai o "Caminho manual", entra "Recriar sem mudar o seed"; a comparação do hash é antes de migrar, como no código; a frase das contas de teste fica.
- `AGENTS.md` (Comandos), `infra/README.md`, `infra/scripts/declarar-homologacao.sql` (comentário) e `infra/seed/25-duas-etapas-local.sql` (linha 1, comentário; fora do hash).
- Riscos: editar outro arquivo de `infra/seed/` apagaria o staging no merge (CA5); rodar o `update` por engano apaga o que foi feito à mão no staging (aviso no documento).
- Telas que este item pode mudar: nenhuma.

## 5. Tarefas

- [x] T1: tirar o `--url` do `seed.sh` e pôr a recusa — CA1, CA2
- [x] T2: reescrever o `seed.test.sh` — CA1, CA2, CA3
- [x] T3: documentação e os dois comentários de SQL — CA4, CA5

## 6. Decisões

Aprovadas pelo dono com o plano.

- D1: remover o `--url` em vez de consertar. Consertar exigiria desligar o gatilho que protege a auditoria e repetir em bash o `clean` + `migrate` da API.
- D2: `--url` tem recusa própria, com saída 2; um erro genérico não diria para onde ir.
- D3: recriação à mão documentada como `update ctcore_seed_state set hash = 'recriar'` e reinício da API, sem código novo.
- D4: comentários dos dois SQL corrigidos no mesmo PR; não entram no hash.
- D5: `ci.yml` e `ci.md` ficam como estão; o texto "trava do seed" ainda serve.
- Ajustes na construção, no teste: a contagem de arquivos usa `grep -c .` em vez de `wc -l` (no macOS o `wc` põe espaços e a comparação de texto falharia), e o caso de argumento inválido confere que nenhum banco foi chamado.
- A issue é anterior à aprovação da #151 e da #817: o dono autorizou começar sem esperar.

## Prova

- `bash infra/scripts/seed.test.sh` antes da mudança: saída 0 (17 casos, script antigo).
- `bash -n infra/scripts/seed.sh && bash infra/scripts/seed.test.sh` depois: saída 0, 6 casos; o local aplica 47 arquivos.
- CA3, em cópia fora da árvore do repositório, com o teste novo:
  - sem a linha de recusa: `FALHOU --url: sem o caminho certo`, saída 1;
  - com o `--url` ignorado (aplicaria no local): `FALHOU --url: código 0, esperado 2`, saída 1;
  - com o `seed.sh` de `origin/dev`: `FALHOU --url: código 1, esperado 2`, saída 1.
- `bash infra/scripts/suggestion-status.test.sh`, `numeracao.sh`, `numeracao.test.sh` e `changed-areas.test.sh`: passaram.
- `git grep -n -- '--url' -- . ':!specs'`: só `seed.sh` (recusa), `seed.test.sh` e `suggestion-status*`.
- `git diff --name-only origin/dev -- infra/seed`: só `25-duas-etapas-local.sql`. `git diff --stat origin/dev -- backend`: vazio.
- Hash do seed (nome + bytes dos 46 arquivos sem `-local.sql`): `2c5ce6fd37941d7759adc0e50ffb27f2865569317eb3fab648f00d050cd8d594` na branch e em `origin/dev` (`3b340873`).
- Links relativos de `docs/operacao/homologacao.md` (2, um com âncora) abrem; `infra/README.md` e a seção Comandos do `AGENTS.md` não têm link em formato Markdown alterado.
- `git diff --check`: ok.
- Não rodou: `seed.sh` contra um PostgreSQL de verdade (o ambiente local do projeto não estava de pé); gitleaks (não instalado, fica para o CI); `HomologationSeedIT` e demais testes do back-end e do front (nenhum código deles muda; no CI, `declarar-homologacao.sql` liga o back-end e `infra/seed/` liga o Vitest); a receita do `update` não foi executada em banco nenhum, e vale pela leitura de `HomologationSeed.run` e dos casos `acceptsHistory` e `hashChange` do IT.
