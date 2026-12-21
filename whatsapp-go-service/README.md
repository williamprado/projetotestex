# WhatsApp Go Service (whatsmeow)

Segunda engine WhatsApp do AtendZappy, baseada na biblioteca [whatsmeow](https://github.com/tulir/whatsmeow)
(licença **MPL-2.0**). Serve como **contingência/alternativa** à engine atual (Baileys/InfiniteAPI),
exposta como uma API HTTP simples consumida pelo `WhatsMeowProvider` do backend.

> **Status: fundação (Parte A).** Cobre sessão/persistência/multi-sessão, reconnect, envio de
> texto e mídia, grupos básicos, webhook de saída e auth por token. **Ainda não** implementa
> botões/listas/carrossel — esses dependem de montar protos interativos manualmente (whatsmeow
> não tem suporte nativo) e serão uma etapa seguinte. A integração no AtendZappy (rota de webhook
> de entrada + normalização para tickets) também é etapa posterior.

## Requisitos
- Go 1.25+
- **Sem CGO / sem gcc**: usa o driver SQLite puro-Go `modernc.org/sqlite`.

## Configuração
```bash
cp .env.example .env   # ajuste as variáveis
```
Variáveis: veja [.env.example](.env.example) — `PORT`, `SQLITE_PATH`, `API_TOKEN`,
`WEBHOOK_URL`, `WEBHOOK_TOKEN`, `LOG_LEVEL`.

## Build & run (local)
```bash
go build -o wa-service .
PORT=3001 API_TOKEN=seusegredo SQLITE_PATH=store.db ./wa-service
```
Ou direto: `go run .`

## Autenticação
Quando `API_TOKEN` está definido, todos os endpoints (exceto `/health`) exigem:
```
Authorization: Bearer <API_TOKEN>
```
(ou `X-API-Token: <API_TOKEN>`). Com `API_TOKEN` vazio o serviço fica aberto — **apenas para dev**.

## Endpoints

| Método | Rota | Descrição |
|---|---|---|
| GET  | `/health` | Liveness + nº de sessões (sem auth). |
| POST | `/session/start` | Inicia/cria sessão. Body: `{ "session": "id" }`. |
| GET  | `/session/qr?session=id` | Retorna o código QR pendente (texto). |
| GET  | `/session/status?session=id` | `connected` / `qr` / `disconnected`. |
| POST | `/session/logout` | Desloga e remove o mapeamento. Body: `{ "session": "id" }`. |
| POST | `/messages/send` | Texto. Body: `{ "session", "to", "text" }`. |
| POST | `/messages/media` | Mídia (ver abaixo). |
| GET  | `/groups?session=id` | Grupos participantes. |
| GET  | `/groups/{id}?session=id` | Metadados do grupo. |
| GET  | `/groups/{id}/members?session=id` | Participantes. |
| POST | `/groups/send` | Texto em grupo. Body: `{ "session", "to", "text" }`. |
| POST | `/groups/promote` · `/groups/remove` | Body: `{ "session", "group_id", "member_id" }`. |
| GET  | `/groups/invite?session=id&group_id=...` | Link de convite. |

### Envio de mídia
`POST /messages/media` — a mídia pode vir como **base64** (`data`) ou **URL** (`url`):
```json
{
  "session": "id",
  "to": "5581999999999",
  "mediaType": "image",          // image | video | audio | document (inferido do mimetype se omitido)
  "mimetype": "image/jpeg",      // opcional; detectado da URL/data URI quando possível
  "caption": "legenda",
  "filename": "foto.jpg",        // usado em document
  "url": "https://.../foto.jpg", // OU
  "data": "<base64 ou data:URI>",
  "ptt": false                   // áudio como mensagem de voz
}
```

## Teste rápido (smoke)
```bash
curl localhost:3001/health
# parear: POST /session/start, depois GET /session/qr e escanear o código
curl -H "Authorization: Bearer seusegredo" \
     -H "Content-Type: application/json" \
     -d '{"session":"teste","to":"55819XXXXXXXX","text":"oi"}' \
     localhost:3001/messages/send
```

## Persistência & multi-sessão
As credenciais ficam no SQLite (`SQLITE_PATH`). O serviço mantém uma tabela `am_session_map`
(`session_id → jid`) e, no boot, **reconecta automaticamente** todas as sessões já pareadas
(`RestoreSessions`). Cada `session` é um device independente → multi-sessão real.

## Webhooks de saída
Se `WEBHOOK_URL` estiver definido, eventos são enviados via `POST` com
`Authorization: Bearer <WEBHOOK_TOKEN>` e corpo `{ "session", "event", "data" }`.
Eventos: `pair_success`, `connected`, `disconnected`, `logged_out`, `message`, `receipt`.

## Notas
- **Botões/listas/carrossel**: não suportados nativamente pelo whatsmeow; exigirão construção
  manual de `InteractiveMessage`/`ButtonsMessage` via proto, com fallback honesto em texto.
- **Dockerfile**: o `Dockerfile` atual ainda assume o driver antigo (gcc/CGO). Como migramos para
  `modernc.org/sqlite` (puro-Go), ele pode ser simplificado (`CGO_ENABLED=0`, sem `gcc`) numa etapa
  posterior — não alterado aqui por estar fora do escopo desta fundação.
