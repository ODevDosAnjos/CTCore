# Ambiente local

Como subir o ctcore na sua máquina. Comandos do front e do back-end, um a um: `frontend/README.md` e `backend/README.md`.

O front roda de dois modos. Confira em qual você está:

| | Sistema inteiro | Só as telas (mock) |
| --- | --- | --- |
| Comando do front | `VITE_USE_MSW=false npm run dev` | `npm run dev` |
| Dados | os do seed, no seu banco | inventados; nada é gravado |
| Entrar com a senha `123` | é recusado | entra, como "Ana", Coordenadora |

## Sistema inteiro

Precisa de Docker com Compose, Java 21 (`JAVA_HOME`), Node 24 e `bash` (no Windows, use o Git Bash). Da raiz do repositório:

1. Banco, arquivos e caixa de e-mail: `docker compose -f infra/docker-compose.yml up -d --wait`
2. Papel do banco, **antes** da primeira subida do back-end: `bash infra/scripts/prepare-runtime-db.sh`
3. Back-end, em outro terminal: `./backend/mvnw -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local`. Está pronto quando `curl localhost:8081/actuator/health` responde `UP`.
4. Dados fictícios, com o back-end de pé: `bash infra/scripts/seed.sh`
5. Pare o back-end (Ctrl+C) e repita o passo 3: é nessa subida que as aulas da Agenda são criadas.
6. Front, em outro terminal: `cd frontend && npm ci && VITE_USE_MSW=false npm run dev`

Abra `http://localhost:5173` no Chrome ou no Firefox (o Safari pode recusar o cookie de sessão sem HTTPS; não conferido) e entre com `admin@ctcore.test` / `admin123`. As outras contas estão em [Dados fictícios](dados-ficticios.md); a do Coordenador pede o código das duas etapas.

- **E-mails:** todos chegam em `http://localhost:8025`, inclusive o link de convite e o de nova senha; ao reiniciar, a caixa esvazia. Com a caixa parada, eles esperam na fila e são reenviados por cerca de 2h30. SMS e push não aparecem em lugar nenhum.
- **Outra porta para a API:** suba o back-end com `SERVER_PORT=<porta>` e o front com `API_PROXY=http://localhost:<porta>`.

## Serviços do compose

| Serviço | Para que serve | Endereço (só em 127.0.0.1) |
| --- | --- | --- |
| `postgres` | PostgreSQL 16 | `localhost:5432` · banco, usuário `ctcore`, senha `ctcore_dev` |
| `storage` | Arquivos compatíveis com S3 (SeaweedFS) | `http://localhost:8333` · saúde em `/status` · credenciais fictícias de desenvolvimento em `infra/storage/s3.json` |
| `mailbox` | Caixa de e-mail falsa (Mailpit) | `http://localhost:8025` · recebe os e-mails do back-end no perfil `local` |

Sem criar `.env`, de dentro de `infra/`:

```
cd infra
docker compose up -d --wait     # sobe e espera ficarem saudáveis
docker compose down             # para, mantendo os dados
docker compose down -v          # para e apaga os dados (volumes)
```

**Atenção aos dados locais.** O compose fixa o nome de projeto `ctcore` (`name: ctcore` em `infra/docker-compose.yml`), então os volumes são `ctcore_postgres-data` e `ctcore_storage-data`, e **qualquer clone do repositório usa os mesmos volumes**. `docker compose down -v` apaga esses dados. Para clonar o repositório, revisar ou fazer uma prova sem tocar nos seus dados, dê outro nome ao projeto (`docker compose -p <outro-nome> ...` ou `COMPOSE_PROJECT_NAME=<outro-nome>`; os volumes passam a ser `<outro-nome>_*`) e só então use `down -v`. Nunca rode `down -v` sem esse nome em outro clone.

Para mudar portas ou credenciais, copie `infra/.env.example` para `infra/.env`.

### Papel do banco

Antes de iniciar o back-end, execute `bash infra/scripts/prepare-runtime-db.sh` (**antes da primeira migração**; preserva volumes existentes e, rodado de novo, só atualiza a senha: não muda permissão nenhuma). Banco já migrado sem o papel é recusado. Quem rodou a versão antiga do script num banco já migrado perdeu proteções e a permissão de criar modalidade: para recuperar, recrie o volume (atenção acima). A aplicação usa `DB_RUNTIME_USER=ctcore_app` / `DB_RUNTIME_PASSWORD=ctcore_app_dev`; Flyway usa `DB_MIGRATION_USER` / `DB_MIGRATION_PASSWORD`, com fallback para `POSTGRES_USER` / `POSTGRES_PASSWORD`. Valores padrão são somente de desenvolvimento. Ao personalizar, exporte as variáveis para o script e para o Java (que não carrega `infra/.env`); para a imagem, use as mesmas variáveis com `docker run -e`. Nunca use a credencial administrativa no runtime. Detalhes: `backend/README.md`.

### Espaço do armazenamento

**O armazenamento ocupa 7 GB?** Ele foi criado antes de a reserva diminuir (hoje, cerca de 225 MB). Continua funcionando; o espaço só volta recriando o volume. **Isso apaga os arquivos enviados na sua máquina** (logos, fotos, comprovantes), e o banco continua citando os que sumiram. Se quiser, da raiz; depois reinicie o back-end:

```
docker compose -f infra/docker-compose.yml rm -sf storage
docker volume rm ctcore_storage-data
docker compose -f infra/docker-compose.yml up -d --wait storage
```
