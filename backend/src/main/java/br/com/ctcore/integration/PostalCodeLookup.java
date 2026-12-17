package br.com.ctcore.integration;

import java.util.Optional;

/** Endereço pelo CEP (RN-MAT-25). Falha, lentidão ou CEP não achado: {@code Optional.empty()}, nunca exceção. */
public interface PostalCodeLookup {
    record Address(String street, String district, String city, String state) {}

    default boolean isEnabled() { return true; }
    /** {@code cep}: 8 dígitos, sem hífen. */
    Optional<Address> find(String cep);
}
