# Imagens e Publicação

## Imagens

Cada pasta tem o seu `Dockerfile` (multi-stage): `backend/` gera a imagem do back-end (JRE 21, usuário sem privilégio, API em `8080`, gestão e health em `8081`, configuração só por variável de ambiente) e `frontend/` gera a do front-end (nginx em `8080`, só o `dist`; `/` e rotas do app devolvem `index.html`, `/api` não é servido).

```
docker build -f backend/Dockerfile -t ctcore-backend .
docker build -t ctcore-frontend frontend
docker compose -f infra/docker-compose.yml up -d --wait
bash infra/scripts/prepare-runtime-db.sh    # papel do banco: antes da primeira subida do back-end
# back-end no Linux (curl localhost:8081/actuator/health)
docker run --rm --network host -e SPRING_PROFILES_ACTIVE=local ctcore-backend
# back-end no macOS e no Windows
docker run --rm -e SPRING_PROFILES_ACTIVE=local -e DB_HOST=host.docker.internal -p 8080:8080 -p 8081:8081 ctcore-backend
docker run --rm -p 8082:8080 ctcore-frontend                                                # http://localhost:8082
```

O perfil `local` traz os valores de desenvolvimento. Fora dele, a imagem não sobe sem as variáveis de [Variáveis obrigatórias](ambientes.md#variáveis-obrigatórias). `TWO_FACTOR_ENCRYPTION_KEY` e `PAYMENT_LINK_KEY` (32 bytes em base64): gere cada uma com `openssl rand -base64 32`. Perder a primeira invalida os segredos das duas etapas já guardados; a segunda está em [Link de pagamento sem login](ambientes.md#link-de-pagamento-sem-login-payment_link_key). No Linux é preciso `--network host`, porque o banco só escuta em `127.0.0.1`. No macOS e no Windows, a imagem sobe sem os arquivos e com os e-mails na fila: para usar tudo, prefira [Sistema inteiro](../desenvolvimento/ambiente-local.md#sistema-inteiro). Outras variáveis: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`, `MANAGEMENT_PORT`.

O `CI` constrói as imagens nos jobs `image-backend` e `image-frontend`, cada um quando a etapa da sua pasta roda; os dois entram no `ci-gate`.

## Publicação

O workflow `Publish` (`.github/workflows/publish.yml`) roda só no disparo manual até a #192, que devolve o gatilho de push para `dev` e `main` junto com o registro. Constrói a imagem de cada pasta alterada (no disparo manual, as duas) e, havendo chaves, envia com as etiquetas `<branch>` e o SHA do commit (sem `latest`). **Sem as chaves o envio é pulado, o run termina verde e o resumo diz "publicação pulada: faltam chaves".** Hoje não há registro: o fluxo está pronto e fica assim até a #192.

| Nome | Tipo | Conteúdo |
| --- | --- | --- |
| `PUBLISH_REGISTRY` | variável | endereço do registro com o caminho, ex.: `registro.exemplo.com/ctcore`; as imagens saem como `<valor>/ctcore-backend` e `<valor>/ctcore-frontend` |
| `PUBLISH_REGISTRY_USER` | segredo | usuário do registro |
| `PUBLISH_REGISTRY_TOKEN` | segredo | token ou senha do registro |

Para ligar: cadastre os três em Settings, Secrets and variables, Actions; se o registro pedir, acrescente `packages: write` em `permissions` do `publish.yml`. Para testar: Actions, Publish, Run workflow, num branch descartável; o resumo do run lista as etiquetas enviadas. Sem registro de verdade, o mesmo script roda contra um registro local: `docker run -d -p 5000:5000 registry:2`, depois `PUBLISH_REGISTRY=localhost:5000/teste PUBLISH_REGISTRY_USER=x PUBLISH_REGISTRY_TOKEN=x bash infra/scripts/publish-image.sh frontend dev` e `curl localhost:5000/v2/_catalog`.

Fora deste passo, e da #192: escolher o registro, publicar em ambientes, aprovação humana de `main` e backup (RNF-17, #193).
