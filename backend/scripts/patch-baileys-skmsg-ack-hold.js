#!/usr/bin/env node
// Applies the "NACK hold" fix to @whiskeysockets/baileys (InfiniteAPI).
//
// Problem (production evidence, 07/12/2026, conexão "Wilmer" id=68):
//   a sessão fecha a cada ~50 min com `Stream Errored (ack)` e, entre um
//   fechamento e outro, NENHUMA mensagem chega ao vivo — tudo só é entregue
//   em bloco no reconnect (mensagens de horas antes aparecendo de uma vez).
//
//   O `<stream:error><ack class="message" type="media" id="..."/></stream:error>`
//   sempre nomeia uma mensagem de GRUPO que falhou ao decriptar por
//   "Received message with old counter" / "Key used already or never filled"
//   (sender-key skmsg defasada). O fork responde a essa mensagem com
//   NACK 496 (`SignalErrorOldCounter`) e o catch-all com NACK 500
//   (`UnhandledError`). O servidor do WhatsApp NÃO considera NACK como
//   "entregue": a mensagem fica pendente na fila da sessão, o servidor
//   segura todas as mensagens novas (inclusive conversas 1:1) atrás dela e,
//   ~50 min depois, derruba o stream. No reconnect a mesma mensagem volta,
//   falha de novo, é NACKada de novo — ciclo infinito.
//
//   Como a chave do remetente só se recompõe com um SKDM novo dentro da
//   fila (que está parada), o NACK cria um deadlock auto-sustentável.
//
// Fix: para mensagens comprovadamente irrecuperáveis (old counter em skmsg e
// falha de decriptação/sessão corrompida no catch-all) responder ACK simples,
// sem código de erro — o servidor considera entregue, libera a fila e as
// mensagens seguintes voltam a fluir. A mensagem perdida já era impossível de
// decriptar (a chave local não acompanha o counter) e fica registrada no log.
'use strict';
const fs = require('fs');
const path = require('path');

const TARGET = path.join(
  __dirname, '..', 'node_modules', '@whiskeysockets', 'baileys',
  'lib', 'Socket', 'messages-recv.js'
);

if (!fs.existsSync(TARGET)) {
  console.error('[patch-baileys-skmsg-ack-hold] File not found:', TARGET);
  process.exit(1);
}

let content = fs.readFileSync(TARGET, 'utf8');
if (content.includes('\r\n')) content = content.replace(/\r\n/g, '\n');
const nl = '\n';

const MARKER = 'skmsg sender-key stale: ack now to release the server queue';

// ── Hunk 1: sender-key defasada em mensagem de grupo (skmsg) ────────────────
const SKMSG_BEFORE = [
  "                        if (encChild?.attrs?.type === 'skmsg') {",
  "                            logger.warn({ msgId: msg.key?.id, remoteJid: msg.key?.remoteJid, error: stubError }, 'skmsg sender-key stale: NACK 496 to stop retry loop (waiting for fresh SKDM)');",
  '                            await sendMessageAck(node, NACK_REASONS.SignalErrorOldCounter);',
  '                            acked = true;',
  '                            return;',
  '                        }'
].join(nl);

const SKMSG_AFTER = [
  "                        if (encChild?.attrs?.type === 'skmsg') {",
  "                            // ACK simples (sem código de erro): o servidor trata NACK como",
  "                            // 'ainda não entregue', segura a sessão inteira e derruba o stream",
  "                            // a cada ~50 min (ver cabeçalho do patch).",
  "                            logger.warn({ msgId: msg.key?.id, remoteJid: msg.key?.remoteJid, error: stubError }, 'skmsg sender-key stale: ack now to release the server queue (waiting for fresh SKDM)');",
  '                            await sendMessageAck(node);',
  '                            acked = true;',
  '                            return;',
  '                        }'
].join(nl);

// ── Hunk 2: catch-all do handleMessage ──────────────────────────────────────
const CATCH_BEFORE = [
  '            if (!acked) {',
  "                await sendMessageAck(node, NACK_REASONS.UnhandledError).catch(ackErr => logger.error({ ackErr }, 'failed to ack message after error'));",
  '            }'
].join(nl);

const CATCH_AFTER = [
  '            if (!acked) {',
  '                // Falha de decriptação/sessão corrompida é irrecuperável: NACK mantém a',
  '                // mensagem pendente e trava a fila inbound da sessão (ver cabeçalho do',
  '                // patch). ACK simples libera a fila; demais erros seguem com NACK para',
  '                // que o servidor reentregue.',
  '                const nackCode = isCorruptedSessionError(error) ? undefined : NACK_REASONS.UnhandledError;',
  "                await sendMessageAck(node, nackCode).catch(ackErr => logger.error({ ackErr }, 'failed to ack message after error'));",
  '            }'
].join(nl);

const alreadyApplied =
  content.includes(MARKER) &&
  content.includes('const nackCode = isCorruptedSessionError(error) ? undefined : NACK_REASONS.UnhandledError;');

if (alreadyApplied) {
  console.log('[patch-baileys-skmsg-ack-hold] Ack-hold fix already present, skipping.');
  process.exit(0);
}

for (const [name, before] of [['skmsg', SKMSG_BEFORE], ['catch-all', CATCH_BEFORE]]) {
  if (!content.includes(before)) {
    console.error(
      `[patch-baileys-skmsg-ack-hold] Anchor (${name}) not found in messages-recv.js — library structure changed, manual review needed.`
    );
    process.exit(1);
  }
}

if (!content.includes('isCorruptedSessionError(')) {
  console.error(
    '[patch-baileys-skmsg-ack-hold] isCorruptedSessionError helper not found in messages-recv.js — manual review needed.'
  );
  process.exit(1);
}

content = content.replace(SKMSG_BEFORE, SKMSG_AFTER);
content = content.replace(CATCH_BEFORE, CATCH_AFTER);

if (!content.includes(MARKER)) {
  console.error('[patch-baileys-skmsg-ack-hold] Patch validation failed.');
  process.exit(1);
}

fs.writeFileSync(TARGET, content);
console.log('[patch-baileys-skmsg-ack-hold] Applied: unrecoverable inbound messages are now ACKed instead of NACKed.');
