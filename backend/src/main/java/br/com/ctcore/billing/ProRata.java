package br.com.ctcore.billing;

/** RN-COB-02: valor dos dias avulsos, em centavos. Função pura. */
public final class ProRata {
    private ProRata() {}

    /**
     * Cada dia vale o valor do período dividido por 30 dias por mês, arredondado para baixo uma vez só, no fim; o total nunca passa de um mês.
     *
     * @param netCents valor do período já com o benefício
     * @param months meses do período (1 no plano mensal)
     * @param days dias cobrados
     */
    public static long cents(long netCents, int months, int days) {
        return Math.min(netCents / months, netCents * days / (30L * months));
    }
}
