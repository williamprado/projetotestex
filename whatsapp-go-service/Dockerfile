## ============================================================================
## WhatsApp Go Service (whatsmeow) — engine de contingência do AtendZappy
## Build 100% puro-Go (CGO desligado): usa modernc.org/sqlite, sem gcc/musl.
## ============================================================================

FROM golang:1.25-alpine AS builder

WORKDIR /app

ENV CGO_ENABLED=0 \
    GOOS=linux

# Cache de dependências: baixa antes de copiar o código.
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN go build -trimpath -ldflags="-s -w" -o whatsapp-service .

## --- Runtime enxuto ---------------------------------------------------------
FROM alpine:3.20

WORKDIR /app

# ca-certificates: TLS de saída (webhook + WhatsApp). tzdata: fuso Brasília.
RUN apk add --no-cache ca-certificates tzdata wget \
    && adduser -D -u 10001 appuser

COPY --from=builder /app/whatsapp-service /app/whatsapp-service

# Sessões persistem no volume montado em /data.
ENV SQLITE_PATH=/data/store.db \
    PORT=3001 \
    TZ=America/Sao_Paulo
RUN mkdir -p /data && chown -R appuser:appuser /data /app

USER appuser
EXPOSE 3001

# /health é isento de auth — serve de healthcheck do Swarm.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -qO- http://127.0.0.1:3001/health || exit 1

CMD ["./whatsapp-service"]
