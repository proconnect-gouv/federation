# logcli is kept for querying Loki: same binary as the former shell job.
FROM alpine:3.25.0 AS logcli
ARG LOGCLI_VERSION=3.0.0
ARG TARGETARCH=amd64
RUN apk add --no-cache curl unzip \
  && curl -fsSL "https://github.com/grafana/loki/releases/download/v${LOGCLI_VERSION}/logcli-linux-${TARGETARCH}.zip" -o /tmp/logcli.zip \
  && unzip /tmp/logcli.zip -d /tmp \
  && install -m 0755 "/tmp/logcli-linux-${TARGETARCH}" /usr/local/bin/logcli

FROM node:26.14.0-alpine

WORKDIR /var/www/app

COPY --from=logcli /usr/local/bin/logcli /usr/local/bin/logcli

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/npm-cache,id=statisticat-npm-cache,sharing=locked \
  --mount=type=tmpfs,target=/tmp \
  npm ci --omit=dev --cache=/npm-cache
COPY src ./src

ENTRYPOINT ["node"]
CMD ["src/jobs/s3-transfer.ts"]
