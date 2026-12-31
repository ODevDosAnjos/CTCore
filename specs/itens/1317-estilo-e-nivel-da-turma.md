# 1317 — Turma: separar Estilo, por modalidade, de Nível ou público

Origem: issue #1317 (decisão do dono de 30/12/2026). Branch: `item/1317-estilo-e-nivel-da-turma`, a partir da branch da #1268 (PR #1320, aberto) já com a `dev` até a V159.

Tempos: não medidos

## 1. Objetivo

O campo único "variação" da turma vira dois campos opcionais: **Estilo**, com a lista de cada modalidade, e **Nível ou público**, igual para todas. Os dois entram no nome gerado.

Fora do escopo: estilo mudando plano ou graduação, cadastro de estilos pela academia ou pela plataforma, e Garra de Águia e Choy Lay Fut na lista (ficam como sugestão ao dono).

## 2. Requisitos

- RN-MOD-05 (reescrita): dois campos opcionais; a lista de estilos é fixa no sistema, por modalidade; sem estilo, o campo não aparece.
- RN-TUR-01 (ajustada): "Modalidade · Faixa · Estilo · Nível ou público · dias e hora", cada parte só quando houver.
- RF-TUR-03: a janela de turma tem os dois campos. RF-MOD-01: sai a nota sobre variações.
- O servidor e o banco recusam estilo de outra modalidade e nível fora da lista.
- As turmas existentes são migradas sem nome ativo repetido na academia.

## 3. Critérios de aceite

- CA1: a janela só oferece os estilos da modalidade escolhida e esconde o campo quando não há nenhum.
- CA2: o servidor recusa estilo de outra modalidade (400 no campo `style`).
- CA3: a migração leva cada valor antigo ao campo certo, sem nome ativo repetido na academia.
- CA4: o nome gerado é o mesmo no servidor, na tela e na migração.
- CA5: as rotas alteradas têm teste de isolamento entre academias e entre perfis.
- CA6: a tela tem os quatro estados, funciona a 360 px, passa no axe nos dois temas e segue R1 a R15 e o padrão de rotas e telas.

## 4. Plano

Plano aprovado fora do repositório. Migração `V163__class_style_and_level.sql` (V161, V162 e V164 reservadas para itens em paralelo).

- Tabela global `modality_style` (modalidade, código, nome, posição), só de leitura para a aplicação, com os 29 estilos da issue.
- `training_class`: entram `style` (chave estrangeira composta com a modalidade) e `level` (check com os cinco valores); sai `variation`.
- API: a linha e a ficha da turma devolvem `style` e `level` como `{code, name}`; a criação e a edição enviam só o código; `GET /classes/options` traz os estilos de cada modalidade e a lista de níveis.
- Casos de nome compartilhados em `backend/src/test/resources/class-names.json`, lidos pelo teste do servidor e pelo do front (entrou na lista `front_reads` de `infra/scripts/changed-areas.sh`).

## 5. Tarefas

- [x] Etapa 1: especificação, decisão 89 em `docs/auditoria/decisoes-canvas.md` e a lista de estilos com a fonte de cada modalidade.
- [x] Etapa 2: migração, servidor, contrato, seed e testes Java. **Não compilado.**
- [x] Etapa 3: janela de turma, textos, rótulos da auditoria, mocks e testes do front.
- [x] Etapa 4: teste e2e, caso visual novo e seleção de testes do CI. **Imagens de referência não geradas.**

## 6. Decisões

Aprovadas pelo usuário no plano:

- **D1:** a lista de estilos fica numa tabela (`modality_style`), não só no código, para o banco recusar estilo de outra modalidade.
- **D2:** fica a lista exata da issue, com 29 estilos. Sugestão ao dono, não incluída: Garra de Águia e Choy Lay Fut no Kung Fu (o regulamento da IWUF do 10º Mundial de Kungfu, de 30/12/2024, lista os dois).
- **D3:** o seed muda neste item; o staging é apagado e recriado no merge.
- **D4:** na migração, a turma ativa cujo nome novo já existe ganha o sufixo " (2)"; nenhuma é desativada e nenhum aluno é movido.
- **D5:** sai da especificação a nota sobre variações (a tela já não a mostrava).

Técnicas:

- Os nomes na API e no banco são `style` e `level`.
- Os rótulos de estilo e de nível vêm do servidor; a tela não tem cópia da lista.
- A auditoria grava o texto ("Shotokan"), não o código.
- A janela curta (titular inativo) mantém a grade antiga, para não mudar a referência `turma-titular-inativo`.
- Alias `ms` para `modality_style` nas consultas, para não confundir com o das subconsultas de horário.

Fontes das listas:

| Modalidade | Fonte | Tipo |
| --- | --- | --- |
| Jiu-Jitsu | IBJJF, página de uniformes (`ibjjf.com/uniform`) | oficial |
| Kickboxing | regras da WAKO de 04/05/2022, art. 1 (cópia em `kickboxing.fi`) | oficial |
| Wrestling | regras da UWW de janeiro de 2026 (`cdn.uww.org`) | oficial |
| Kung Fu | regulamento da IWUF de 30/12/2024 e página de modalidades da CBKW; "Shaolin do Norte" só por imprensa (Catraca Livre, 11/02/2009) | parte oficial |
| Capoeira | registro da Roda de Capoeira (IPHAN e UNESCO) cita Angola e Regional; Contemporânea por artigo acadêmico (revista Ágora, UFES, 2020) | secundária |
| Karatê | Wikipédia (o site da WKF recusou o acesso) | secundária |
| Taekwondo | Wikipédia | secundária |
| Boxe | imprensa (CNN Brasil, 30/09/2025) | secundária |

## 7. Telas que este item pode mudar

- Nova turma e Editar turma (`/turmas/nova`, `/turmas/:id/editar`).
- Telas que só exibem o nome gerado da turma: nenhuma muda de desenho.
- Auditoria: rótulos "Estilo" e "Nível ou Público" no lugar de "Variação".

Casos visuais: mudam `turma-nova` e `turma-editar`; novo `turma-nova-estilo`; nenhum sai.

## 8. Prova

Rodou:

- `npm run typecheck` → sem erro.
- `npx eslint` nos arquivos `.ts` e `.tsx` alterados → sem erro.
- `bash infra/scripts/numeracao.sh` → sem número repetido.
- `bash infra/scripts/changed-areas.test.sh` → passou.
- `docs/openapi.yaml` lido como YAML → sem erro.
- Coleta de campos e códigos de `auditoriaCampos.test.ts`, repetida num script sem Vitest → nenhum campo nem código sem rótulo.
- Lista de estilos do mock comparada com a da migração por script → iguais, 29 estilos.

Não rodou local; fica para o CI: compilação Java, testes Maven (unitários e `*IT`), a migração num banco, Vitest, build, e2e, teste visual e imagens. As referências de `turma-nova`, `turma-editar` e `turma-nova-estilo` ainda precisam ser geradas; até lá o job `visual` reprova esses casos.
