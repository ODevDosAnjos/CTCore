# 1168 — Técnica: migração V132 e seed 44 repetidos quebram a dev

Origem: issue #1168

O merge da #155 repetiu a migração `V132` e o seed `44` da #152. Os arquivos da #155 passam a `V133__trial_request.sql` e `45-aula-experimental.sql`.

Desvio: correção urgente de dois nomes de arquivo, feita direto, sem as fases separadas do maestro.

Prova: `bash infra/scripts/numeracao.sh` passa; `mvnw clean verify` com `SeedDataIT` e `*Trial*IT` passou.
