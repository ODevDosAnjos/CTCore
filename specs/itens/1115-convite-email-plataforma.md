# 1115 — Técnica: convite de organização aceita e-mail da equipe da plataforma (RN-PNL-10)

Origem: issue #1115 (achada na especificação da #145; o defeito existe desde a #1012) e RN-PNL-10 (`docs/especificacao/17-painel-da-plataforma.md`). Branch: `item/1115-convite-email-plataforma`.
Tempos: especificar 2 · construir 2 · verificar 3 (regressão 2; 1 rodada) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Impedir que o convite de uma organização dê vínculo a quem está ativo na equipe da plataforma, para a conta da equipe continuar sem vínculo e cair no Painel.

Fora do escopo: vínculos criados sem convite (cadastro público da academia, ver D5); convites pendentes criados antes da correção (ver Suposição); qualquer tela, texto de tela, rota ou contrato.

Telas que este item pode mudar: nenhuma (só servidor).

## 2. Requisitos

- R1: o convite de organização, em qualquer papel (Administrador, Professor, Responsável, Aluno), recusa o e-mail de conta ativa na equipe da plataforma (Dono ou Suporte), sem criar vínculo, convite nem e-mail. (RN-PNL-10; D1)
- R2: a recusa é a mesma que o sistema já dá para conta desativada e não diz que a pessoa é da plataforma. (D2)
- R3: quem foi desativado da equipe da plataforma pode ser convidado por uma organização. (RN-PNL-10: só conta quem está ativo)

## 3. Critérios de aceite

- CA1 (R1): dado um membro ativo da equipe (Dono e, em outro caso, Suporte), quando `invite` (Administrador) ou `inviteTeacher` recebe o e-mail dele, mesmo com maiúsculas diferentes, então é recusado e não há linha nova em `account_link` nem em `account_invite`, e nenhum e-mail sai.
- CA2 (R1): dado o mesmo membro, quando `inviteStudent` ou `inviteGuardian` recebe o e-mail dele dentro da transação da organização, então é recusado da mesma forma.
- CA3 (R2): dada a recusa de CA1 ou CA2, então a exceção é `AccessDeniedException` com a mesma mensagem da conta desativada (a API responde o 403 `FORBIDDEN` genérico, sem detalhe).
- CA4 (R3): dado um membro com `active = false` em `platform_staff` e sem vínculo, quando é convidado, então o vínculo pendente e o convite são criados.

## 4. Plano técnico

- Dados: não muda (sem migração; `platform_staff` já existe, sem RLS, e o papel operacional já lê).
- API: nenhuma rota, entrada ou código de erro novo; `docs/openapi.yaml` não muda. As rotas que convidam passam a responder o 403 que já respondem para conta desativada.
- Interface: não muda.
- Segurança: a conferência fica no servidor, no ponto único por onde todo convite cria o vínculo; a resposta não distingue equipe da plataforma de conta desativada.
- Arquivos (a alterar):
  - `backend/src/main/java/br/com/ctcore/identity/InviteService.java`, método `linkFor` (chamado por `invite`, `inviteTeacher`, `inviteGuardian` e `inviteStudent`): no começo, se `new PlatformStaff(jdbc).role(accountId)` está presente, `throw new AccessDeniedException("Account is deactivated")`, a mesma exceção usada para conta desativada. O construtor de `InviteService` não muda (o `InviteIT` o monta à mão).
  - `backend/src/test/java/br/com/ctcore/identity/InviteIT.java`: testes com `RN-PNL-10` no `@DisplayName`.
  - `docs/especificacao/17-painel-da-plataforma.md`, RN-PNL-10: uma frase com a recusa.
- Reuso: `PlatformStaff.role` (só devolve membro ativo); o tratamento de `AccessDeniedException` já existente; `UnitCreation.invite` já captura a exceção e marca o convite como falho sem desfazer a unidade.
- Riscos: nos fluxos que convidam dentro da própria transação (conclusão de matrícula, cadastro rápido, ligar responsável), a recusa desfaz a operação inteira, como já acontece hoje com conta desativada (D3). Nenhum arquivo em comum com o que a #1010 (`sozinho`, em andamento) mostra na branch e no plano; se a construção precisar mudar tela ou arquivo que a #1010 também muda, o item devolve `BLOQUEADO`.

## 5. Tarefas

