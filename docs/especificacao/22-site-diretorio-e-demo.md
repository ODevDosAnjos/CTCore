# 22 · Site da plataforma e diretório

Entrega 1 (diretório incluído) · Fase 22 · Depende de: 18, 20 · Código: SIT, DIR, DEM

## Objetivo

Vender a plataforma, mostrar o sistema por dentro ao dono de academia e ajudar alunos a encontrarem academias parceiras.

## Site

- **RN-SIT-01.** Só existe o site da plataforma. Nenhuma organização tem site próprio.
- **RN-SIT-02.** Páginas: Início, Funcionalidades, Preços, Academias (diretório), Conheça o sistema (RN-SIT-09), Cadastro, Contato (com o canal de privacidade), Termos de uso, Política de privacidade, Conferir recibo.
- **RN-SIT-03.** Preço aberto: o valor mensal único da assinatura, igual para toda academia, o que está incluído (toda a equipe, todos os alunos, responsáveis e professores, sem limite) e o botão "Conheça o sistema". O valor é o da tabela de preços (RN-ASS-20), lido quando a página abre: o preço programado passa a aparecer na data de início (fuso de Brasília), sem publicar o site de novo, e nunca antes dela. Sem resposta do servidor, a página diz que não conseguiu carregar, com "Tentar de novo" e o e-mail do suporte, e nunca mostra um valor antigo ou de reserva. A descrição para buscadores e a prévia ao compartilhar o link não trazem valor. (Issue 1146.) O reembolso de 7 dias não aparece como argumento de venda. (Alterado em 29/12/2026: preço único, sem vaga de Administrador.)
- **RN-SIT-04.** Conteúdo fixo, mantido pela equipe no repositório, com textos separados do layout.
- **RN-SIT-05.** Páginas pré-renderizadas, com título, descrição e imagem para buscadores e prévia ao compartilhar o link. O site não carrega código da gestão nem do portal e mostra a primeira parte em até 2,5 segundos no celular.
- **RN-SIT-06.** Login, gestão e portal (`app.`) não são indexados. Fora de produção, nem o site é indexado.
- **RN-SIT-07.** Métricas de uso anônimas, sem cookies (Plausible ou Umami), no site e na gestão; sem banner de cookies. O portal do aluno não tem rastreamento.
- **RN-SIT-08.** O domínio é registrado em nome da empresa da plataforma.
- **RN-SIT-09.** Página **"Conheça o sistema"**: mostra o ctcore por dentro, no lugar de uma demonstração. Um bloco por assunto (matricular um aluno, cobrar, receber, dar aula, avisar, ver o dinheiro do mês, o que o aluno vê no celular), cada um com uma frase do problema que resolve, as imagens das telas de verdade e a explicação curta de como funciona. As imagens usam só dados fictícios e são refeitas quando a tela muda. Tem o botão "Criar minha academia" e, depois, um vídeo curto. Entra com a reformulação do site. (Decisão do dono de 29/12/2026.)

## Diretório de academias

O mapa das academias que usam o ctcore faz parte da reformulação do site (decisão do dono de 29/12/2026) e é construído junto com ela.

- **RN-DIR-01.** "Encontre uma academia parceira perto de você", em `ctcore.com.br/academias`.
- **RN-DIR-02.** Aparece só a unidade que ligou "Aparecer no diretório" (desligado por padrão) e cuja organização está com assinatura Ativa ou Cortesia, e não foi ocultada pela plataforma.
- **RN-DIR-03.** Busca por CEP, cidade ou localização do aparelho (com permissão), com filtro de modalidade e faixa etária. Resultado em lista com mapa, ordenado por distância. Sem academia por perto, a página diz isso e mostra as mais próximas, com a distância; nunca um mapa vazio.
- **RN-DIR-04.** Cada resultado: foto de capa da unidade (sem foto, o logo), logo, nome da organização e da unidade, bairro, distância, apresentação da unidade, horário de funcionamento, Instagram da unidade (ou o da organização), modalidades, horários das turmas ativas (grade normal da semana) e, com consentimento, professores com foto, faixa e apresentação (na 1.0 os professores não aparecem, RN-PRO-04, decisão do dono de 10/12/2026). Sem preços, sem alunos, sem telefone ou e-mail de professor.
- **RN-DIR-05.** Um botão só, "Agendar aula experimental", que abre a escolha da turma e do horário (RN-AEX-03) e registra a origem "mapa". O mapa não oferece matrícula: o cadastro de aluno depende do link que a academia gera (RN-AUT-01). (Decisão do dono de 29/12/2026; antes havia também "Quero me matricular".)
- **RN-DIR-06.** Link discreto "Denunciar" em cada resultado (`17`).
- **RN-DIR-07.** O diretório usa uma consulta pública que devolve só os campos mostrados.

## Demonstração

- **RN-DEM-01.** **Retirado** (29/12/2026): não haverá demonstração. A página "Conheça o sistema" (RN-SIT-09) mostra o sistema no lugar dela.
- **RN-DEM-02.** **Retirado** (29/12/2026): saiu com a demonstração.
- **RN-DEM-03.** **Retirado** (29/12/2026): saiu com a demonstração.
- **RN-DEM-04.** **Retirado** (29/12/2026): saiu com a demonstração.
- **RN-DEM-05.** **Retirado** (29/12/2026): saiu com a demonstração.
- **RN-DEM-06.** **Retirado** (29/12/2026): saiu com a demonstração.
- **RN-DEM-07.** **Retirado** (29/12/2026): saiu com a demonstração.
- **RN-DEM-08.** **Retirado** (29/12/2026): saiu com a demonstração.

## Pronto quando

- Uma unidade com assinatura suspensa some do diretório no mesmo dia.
- As imagens de "Conheça o sistema" batem com as telas atuais e não mostram nenhum dado real.
- Nenhuma página do app aparece em buscadores.
