# 1318 — Graduação: um padrão por modalidade, pronto ao ligar

Origem: issue #1318. Branch: `item/1318-graduacao-padrao-por-modalidade`, sobre a `item/1268-uma-unidade-por-academia` (PR #1320).

Tempos: especificar 35 · construir 14 · verificar 0 (testes ficam para o CI) · entregar 0 (push e PR ficam com a sessão principal)

## 1. Objetivo

Ao ativar uma modalidade, a academia já recebe o padrão de graduação dela, com a graduação desligada. Ligar não obriga a mexer nos níveis: a janela mostra as cores e um aviso, e a edição fica atrás de "Personalizar níveis".

## 2. Requisitos

- RN-GRA-01: nove modalidades com padrão (Jiu-Jitsu, Judô, Karatê, Taekwondo, Muay Thai, Kickboxing, Capoeira, Luta Livre e Krav Magá); Kung Fu, MMA, Boxe, Wrestling e Defesa pessoal sem padrão. Topo do Jiu-Jitsu corrigido (20 níveis). Tabelas e fontes em "Padrões de graduação do catálogo" (`docs/especificacao/04-modalidades-e-graduacao.md`).
- RF-MOD-01: botão "Graduação" só no cartão da modalidade com níveis; sem níveis, "Criar graduação" no menu "⋯".
- RF-MOD-02: sequência, aviso, "Personalizar níveis", edição direta quando não há nível, lista única quando o agrupamento por idade mudaria a ordem, erro nunca escondido, segunda cor como ponta.

## 3. Critérios de aceite

1. Ativar cada uma das nove modalidades copia os níveis (nome, cores, graus, idades e ordem), com a graduação desligada (um caso por modalidade em IT).
2. As cinco sem padrão nascem sem níveis e sem botão no cartão.
3. O topo do Jiu-Jitsu é Vermelha e preta (49), Vermelha e branca (56) e Vermelha (66).
4. Padrão editado pelo painel, cópias das academias e graduações registradas não mudam com a migração.
5. "Personalizar níveis" abre a edição; erro de validação abre a edição, o grupo e a linha.
6. Ligar e salvar sem personalizar não muda a ordem (Judô e Karatê).
7. A especificação traz entidade, fonte, data e se é oficial, por modalidade.
8. Isolamento entre academias e entre perfis, e a ativação auditada.
9. Quatro estados, 360 px, axe nos dois temas, R1 a R15 e o padrão de rotas e telas.

## 4. Plano técnico

- `V164__graduation_defaults.sql`: insere o padrão das oito modalidades que ainda não têm nenhum nível; troca o topo do Jiu-Jitsu só se "Coral" e "Vermelha" estiverem intactas. A V20 não muda.
- `infra/seed/06-graduacao.sql`: o id do nível passa a levar a modalidade (antes, três modalidades com padrão colidiriam na mesma posição). Passa de 38 para 92 níveis.
- Nenhum código Java de produção muda: a cópia na ativação e os limites já existiam.
- Front: `mocks/graduationDefaults.ts` (fonte única do MSW), `GraduationDialog`, `LevelGroups`, `ModalitiesTab`, textos, e2e e casos visuais.
- Contrato (`docs/openapi.yaml`) sem mudança.

## 5. Tarefas

- [x] Etapa 1: especificação, decisões do canvas e este arquivo.
- [x] Etapa 2: migração, seed e testes do back-end (não compilado).
- [x] Etapa 3: mocks e testes que dependem deles.
- [x] Etapa 4: janela, cartão, cores, textos e testes de tela.
- [x] Etapa 5: e2e e casos visuais (sem imagens).

## 6. Decisões

Aprovadas pelo usuário (D1 em 30/12/2026).

- **D1.** O seed muda neste PR. No merge, o staging é apagado e recriado.
- **D2.** A janela nunca muda a ordem ao abrir e salvar: quando o agrupamento por idade mudaria a ordem salva, mostra uma lista só. Decidido ao abrir e em "Voltar ao padrão", não no meio da edição.
- **D3.** A migração só completa o que falta: padrão criado pelo painel e topo editado ficam como estão; cópias das academias não mudam.
- **D4 (muda o uso).** O Krav Magá segue o padrão de **uma federação só** (Federação Sul-Americana de Krav Maga); não há entidade única no Brasil.
- **D5 (muda o uso).** A idade mínima da Preta do Karatê (12) vem de **federação estadual** (Paulista), não da confederação.
- **D6.** Sem nenhum nível, "Criar graduação" abre a janela com a chave já ligada e a edição aberta, sem aviso nem "Personalizar níveis"; nada é gravado até salvar.
- Documento oficial da entidade lido: só Jiu-Jitsu (IBJJF), Judô (CBJ) e Kickboxing (WAKO). Os demais padrões vêm da melhor fonte encontrada (tabela na especificação).
- Construção: os dados da migração, do MSW e do IT foram gerados de uma tabela só e conferidos por programa contra o SQL do plano.

Decisões tomadas na construção:

- Erro num grupo recolhido reabre o grupo (e ele fica aberto enquanto a pessoa corrige).
- Os rótulos seguem as iniciais maiúsculas dos outros botões: "Personalizar Níveis" e "Criar Graduação".
- Os testes que usavam o Judô como modalidade sem padrão passam a usar o Wrestling.
- No teste visual, o cartão do Judô sem níveis (que deixou de existir) vira o do Boxe; o cenário "judo" existe para o caso da lista única.
- `GraduationDialog.test` CA13: os dados passam a chegar na ordem dos grupos (antes, o teste dependia de a janela reordenar, o que a D2 acabou).

## 7. Telas que este item pode mudar

- Configurações › Modalidades (cartões e janela de graduação), também no passo de modalidades do primeiro acesso.
- Painel da plataforma › Modalidades e a janela do padrão (20 níveis no Jiu-Jitsu e a ponta nas amostras).

## 8. Prova

- `npm run typecheck` (em `frontend/`, pela trava `pesada.sh`): passou.
- `npx eslint` nos arquivos do front alterados: passou.
- `bash infra/scripts/numeracao.sh`: passou.
- Dados da migração, do MSW e do IT comparados por programa com o SQL do plano: iguais.
- Java (compilação, `test`, `*IT`), Vitest, e2e, visual, build, migração num banco e imagens: não rodou local (máquina ocupada); fica para o CI. O Java foi só relido.

Referências visuais (nenhuma gerada):

- Mudam: `configuracoes-modalidades`, `modalidades-aviso`, `configuracoes-modalidade-desativar`, `configuracoes-modalidades-pedido`, `configuracoes-modalidades-graduacao`, `-graduacao-nivel`, `-graduacao-desligada`, `-administrador`, `plataforma-catalogo`, `plataforma-catalogo-graduacao`.
- Novas, ainda sem referência: `configuracoes-modalidades-graduacao-criar`, `configuracoes-modalidades-graduacao-judo`.
- Removidas: nenhuma.
- O Jiu-Jitsu do MSW passou de 5 para 20 níveis: conferir na suíte inteira do CI se outro caso muda.
