package br.com.ctcore.integration.real;

import br.com.ctcore.integration.PostalCodeLookup;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Optional;

/** Adaptador real do CEP (RN-MAT-25). Qualquer falha, lentidão (3 s) ou resposta com "erro" vira vazio. Não loga o CEP nem a resposta. */
public class HttpPostalCodeLookup implements PostalCodeLookup {

    public static final String DEFAULT_BASE_URL = "https://viacep.com.br/ws";
    private static final Duration LIMIT = Duration.ofSeconds(3);
    private static final ObjectMapper JSON = new ObjectMapper();

    private final String baseUrl;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(LIMIT).build();

    public HttpPostalCodeLookup(String baseUrl) {
        this.baseUrl = baseUrl == null || baseUrl.isBlank() ? DEFAULT_BASE_URL : baseUrl.replaceAll("/+$", "");
    }

    @Override
    public Optional<Address> find(String cep) {
        try {
            var request = HttpRequest.newBuilder(URI.create(baseUrl + "/" + cep + "/json/")).timeout(LIMIT).GET().build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) return Optional.empty();
            JsonNode n = JSON.readTree(response.body());
            if (n == null || !n.isObject() || n.has("erro")) return Optional.empty();
            String street = n.path("logradouro").asText("");
            String district = n.path("bairro").asText("");
            String city = n.path("localidade").asText("");
            String state = n.path("uf").asText("");
            if (city.isBlank() || state.isBlank()) return Optional.empty();
            return Optional.of(new Address(street, district, city, state));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        } catch (Exception e) {
            return Optional.empty();
        }
    }
}
