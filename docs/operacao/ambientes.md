# Ambientes

| Ambiente | Onde roda | O que recebe |
| --- | --- | --- |
| Local | docker-compose (`infra/`), o back-end e o front, com ou sem MSW ([Ambiente local](../desenvolvimento/ambiente-local.md)) | o que está na sua máquina |
| Staging | front na Vercel, em dois projetos ([Site e aplicativo](site-e-aplicativo.md)): aplicativo em `app.stg.ctcore.com.br` (repassa `/api` para a API) e site em `stg.ctcore.com.br`; até a troca, `stg.ctcore.com.br` é o aplicativo; API no Render, plano gratuito, que dorme depois de 15 min sem uso e demora alguns minutos para voltar; banco no Supabase | cada merge na `dev`, sozinho; os dados vêm do seed de homologação (`CTCORE_SEED`, em [Seed da homologação](homologacao.md)) |
| Produção | ainda não existe (#192); domínio `ctcore.com.br` | a `main`, quando o dono publica |

Endereços e chaves da hospedagem ficam só nos painéis da Vercel, do Render e do Supabase, nunca no repositório.

## E-mails no staging

Nenhum e-mail sai, e o texto não fica guardado: é apagado ao enviar, e o banco só tem o hash do código.

- **Dá:** entrar com as contas do seed; copiar o link do convite de um responsável ou de um aluno adulto, na ficha do aluno (RN-ACE-26).
- **Só no local, até a #176:** nova senha, convite da equipe, troca de e-mail e confirmação do cadastro.

Não há tela nem rota que mostre esses links, de propósito: quem vê o link entra na conta de outra pessoa.

## Primeiro Dono da plataforma (RN-PNL-11)

A produção nasce sem equipe e sem seed: informe o e-mail da pessoa em `PLATFORM_OWNER_EMAIL` na hospedagem da API. Na subida, sem Dono ativo, a conta desse e-mail vira Dono; ela define a senha em "Esqueci minha senha" (em produção, depende do e-mail real, #176) e configura as duas etapas no primeiro acesso. Com um Dono ativo, a variável é ignorada.

## Variáveis obrigatórias

Fora do perfil `local`, a API confere a configuração antes de migrar. Com problema, ela não sobe e lista os nomes de tudo o que falta (nunca os valores). No staging (`CTCORE_SEED=homologacao`), só registra a lista como erro no log e sobe.

| Variável (API) | O que é recusado |
| --- | --- |
| `APP_BASE_URL` | vazia, sem `https` ou desta máquina (`localhost` e parecidos) |
| `DB_HOST` | desta máquina |
| `DB_RUNTIME_USER` | o mesmo da migração, ou papel com superusuário ou `BYPASSRLS` (ignora o isolamento entre organizações) |
| `DB_RUNTIME_PASSWORD`, `DB_MIGRATION_PASSWORD` | vazias ou as de desenvolvimento |
| `STORAGE_ENDPOINT` | vazia ou desta máquina |
| `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` | vazias ou as de desenvolvimento |
| `TWO_FACTOR_ENCRYPTION_KEY` | vazia (esta derruba também o staging) |

Na produção (#192): banco **novo**, nunca cópia do staging, que levaria a declaração de homologação junto. O papel da API é criado com `infra/scripts/prepare-runtime-db.sql` antes da primeira subida. Nunca `CTCORE_SEED` nem o perfil `local`. Defina também `PLATFORM_SUGGESTIONS_EMAIL` e `PLATFORM_SUPPORT_EMAIL`, que não são conferidas e têm padrão fictício.

## Endereço de quem acessa

Os limites por IP e o IP gravado em sessões, auditoria e aceites usam o endereço que a hospedagem informa, nunca o que o visitante escreve (RNF-10). Para isso a API precisa saber quantos proxies ficam na frente dela:

| Ambiente | `TRUSTED_PROXY_HOPS` (API) | `FRONT_PROXY_SECRET` (mesmo valor na API e no aplicativo) |
| --- | --- | --- |
| Local e CI | não definir | não definir |
| Staging | `3`, no Render (confirmar com a medição abaixo) | no Render e no projeto do aplicativo na Vercel (tipo Secret, em Production e Preview) |
| Produção (#192) | medir na hospedagem escolhida | valor novo, se o front repassar `/api` por outra hospedagem |

- **Gerar o segredo:** `openssl rand -hex 32`. Fica só nos painéis. O front o põe em cada chamada de `/api` (`frontend/vercel.ts`); com ele, a API conta um proxy a mais.
- **Medir:** ponha `LOGGING_LEVEL_BR_COM_CTCORE_CONFIG=DEBUG` na API e faça duas chamadas, uma direto no endereço da API e outra pelo aplicativo. O log mostra `X-Forwarded-For: N endereço(s), C de confiança`. `TRUSTED_PROXY_HOPS` é o N da chamada direta. Com tudo certo, N e C são iguais nas duas. Depois tire a variável de log.
- **Conferir:** entre pelo aplicativo e abra Minha conta › Segurança, "Atividade recente": o começo do endereço tem de ser o do seu IP.
- **Na dúvida, o número menor.** Menor que o real, ou sem o segredo, junta visitantes num endereço só, e eles dividem os limites. Maior que o real volta a aceitar o que o visitante escreve. Mudou de hospedagem ou entrou outro proxy na frente: meça de novo.
- **Trocar o segredo:** mude nos dois painéis e publique de novo os dois. Enquanto os valores diferem, quem entra pelo aplicativo conta como um endereço só.
