# syntax=docker/dockerfile:1
FROM node:24-alpine AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY vite.config.ts tsconfig*.json ./
COPY src ./src
COPY public ./public
RUN npm run check && npm run build

FROM alpine:3.23 AS pocketbase
ARG TARGETARCH
WORKDIR /download
RUN apk add --no-cache ca-certificates curl unzip
RUN set -eux; \
    case "$TARGETARCH" in \
      amd64) hash=1dbea1b01eb3dfe64953513859d01e759c96650c4e3264fa4eecd54b769382e4 ;; \
      arm64) hash=570baa1c45d2fb92fc0073582b945ca0ece03cbf9837ccabf49a222f99dd02e3 ;; \
      *) echo 'Supported architectures: amd64, arm64'; exit 1 ;; \
    esac; \
    curl -fsSL "https://github.com/pocketbase/pocketbase/releases/download/v0.40.5/pocketbase_0.40.5_linux_${TARGETARCH}.zip" -o pocketbase.zip; \
    echo "$hash  pocketbase.zip" | sha256sum -c -; \
    unzip pocketbase.zip pocketbase LICENSE.md

FROM alpine:3.23 AS runtime
RUN apk add --no-cache ca-certificates tzdata && addgroup -g 10001 frame && adduser -D -u 10001 -G frame frame
WORKDIR /pb
COPY --from=pocketbase /download/pocketbase ./pocketbase
COPY --from=pocketbase /download/LICENSE.md ./POCKETBASE_LICENSE.md
COPY --from=frontend /app/dist ./pb_public
COPY pb_hooks ./pb_hooks
COPY --from=frontend /app/src/lib/meteocons/mono ./pb_hooks/lib/meteocons/mono
COPY pb_migrations ./pb_migrations
RUN mkdir pb_data && chown -R frame:frame /pb
USER frame
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD wget -q -O /dev/null http://127.0.0.1:8080/api/health || exit 1
CMD ["./pocketbase", "serve", "--http=0.0.0.0:8080", "--dir=/pb/pb_data", "--publicDir=/pb/pb_public", "--hooksDir=/pb/pb_hooks", "--migrationsDir=/pb/pb_migrations", "--hooksWatch=false", "--hooksPool=4"]
