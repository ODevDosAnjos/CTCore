package br.com.ctcore.imports;

import java.util.List;

/**
 * Tipos de importação e as colunas do modelo de cada um (especificação 19). O leitor da issue 153 usa a mesma lista. O nome da turma e o do plano são
 * gerados (RN-TUR-01, RN-PLA-07), e o dia de vencimento é o da unidade (RN-COB-01): nenhum deles é coluna.
 */
public enum ImportType {
    STUDENTS("alunos-e-responsaveis", "Nome", "CPF", "E-mail", "Telefone", "Nascimento", "CEP", "Logradouro", "Número", "Complemento", "Bairro", "Cidade", "Estado",
            "Sexo/gênero", "Nome do responsável", "CPF do responsável", "E-mail do responsável", "Telefone do responsável", "Modalidade", "Turma", "Nível", "Grau",
            "Plano"),
    OLD_DEBTS("dividas-antigas", "CPF do aluno", "Modalidade", "Referência", "Valor", "Vencimento original"),
    TEACHERS("professores", "Nome", "E-mail", "Telefone", "Modalidades", "Nível", "Grau"),
    CLASSES("turmas", "Modalidade", "Faixa etária", "Estilo", "Nível ou público", "Dias e horários", "Professor"),
    PLANS("planos", "Modalidade", "Faixa etária", "Valor", "Frequência"),
    GRADUATIONS("historico-de-graduacoes", "CPF do aluno", "Modalidade", "Nível", "Grau", "Data");

    private final String fileName;
    private final List<String> columns;

    ImportType(String fileName, String... columns) {
        this.fileName = fileName;
        this.columns = List.of(columns);
    }

    public String fileName() {
        return fileName;
    }

    public List<String> columns() {
        return columns;
    }
}
