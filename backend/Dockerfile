# Imagem do back-end (#11). Contexto = raiz do repositório: docker build -f backend/Dockerfile -t ctcore-backend . Configuração só por variável de ambiente (DB_HOST, POSTGRES_*, ...).
# Registro das imagens base; image-build.sh troca por um espelho quando ele recusa (#1193).
ARG BASE_REGISTRY=public.ecr.aws/docker/library
FROM ${BASE_REGISTRY}/eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY backend/.mvn .mvn
COPY backend/mvnw backend/pom.xml ./
# sed: checkout no Windows pode trazer mvnw com CRLF
RUN sed -i 's/\r$//' mvnw && chmod +x mvnw && ./mvnw -B -q dependency:go-offline
COPY backend/src src
RUN ./mvnw -B -q package -DskipTests && mv target/ctcore-backend-*.jar app.jar

FROM ${BASE_REGISTRY}/eclipse-temurin:21-jre
RUN useradd --system --uid 10001 --no-create-home ctcore && mkdir /logs && chown ctcore /logs
COPY --from=build /src/app.jar /tmp/app.jar
# #956: jar extraído (app.jar + lib/) em /app, o formato que o CDS (Class Data Sharing) exige.
RUN java -Djarmode=tools -jar /tmp/app.jar extract --destination /app && rm /tmp/app.jar
WORKDIR /app
# #956: rodada de treino no build. Sobe o contexto do Spring sem banco (Flyway desligado; o pool só conecta no primeiro uso)
# e sai logo depois do refresh, gravando em app.jsa as classes carregadas. A chave das duas etapas é só de treino, gerada aqui.
RUN LOG_DIR=/tmp/cds-logs java -XX:ArchiveClassesAtExit=app.jsa -Dspring.context.exit=onRefresh -Dspring.flyway.enabled=false \
      -Dctcore.security.two-factor-key="$(head -c 32 /dev/zero | base64)" -Dmanagement.server.port=0 -Dserver.port=0 \
      -jar app.jar && rm -rf /tmp/cds-logs && test -s app.jsa
# #671: a fonte única do seed de homologação (CTCORE_SEED_DIR, padrão /app/seed).
COPY infra/seed /app/seed
USER ctcore
ENV LOG_DIR=/logs
# 8080: API; 8081: gestão (health e métricas), não publicar para a internet.
EXPOSE 8080 8081
# #956: com o app.jsa a JVM carrega as classes já prontas e a API sobe mais rápido; se o arquivo não servir, a JVM sobe sem ele.
ENTRYPOINT ["java", "-XX:SharedArchiveFile=app.jsa", "-jar", "app.jar"]
