package br.com.ctcore.storage;

import static org.assertj.core.api.Assertions.*;

import br.com.ctcore.isolation.Scopes;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

/** Armazenamento real compatível com S3 (mesma imagem do docker-compose). */
class S3FileStorageIT {

    static S3FileStorage storage;
    static S3FileStorage shortLived;
    static final HttpClient HTTP = HttpClient.newHttpClient();
    static final UUID A = UUID.randomUUID(), B = UUID.randomUUID();

    @BeforeAll
    static void start() {
        var props = new StorageProperties();
        props.setEndpoint(br.com.ctcore.organization.OrganizationBase.storageEndpoint());
        storage = new S3FileStorage(props);
        storage.ensureBucket();
        storage.ensureBucket(); // idempotente
        var shortProps = new StorageProperties();
        shortProps.setEndpoint(props.getEndpoint());
        shortProps.setUrlExpiry(java.time.Duration.ofSeconds(4)); // folga para o 200 em máquina lenta; o vencimento é esperado a partir da emissão
        shortLived = new S3FileStorage(shortProps);
    }

    static HttpResponse<String> get(String url) throws Exception {
        return HTTP.send(HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    static byte[] bytes(String s) { return s.getBytes(StandardCharsets.UTF_8); }

    @Test
    @DisplayName("RN-ORG-03: grava na pasta da organização e serve por URL temporária assinada")
    void storesUnderOrganizationFolderAndServesByTemporarySignedUrl() throws Exception {
        try (var ignored = Scopes.open(A, null)) {
            storage.put("foto.png", bytes("conteudo-a"), "image/png");
            var url = storage.readUrl("foto.png");
            assertThat(url).contains("/org/" + A + "/foto.png").contains("X-Amz-Signature=").contains("X-Amz-Expires=300");
            var ok = get(url);
            assertThat(ok.statusCode()).isEqualTo(200);
            assertThat(ok.body()).isEqualTo("conteudo-a");
        }
    }

    @Test
    @DisplayName("RN-ORG-03: recusa URL vencida ou com assinatura alterada")
    void refusesExpiredAndTamperedUrls() throws Exception {
        try (var ignored = Scopes.open(A, null)) {
            storage.put("termo.pdf", bytes("pdf"), "application/pdf");
            var issued = java.time.Instant.now();
            var url = shortLived.readUrl("termo.pdf");
            assertThat(get(url).statusCode()).isEqualTo(200);
            long wait = java.time.Duration.between(java.time.Instant.now(), issued.plusMillis(5500)).toMillis();
            if (wait > 0) Thread.sleep(wait);
            assertThat(get(url).statusCode()).isEqualTo(403);

            var tampered = storage.readUrl("termo.pdf").replaceFirst("X-Amz-Signature=(.)", "X-Amz-Signature=" + "0".repeat(1) + "$1");
            assertThat(get(tampered).statusCode()).isEqualTo(403);
        }
    }

    @Test
    @DisplayName("RN-ORG-03: outra organização nunca alcança o arquivo")
    void anotherOrganizationNeverReachesTheFile() throws Exception {
        try (var ignored = Scopes.open(A, null)) {
            storage.put("segredo.txt", bytes("a"), "text/plain");
        }
        try (var ignored = Scopes.open(B, null)) {
            assertThatThrownBy(() -> storage.readUrl("segredo.txt")).isInstanceOf(FileStorage.NotFound.class);
            assertThatThrownBy(() -> storage.delete("segredo.txt")).isInstanceOf(FileStorage.NotFound.class);
            for (var bad : new String[]{"../" + A + "/segredo.txt", "org/" + A + "/segredo.txt", "a/b", "a\\b", ".."}) {
                assertThatThrownBy(() -> storage.readUrl(bad)).isInstanceOf(IllegalArgumentException.class);
                assertThatThrownBy(() -> storage.delete(bad)).isInstanceOf(IllegalArgumentException.class);
            }
        }
        try (var ignored = Scopes.open(A, null)) {
            assertThat(get(storage.readUrl("segredo.txt")).body()).isEqualTo("a");
            storage.delete("segredo.txt");
            assertThatThrownBy(() -> storage.readUrl("segredo.txt")).isInstanceOf(FileStorage.NotFound.class);
        }
    }

    @Test
    @DisplayName("#335: a listagem datada traz só o prefixo, na organização, com a data do armazenamento")
    void listsWithModificationDate() {
        try (var ignored = Scopes.open(A, null)) {
            storage.put("datado-1.txt", bytes("a"), "text/plain");
            storage.put("outro.txt", bytes("b"), "text/plain");
            var files = storage.listDated("datado-");
            assertThat(files).extracting(FileStorage.StoredFile::name).containsExactly("datado-1.txt");
            assertThat(files.get(0).modifiedAt()).isNotNull();
            assertThat(storage.list("datado-")).containsExactly("datado-1.txt");
        }
        try (var ignored = Scopes.open(B, null)) {
            assertThat(storage.listDated("datado-")).isEmpty();
        }
    }

    @Test
    @DisplayName("RN-ORG-03: recusa arquivo vazio ou acima do limite sem criar objeto")
    void refusesEmptyAndOversizedFilesAndCreatesNothing() {
        try (var ignored = Scopes.open(A, null)) {
            assertThatThrownBy(() -> storage.put("vazio.bin", new byte[0], "application/octet-stream"))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> storage.put("grande.bin", new byte[FileStorage.MAX_BYTES + 1], "application/octet-stream"))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> storage.readUrl("vazio.bin")).isInstanceOf(FileStorage.NotFound.class);
            assertThatThrownBy(() -> storage.readUrl("grande.bin")).isInstanceOf(FileStorage.NotFound.class);
            storage.put("exato.bin", new byte[FileStorage.MAX_BYTES], "application/octet-stream");
            assertThat(storage.readUrl("exato.bin")).contains("exato.bin");
        }
    }

