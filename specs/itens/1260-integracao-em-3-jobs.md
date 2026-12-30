# 1260 — Dividir os testes de integração do back-end em 3 jobs no CI

Origem: issue #1260. Branch: `item/1260-integracao-em-3-jobs`, a partir da `origin/dev`. Só CI e testes: sem código de produção, migração ou tela.
Tempos: não medidos

## 1. Objetivo

O `verify` inteiro passou de 35 min e foi cortado sem teste vermelho. Dividir os `*IT` em 3 jobs, sem deixar de rodar nenhum.

## 2. Critérios de aceite

- CA1: as 3 partes somam a lista inteira de `*IT`, sem repetição (`infra/scripts/partes-it.test.sh`).
- CA2: classe `*IT` que não rodou reprova o job da parte (`partes-it.sh conferir`).
- CA3: a cobertura das 3 partes somadas cumpre as mesmas exigências de antes (job `backend-coverage`).
- CA4: `ci-gate` depende de `backend` e de `backend-coverage`.

## 3. Decisões

- D1: divisão alternada em ordem alfabética, sem lista manual. Com os tempos da execução 52595948747, dá 726, 596 e 710 s.
- D2: os `*Test` rodam só na parte 1, porque somam menos de 10% do tempo.
- D3: a cobertura é exigida num job à parte; sem os dados das 3 partes ele reprova, porque o JaCoCo pularia a exigência em silêncio.
- D4: limite de 25 min no passo e 30 no job, por parte.
- D5: o monitor usa `{{.Name}}` e registra também a CPU; `{{.Image}}` não existe em `docker stats`.
- D6: quando o repositório voltar a ser privado, a estratégia do CI será reavaliada (decisão de `itallovidal`, 29/12/2026).
- D7: o teste visual tira o mouse da tela em todo caso, não só nos que têm passos. No CI deste PR, `sessao-vencida-390-escuro` falhou porque o clique do login deixou o mouse sobre o "Entrar" da tela seguinte (causa: teste instável). Entrou aqui por pedido de `itallovidal`. As duas exceções por nome de caso ficaram desnecessárias e saíram.

## 4. Prova

- `partes-it.test.sh`, `changed-areas.test.sh`, `numeracao.sh` e `actionlint`: passaram no local.
- CI do PR (execução 52607907608): as 3 partes passaram em 14m42s, 6m30s e 7m44s, com 379 classes e nenhuma repetida; `backend-coverage` passou em 34 s. Antes, o `backend` inteiro levou 34 min no PR #1258.
- D7 se prova no job `visual` do CI, com a suíte inteira. Na execução 52612284774, 6 das 1.280 imagens divergiram porque a referência tinha sido gravada com o mouse sobre um botão: `inicio`, `inicio-administrador` e `turma-painel-sem-professor`, a 390 px, claro e escuro. Trocadas pelas geradas nesse CI, com a diferença conferida (só a cor do botão); 20 de 20 no visual local dessas telas.
