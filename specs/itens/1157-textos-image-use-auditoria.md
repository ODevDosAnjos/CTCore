# 1157 — Ações `image-use.*` aparecem como "Outra Alteração" na auditoria

Origem: issue #1157 (achado na #141). Branch: `item/1157-textos-image-use-auditoria`.

Tempos: especificar não medido (plano prévio) · construir 12 (inclui a regressão reduzida, 6) · verificar — · entregar —

## 1. Objetivo

Toda ação de auditoria gravada pelo servidor com hífen no nome tem texto e área em Configurações › Dados e Segurança › Auditoria, e os testes dos dois lados passam a enxergar essas ações.

## 2. Requisitos

- R1: `image-use.granted` e `image-use.revoked` têm texto na auditoria (lista, CSV e gaveta do registro).
- R2: o teste `auditoriaAcoes` lê ações com hífen e reprova a que não tiver texto.
- R3: `image-use.*` fica na área Alunos, como o `term.accepted` gravado no mesmo aceite; `AuditAreaTest` lê prefixo com hífen.
- R4: `platform-document.published`, achada pela regex nova, tem texto.

## 3. Critérios de aceite

- CA1 (R1, R4): as três ações mostram "Uso de Imagem Autorizado", "Uso de Imagem Revogado" e "Documento da Plataforma Publicado".
- CA2 (R2): com a regex nova, o teste reprova enquanto faltam os textos e passa com eles; ação nova com hífen sem texto é apontada.
- CA3 (R3): `AuditArea.of` devolve Alunos para `image-use.granted` e Configurações para `platform-document.accepted`; prefixo com hífen sem área reprova.

## 4. Plano técnico

- `frontend/src/i18n/pt-BR.json`: três chaves em `audit.actions` (o hífen fica na chave, como em `platform-document_accepted`).
- `frontend/src/test/auditoriaAcoes.test.ts` e `backend/src/test/java/br/com/ctcore/audit/AuditAreaTest.java`: regex com hífen e exclusão das mensagens (`sms`, `lesson-canceled`, `class-changed`, `class-closed`) e nomes de arquivo (`meus-dados-ctcore`, `dados-do-aluno-ctcore`) que ela passa a achar.
- `backend/src/main/java/br/com/ctcore/audit/AuditArea.java`: `image-use` em Alunos e `platform-document` em Configurações. O filtro por área de `AuditLog` usa os mesmos prefixos; sem migração.

Telas que este item pode mudar: Configurações › Dados e Segurança › Auditoria (lista, filtro de área, gaveta do registro e CSV). Referências visuais não mudam: os dados do MSW não têm essas ações.

## 5. Tarefas

- [x] T1: regex nova em `auditoriaAcoes.test.ts`, com os casos de hífen, e os textos em `pt-BR.json` — CA1, CA2.
- [x] T2: regex nova em `AuditAreaTest.java` e os prefixos em `AuditArea.java` — CA3.

## 6. Decisões

- D1: manter o hífen na chave (`image-use_granted`). Trocar por `_` mexeria em duas telas; renomear a ação no servidor deixaria os registros já gravados sem texto.
- D2 (muda o comportamento): `image-use` vai para a área Alunos. Os registros antigos passam de Configurações para Alunos, porque a área é calculada na leitura. Alternativa: só dar o texto e deixar a área como estava.
- D3: `platform-document.published` ganha texto em vez de entrar em `NOT_ACTIONS`: é ação de verdade, mesmo sendo gravada sem organização (a auditoria da academia não a mostra).
- D4: o plano mandava esperar a #151 (`sozinho`); a espera foi resolvida pelo usuário antes da construção.

## Prova

- CA2 antes dos textos: `npx vitest run src/test/auditoriaAcoes.test.ts` → 2 falharam, 2 passaram (faltavam exatamente `platform-document.published`, `image-use.granted` e `image-use.revoked`).
- CA3 antes da área: `mvnw test -Dtest=AuditAreaTest` → 2 falharam (`image-use` e `platform-document` sem área).
- `npm run lint` e `npm run typecheck` → passaram.
- `npx vitest run src/test/auditoriaAcoes.test.ts src/features/data-security/AuditTab.test.tsx` → 18 passaram.
- `npm run test:estrutura` → 54 arquivos, 1062 passaram.
- `npm run build` → passou.
- `./backend/mvnw -f backend/pom.xml test` → 382 passaram, 0 falhas (inclui `AuditAreaTest`, 2). A máquina não tinha JDK: rodou em container `eclipse-temurin:21-jdk` (imagem do `backend/Dockerfile`), com `--rm`; imagem removida depois da prova.
- Não rodaram (ficam para o CI): e2e, visual e `verify`.