- [x] T1: conferir a equipe da plataforma em `InviteService.linkFor` e testar no `InviteIT` — cobre CA1, CA2, CA3, CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=InviteIT -Djacoco.skip=true`
- [x] T2: acrescentar à RN-PNL-10 que o convite de organização recusa o e-mail de quem está ativo na equipe, com a mesma recusa da conta desativada — não cobre critério: o `AGENTS.md` pede a especificação junto com a regra — prova: conferir o diff de `docs/especificacao/17-painel-da-plataforma.md`

## 6. Decisões

- D1 (muda o comportamento; decidido pelo agente). **Quais convites recusam:** todos os papéis, porque a RN-PNL-10 diz que a conta da equipe não tem vínculo com organização. Alternativa: só os convites de gestão, o que deixaria aluno ou responsável com vínculo.
- D2 (muda o comportamento; decidido pelo agente). **Como recusar sem revelar:** a mesma recusa da conta desativada (403 genérico). Alternativas: erro 400 no campo e-mail, que pediria nome de campo e texto por tela; código novo, que revelaria o motivo.
- D3 (muda o comportamento; decidido pelo agente). **Matrícula ou responsável com e-mail da equipe:** a operação inteira é recusada, como hoje com conta desativada. Alternativa: concluir o cadastro sem convidar, o que criaria um segundo caminho e, no responsável, um cadastro ligado à conta sem vínculo.
- D4. **Fila** (decisão do dono, 25/12/2026): item só de servidor, sem nenhuma tela, pode andar junto com um `sozinho`, aqui a #1010; as outras regras da fila continuam valendo. Se o item precisar mudar tela ou arquivo que a #1010 também muda, devolve `BLOQUEADO`. O `AGENTS.md` não é alterado por este item (a regra é registrada por outra sessão).
- D5 (decidido pelo agente). **Cadastro público** (`SignupActivation`) também cria vínculo de Coordenador para conta já existente, inclusive da equipe, mas não é convite e não está na issue: fica fora, como sugestão de issue técnica. Alternativa: incluir aqui, o que mexeria em cadastro e pagamento.
- Suposição: não há convite pendente já emitido para a equipe em ambiente que importe (produção não existe). Se houver, o aceite ainda funcionaria e pediria a mesma conferência em `accept`. Também não se trata a corrida entre o convite da organização e o convite para a equipe feitos no mesmo instante.

## Construção

- T1 — arquivos: `backend/src/main/java/br/com/ctcore/identity/InviteService.java`, `backend/src/test/java/br/com/ctcore/identity/InviteIT.java` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=InviteIT -Djacoco.skip=true` → 11 testes, 0 falhas, BUILD SUCCESS
- T2 — arquivo: `docs/especificacao/17-painel-da-plataforma.md` (RN-PNL-10) — prova: diff conferido, uma frase acrescentada
Testes do item: o comando da T1 → 11/11 no `InviteIT`
Desvios: nenhum

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 36ee0908f07c81b69b4441ba3ad43051e251cc71

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `InviteIT.platformStaffIsNotInvited`: `invite` (Administrador) e `inviteTeacher`, Dono e Suporte, e-mail em maiúsculas; zero linhas em `account_link` e `account_invite`, nenhum e-mail |
| CA2 | PASSOU | mesmo teste: `inviteStudent` e `inviteGuardian` dentro de `orgTx.provision` |
| CA3 | PASSOU | mesmo teste: `AccessDeniedException` com "Account is deactivated", a mesma da conta desativada; o `ApiExceptionHandler` (não alterado) a traduz no 403 genérico |
| CA4 | PASSOU | `InviteIT.formerPlatformStaffIsInvited`: vínculo `PENDING` e convite criados |

Comandos: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=InviteIT -Djacoco.skip=true` → 11 testes, 0 falhas; `./backend/mvnw -f backend/pom.xml test` → 245 testes, 0 falhas. Front e visual não tocados; suíte completa no CI do PR.
Conferências: todo vínculo criado por convite passa por `linkFor`; a branch `item/1010-erros-por-tamanho` não muda nenhum arquivo deste item; `origin/dev` avançou só em `AGENTS.md` (#1135) desde a base.
Achados:
- sugestão, código, `signup/SignupActivation.java` — o cadastro público ainda cria vínculo de Coordenador para conta da equipe da plataforma (fora do escopo, D5); vale issue técnica.

## Entrega

O que muda: o convite de organização (`invite`, `inviteTeacher`, `inviteStudent`, `inviteGuardian`) passa pelo ponto único `InviteService.linkFor` e recusa o e-mail de conta ativa na equipe da plataforma (Dono ou Suporte), com a mesma `AccessDeniedException` ("Account is deactivated") da conta desativada, sem vínculo, convite nem e-mail. Quem saiu da equipe pode ser convidado. RN-PNL-10 ganhou a frase da recusa.

Verificação: rodada 1 OK (estado 36ee0908f07c81b69b4441ba3ad43051e251cc71). `InviteIT` 11/11; `mvnw test` 245 testes, 0 falhas. Sem tela, rota, contrato ou migração; front e visual não tocados.

Decisões (D1 a D3 são `decidido pelo agente`, ver "Decisões"): D1 todos os papéis recusam; D2 recusa genérica 403, sem revelar a equipe; D3 matrícula ou responsável com e-mail da equipe desfaz a operação inteira, como já acontece com conta desativada; D4 é decisão do dono sobre a fila: anda junto com `sozinho` (#1010), e o item não mexe em nenhum arquivo dela.

Base: `origin/dev` avançou só com `AGENTS.md` (#1135); a branch recebe a base por merge, sem conflito, e a regressão local fica para a verificação.

Limitações: o cadastro público (`SignupActivation`) ainda cria vínculo de Coordenador para conta da equipe (D5, fora do escopo; sugestão de issue técnica). Corrida entre convite da organização e convite para a equipe no mesmo instante não é tratada (Suposição).
