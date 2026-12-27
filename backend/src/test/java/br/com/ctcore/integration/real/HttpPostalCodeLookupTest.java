package br.com.ctcore.integration.real;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.PostalCodeLookup;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** O fornecedor é simulado por um servidor local (RNF-39). */
class HttpPostalCodeLookupTest {
    private HttpServer server;
    private volatile int status;
    private volatile String body;
    private volatile long delayMs;
    private HttpPostalCodeLookup lookup;

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", ex -> {
            try { Thread.sleep(delayMs); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
            byte[] out = body.getBytes(StandardCharsets.UTF_8);
            try {
                ex.sendResponseHeaders(status, out.length);
                ex.getResponseBody().write(out);
            } catch (java.io.IOException ignored) {
                // o cliente desistiu (lentidão)
            }
            ex.close();
        });
        server.start();
        lookup = new HttpPostalCodeLookup("http://127.0.0.1:" + server.getAddress().getPort() + "/ws");
        status = 200;
        delayMs = 0;
    }

    @AfterEach
    void stop() { server.stop(0); }

    @Test
    void successGivesTheFourFields() {
        body = "{\"cep\":\"01001-000\",\"logradouro\":\"Praça da Sé\",\"bairro\":\"Sé\",\"localidade\":\"São Paulo\",\"uf\":\"SP\"}";
        assertThat(lookup.find("01001000")).contains(new PostalCodeLookup.Address("Praça da Sé", "Sé", "São Paulo", "SP"));
    }

    @Test
    void errorFlagServerErrorAndGarbageAreEmpty() {
        body = "{\"erro\":\"true\"}";
        assertThat(lookup.find("00000000")).isEmpty();
        status = 500;
        body = "{}";
        assertThat(lookup.find("01001000")).isEmpty();
        status = 200;
        body = "<html>";
        assertThat(lookup.find("01001000")).isEmpty();
    }

    @Test
    void slowSupplierGivesUpAfterThreeSeconds() {
        body = "{\"logradouro\":\"x\",\"localidade\":\"y\",\"uf\":\"SP\"}";
        delayMs = 3600;
        long t0 = System.nanoTime();
        assertThat(lookup.find("01001000")).isEmpty();
        assertThat((System.nanoTime() - t0) / 1_000_000).isLessThan(3500);
    }

    @Test
    void unreachableSupplierIsEmpty() {
        server.stop(0);
        assertThat(lookup.find("01001000")).isEmpty();
    }
}
