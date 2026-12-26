# 1138 — Técnica: anonimização não apaga o comprovante da graduação de origem

Origem: issue #1138 (achado da especificação da #335). Branch: `item/1138-anonimizar-comprovante-origem`.
Tempos: especificar 4 · construir 3 · verificar 4 (regressão 2) · entregar 2

## 1. Objetivo

Ao anonimizar um aluno, apagar também o arquivo do comprovante da graduação de origem (`student_graduation.proof_file`), que hoje continua no armazenamento com dado pessoal (RN-LGP-06). Item só de servidor.

Fora do escopo: apagar a graduação (RN-ALU-08); limpar os textos livres da graduação (`note`, motivos de pular e de correção); comprovante de pagamento; alunos já anonimizados (D2); qualquer tela, rota, contrato ou migração.

Telas que este item pode mudar: nenhuma.

## 2. Requisitos

- R1: anonimizar um aluno apaga do armazenamento os arquivos de comprovante referenciados pelas graduações dele, inclusive a registrada por correção.
- R2: as graduações continuam, sem a referência ao arquivo (`proof_file` nulo, `has_proof` falso).
- R3: falha ao apagar o arquivo não desfaz nem falha a anonimização.
- R4: a especificação (RN-LGP-06) cita o comprovante entre o que a anonimização remove.

## 3. Critérios de aceite

- CA1 (R1, R2): dado um ex-aluno com graduação de origem com comprovante e a correção dela apontando para o mesmo arquivo, quando é anonimizado, então a resposta é 200, o arquivo não existe mais no armazenamento, e as duas linhas continuam com `proof_file` nulo e `has_proof` falso.
- CA2 (R1): dado outro aluno com comprovante próprio, quando o primeiro é anonimizado, então a referência e o arquivo do outro continuam.
- CA3 (R3): dado um ex-aluno cuja graduação referencia um arquivo que não está no armazenamento, quando é anonimizado, então a resposta é 200 e a referência fica nula.
- CA4 (R4): a RN-LGP-06 em `docs/especificacao/03-auditoria-e-lgpd.md` cita o comprovante da graduação de origem.

## 4. Plano técnico

- Dados: não muda o esquema. O `check (has_proof = (proof_file is not null))` da V36 obriga a limpar os dois campos juntos; o papel da aplicação já atualiza `student_graduation` (correção de graduação).
- Back-end, `backend/src/main/java/br/com/ctcore/student/StudentAnonymization.java`: em `write`, na mesma transação, ler os `proof_file` distintos do aluno (filtro por `organization_id` e `student_id`) e zerar `proof_file`/`has_proof`; devolver esses nomes junto com a foto; apagar todos depois do commit, no mesmo `try/catch` por arquivo que hoje apaga a foto (o log não leva o nome do arquivo).
- Reutilizado: `FileStorage.delete`; `OriginProofCleanupJob` (RN-LGP-13), que já apaga arquivo `origin-proof-` sem referência com mais de 24 h. Ele cobre de graça a nova tentativa quando a exclusão falha e os envios do aluno que nunca foram usados; o rascunho de matrícula do aluno já é apagado pela anonimização.
- API: não muda. Auditoria: não muda (a linha `student.anonymized` já registra o ato; sem ação nova). Interface: não muda (o histórico passa a mostrar a graduação sem comprovante pelo `hasProof` falso).
- Segurança: rota, permissão e isolamento são os da anonimização, já testados no `StudentAnonymizationIT`.
- Teste: `backend/src/test/java/br/com/ctcore/student/StudentAnonymizationIT.java` (o `OriginProofCleanupJobIT` mostra o `insert` em `student_graduation`).

## 5. Tarefas

- [x] T1 Atualizar a RN-LGP-06 em `docs/especificacao/03-auditoria-e-lgpd.md` para citar o comprovante da graduação de origem. Cobre CA4. Prova: leitura.
- [x] T2 Em `StudentAnonymization`, limpar a referência na transação e apagar os arquivos depois do commit, com os casos no `StudentAnonymizationIT`. Cobre CA1, CA2, CA3. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentAnonymizationIT -Djacoco.skip=true`.

## 6. Decisões

- D1: a graduação fica sem comprovante (`has_proof` falso), em vez de manter a marca "tinha comprovante" apontando para um arquivo apagado. O `check` da V36 exige os dois juntos, e mudá-lo pediria migração sem ganho.
- D2: sem carga retroativa para alunos anonimizados antes deste item. Não há produção nem dado real (só dados fictícios). Se houvesse, bastaria uma migração zerando a referência desses alunos, e a rotina da RN-LGP-13 apagaria os arquivos.
- Suposição: cada arquivo de comprovante é referenciado por um só aluno (o nome leva o aluno ou um UUID novo por envio). Se estiver errada, seria preciso conferir outras referências antes de apagar.

## Construção

- T1: `docs/especificacao/03-auditoria-e-lgpd.md` (RN-LGP-06). Prova: leitura.
- T2: `StudentAnonymization.java` e `StudentAnonymizationIT.java` (caso `originProofs`: CA1, CA2, CA3). Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentAnonymizationIT -Djacoco.skip=true` passou.
- Regressão: só o teste do item (o resto é da verificação e do CI).
- Desvio: arquivo referenciado também por graduação de outro aluno não é apagado (um envio `origin-proof-new-` pode ser citado em duas matrículas novas, o que a suposição da seção 6 não cobre). Custa uma subconsulta.

## Verificação

### Rodada 1 — OK — 3c9ed1e3bce81b54c582716539c53e398f71ff39

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `StudentAnonymizationIT.originProofs`: 200, arquivo ausente do armazenamento, 4 linhas do aluno (com a correção) com `proof_file` nulo e `has_proof` falso |
| CA2 | PASSOU | mesmo caso: as 2 linhas do outro aluno e os arquivos dele (próprio e compartilhado) continuam |
| CA3 | PASSOU | mesmo caso: graduação com arquivo ausente, resposta 200 e referência nula |
| CA4 | PASSOU | leitura da RN-LGP-06 em `docs/especificacao/03-auditoria-e-lgpd.md` |

Comandos:

- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentAnonymizationIT -Djacoco.skip=true`: 7 testes, 0 falhas.
- `./backend/mvnw -f backend/pom.xml test`: 268 testes, 0 falhas.
- Sem front-end no diff: lint, typecheck, e2e e visual não se aplicam.

Achados obrigatórios: nenhum. A correção de graduação trava o aluno antes de ler o comprovante antigo, a mesma trava da anonimização, então não grava referência a arquivo apagado.

Sugestões:

1. R1 e a suposição da seção 6 não citam a exceção do arquivo compartilhado entre alunos (registrada como desvio em "Construção"). Alinhar o texto se o arquivo do item for reaberto.
2. R3 com `storage.delete` lançando exceção só está coberto por leitura do código (`try/catch` depois do commit); o CA3 usa arquivo ausente.

## Entrega

- Muda: anonimizar um aluno apaga do armazenamento os comprovantes das graduações dele e zera `proof_file`/`has_proof`; RN-LGP-06 atualizada. Sem mudança de tela, rota, contrato ou migração.
- Verificado: `StudentAnonymizationIT` (7 testes) e `mvnw test` (268 testes), 0 falhas.
- Decisões: D1 (graduação fica sem comprovante), D2 (sem carga retroativa); arquivo também citado por graduação de outro aluno não é apagado.
- Limitação: falha na exclusão do arquivo fica para a rotina da RN-LGP-13 (só arquivos `origin-proof-`, após 24 h) e não tem teste próprio.
