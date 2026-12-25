# 335 — Limpar comprovantes de graduação de origem enviados e não usados

Origem: issue #335. Branch: `item/335-limpar-comprovantes-origem`.
Tempos: especificar 5 · construir 4 · verificar 4 (regressão 2, 1 rodada) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Apagar do armazenamento o comprovante de graduação de origem que foi enviado e nunca usado, para que dado pessoal não fique sem dono (RF-ALU-05, LGPD). Item só de servidor.

Fora do escopo: prazo de guarda do rascunho de matrícula (#1049); apagar comprovantes já ligados a uma graduação na anonimização do aluno; qualquer tela, rota ou migração.

## 2. Requisitos

- R1: arquivo `origin-proof-*` (de aluno existente ou `origin-proof-new-*`) enviado há mais de 24 h e sem uso é apagado por uma tarefa agendada.
- R2: arquivo referenciado em `student_graduation.proof_file` nunca é apagado.
- R3: arquivo citado em um rascunho de matrícula (`enrollment_draft.data`) não é apagado enquanto o rascunho existir (D1).
- R4: a tarefa grava auditoria de sistema por organização, com a quantidade e sem a chave do arquivo; o log também não leva a chave.
- R5: a tarefa age organização por organização; arquivo ou referência de uma não afeta a outra, e falha em um arquivo ou em uma organização não impede os demais.
- R6: a regra fica na especificação como RN-LGP-13 (D4).

## 3. Critérios de aceite

- CA1 (R1): dado um `origin-proof-new-*` e um `origin-proof-<aluno>-*` sem referência, enviados há 25 h, quando a tarefa roda, então os dois saem do armazenamento e a contagem devolvida é 2; uma nova rodada devolve 0.
- CA2 (R1): dado um comprovante sem referência enviado há 23 h, ou um arquivo de outro prefixo com 25 h, quando a tarefa roda, então ele continua.
- CA3 (R2): dado um comprovante com mais de 24 h referenciado em `student_graduation.proof_file`, quando a tarefa roda, então ele continua.
- CA4 (R3): dado um comprovante com mais de 24 h citado em `enrollment_draft.data`, quando a tarefa roda, então ele continua; apagado o rascunho, a rodada seguinte o remove.
- CA5 (R4): dado arquivos removidos em uma organização, então há uma entrada `student.origin_proof_purged`, ator de sistema, com `count` e sem nome de arquivo; rodada sem remoção não grava; o log não contém `origin-proof-`.
- CA6 (R5): dado comprovantes em duas organizações, com referência só na organização A a um nome que também existe na B, quando a tarefa roda, então o de A fica e o de B sai; a auditoria de cada uma conta só os seus.
- CA7 (R5): dado um `delete` que falha em um arquivo, então os demais saem, o que falhou continua e a rodada seguinte o remove; `FileStorage.NotFound` conta como removido.
- CA8 (R6): `docs/especificacao/03-auditoria-e-lgpd.md` traz a RN-LGP-13 com as 24 h e as duas exceções (graduação e rascunho).

## 4. Plano técnico

- Dados: não muda (sem migração).
- API: não muda (sem rota; `docs/openapi.yaml` não é tocado).
- Interface: não muda. A ação nova na auditoria cai no rótulo genérico que já existe ("Alteração Registrada"), como as outras ações de sistema (`import_file.retention_purged`); `pt-BR.json` não é tocado.
- Segurança: a tarefa roda com `OrganizationContext.open(ScopedAudit.system(org))`; as consultas filtram `organization_id` além do RLS. Chave do arquivo fora da auditoria e do log.
- Arquivos (em `backend/`, salvo indicação):
  - `src/main/java/br/com/ctcore/storage/FileStorage.java`: acrescentar `record StoredFile(String name, Instant modifiedAt)` e `List<StoredFile> listDated(String prefix)`.
  - `src/main/java/br/com/ctcore/storage/S3FileStorage.java`: implementar `listDated` (o `listObjectsV2Paginator` de `list` já traz `lastModified`; `list` pode passar a usar `listDated`). É a única implementação.
  - `src/main/java/br/com/ctcore/student/OriginProofCleanupJob.java` (a criar, no pacote do `OriginProof`, para usar `OriginProof.PREFIX`): `@Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT1H")`, `@SchedulerLock(name = "origin-proof-cleanup", lockAtMostFor = "PT30M")`, `int runOnce()`, `Clock` injetado; percorre `active_organization_ids()`; para cada arquivo com `modifiedAt` anterior a `agora - 24 h`, confere o uso em uma única consulta (imediatamente antes de apagar) e apaga; audita a contagem ao fim da organização.
    - Uso: `exists(student_graduation where organization_id = :org and proof_file = :name) or exists(enrollment_draft where organization_id = :org and position(:name in data::text) > 0)`.
  - `src/test/java/br/com/ctcore/student/OriginProofCleanupJobIT.java` (a criar).
  - `docs/especificacao/03-auditoria-e-lgpd.md` (raiz): RN-LGP-13.
- Reuso: modelo de `ImportFileRetentionJob` (laço por organização, tratamento de erro, auditoria) e do IT dele; insert de `student_graduation` como em `GraduationRegistrationIT`; insert de `enrollment_draft` como em `EnrollmentNewStudentIT`.
- Teste e relógio: a data do arquivo vem do armazenamento; o IT lê o `modifiedAt` por `listDated` e fixa o `Clock` em `modifiedAt + 25 h` ou `+ 23 h`, sem ler a hora atual.
- Riscos: apagar arquivo em uso (coberto por CA3 e CA4); conclusão sem rascunho (aluno sem CPF) exatamente no instante da remoção de um arquivo com mais de 24 h deixaria a chave sem arquivo, janela de milissegundos, aceita.

## 5. Tarefas

- [x] T1: `listDated` em `FileStorage` e `S3FileStorage` — não cobre critério sozinha: a tarefa agendada precisa da data de envio — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=S3FileStorageIT -Djacoco.skip=true`
- [x] T2: `OriginProofCleanupJob` e `OriginProofCleanupJobIT` — cobre CA1 a CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=OriginProofCleanupJobIT -Djacoco.skip=true`
- [x] T3: RN-LGP-13 na especificação — cobre CA8 — prova: `grep -n "RN-LGP-13" docs/especificacao/03-auditoria-e-lgpd.md`

## 6. Decisões

- D1 (muda o comportamento): o comprovante citado em um rascunho de matrícula também conta como usado. O rascunho (RN-MAT-24) guarda o `proofKey`; apagar o arquivo em 24 h quebraria a retomada, que falharia na conclusão com "comprovante inválido". O arquivo sai quando o rascunho for descartado ou expirar (#1049). Alternativa descartada: seguir a letra do "Pronto quando" (só `student_graduation`). Desvia do critério 1 da issue: registrar na issue como `Decisão do agente:` com a etiqueta `decidido pelo agente`.
- D2: rodada de hora em hora, começando 1 min após subir (o staging dorme), então o arquivo sem uso vive no máximo cerca de 25 h. Alternativa: diária, que chegaria a 48 h.
- D3: a data de envio é o `lastModified` do armazenamento. Alternativa descartada: tabela de envios ou data no nome, que pedem migração ou não cobrem os arquivos já enviados.
- D4: registrar a regra como RN-LGP-13 em `03`, porque a especificação não define o prazo. Alternativa: deixar só na issue.
- Suposição: organização sem unidade ativa fica fora (`active_organization_ids()`), como nas demais tarefas agendadas; se precisar incluí-la, muda só a origem da lista de organizações.
- Achado fora do item: `StudentAnonymization` apaga a foto, mas não o arquivo de `student_graduation.proof_file` (RN-LGP-06); não há issue aberta sobre isso.

## Construção

- T1 — arquivos: `backend/.../storage/FileStorage.java`, `S3FileStorage.java`, `S3FileStorageIT.java` (caso novo da listagem datada) — prova: `verify -Dit.test=S3FileStorageIT,OriginProofCleanupJobIT -Djacoco.skip=true` → S3FileStorageIT 7/7
- T2 — arquivos: `backend/.../student/OriginProofCleanupJob.java`, `OriginProofCleanupJobIT.java` — prova: mesmo comando → OriginProofCleanupJobIT 5/5 (CA1 a CA7)
- T3 — arquivos: `docs/especificacao/03-auditoria-e-lgpd.md` — prova: `grep -n "RN-LGP-13"` → linha 39
Testes do item: os dois IT acima → 12/12; `./backend/mvnw -f backend/pom.xml test` → saída 0
Regressão: não roda nesta fase.
Desvios: os testes rápidos do back-end (`mvnw test`) foram rodados além do que a construção pede. Nenhum outro.
Arquivos contáveis: 5.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 6b67329919474e5d3b45e4f835d1dd8c4581268b

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `OriginProofCleanupJobIT.removesUnused`: dois sem uso há 25 h saem, devolve 2; nova rodada devolve 0 |
| CA2 | PASSOU | `keepsRecentAndOtherFiles`: o de 23 h fica; o de outro prefixo fica com 25 h |
| CA3 | PASSOU | `keepsUsed`: o referenciado por graduação fica |
| CA4 | PASSOU | `keepsUsed`: o citado em rascunho fica; apagado o rascunho, a rodada seguinte o remove |
| CA5 | PASSOU | `removesUnused`: uma entrada `student.origin_proof_purged`, ator SYSTEM, `count` 2, sem nome; log sem `origin-proof-`; `keepsRecentAndOtherFiles`: sem remoção não grava |
| CA6 | PASSOU | `isolatedByOrganization`: o de A fica, o de B sai; A sem auditoria, B com `count` 1 |
| CA7 | PASSOU | `failureRetries`: os demais saem, `NotFound` conta, o que falhou sai na rodada seguinte |
| CA8 | PASSOU | `docs/especificacao/03-auditoria-e-lgpd.md`, RN-LGP-13, com as 24 h e as duas exceções (diff lido) |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 245 testes, 0 falhas, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=S3FileStorageIT,OriginProofCleanupJobIT -Djacoco.skip=true` → S3FileStorageIT 7/7, OriginProofCleanupJobIT 5/5, BUILD SUCCESS
- front-end: nenhum arquivo alterado; sem tela, sem visual nem e2e

Achados: nenhum obrigatório.
- sugestão, especificação, seção 6 — o achado "`StudentAnonymization` não apaga o arquivo de `student_graduation.proof_file`" (RN-LGP-06) está fora do escopo e sem issue: abrir uma, ou comentar em aberta do mesmo assunto, para não ficar sem dono.

## Entrega

- Muda: tarefa agendada `OriginProofCleanupJob` (a cada hora, após 1 min de subida) apaga `origin-proof-*` enviado há mais de 24 h sem uso; uso = referência em `student_graduation.proof_file` ou citação em `enrollment_draft.data`. `FileStorage.listDated` e a implementação S3 dão a data de envio. Regra registrada como RN-LGP-13 em `docs/especificacao/03-auditoria-e-lgpd.md`.
- Verificação: rodada 1 OK (estado 6b67329919474e5d3b45e4f835d1dd8c4581268b). `mvnw test` com 245 testes verdes; S3FileStorageIT 7/7 e OriginProofCleanupJobIT 5/5 com `verify -Dit.test=...`. Sem tela, sem visual, sem e2e.
- Regressão local: não rodada nesta fase (base `origin/dev` já contida na branch; a regressão completa fica para o CI do PR).
- Decisões: D1 (rascunho de matrícula conta como uso; registrado em issue como `Decisão do agente:`), D2 (rodada horária), D3 (`lastModified` como data de envio), D4 (RN-LGP-13 na especificação).
- Limitações: organização sem unidade ativa fica fora (`active_organization_ids()`). Achado fora do item: `StudentAnonymization` não apaga `student_graduation.proof_file` (RN-LGP-06); sem issue aberta. Ver comentário na issue.
