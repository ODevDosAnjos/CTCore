package br.com.ctcore.integration.simulated;

import br.com.ctcore.integration.PostalCodeLookup;
import java.util.Map;
import java.util.Optional;

/** Tabela fixa e pequena, com os CEPs do {@link SimulatedMapLocator}; o mesmo conteúdo do handler MSW. */
public class SimulatedPostalCodeLookup implements PostalCodeLookup {

    private static final Map<String, Address> TABLE = Map.of(
            "01001000", new Address("Praça da Sé", "Sé", "São Paulo", "SP"),
            "20040020", new Address("Rua da Assembleia", "Centro", "Rio de Janeiro", "RJ"),
            "30130010", new Address("Avenida Afonso Pena", "Centro", "Belo Horizonte", "MG"),
            "80010000", new Address("Rua XV de Novembro", "Centro", "Curitiba", "PR"),
            "90010000", new Address("Rua dos Andradas", "Centro Histórico", "Porto Alegre", "RS"));

    @Override
    public Optional<Address> find(String cep) {
        return Optional.ofNullable(cep == null ? null : TABLE.get(cep));
    }
}
