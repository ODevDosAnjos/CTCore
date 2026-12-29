# 1292 — Endereço do aluno opcional

Origem: issue #1292. Branch: `item/1292-endereco-do-aluno-opcional`.
Tempos: especificar 0 (plano aprovado antes) · construir 25 · verificar 55 (regressão 55, a maior parte em fila da trava, 1 rodada) · entregar 0 (push e PR ficam com a sessão principal)

## 1. Objetivo

O endereço deixa de travar a matrícula, a edição e o contato pelo portal. Quem não tem endereço não fica com "Cadastro incompleto".

**Depende do PR #1262**, que traz a RN-ALU-01 nova ("o endereço é opcional e não gera selo nem pendência") e ainda não entrou na `dev`.

Fora do escopo: regra do endereço do professor e da unidade; CPF, e-mail e celular; migração, seed e restrição no banco; os achados da seção 7.

## 2. Requisitos

- R1 (RN-ALU-01): tudo em branco é aceito no cadastro, na nova matrícula, na edição e no contato do portal, e grava as sete colunas nulas.
- R2: informado, o endereço vem completo (só o complemento é opcional). O primeiro campo que falta dá 400 na gestão e 422 no portal; a tela marca todos.
- R3: um endereço gravado só some quando a pessoa deixa tudo em branco (ou usa "Limpar Endereço") e salva. A auditoria grava `address: "alterado"`, sem o valor.
- R4 (RN-ALU-09, RF-ALU-02): a falta de endereço não gera selo, não entra no filtro nem no "Precisa de atenção". CPF, e-mail ou responsável financeiro faltando continuam gerando.
- R5: "Mesmo endereço de" usa um aluno do responsável que tenha endereço; sem nenhum, `address` nulo e o botão não aparece. Quem pode ver o e-mail e o celular do responsável não muda.
- R6: sem endereço, nenhuma tela, termo ou recibo mostra linha vazia, vírgula solta ou "null".

## 3. Critérios de aceite

- CA1 (R1): adulto e menor sem endereço são cadastrados (201), com as colunas nulas e sem `address` na auditoria.
- CA2 (R2): só CEP, só complemento e endereço sem um campo obrigatório são recusados e nada muda.
- CA3 (R3): salvar o endereço como está não grava nada; em branco apaga, na gestão e no portal; perfil, sessão e academia alheios não apagam.
- CA4 (R4): selos e Inícios do Coordenador e do Administrador conforme R4.
- CA5 (R5): irmão sem endereço não quebra a tela nem esconde o endereço do outro.
- CA6 (R1, R6): matrícula sem endereço vai até o termo aceito no portal e o recibo.
- CA7: telas a 360 px, com axe nos dois temas.

## 4. Plano técnico

- Servidor: `StudentRegistration.personal` usa `PersonalData.optionalAddress` (o mesmo do professor); `Students.sealPredicate` sem `street`; `StudentGuardians.lookup` prefere aluno com endereço e devolve `address` nulo.
- Front: `components/forms/address.ts` reúne a validação e o corpo, usado na Nova matrícula, em Editar aluno e em Editar Contato. Na matrícula o bloco fica recolhido em "Adicionar Endereço".
- Contrato e MSW: os seis campos saem de `required` e ficam anuláveis; o MSW passa a validar o endereço também no `POST /students`.
- Migração: nenhuma (as colunas são anuláveis desde a V106).

## 5. Tarefas

- [x] T1: servidor (R1, R2, R4, R5).
- [x] T2: telas e tradução (R1 a R3, R5, R6).
- [x] T3: contrato e MSW.
- [x] T4: testes (CA1 a CA7).

## 6. Decisões

Aprovadas pelo usuário no plano, todas na opção recomendada:

- D1: endereço parcial é recusado (tudo ou nada). Alternativa: aceitar parcial.
- D2: na matrícula, recolhido em "Adicionar Endereço". Alternativa: campos sempre abertos.
- D3: botão "Limpar Endereço", porque o CEP preenche quatro campos sozinho.
- D4: o portal entra, para o mesmo dado não ter duas regras.
- D5: sem restrição no banco.

Da construção:

