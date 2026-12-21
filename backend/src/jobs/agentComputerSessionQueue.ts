import {
  agentComputerSessionQueue
} from "../jobs";

// Fase 3: job de orquestracao de sessoes do Computador do Agente.
// O worker dedicado (VPS separado) consome esta fila para:
//   - action "start": provisionar container Chromium + CDP + streamUrl
//   - action "stop": destruir o container e liberar a sessao
// Enquanto o worker nao e provisionado, o handle apenas registra a
// intencao e deixa a sessao em status aguardando.
export default {
  key: "agentComputerSessionQueue",

  async handle({ data }) {
    const { action, sessionId, companyId, userId, agentKey } = data ?? {};

    // eslint-disable-next-line no-console
    console.log(
      `[AiComputerSession] job ${action} session=${sessionId} company=${companyId} user=${userId} agent=${agentKey}`
    );

    // TODO: quando o worker dedicado estiver provisionado, este handle
    // deve:
    //  1. action start -> criar container Chromium isolado por tenant,
    //     iniciar CDP screencast, gravar workerUrl/streamUrl na sessao
    //  2. action stop -> destruir o container e marcar sessao como stopped
    // Sem o worker, a sessao permanece em "starting" ate que alguem a
    // pare manualmente (acao de seguranca: nunca deixa orphan aberto).
  }
};
