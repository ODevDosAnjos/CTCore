package br.com.ctcore.integration;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.simulated.SimulatedPostalCodeLookup;
import org.junit.jupiter.api.Test;

class PostalCodeLookupTest {
    private final PostalCodeLookup lookup = new SimulatedPostalCodeLookup();

    @Test
    void knownCepGivesTheFourFieldsAndUnknownIsEmpty() {
        assertThat(lookup.find("01001000")).contains(new PostalCodeLookup.Address("Praça da Sé", "Sé", "São Paulo", "SP"));
        assertThat(lookup.find("00000000")).isEmpty();
        assertThat(lookup.find(null)).isEmpty();
    }
}