- D6: "Limpar Endereço" fica em cada tela, não em `AddressFields`, para a vitrine e o formulário do professor não mudarem.
- D7: na matrícula, o bloco é remontado só quando "Mesmo endereço de" preenche um endereço em branco, para não repetir a consulta de CEP de quem já digitou.
- D8: `docs/especificacao` não muda neste item.
- D9 (na revisão): **o CEP que já estava no campo ao abrir a tela não é consultado.** Antes, abrir Editar aluno consultava o CEP e trocava rua, bairro, cidade e UF gravados pelos do serviço, e salvar sem tocar gravava a troca (reproduzido: "Rua Um, Centro, Rio, RJ" virava "Praça da Sé, Sé, São Paulo, SP"). O defeito é anterior ao item, mas quebrava "salvar sem tocar não altera o endereço". A correção é em `usePostalCode`, então vale também para Editar professor. Mudar o CEP continua consultando.

**Pendência para quando o #1262 entrar:** acrescentar à RN-ALU-01: "Informado, o endereço vem completo (só o complemento é opcional); deixar tudo em branco apaga o endereço gravado."

## Telas que este item pode mudar

- Alunos › Nova matrícula, etapa 1: o endereço vira o bloco recolhido "Adicionar Endereço". O bloco só aparece depois dos dados válidos, por isso o caso `matricula-aluno` não muda.
- Alunos › Editar (`aluno-editar`): "(Opcional)", frase de ajuda e "Limpar Endereço"; os campos mostram o endereço gravado, sem a troca pelo do CEP (D9).
- Portal › Editar Contato (`portal-editar-contato`): idem.

## 7. Achados fora do escopo (não corrigidos)

1. Aluno adulto sem CPF (cadastro rápido) não consegue salvar o contato no portal: o 422 vem no campo `cpf`, que a janela não mostra.

Para saber: `PUT` sem os campos de endereço passa a apagar (antes dava erro); o número de "Cadastros incompletos" cai depois da publicação; o boleto real (#184) pode exigir endereço de quem paga.

## Prova

Sem a mudança (testes novos sobre o código anterior):

- Back-end, os 8 ITs do item: 82 testes, 11 falhas, todas nos casos novos ou alterados.
- Front: 16 testes novos ou alterados falham, e `address.test.ts` não resolve o módulo.
- "Mesmo endereço de" com endereço nulo: `TypeError: Cannot read properties of null (reading 'replace')`.

Com a mudança:

| Comando | Resultado |
|---|---|
| `mvnw test` | 382 testes, 0 falhas |
| `mvnw verify` só com `StudentRegistrationIT`, `StudentEditIT`, `PortalProfileIT`, `StudentSealsIT`, `StudentQuickRegistrationIT`, `EnrollmentNewStudentIT`, `AdministratorHomeIT`, `CoordinatorHomeIT` | 82 testes, 0 falhas |
| `npm run lint`, `npm run typecheck`, `npm run build` | passam |
| `npm run test:estrutura` | 1060 testes, 0 falhas |
| `npx vitest run` (formulários, alunos, `MyDataTab`, MSW de alunos, edição, portal, matrícula e professores) | 511 testes, 0 falhas |
| `npx vitest run src/mocks src/features/{account,portal,teachers,quick-registration}` | 1208 testes, 0 falhas |
| `npm run e2e:full -- matricula.spec.ts portal-minhas-informacoes.spec.ts ficha.spec.ts` | 28 passam e 2 falham, os dois casos novos sem endereço (faltava o clique em "Adicionar" na etapa 2 do teste) |
| `npm run e2e:full -- matricula.spec.ts`, depois do ajuste do teste | 10 de 10 |
| `npm run test:visual:docker -- --update-snapshots -g "aluno-editar\|portal-editar-contato"` | 8 referências regeradas, abertas e conferidas uma a uma |
| `npm run test:visual:docker -- -g "aluno-editar\|portal-editar-contato\|matricula-\|ficha-aluno" --workers=2` | 88 passam |

Ambiente: sem Java na máquina (Maven num contêiner com JDK 21); Node 26, e não 24; o Chromium do Playwright foi instalado na primeira execução do e2e.

Depois da correção do CEP (D9), a tabela acima não foi repetida. Rodaram:

- Vitest dos formulários, de alunos e de professores: 133 testes, 0 falhas.
- `npm run lint` e `npm run typecheck`: passam.
- Visual com `--update-snapshots` em `aluno-editar` e `professor-editar`: só as 4 de `aluno-editar` mudaram, abertas e conferidas.

O resto fica para o CI, por decisão do usuário em 29/12/2026.

Não rodaram: suíte inteira do front, `test:cov`, `verify` completo, `e2e` inteiro, suíte visual inteira e fumaça (ficam para o CI).
