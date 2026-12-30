# 1268 — Uma unidade por academia: retirar as funções de várias unidades

Origem: issue #1268 (decisão do dono de 29/12/2026), épico #1296. Branch: `item/1268-uma-unidade-por-academia`, a partir de `origin/claude/integracao-prs-2` (`d4ba9dd3`: a `dev` em `bf5de503` com os PRs abertos somados).

Tempos: não medidos

Último commit da `dev` com as funções de várias unidades funcionando: `0e96916f` (30/12/2026), já com os PRs da base mesclados.

## 1. Objetivo

Cada academia tem uma unidade só. Sai a possibilidade de ter, escolher ou ver mais de uma; a tabela `unit` e a coluna `unit_id` ficam, com uma linha por academia. Organização e Unidade viram uma área só de Configurações, Coordenador vira Dono, Administrador vira Auxiliar.

Fora do escopo: apagar colunas sem uso, tirar `unitId` das criações na API (D10, opção B) e as funções novas (#1269, #1274).

## 2. Requisitos

- RN-ORG-04 (reescrita): uma unidade por academia, criada no cadastro; o servidor não tem como criar a segunda.
- Nenhuma tela mostra seletor, coluna, filtro ou escolha de unidade.
- `GET /units/current` diz a unidade da academia (id, nome e imagem) a qualquer perfil logado com vínculo na gestão ou no portal, conforme as rotas que ela substitui.
- O alcance por unidade continua no servidor: vínculo sem linha em `account_link_unit` não enxerga nada. RLS e filtro por organização não mudam.

## 3. Critérios de aceite

- CA1: não existe rota nem tela para criar, listar ou desativar unidade; o banco recusa a segunda (etapa 10).
- CA2: nenhuma tela mostra seletor, coluna, filtro ou escolha de unidade.
- CA3: os testes de isolamento entre academias e entre perfis continuam, sem afrouxar.
- CA4: os dados fictícios têm uma unidade por academia (etapa 10).
- CA5: toda rota nova ou alterada tem teste de isolamento, está no OpenAPI e no MSW; toda escrita grava auditoria.
- CA6: telas com os quatro estados, a partir de 360 px, axe nos dois temas e R1 a R15.

## 4. Plano

Plano aprovado fora do repositório, com as decisões D1 a D11. Contagens refeitas na etapa 0, sobre `d4ba9dd3`:

| O quê | Código | Testes |
| --- | --- | --- |
| `unitId` no servidor | 120 arquivos, 892 linhas | 291 arquivos, 3.408 linhas |
| `unit_id` no servidor (com migrações) | 164 arquivos, 664 linhas | 231 arquivos, 723 linhas |
| `unitId` nas telas | 109 arquivos, 380 linhas | 150 arquivos, mais 12 e2e e 2 de fumaça |
| `useUnitScope` / `useSelectedUnit` | 40 arquivos | |
| Contrato | 175 de 371 operações e 158 schemas citam unidade | |
| `mocks/handlers.ts` | 509 linhas com `unitId` | |
| `pt-BR.json` | 487 de 7.179 textos (unidade 316, organização 84, Administrador 72, Coordenador 62) | |
| `insert into unit` em teste de integração | | 92 arquivos, 112 trechos |

As operações e schemas do contrato foram contados pelo texto inteiro de cada um (critério mais largo que o do plano).

Migração nova: `V160` (V157 e V158 já usadas; V159 é da #1315, que entra antes e muda o padrão de `unit_settings.trial_link_enabled`, campo que este item não toca). A tabela de permissões tem 33 linhas; depois deste item, 31.

## 5. Tarefas

- [x] Etapa 0: contagens, último commit com a função e este arquivo.
- [x] Etapa 1: especificação, decisão e histórico.
- [x] Etapa 2: a tela usa sempre a única unidade; saem seletor e "Todas as unidades"; nome da academia no menu; mocks com uma unidade.
- [x] Etapa 3: sai listar, criar e desativar unidade; entra `GET /units/current`.
- [x] Etapa 4: convite, Auxiliares, professor na gestão e troca de Dono sem unidades.
- [x] Etapa 5: saem transferência, treinar em outra unidade, recesso múltiplo e alvo de comunicado; portal.
- [x] Etapa 6: conta de recebimento única e chave "Usar pagamento online".
- [x] Etapa 7: área Academia, redirecionamentos, nome único e modalidades.
- [x] Etapa 8: saem filtros, colunas e consolidado; permissões; relatórios, Início e painel. **Não compilado, lint e tipos pendentes.**
- [x] Etapa 9: troca de nomes. **Não compilado, lint e tipos pendentes.**
- [x] Etapa 10: testes com segunda unidade convertidos, seed, `referencia.sql` e a trava no banco. **Não compilado, lint e tipos pendentes.**
- [ ] Etapa 11: imagens, e2e, fumaça e fechamento do histórico.

## 6. Decisões

D1 a D11 aprovadas pelo usuário em 30/12/2026:

- D1: trocar os dados fictícios e criar a trava no mesmo PR; o staging é apagado e recriado uma vez (por isso `infra/seed/*.sql` muda neste item, na etapa 10).
- D2: se alguma academia já tiver duas unidades, a migração para com mensagem clara.
- D3: um nome só, "Nome da academia", que só o Dono edita; onde diferem, vale o da organização.
- D4: uma conta do Mercado Pago em uso, com a chave "Usar pagamento online".
- D5: uma lista só de modalidades; ativar já oferece.
- D6: "Dono" e "Auxiliar" na academia; "Dono da plataforma" no painel; "Professor auxiliar" nas turmas.
- D7: acaba a exigência de ao menos um Auxiliar; sai o "me nomear Administrador".
- D8: ao passar a academia, uma caixa única, desmarcada, para quem sai continuar como Auxiliar.
- D9: o termo diz "Academia:"; nova versão dos Termos de uso sem pedir novo aceite.
- D10: saem rotas, filtros e escolhas; `unitId` fica como dado interno.
- D11: Configurações com Academia, Assinatura, Dados e segurança.

Na etapa 1:

- A especificação mantém os nomes dos perfis (Coordenador, Administrador) e das camadas (organização, unidade), com a correspondência para os nomes de tela no glossário; o que é texto de tela muda na etapa 9.
- A tabela de permissões de `02` é conferida por teste com o código: as linhas "Todas as unidades" e "Unidades" só saem na etapa 8, junto com ele.
- Com uma unidade, o comunicado "para a academia inteira" passa a poder ser enviado pelo Administrador (antes só pela unidade dele, que agora é a academia). O limite de 20 por dia é um só.
- Os de-para (`99`) são histórico: ganharam um aviso em vez de ter cada linha reescrita.

Na etapa 2:

- No menu e no topo do portal o nome é o da academia (o da organização, D3) para todos os perfis; a imagem é a capa da unidade, sem imagem a inicial.
- O "Tentar de Novo" que ficava no seletor virou uma faixa na moldura quando a leitura da unidade falha; sem permissão não há faixa.
- Sem unidade ao alcance, Recebimentos, Importar e Cadastro rápido mostram "sem permissão"; nenhuma tela passa a valer como "todas".
- Filtros e colunas de unidade que só apareciam em "Todas as Unidades" saíram já nesta etapa, com os textos; os que aparecem sempre ficam para a etapa 8.
- Saíram já os campos de unidade de turma, plano, matrícula, benefício, cobrança avulsa, termo e comunicado para alunos marcados: a tela usa a da academia.
- Os kits de teste de professores, Auxiliares e matrícula seguem com duas unidades até as etapas 4 e 5, porque testam telas que ainda escolhem unidade.

Na etapa 3:

- `GET /units/reachable` fica por enquanto: é a lista que as telas de convite, Auxiliares, professor, transferência e troca de Dono ainda usam até as etapas 4 e 5. Sai quando a última escolha de unidade sair (até a etapa 8). Saíram `GET /units`, `POST /units`, `/units/mine` e as duas rotas de desativação.
- `GET /units/current` leva também `paymentAccount` (nulo para quem não configura a unidade), para a faixa de pagamentos não precisar de outra rota. Vínculo sem unidade responde 404, nunca "todas".
- O item "Unidades" do menu virou "Unidade" e `/configuracoes/unidades` leva direto às configurações dela; `/configuracoes/unidades/nova` redireciona para lá. A área Academia vem na etapa 7.
- `NewUnit` virou `ContactData`: só sobraram as regras de contato, usadas por aluno, responsável, professor, conta e assinatura. Sai o limite de 10 unidades do código (`requireUnitCapacity`); a trava de uma por academia é da etapa 10.
- A permissão `UNITS` fica na tabela, sem rota que a use, até a etapa 8.
- Testes que ainda precisam de uma segunda unidade no simulado usam `addMockUnit` (e2e: `window.__mswAddUnit`), porque a tela não cria mais.
- Testes removidos, porque a função saiu: `UnitListIT`, `UnitCreateIT`, `UnitCreateRouteIT`, `UnitDeactivationIT`, `UnitPendingProofsIT`, `UnitsPage`, `NewUnitPage`, `DeactivateUnitDialog`, `units.msw` e os e2e `unidades` e `nova-unidade`; as contagens de alunos e turmas só da desativação saíram de `EnrollmentCountsIT`, `ModalitySituationIT` e `TrainingClassIT`, e os casos de convite do Administrador na criação, de `ContactDataTest`.
- Testes convertidos: alcance e isolamento da lista e de `/units/mine` passam para `CurrentUnitRouteIT`; `UnitRouteIT` prova que as rotas não existem; a prova de que o item do menu abre dentro da moldura e sem rolar a 360 px passa do e2e `unidades` para `configuracao-unidade`; as sondas de `SupportModeIT`, `SubscriptionGuardIT`, `ReauthIT` e afins usam outra rota ou ação.

Na etapa 4:

- A unidade de convite, Auxiliar e professor vem de `Organizations.academyUnit` (primeira ativa ao alcance, por nome, a mesma de `/units/current`). Vínculo sem unidade não ganha nenhuma: 403, 404 ou 409. O `unitIds` do corpo é ignorado.
- O `PUT /teachers/{id}` nunca muda as unidades e não responde mais 204. Dar acesso usa as unidades do professor que quem chama alcança.
- "Também faz gestão" é uma chave só: `PUT /teachers/{id}/management`.
- Troca de Dono: `keepUnitIds` virou `keepAsAdministrator` (caixa desmarcada); a auditoria grava `keptAsAdministrator`. O rótulo de `keptUnitIds` fica para registros antigos.
- Saíram `LAST_UNIT_ADMINISTRATOR` e `TEACHER_UNIT_IN_USE` (D7).
- Remuneração: a unidade que paga é a do professor, sem escolha na tela.
- Testes da etapa não rodaram local; ficam para o CI.

Na etapa 5:

- O recesso passa a valer sempre para a unidade da academia, escolhida pelo servidor a partir do vínculo da sessão; `unitIds` no corpo é ignorado. Vínculo sem unidade: 403.
- Comunicado: o limite de 20 por dia conta todos os destinos da academia no fuso da unidade dela; `GET /announcements/daily-limit` devolve `{used, limit}`. O destino "unidade" segue aceito pela API (aviso de aula avulsa e alunos selecionados), sem escolha na tela de novo comunicado, que passa a ser Modalidade › Turma e abre em "Todas as Modalidades" (a academia inteira).
- O Administrador passa a ver, editar e cancelar os comunicados para a academia inteira. O vínculo sem unidade continua sem ver nada.
- O comunicado de dia sem aula ligado a um dia pode ir para a academia inteira (o servidor confere o dia contra a unidade dela).
- Os valores antigos de auditoria (`validOtherUnits`, `crossUnitTraining`) seguem com rótulo, para os registros já gravados; as colunas do banco ficam com o padrão até a limpeza.
- Portal: nenhuma função dele dependia das que saíram; nomes e colunas de unidade saem nas etapas 8 e 9.

Na etapa 6:

- Sem coluna nova e sem migração nesta etapa: a "conta em uso" é `payment_account.is_default` e a chave é `unit_settings.payment_online_disabled`, que já existem. A conta que a unidade tinha escolhido (dado antigo) continua valendo até a primeira troca ou o primeiro desligar, quando vira a padrão e a escolha da unidade é limpa.
- A lista devolve só a conta em uso. A conta trocada continua guardada e conectada, para os pagamentos e estornos que nasceram nela. Se ela cair, não há aviso nem como reconectá-la pela tela: os pendentes dela esperam (ponto para o dono decidir).
- O apelido é escolhido pelo servidor ("Mercado Pago", "Mercado Pago 2"…); a tela não pede.
- As rotas `PUT /payment-accounts/{id}/default` e `PUT /units/{id}/payment-account` saíram. A aba Pagamentos da unidade só mostra a situação, com o caminho para o Recebimento, até a etapa 7 juntar as telas.
- Desligar ou ligar a chave audita `organization.online_payment_changed`; trocar de conta audita `payment_account.connected` e `payment_account.default_changed`.

Na etapa 7:

- Uma página (`/configuracoes/academia`, permissão `UNIT_SETTINGS`) com as abas Dados, Modalidades, Faixas Etárias, Recebimento, Regras e Termos. Por baixo continuam dois recursos, organização e unidade, cada um com a sua versão e o seu botão de salvar; a parte da organização é só leitura para o Administrador. Sem unidade ao alcance, a parte da unidade mostra "sem permissão".
- Nome único (D3): o `PATCH /organization` muda o `unit.name` junto, só quando o nome muda; `PUT /units/{id}` ignora `name`. A V160 ainda precisa igualar `unit.name` ao nome da organização nos dados que já existem.
- O Instagram da unidade sai da API e da tela (fica o da academia); a coluna fica até a limpeza.
- Modalidades: "ativa" passa a ser ativada na organização e oferecida na unidade; ativar já oferece e desativar retira, com a auditoria das duas. `PUT /units/{id}/modalities/{modalityId}` segue na API, sem tela.
- Os endereços antigos de Organização, Unidades, Unidade, Modalidades, Faixas Etárias, Termos e Permissões redirecionam, traduzindo `?aba=`.
- Casos visuais que saem a mais: `configuracoes-unidade-modalidades` e `configuracoes-unidade-modalidades-recusa` (a lista por unidade deixou de existir), com as 8 imagens. As outras referências de configurações mudam e são geradas na etapa 11.
- Testes removidos, porque a função saiu: `UnitModalitiesSection.test`, o nome em `ContactDataTest`, os casos de nome e de Instagram da unidade e o e2e de marcar modalidade na unidade. Convertidos: `UnitSettingsPage.test` virou `AcademyUnit.test`, `OrganizationSettingsPage.test` virou `AcademyOrganization.test`, o e2e `organizacao` virou `configuracoes-academia`, e o caso de `offeredUnits` de `ModalityIT` passa a provar "ativa" por academia.

Na etapa 8:

- Os filtros opcionais por unidade saíram das listas, dos relatórios, dos Inícios, da busca, do sino e do resumo de contas a pagar; `?unitId=` antigo na URL é ignorado. Continua só em `/billing/daily-receipts` e `/imports/*`, que o contrato ainda pede, e nos dados de criar e editar.
- O alcance continua só no código e nunca vira "todas": vínculo sem unidade não vê linhas, relatórios respondem 403, a agenda fica vazia. `GET /plans/{id}` passa a conferir o alcance de forma explícita.
- `GET /units/reachable` saiu; a tela usa `GET /units/current`.
- Saíram as permissões "Todas as unidades" e "Unidades" (33 → 31 linhas, na especificação, no CSV e na tela). O Início do Dono passa a conferir o perfil.
- Os testes de isolamento que esperavam 404 para `?unitId=` de outra organização passam a esperar 200 sem nenhum dado alheio, porque o parâmetro deixou de existir.
- A recusa de desativar modalidade traz só o nome da turma (antes "turma (unidade)").
- A aula experimental pública não repete o nome da academia: o cabeçalho mostra o endereço e o título da aba, só a academia.
- Testes removidos, porque a função saiu: `UnitReachableIT` (capa e unidade desativada passaram para `CurrentUnitRouteIT`), o filtro de unidade do Início do Dono, o caso de mais de 50 `unitId` em comprovantes, `reachable.msw.test` e os casos de tela e de MSW que só provavam o filtro, o nome ou a coluna de unidade.
- Caso visual que sai a mais: `professor-unidade-recusa`, com as 4 imagens.

Limitação conhecida (aceita pelo coordenador; levar ao corpo do PR): a conta de recebimento trocada que cair não gera aviso nem pode ser reconectada pela tela; os pagamentos pendentes dela esperam.

Na etapa 9:

- Nas telas, mensagens do servidor e e-mails: "Coordenador" vira "Dono", "Administrador" vira "Auxiliar", "organização" e "unidade" viram "academia", frase a frase. A tabela antes e depois foi entregue ao coordenador para revisão. Os códigos internos (`COORDINATOR`, `unit`, `{unidade}`) não mudam.
- D6: "Dono da Plataforma" no painel, "Professor Auxiliar" nas turmas e "Transferir para Outro Dono".
- As duas linhas de configurações da tabela de permissões ficariam com o mesmo nome: passam a "Dados e Regras da Academia" e "Nome, Marca e Redes da Academia", na tela e na especificação `02`.
- Aniversário: a mensagem termina em "Um abraço da equipe {nome}", para não depender do gênero do nome da academia. Pelo mesmo motivo, "desconectado em {nome}".
- Ficam com o nome antigo os rótulos da auditoria de funções que saíram (histórico legível) e os sinônimos da busca, que ninguém vê. `i18n/nomesAntigos.test.ts` guarda a lista e reprova o resto.
- O site público perde o cartão "Várias unidades".
- D9: o cabeçalho do termo passa a "Academia: …"; termos já aceitos guardam o texto da época. O endereço público gerado de um nome sem letras passa a `academia`.
- A especificação continua dizendo Coordenador, Administrador, organização e unidade nas regras (glossário de `00`); mudam só a tabela de permissões e o guia de textos.

Na etapa 10:

- V160: índice único `unit_one_per_organization`; `unit.name` passa a ser o nome da organização (`short_name`, o endereço público, não muda); com mais de uma unidade numa organização a migração para, informa só a quantidade e não muda nada.
- A V160 publica versões novas dos Termos e do acordo de dados (só os nomes), sem pedir novo aceite (D9). O cadastro usa sempre a versão em vigor, que passa a ser a 3 nos dois: os testes que enviavam a 2 foram ajustados.
- Seed com uma unidade por organização e uma conta de recebimento; algumas combinações de plano mudaram para não repetir. A homologação é recriada porque o seed mudou.
- Teste que usava segunda unidade para provar isolamento passa a usar outra academia ou vínculo sem unidade. Vínculo sem unidade continua sem alcançar nada.
- `PortalPayments`: saiu a recusa de "cobranças de academias diferentes", que não tem mais como acontecer (e quebraria a cobertura de 100% de pagamentos); o 409 saiu do contrato.
- Ficou código que não é mais alcançável (turma de outra unidade em turmas e recesso, `OUT_OF_REACH` na desativação de professor, restrição de identidade por `Teachers.inReach`, retirada parcial em `TeacherAccess`). O MSW passou a ter uma unidade depois da etapa 10 (abaixo).

Depois da etapa 10 (conferência do coordenador):

- As conferências de alcance no servidor, inclusive `OUT_OF_REACH` na desativação de professor, ficam: são a segunda barreira de permissão e não custam nada.
- Simplificação futura, fora deste item: a retirada parcial em `TeacherAccess` e a recusa de turma de outra unidade (turmas e recesso) não têm mais como acontecer com uma unidade por academia e ficam como estão.
- O mock e os testes do front têm uma unidade por academia, com o nome da academia; "Unidade Sul", "Unidade Norte" e professores com duas unidades saíram. Os ids e o endereço público (`unidade-centro`) não mudam.
- `OUT_OF_REACH` saiu do mock e dos testes: o servidor não consegue mais devolvê-lo (`Teachers.find` já responde 404 ao Auxiliar sem unidade; com unidade, as do professor estão dentro das dele). O tipo, o texto da tela e o contrato continuam, porque o servidor mantém o ramo. Pelo mesmo motivo saíram do mock a restrição de identidade do professor e a retirada parcial de acesso.
- Testes que só provavam situação que não existe mais saíram: "CA11: remoção parcial não fala em unidades nem em sessões" e o caso "quem dá aula fora do alcance" (`TeacherPanel.test`).

## 7. Telas que este item pode mudar

A issue muda a moldura (topo do menu lateral e do celular), então a lista é ampla:

- **Gestão (todas, pelo menu):** Início (Dono e Auxiliar), Alunos (lista, ficha, edição, cadastro rápido, matrícula), Professores, Auxiliares, Agenda, Turmas, Pedidos, Comunicados, Graduação, Cobranças (todas as abas e gavetas), Contas a pagar, Planos, Benefícios, Novidades, busca, sino, Minha conta.
- **Configurações:** Organização, Unidades, Nova unidade (sai), Unidade (todas as abas), Permissões, Assinatura, Dados e segurança.
- **Portal e Professor:** topo com o nome e a imagem da academia, e telas que citam unidade, organização ou papel.
- **Painel da plataforma:** telas que citam unidade ou papel.
- **Sem sessão:** site, cadastro, convite, escolha de vínculo, aula experimental e pagamento por link, onde houver texto trocado.
- **Vitrine:** `UnitMenu` vira a marca da academia, sem lista.

Casos visuais que saem: `configuracoes-unidades`, `configuracoes-unidade-nova`, `configuracoes-unidade-desativar`, `configuracoes-unidade-unica`, `moldura-celular-unidade`, `moldura-unidade-lista`, `alunos-cadastro-rapido-sem-unidade`, `aluno-transferir-modalidade` e `professor-unidade-recusa`. Imagens: só na etapa 11.

## 8. Prova

Os testes ficam para o CI do PR. Local, sobre a branch já mesclada com a `dev` (`0e96916f`): `test-compile`, `lint`, `typecheck` e `numeracao.sh` verdes.

Na etapa 10, o seed, a V160 (sucesso e falha) e o `referencia.sql` (duas vezes) rodaram num banco descartável. Depois mudaram duas frases do seed (`37` e `38`) e os testes; a prova dessas mudanças é o CI.

Rodada 1 do CI (PR #1320): 6 falhas no back-end, 27 no front, 11 no e2e, 1 na fumaça. Causas:

- `teste` (quase todas): esperavam o filtro `unitId`, o 404 dele, a coluna de unidade, a ordem antiga das abas ou `?aba=rules`.
- `produto`: dois cartões "Pagamento Online" na mesma aba (axe); o dos meios passa a "Meios do Pagamento Online".
- `mock`: unidade que não é da academia responde 404 na matrícula, como o servidor; o filtro de categoria de contas a pagar é recusado pela tabela do contrato.
- `pedidos-aprovar`: com linhas mais baixas, o cabeçalho fixo cobria o primeiro botão e a rolagem do clique fechava o menu; o teste centraliza a linha antes.
- Fumaça: a agenda passou a mostrar os eventos do seed, então a rota de evento responde 200 e saiu das exceções.

Referências visuais: tiradas do próprio job `visual` (mesma imagem do container, artefato `visual-diff`), porque a máquina local estava ocupada. A rodada seguinte do CI as confere.
