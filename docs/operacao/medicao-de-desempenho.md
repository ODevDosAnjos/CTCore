# Medição de desempenho

Confere o RNF-01 (telas e listas em até 2 s) com a base de referência do RNF-38: 200 organizações, uma delas com 10 unidades, 2.000 alunos e 5 anos de cobranças. **Rodar antes de ir para `main` quando a publicação mexer em consultas.** A base fica num banco separado (`ctcore_perf`), no mesmo PostgreSQL do compose; o banco de desenvolvimento não muda.

1. Criar o banco, uma vez: `docker compose -f infra/docker-compose.yml up -d --wait`, `docker compose -f infra/docker-compose.yml exec -T postgres psql -U ctcore -c "create database ctcore_perf"` e `POSTGRES_DB=ctcore_perf bash infra/scripts/prepare-runtime-db.sh`.
2. Subir o back-end apontado para ele, sem os agendadores, e deixar rodando: `POSTGRES_DB=ctcore_perf CTCORE_SCHEDULER_ENABLED=false ./backend/mvnw -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local`.
3. Medir: `node infra/scripts/desempenho.mjs`. Aplica o gerador (`infra/scripts/referencia.sql`, só dados fictícios; `--sem-gerar` pula) e imprime status e tempo de cada rota de leitura (mediana de 3). Sai com erro se alguma passar de 2 s ou não responder 200. `API_URL` e `LIMITE_MS` ajustam.
