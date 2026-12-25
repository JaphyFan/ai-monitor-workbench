FROM eclipse-temurin:21-jre-jammy@sha256:c49679030e6d840bd2ec87f6f0fe4bef44f788db4b80128c2b09f71563aa1a7f
WORKDIR /app
COPY target/business-service-0.1.0.jar service.jar
USER 10001
HEALTHCHECK --interval=4s --timeout=3s --retries=12 CMD ["bash","-ec","exec 3<>/dev/tcp/127.0.0.1/8080; printf 'GET /actuator/health/readiness HTTP/1.0\\r\\n\\r\\n' >&3; grep -q 'HTTP/1.[01] 200' <&3"]
ENTRYPOINT ["java","-jar","service.jar"]
