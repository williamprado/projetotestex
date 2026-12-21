#!/usr/bin/env node
// Applies the contact-status ACK fix to @whiskeysockets/baileys (InfiniteAPI).
//
// Problem: WhatsApp now delivers some contacts' statuses as a top-level
// <status> stanza instead of <message from="status@broadcast">. Baileys does
// not decode that stanza and, more importantly, did not ACK it. The server
// then ends the stream roughly 50 minutes later with:
//   stream:error <ack class="status">
// which drops every session on a ~50 min cycle (observed in production on
// 06/12/2026: 16:38, 17:28, 18:18, ...).
//
// Fix: register `CB:status` and answer it with the regular stanza ACK.
// Mirrors upstream PR WhiskeySockets/Baileys#2866.
'use strict';
const fs = require('fs');
const path = require('path');

const TARGET = path.join(
  __dirname, '..', 'node_modules', '@whiskeysockets', 'baileys',
  'lib', 'Socket', 'messages-recv.js'
);

if (!fs.existsSync(TARGET)) {
  console.error('[patch-baileys-status-ack] File not found:', TARGET);
  process.exit(1);
}

let content = fs.readFileSync(TARGET, 'utf8');

const HANDLER_MARKER = "ws.on('CB:status'";

function validatePatched(nextContent) {
  const ok =
    nextContent.includes(HANDLER_MARKER) &&
    nextContent.includes("onUnexpectedError(error, 'acking status')");

  if (!ok) {
    console.error('[patch-baileys-status-ack] Patch validation failed: CB:status handler not found.');
    process.exit(1);
  }
}

if (content.includes(HANDLER_MARKER)) {
  validatePatched(content);
  console.log('[patch-baileys-status-ack] Status ACK fix already present, skipping.');
  process.exit(0);
}

// sendMessageAck is declared in the same makeMessagesRecvSocket scope as the
// handler registrations; without it the inserted code would not compile.
if (!content.includes('const sendMessageAck = async')) {
  console.error(
    '[patch-baileys-status-ack] sendMessageAck not found in messages-recv.js — library structure changed, manual review needed.'
  );
  process.exit(1);
}

const nl = content.includes('\r\n') ? '\r\n' : '\n';

// Anchor: the CB:notification handler registration, followed by CB:ack.
const ANCHOR = [
  "    ws.on('CB:notification', async (node) => {",
  "        await processNode('notification', node, 'handling notification', handleNotification);",
  '    });',
  "    ws.on('CB:ack,class:message', (node) => {"
].join(nl);

if (!content.includes(ANCHOR)) {
  console.error(
    '[patch-baileys-status-ack] Anchor (CB:notification / CB:ack handlers) not found — library structure changed, manual review needed.'
  );
  process.exit(1);
}

const INSERT = [
  "    ws.on('CB:status', (node) => {",
  '        // Contact status delivered as a top-level stanza: not decoded here,',
  '        // but it must be acked or the server closes the stream ~50 min later.',
  "        sendMessageAck(node).catch(error => onUnexpectedError(error, 'acking status'));",
  '    });'
].join(nl);

const REPLACEMENT = [
  "    ws.on('CB:notification', async (node) => {",
  "        await processNode('notification', node, 'handling notification', handleNotification);",
  '    });',
  INSERT,
  "    ws.on('CB:ack,class:message', (node) => {"
].join(nl);

content = content.replace(ANCHOR, REPLACEMENT);
validatePatched(content);
fs.writeFileSync(TARGET, content, 'utf8');
console.log('[patch-baileys-status-ack] Status ACK fix applied to messages-recv.js.');
