package br.com.ctcore.storage;

import br.com.ctcore.isolation.OrganizationContext;
import java.net.URI;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.checksums.RequestChecksumCalculation;
import software.amazon.awssdk.core.checksums.ResponseChecksumValidation;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

/** Adaptador S3 (D1): objetos em {@code org/<organizationId>/<nome>} e {@code account/<accountId>/<nome>}, leitura só por URL SigV4 temporária. */
public class S3FileStorage implements FileStorage {

    private final StorageProperties props;
    private final S3Client client;
    private final S3Presigner presigner;

    public S3FileStorage(StorageProperties props) {
        this.props = props;
        var credentials = StaticCredentialsProvider.create(AwsBasicCredentials.create(props.getAccessKey(), props.getSecretKey()));
        var region = Region.of(props.getRegion());
        var pathStyle = S3Configuration.builder().pathStyleAccessEnabled(true).build();
        this.client = S3Client.builder().endpointOverride(URI.create(props.getEndpoint())).region(region)
                .credentialsProvider(credentials).serviceConfiguration(pathStyle)
                // Armazenamentos compatíveis nem sempre aceitam os checksums adicionais do SDK novo.
                .requestChecksumCalculation(RequestChecksumCalculation.WHEN_REQUIRED)
                .responseChecksumValidation(ResponseChecksumValidation.WHEN_REQUIRED).build();
        this.presigner = S3Presigner.builder().endpointOverride(URI.create(props.getEndpoint())).region(region)
                .credentialsProvider(credentials).serviceConfiguration(pathStyle).build();
    }

    /** Cria o bucket se não existir. */
    public void ensureBucket() {
        try {
            client.headBucket(b -> b.bucket(props.getBucket()));
        } catch (NoSuchBucketException e) {
            client.createBucket(b -> b.bucket(props.getBucket()));
        } catch (S3Exception e) {
            if (e.statusCode() != 404) throw e;
            client.createBucket(b -> b.bucket(props.getBucket()));
        }
    }

    private static String key(String name) {
        var organizationId = OrganizationContext.organizationId();
        if (organizationId == null) throw new AccessDeniedException("No organization in context");
        FileStorage.checkName(name);
        return "org/" + organizationId + "/" + name;
    }

    private static String accountKey(UUID accountId, String name) {
        FileStorage.checkName(name);
        return "account/" + Objects.requireNonNull(accountId) + "/" + name;
    }

    private String presign(String key) {
        var get = GetObjectRequest.builder().bucket(props.getBucket()).key(key).build();
        return presigner.presignGetObject(GetObjectPresignRequest.builder()
                .signatureDuration(props.getUrlExpiry()).getObjectRequest(get).build()).url().toString();
    }

    private void requireExists(String key, String name) {
        try {
            client.headObject(b -> b.bucket(props.getBucket()).key(key));
        } catch (NoSuchKeyException e) {
            throw new NotFound(name);
        } catch (S3Exception e) {
            if (e.statusCode() == 404) throw new NotFound(name);
            throw e;
        }
    }

    @Override
    public void put(String name, byte[] content, String contentType) {
        var key = key(name);
        FileStorage.checkSize(content);
        client.putObject(b -> b.bucket(props.getBucket()).key(key).contentType(contentType), RequestBody.fromBytes(content));
    }

    @Override
    public byte[] get(String name) {
        var key = key(name);
        try {
            return client.getObjectAsBytes(b -> b.bucket(props.getBucket()).key(key)).asByteArray();
        } catch (NoSuchKeyException e) {
            throw new NotFound(name);
        }
    }

    @Override
    public String readUrl(String name) {
        var key = key(name);
        requireExists(key, name);
        return presign(key);
    }

    @Override
    public List<String> list(String prefix) {
        return listDated(prefix).stream().map(StoredFile::name).toList();
    }

    @Override
    public List<StoredFile> listDated(String prefix) {
        var full = key(prefix);
        int folder = full.length() - prefix.length();
        return client.listObjectsV2Paginator(b -> b.bucket(props.getBucket()).prefix(full)).contents().stream()
                .map(o -> new StoredFile(o.key().substring(folder), o.lastModified())).toList();
    }

    @Override
    public void putAccountFile(UUID accountId, String name, byte[] content, String contentType) {
        var key = accountKey(accountId, name);
        FileStorage.checkSize(content);
        client.putObject(b -> b.bucket(props.getBucket()).key(key).contentType(contentType), RequestBody.fromBytes(content));
    }

    @Override
    public byte[] getAccountFile(UUID accountId, String name) {
        var key = accountKey(accountId, name);
        try {
            return client.getObjectAsBytes(b -> b.bucket(props.getBucket()).key(key)).asByteArray();
        } catch (NoSuchKeyException e) {
            throw new NotFound(name);
        }
    }

    @Override
    public String accountFileUrl(UUID accountId, String name) {
        return presign(accountKey(accountId, name));
    }

    @Override
    public void deleteAccountFile(UUID accountId, String name) {
        var key = accountKey(accountId, name);
        client.deleteObject(b -> b.bucket(props.getBucket()).key(key));
    }

    @Override
    public void delete(String name) {
        var key = key(name);
        requireExists(key, name);
        client.deleteObject(b -> b.bucket(props.getBucket()).key(key));
    }
}
