package br.com.ctcore.api.error;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * RNF-61: a tela que quebrou no front fica no log, com o traceId da requisição, para o código mostrado ser achado.
 * Só os dois campos em formato fixo (sem texto livre nem endereço com código ou dado pessoal). Não lê nem grava dado.
 */
@RestController
public class ClientErrorController {

    private static final Logger log = LoggerFactory.getLogger(ClientErrorController.class);

    record ClientError(
            @NotNull @Pattern(regexp = "^[A-Za-z0-9/:_-]{1,100}$") String screen,
            @NotNull @Pattern(regexp = "^[A-Za-z]{1,40}$") String error) {}

    @PostMapping("/api/v1/client-errors")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void report(@Valid @RequestBody ClientError body) {
        log.warn("Client screen error: screen={} error={}", body.screen(), body.error());
    }
}
