package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-ACE-17: account_session has one writer and one door. Reads the source, so a new way in fails here before it reaches a screen. */
class SessionDoorTest {
    private static final String HOW = "RN-ACE-17: sessão só abre por AuthService.open, que pede o código a quem tem as duas etapas. "
            + "Caminho novo passa por ele, entra nesta lista e ganha um caso em TwoFactorDoorIT.";
    private static final Pattern FIELD = Pattern.compile("\\bSessionService\\s+(\\w+)\\s*[;,)=]");

    private static List<Path> sources() throws IOException {
        try (Stream<Path> files = Files.walk(Path.of("src/main/java"))) {
            return files.filter(f -> f.toString().endsWith(".java")).sorted().toList();
        }
    }

    /** File name once per match. */
    private static List<String> where(String regex) throws IOException {
        List<String> found = new ArrayList<>();
        for (Path file : sources()) {
            Pattern.compile(regex).matcher(Files.readString(file)).results().forEach(m -> found.add(file.getFileName().toString()));
        }
        return found;
    }

    @Test
    @DisplayName("RN-ACE-17: CA14: só SessionService grava sessão, só AuthService a abre e só AuthController entrega o cookie")
    void oneDoor() throws IOException {
        assertThat(where("(?i)insert\\s+into\\s+account_session\\b")).as(HOW).containsExactly("SessionService.java");
        // AuthService twice: after the right code and, without it, only on a trusted computer (RN-ACE-31).
        assertThat(where("\\bcreateAfterCode\\b")).as(HOW)
                .containsExactly("AuthService.java", "AuthService.java", "SessionService.java", "SessionService.java");
        assertThat(where("\\bSessionCookie\\s*(\\.|::)\\s*create\\b")).as(HOW).containsExactly("AuthController.java");
        // The renewal of GET /auth/session gives an open session its cookie again; it opens nothing.
        assertThat(where("\\bSessionCookie\\s*(\\.|::)\\s*renew\\b")).as(HOW).containsExactly("AuthController.java");
        List<String> creators = new ArrayList<>();
        for (Path file : sources()) {
            String text = Files.readString(file);
            FIELD.matcher(text).results().map(m -> m.group(1)).distinct().forEach(name -> Pattern.compile("\\b" + name + "\\s*(\\.|::)\\s*create\\b")
                    .matcher(text).results().forEach(m -> creators.add(file.getFileName().toString())));
        }
        assertThat(creators).as(HOW).containsExactly("AuthService.java");
    }

    @Test
    @DisplayName("RN-ACE-31: quem grava a senha de uma conta está nesta lista, que já encerra os computadores confiáveis")
    void passwordWriters() throws IOException {
        // AccountService.firstPassword e InviteService só atingem conta sem senha, que não tem computador confiável.
        assertThat(where("(?i)update\\s+account\\s+set\\s+[^\"]*?password_hash\\s*="))
                .as("Caminho novo que troca a senha encerra a confiança (TrustedComputers.revokeAll, direto ou por SessionService.endAll) e entra aqui.")
                .containsExactlyInAnyOrder("AccountErasure.java", "AccountService.java", "AuthService.java", "AuthService.java", "InviteService.java",
                        "PlatformAccountRecovery.java");
    }

    @Test
    @DisplayName("RN-ACE-17: CA14: as rotas que respondem com sessão ou bilhete são estas cinco")
    void routes() throws IOException {
        String[] parts = Files.readString(Path.of("src/main/java/br/com/ctcore/identity/AuthController.java")).split("@(Get|Post|Put|Patch|Delete)Mapping\\(");
        List<String> opening = new ArrayList<>();
        for (int i = 1; i < parts.length; i++) {
            if (Pattern.compile("\\b(answer|started)\\(").matcher(parts[i]).find()) opening.add(parts[i].substring(0, parts[i].indexOf(')')));
        }
        assertThat(opening).as(HOW).containsExactlyInAnyOrder("\"/login\"", "\"/login/two-factor\"", "\"/invitations/{code}/accept\"", "\"/password-reset/{code}\"", "\"/login/code\"");
    }
}
