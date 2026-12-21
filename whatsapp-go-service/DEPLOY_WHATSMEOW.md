# Deploy da engine WhatsMeow (Fase 6)

Guia de subida do serviço Go como **canal alternativo/contingência** no AtendZappy.
A engine principal (Baileys) segue intacta; whatsmeow é **escolha manual por conexão**.

---

## 1. Imagem

O CI `whatsmeow-build.yml` publica `williamwilmer10/atendzappy-whatsmeow:latest`
sempre que `whatsapp-go-service/**` muda no `main`. Build local (opcional):

```bash
cd whatsapp-go-service
docker build -t williamwilmer10/atendzappy-whatsmeow:latest .
docker push williamwilmer10/atendzappy-whatsmeow:latest
```

Build 100% puro-Go (`CGO_ENABLED=0`, `modernc.org/sqlite`) — sem gcc.

## 2. Volume de sessões (Swarm)

As sessões whatsmeow persistem em SQLite no volume `atendzappy_whatsmeow`
(montado em `/data`). Crie o volume externo **antes** do deploy:

```bash
docker volume create atendzappy_whatsmeow
```

## 3. Variáveis — os 3 pares que PRECISAM casar

O backend e o serviço Go compartilham 2 segredos. Se divergirem, tudo dá 401.

| Backend (atendzappy_backend)  | Serviço Go (atendzappy_whatsmeow) | Papel                                   |
|-------------------------------|-----------------------------------|-----------------------------------------|
| `WHATSMEOW_URL`               | — (é o DNS interno do serviço)    | onde o backend chama o Go               |
| `WHATSMEOW_API_TOKEN`         | `API_TOKEN`                       | auth das chamadas backend → Go          |
| `WHATSMEOW_WEBHOOK_TOKEN`     | `WEBHOOK_TOKEN`                   | auth do webhook Go → backend            |
| —                             | `WEBHOOK_URL`                     | `https://apichat.../webhook/whatsmeow`  |

Gere tokens fortes e **troque os placeholders** `troque-por-um-token-forte-*`
no `atendzappy_stack.yml` (dois lugares cada token). Ex.: `openssl rand -hex 24`.

## 4. Migrations

O deploy do backend roda `npx sequelize db:migrate` no `command`. As migrations
da Fase VoIP são **aditivas** (colunas `Plans.useWhatsmeowVoip` e
`CallProviderSettings.whatsmeowVoipEnabled`, ambas default `false`). Nenhuma
empresa ganha acesso automático.

## 5. Deploy

Atualize a stack pela **API do Portainer** (não `docker stack deploy` direto —
senão vira "Limited" na UI). Ver skill `/portainer-deploy`.

---

## Roteiro de QA — ponta a ponta

> Pré: imagem publicada, volume criado, os 2 tokens casando, stack no ar.
> `GET https://apichat.../` responde; o serviço Go **não** é exposto pelo Traefik
> (só a rede interna) — teste o health por dentro do container.

**T0 — Serviço no ar**
`docker exec` no container whatsmeow → `wget -qO- http://127.0.0.1:3001/health`
→ `{"status":"ok","sessions":N}`. No Swarm, o healthcheck deve ficar `healthy`.

**T1 — Criar conexão + parear (Fase 3)**
Canais → nova conexão **whatsapp_whatsmeow** → salvar → botão **QR Code** →
o QR aparece (polling `/whatsmeow/:id/qr`) → escanear no celular de teste →
status vira **CONNECTED** no painel (webhook `pair_success/connected`).
Logs backend: `[WHATSMEOW_WEBHOOK] connection_event ... event=pair_success`.

**T2 — Receber mensagem → ticket (Fase 2)**
Enviar mensagem de outro número para o número pareado → aparece um **ticket**
com o texto; nos logs `[WHATSMEOW_WEBHOOK] message_persisted`. Se houver
gatilho de fluxo por "mensagem recebida", ele dispara.

**T3 — Enviar texto (Fase 1)**
Responder o ticket pelo atendimento → a mensagem chega no celular de teste.

**T4 — Enviar mídia**
Enviar imagem/documento pelo ticket → chega no celular (o backend manda
base64/URL ao Go).

**T5 — Grupos (Fase 1b)**
Numa conexão whatsmeow, listar grupos / enviar em grupo pelas telas de
Gestão de Grupos → funciona pelas rotas `/groups/*` do serviço Go.

**T6 — Reinício não perde sessão**
Reiniciar o serviço whatsmeow → `RestoreSessions()` reconecta as sessões
pareadas (SQLite no volume). A conexão volta a CONNECTED sem novo QR.

**T7 — VoIP (gated, Opção A)**
Plano com **WhatsMeow VoIP = Sim** + conexão whatsmeow CONNECTED → ícone de
telefone com provider `whatsmeow` → hoje retorna **501** ("áudio ainda não
liberado"). Isso é o esperado até o PR de áudio do fork. Sem o módulo no
plano → **403**.

---

## Quando o áudio existir (ligar o VoIP no futuro)

1. Subir o módulo `voip/` do fork `williamprado/whatsmeow` (Go module separado)
   dentro do serviço, com `POST /call/start`.
2. Trocar os `501` de `WhatsmeowVoipProviderService.ts` pela chamada real.
3. Ligar `CallProviderSettings.whatsmeowVoipEnabled` da empresa.
4. **Nunca** validar em produção antes de conta descartável — risco de ban
   alto (crypto de engenharia reversa). O pin de produção da whatsmeow **não**
   deve ser tocado.
