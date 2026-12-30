# 24 · Check-in (presença)

Entrega 1 · Depende de: 06, 08, 20 · Código: CHK

## Objetivo

Deixar a academia saber quem veio treinar, em poucos toques, no celular do professor. É uma função que a academia liga se quiser (RN-ORG-18); desligada, nada aparece. (Decisão do dono de 29/12/2026.)

## Dados

- **Presença:** aula, aluno, quem marcou, quando, origem (professor ou gestão).
- **Pessoa sem cadastro:** aula, primeiro nome (opcional), quem marcou, quando, situação (Aberta, Resolvida) e como foi resolvida.

## Regras

- **RN-CHK-01.** Começa **só com o professor marcando**: o titular, o auxiliar ou o substituto do dia, na tela da aula. A gestão também marca e corrige. O aluno não marca a própria presença por enquanto. (Decisão do dono de 29/12/2026.)
- **RN-CHK-02.** A lista traz os alunos da turma (principal e outros horários), em ordem alfabética, com foto e nome. Um toque marca, outro desmarca, e cada toque já fica gravado. "Marcar todos" vale para quem está na lista. Aluno de outra turma entra pela busca por nome, só entre os alunos ativos na modalidade da aula, e aparece como "De outra turma". Marcar duas vezes não duplica. (Detalhes: decisão do agente.)
- **RN-CHK-03.** O professor marca de 30 minutos antes do início até o fim do dia seguinte; a gestão corrige até 30 dias depois, com auditoria. Aula cancelada não recebe presença; cancelar uma aula que já tem presença mostra o aviso antes. (Decisão do agente, 29/12/2026.)
- **RN-CHK-04.** **"Pessoa sem cadastro".** Quando alguém treina sem estar no sistema, o professor toca neste botão, com o primeiro nome se souber. A gestão recebe a notificação na hora e o item fica no "Precisa de atenção" com três saídas: Enviar link de cadastro (`20`), Nova matrícula ou "Já resolvido". Serve para a academia não deixar o cadastro para depois, já que o vencimento é o dia do cadastro (RN-MAT-03). Não se pede telefone, CPF nem foto. (Decisão do dono de 29/12/2026.)
- **RN-CHK-05.** Aluno bloqueado ou pausado aparece na lista com o aviso neutro "Peça para falar com a recepção". O professor nunca vê dívida, valor nem motivo, e o sistema não impede de marcar: quem decide é a academia. (Decisão do dono de 29/12/2026.)
- **RN-CHK-06.** Aula experimental marcada aparece na mesma lista, e marcar presença nela é o mesmo que "Compareceu" (`20`).
- **RN-CHK-07.** A presença **informa e não decide**: não muda cobrança, não bloqueia, não encerra, não aprova nem sugere graduação (RN-GRA-02).
- **RN-CHK-08.** A presença faz parte dos dados do aluno: sai em "Baixar meus dados", é anonimizada junto com ele (`03`) e nunca vira anotação de saúde. O nome da pessoa sem cadastro é apagado em 30 dias. (Decisão do agente, 29/12/2026.)

## Requisitos

- **RF-CHK-01.** Painel da aula, no portal do professor e na Agenda da gestão: "Marcar presença", com a contagem "12 de 18", a busca de aluno de outra turma e "Pessoa sem cadastro". Feito primeiro para o celular, com alvos grandes.
- **RF-CHK-02.** Ficha do aluno: últimas presenças e a data da última vez que veio, para a gestão e para o professor que pode abrir a ficha.
- **RF-CHK-03.** Início da gestão, no "Precisa de atenção": pessoas sem cadastro.

## Pronto quando

- O professor marca uma turma de 20 alunos pelo celular em menos de um minuto, sem sair da tela da aula.
- Com a função desligada, nenhuma tela, rota nem aviso fala de presença, e o que foi marcado antes volta ao religar.
- Um professor não marca presença em aula de turma que não é dele, nem de outra academia.
- Marcar presença não muda nenhuma cobrança.
