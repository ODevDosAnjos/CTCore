# Revisão e publicação semanal

Uma vez por semana o dono revisa o que o loop entregou e publica na `main`. Enquanto a produção não existe, a `main` marca a última versão revisada. Comandos para rodar na raiz do repositório:

1. **O que entrou desde a última publicação:** `git fetch origin && git log --oneline origin/main..origin/dev`.
2. **Decisões do agente:** `gh issue list --state all --label "decidido pelo agente"`. Concordou: tira a etiqueta, para a lista mostrar só o que falta revisar. Discordou: abre uma issue de correção e tira a etiqueta (AGENTS.md, "O agente decide e segue").
3. **O que espera por você:** `gh issue list --label "depende de você"` (pendências e itens encalhados) e `gh pr list --base dev` (PRs parados).
4. **Teste no staging:** abrir `app.stg.ctcore.com.br` (antes da troca, `stg.ctcore.com.br`) e passar pelos fluxos críticos (`docs/plano-de-sprints.md`, "Fluxos críticos de ponta a ponta"). Defeito achado vira issue.
5. **Desempenho:** se a publicação mexe em consultas (SQL do back-end, migrações ou índices), rodar a medição antes ([Medição de desempenho](medicao-de-desempenho.md)).
6. **Publicar:** `gh pr create --base main --head dev --title "Publicação AAAA-MM-DD" --body "Revisão semanal"`. Vale o `ci-gate` do último push na `dev` (o PR para a `main` não roda de novo); com ele verde, merge pelo método "Create a merge commit".
7. **Próxima leva:** pôr `liberada` nas issues que o loop deve fazer na semana.