    @Test
    @DisplayName("RF-ACE-04: arquivo da conta fica em account/<id>/, é lido pela URL assinada, apagado e não escapa da pasta")
    void storesAccountFilesInTheirOwnFolder() throws Exception {
        storage.putAccountFile(A, "photo.png", bytes("conta-a"), "image/png"); // sem organização no contexto
        var url = storage.accountFileUrl(A, "photo.png");
        assertThat(url).contains("/account/" + A + "/photo.png").contains("X-Amz-Signature=");
        assertThat(get(url).body()).isEqualTo("conta-a");
        assertThat(get(storage.accountFileUrl(B, "photo.png")).statusCode()).isEqualTo(404);
        for (var bad : new String[]{"../" + B + "/photo.png", "account/" + B + "/photo.png", "a\b", ".."}) {
            assertThatThrownBy(() -> storage.putAccountFile(A, bad, bytes("x"), "image/png")).isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> storage.accountFileUrl(A, bad)).isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> storage.deleteAccountFile(A, bad)).isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> storage.putAccountFile(A, "big.png", new byte[FileStorage.MAX_BYTES + 1], "image/png"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(storage.getAccountFile(A, "photo.png")).isEqualTo(bytes("conta-a"));
        assertThatThrownBy(() -> storage.getAccountFile(B, "photo.png")).isInstanceOf(FileStorage.NotFound.class);
        assertThatThrownBy(() -> storage.getAccountFile(B, "../" + A + "/photo.png")).isInstanceOf(IllegalArgumentException.class);
        storage.deleteAccountFile(A, "photo.png");
        storage.deleteAccountFile(A, "photo.png"); // idempotente
        assertThat(get(url).statusCode()).isEqualTo(404);
        assertThatThrownBy(() -> storage.getAccountFile(A, "photo.png")).isInstanceOf(FileStorage.NotFound.class);
    }

    @Test
    @DisplayName("RN-ORG-03: sem organização no contexto, toda operação é negada")
    void deniesEveryOperationWithoutOrganization() {
        assertThatThrownBy(() -> storage.put("x.png", bytes("x"), "image/png")).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> storage.readUrl("x.png")).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> storage.delete("x.png")).isInstanceOf(AccessDeniedException.class);
    }
}
