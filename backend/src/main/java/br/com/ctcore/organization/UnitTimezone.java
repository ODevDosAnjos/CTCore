package br.com.ctcore.organization;

/** #921 (D3): o fuso da unidade vem do estado do endereço, deduzido pelas faixas do CEP; sem CEP, o de Brasília. */
final class UnitTimezone {
    private static final String BRASILIA = "America/Sao_Paulo";

    private UnitTimezone() {}

    /** CEP com os 8 dígitos (como sai de {@link ContactData#validated()}) ou nulo. */
    static String of(String cep) {
        if (cep == null) return BRASILIA;
        int n = Integer.parseInt(cep);
        if (n >= 69_900_000 && n <= 69_999_999) return "America/Rio_Branco"; // AC
        if (n >= 69_000_000 && n <= 69_899_999 || n >= 76_800_000 && n <= 76_999_999 // AM, RR, RO
                || n >= 78_000_000 && n <= 79_999_999) return "America/Manaus"; // MT, MS
        if (n >= 53_990_000 && n <= 53_999_999) return "America/Noronha";
        return BRASILIA;
    }
}
