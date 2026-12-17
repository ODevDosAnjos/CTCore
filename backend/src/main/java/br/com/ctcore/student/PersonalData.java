package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.organization.HolderDocument;
import java.util.Locale;
import java.util.Set;

/** Validação de CPF e endereço, única para aluno e professor (RF-ALU-01, RF-PRO-03). */
public final class PersonalData {
    private static final Set<String> STATES = Set.of("AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR",
            "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO");

    public record Address(String postalCode, String street, String number, String complement, String district, String city, String state) {}

    private PersonalData() {}

    /** CPF só com dígitos (11, com dígitos verificadores); em branco vira null. */
    public static String cpf(String field, String raw) {
        try {
            String d = HolderDocument.normalize(raw);
            if (d != null && d.length() != 11) throw new IllegalArgumentException("CPF inválido");
            return d;
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException(field, e.getMessage());
        }
    }

    static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    static String required(String field, String value, int max) {
        String v = blank(value);
        if (v == null) throw new ApiValidationException(field, "obrigatório");
        if (v.length() > max) throw new ApiValidationException(field, "no máximo " + max + " caracteres");
        return v;
    }

    static String optional(String field, String value, int max) {
        String v = blank(value);
        if (v != null && v.length() > max) throw new ApiValidationException(field, "no máximo " + max + " caracteres");
        return v;
    }

    static String postal(String raw) {
        String postal = raw == null ? "" : raw.replaceAll("\\D", "");
        if (postal.length() != 8) throw new ApiValidationException("postalCode", "CEP inválido");
        return postal;
    }

    static String state(String raw) {
        String state = raw == null ? "" : raw.strip().toUpperCase(Locale.ROOT);
        if (!STATES.contains(state)) throw new ApiValidationException("state", "UF inválida");
        return state;
    }

    /** Endereço opcional: tudo em branco vira null; informado, vem completo (menos o complemento), e o primeiro campo que falta dá 400. */
    public static Address optionalAddress(String postalCode, String street, String number, String complement, String district, String city,
            String state) {
        if (blank(postalCode) == null && blank(street) == null && blank(number) == null && blank(complement) == null && blank(district) == null
                && blank(city) == null && blank(state) == null) return null;
        if (blank(postalCode) == null) throw new ApiValidationException("postalCode", "obrigatório");
        String postal = postal(postalCode);
        String st = required("street", street, 120), nr = required("number", number, 20);
        String cp = optional("complement", complement, 60), di = required("district", district, 80), ci = required("city", city, 80);
        if (blank(state) == null) throw new ApiValidationException("state", "obrigatório");
        return new Address(postal, st, nr, cp, di, ci, state(state));
    }
}
