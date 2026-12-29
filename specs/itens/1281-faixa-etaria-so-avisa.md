# 1281 — Faixa etária da turma só avisa

Origem: issue #1281. Branch: `item/1281-faixa-etaria-so-avisa`, em cima da #1282.
Tempos: especificar 0 (plano aprovado antes da construção) · construir 50 · verificar 0 (testes no CI do PR) · entregar 0

**Este item depende de dois PRs**: #1302 (#1282, base da branch) e #1262 (texto da RN-MAT-23 e da RF-MAT-02, commit fa27561a). Os dois entram na `dev` antes. `docs/especificacao/` não foi editado aqui.

## 1. Objetivo

Turma fora da faixa etária deixa de ser recusada: a tela avisa, a gestão confirma, o servidor aceita só o pedido confirmado e a auditoria guarda a confirmação. No portal nada muda: o aluno continua sem poder pedir turma fora da faixa.

Fora do escopo: importação (#153), matrícula com data passada, faixa do plano e da graduação, reativação, especificação.

## 2. Requisitos

- R1 (RN-MAT-23): matrícula (aluno novo e existente), adição de modalidade, troca de turma, outros horários, transferência, troca em lote, cadastro rápido e aprovação de pedido pedem a confirmação quando a turma está fora da faixa.
- R2: sem a confirmação, `409 AGE_RANGE_NOT_CONFIRMED` com todos os campos pendentes, e nada é gravado.
- R3: a confirmação diz o que foi visto (turma, idade, mínima e máxima) e só vale se o servidor calcular os mesmos valores.
- R4: a auditoria guarda a confirmação, com o autor de quem confirmou.
- R5: as prévias da matrícula respondem 200 com `ageWarnings`.
- R6: na troca de turma, só a turma em que o aluno ainda não treina pede confirmação.
- R7: 404 e 403 vêm antes do 409; turma de outra organização nunca revela a faixa.

## 3. Critérios de aceite

- CA1 (R1, R2): conclusão, adição, troca e transferência sem confirmação dão 409 sem gravar; com ela, gravam.
- CA2 (R3): confirmação de outra turma, de outra idade ou de faixa editada depois do aviso dá 409.
- CA3 (R4): `ageRangeConfirmed` e o autor aparecem em `student.modality_added`, `student.class_changed` e `student.modality_transferred`; ausente quando a turma está na faixa.
- CA4 (R2): lote aponta todos os pendentes numa resposta; cadastro rápido não grava linha nenhuma, e o aviso não esconde os outros erros da linha; o pedido aprovado sem confirmação segue Aberto.
- CA5 (R7): turma de outra organização com confirmação dá 404; Professor e unidade fora do alcance, 403.
- CA6 (R6): a turma em que o aluno já treina não pede confirmação de novo.
- CA7: as telas avisam e travam a ação até a marca; mudar turma, idade ou faixa desmarca; a 360 px e no axe nos dois temas.
- CA8: o portal continua recusando o pedido fora da faixa.

## 4. Plano técnico

- Servidor: `AgeConfirmation` (novo), `Enrollments` (a recusa por idade vira aviso e um 409 só, depois de validar tudo), `EnrollmentConclusion`, `StudentQuickRegistration`, `ErrorCode`, `messages.properties`. `PortalRequests` e `ManualDeactivation` não mudam.
- Front: `ageRange.ts`, `AgeRangeConfirm.tsx` e `useClassAge.tsx` (novos); Nova Matrícula (Modalidades, Resumo, rascunho), Trocar Turma, Transferir, troca em lote, cadastro rápido, mock e textos.
- Contrato: `docs/openapi.yaml`. **Sem migração, sem seed, sem rota nova.**

## 5. Tarefas

- [x] Etapa 1: servidor e contrato — CA1 a CA6, CA8
- [x] Etapa 2: mock e Nova Matrícula — CA7
- [x] Etapa 3: janelas, lote, cadastro rápido e aprovação — CA4, CA7
- [x] Etapa 4: e2e, visual e registro — CA7

## 6. Decisões

Aprovadas no plano, todas na opção recomendada:

- D1: a confirmação é o que foi visto (turma, idade e faixa).
- D2: código próprio, `409 AGE_RANGE_NOT_CONFIRMED`, no lugar do 422 genérico.
- D3: a prévia da matrícula responde 200 com `ageWarnings`.
- D4: só turma nova pede confirmação na troca.
- D5: auditoria nas ações que já existem, sem ação nova.
- D6: rascunho retomado pede a confirmação de novo.
- D7: marca junto do campo, sem janela extra.
- D8: no lote, uma marca para todos, com nomes e idades à vista.

Na construção:

- D9: a lista de alunos não traz os outros horários. Por isso o lote também lista, para confirmar, o aluno fora da faixa que já treina na turma como outro horário; o servidor o pula e ignora a confirmação que sobra.
- D10: textos além dos do plano no lote: "Fora da faixa etária da turma, faixa {{range}}:" e o nome da lista, "Alunos fora da faixa etária".
- D11: no Resumo, o aviso marcado continua visível, para a pessoa poder desmarcar.
- D12: no cadastro rápido, a opção da turma deixa de ser desabilitada e não ganha dica; o aviso aparece na célula. Assim a largura da lista e as referências existentes não mudam.
- D13: o teste visual ganhou o passo `rolarAte`, para o caso novo do cadastro rápido mostrar a coluna Turma, que fica fora da vista na grade.
- D14: o axe nos dois temas é um teste e2e próprio, porque o tema é lido só na abertura.

## 7. Telas que este item pode mudar

Nova Matrícula (Modalidades e Resumo), Cadastro Rápido, ficha do aluno (Trocar Turma e Transferir), Alunos (troca em lote), Pedidos (aprovar troca de turma e nova modalidade) e Auditoria (só rótulos).

## 8. Construção

Um commit por etapa. Arquivos contáveis: 50 (mais 16 imagens). Sem Java na máquina: a compilação roda num container JDK 21, pela trava `pesada.sh`. Os testes rodam só no CI do PR.

Segue o padrão de rotas e telas: nenhuma rota nem tela nova; `test:estrutura` **não rodou local; fica para o CI**.

### Prova (só o que rodou local)

- `mvn -q test-compile` (commit 9e5d7e00): compilou. O servidor não mudou depois.
- `npm run lint` e `npm run typecheck`: sem erro.
- `bash infra/scripts/numeracao.sh`: sem repetição.
- `docs/openapi.yaml` lido como YAML sem erro; `pt-BR.json` sem chave repetida.
- Visual: gerados 3 casos novos (`matricula-fora-da-faixa`, `aluno-trocar-turma-fora-da-faixa`, `alunos-cadastro-rapido-fora-da-faixa`) e regerado `pedido-aprovar-turma` (o pedido do mock é de um adulto para a turma infantil, e a janela passou a avisar). 16 imagens, abertas e conferidas. Nenhuma outra referência foi regerada.

**Não rodou local; fica para o CI:** testes do back-end (rápidos, IT e contrato), Vitest (inclusive `test:estrutura`), e2e, build, `test:cov` e a conferência visual sem atualizar.

## 9. Pendências e avisos

- #1302 e #1262 precisam entrar na `dev` antes.
- Conflitos esperados: #1300 (cadastro rápido: comentário, `request.ts`, tipos, mock, contrato, textos, `matricula.spec.ts` e testes) e #1303 (`ErrorCode`, `messages.properties`, lista de códigos do contrato, textos e `casos.ts`).
- Tela antiga aberta na hora da publicação recebe o 409 com a mensagem do campo e não grava; recarregar resolve.
- No dia do aniversário, com unidades em fusos diferentes, o 409 do lote pode se repetir por algumas horas; a troca individual funciona.
