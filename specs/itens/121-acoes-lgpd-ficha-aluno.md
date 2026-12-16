# 121 — RF-ALU-05 · Ações de LGPD na ficha do aluno

Origem: issue #121, `docs/especificacao/08-alunos-e-responsaveis.md` (RF-ALU-05) e `03-auditoria-e-lgpd.md` (RF-LGP-01, RF-LGP-04). Branch: `item/121-acoes-lgpd-ficha-aluno`.
Tempos: especificar 5 · construir 2 · verificar 10 (regressão 9) (1 rodada)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Fechar o RF-ALU-05 ("Baixar dados do aluno" e "Anonimizar aluno" na ficha). As duas ações já existem no menu "⋯" da ficha: "Baixar dados do aluno" veio na #117 e "Anonimizar aluno" na #120, ambas mescladas na `dev`. Este item só prova e registra a cobertura do código RF-ALU-05 (testes, contrato, auditoria, permissão), sem comportamento novo.

Fora do escopo: qualquer mudança de regra, tela, rota ou migração; notas de versão (Novidades é da #175).

## 2. Requisitos

- R1: o menu da ficha traz "Baixar dados do aluno" e "Anonimizar aluno" só para a gestão que alcança o aluno; o Professor não vê nenhuma das duas (RF-ALU-05). (D1)
- R2: cada código desta issue (RF-ALU-05) tem ao menos um teste que o cita. (D1)

## 3. Critérios de aceite

- CA1 (R1): dado a gestão na ficha de um aluno ativo, quando abre o "⋯", então o menu lista "Baixar Dados do Aluno" e "Anonimizar Aluno"; dado o Professor, então não há "⋯" (testes da #893 CA2/CA3, #120 CA1).
- CA2 (R2): dado o conjunto de testes da ficha, quando se busca o código RF-ALU-05, então há ao menos um teste com o código no nome.

## 4. Plano técnico

- Dados: não muda.
- API: não muda (`GET /students/{id}/data-export` da #117 e a anonimização da #120 já estão no OpenAPI e no MSW).
- Interface: não muda; `StudentRecordPanel.tsx` já monta as duas ações (linhas "RF-LGP-01" e "RF-LGP-04").
- Segurança: não muda; permissão e alcance já conferidos no servidor pelas #117 e #120.
- Arquivos: alterar `frontend/src/features/students/StudentRecordPanel.test.tsx` só para citar "RF-ALU-05" no nome do teste "893 CA2, CA8" (que já confere as duas ações no menu) e do "893 CA3" (Professor sem ação).
- Reuso: tudo o que as #117 e #120 entregaram.
- Riscos: nenhum; só nome de teste.

## 5. Tarefas

- [x] T1: citar RF-ALU-05 nos nomes dos testes "893 CA2, CA8" e "893 CA3" de `StudentRecordPanel.test.tsx` — cobre CA1, CA2 — prova: `cd frontend && npx vitest run src/features/students/StudentRecordPanel.test.tsx`

## 6. Decisões

- D1: o RF-ALU-05 só reúne duas ações cujas entregas foram as #117 e #120; não há trabalho de produto restante, então o item vira conferência de rastreabilidade. Alternativa descartada: reimplementar ou mexer nas ações (duplicaria o já entregue).
- Suposição: o "Pronto quando" de rota nova, auditoria, MSW e telas com quatro estados foi coberto pelas #117 e #120; se a verificação achar lacuna, volta como ajuste.

## Construção

- T1 — arquivos: `frontend/src/features/students/StudentRecordPanel.test.tsx` (nomes "893 CA2, CA8 · RF-ALU-05" e "893 CA3 · RF-ALU-05") — prova: `cd frontend && npx vitest run src/features/students/StudentRecordPanel.test.tsx` → 43 passaram; `npx eslint` do arquivo sem erros
Testes do item: mesmo comando → 43/43 passaram
Desvios: nenhum

## Verificação

### Rodada 1 — OK — 2026-12-16, estado 4a91fb1c90563b8aa51f5ed02a2f3dba63aed00b

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | teste "893 CA2, CA8 · RF-ALU-05" confere o menu com Baixar Dados do Aluno e Anonimizar Aluno; "893 CA3 · RF-ALU-05" confere Professor sem ⋯ (43/43 no arquivo) |
| CA2 | PASSOU | `grep RF-ALU-05` acha o código nos nomes dos testes das linhas 263 e 351 |

Comandos: `npx vitest run StudentRecordPanel.test.tsx` 43/43; `npm run lint` sem erros; `npm run typecheck` ok; `npm run build` ok; `npm test` 4060/4060. Sem tela alterada: e2e e visual não se aplicam (só nome de teste).
Instáveis: nenhum
Achados: nenhum

## Entrega

- O que muda: nada no produto. Só dois nomes de teste em `frontend/src/features/students/StudentRecordPanel.test.tsx` passam a citar RF-ALU-05 ("893 CA2, CA8 · RF-ALU-05" e "893 CA3 · RF-ALU-05"). As ações "Baixar dados do aluno" (#117) e "Anonimizar aluno" (#120) já estão na `dev`.
- Verificação: rodada 1 `OK` (estado `4a91fb1c90563b8aa51f5ed02a2f3dba63aed00b`), 43/43 no arquivo do teste, lint, typecheck, build e `npm test` (4060/4060).
- Decisão: o item vira conferência de rastreabilidade (D1 da especificação). Sem tela, rota, migração ou contrato alterados; e2e e visual não se aplicam.
- Backlog: o repositório não tem `specs/backlog.md` (a fila são as issues do GitHub), então não há linha a marcar como `feito`.
- Regressão local: não rodada aqui; a base não avançou desde a verificação e o CI do PR roda sobre a mesma árvore.
- Limitações: nenhuma.
