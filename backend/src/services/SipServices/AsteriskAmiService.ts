import net from "net";
import logger from "../../utils/logger";

// Cliente AMI (Asterisk Manager Interface) minimalista — usado só para mandar
// comandos de controle (ex.: recarregar os registros outbound após o backend
// provisionar um trunk no realtime, já que registrations realtime não
// recarregam sozinhas). Best-effort: falha não quebra o provisionamento.
//
// Envs: ASTERISK_AMI_HOST (default atendzappy_asterisk), ASTERISK_AMI_PORT
// (5038), ASTERISK_AMI_USER, ASTERISK_AMI_PASS.

const isAmiConfigured = (): boolean =>
  Boolean(process.env.ASTERISK_AMI_USER && process.env.ASTERISK_AMI_PASS);

const sendAmiPayload = (payload: string): Promise<void> =>
  new Promise((resolve, reject) => {
    if (!isAmiConfigured()) {
      resolve();
      return;
    }
    const host = process.env.ASTERISK_AMI_HOST || "atendzappy_asterisk";
    const port = Number(process.env.ASTERISK_AMI_PORT || 5038);
    const user = process.env.ASTERISK_AMI_USER as string;
    const pass = process.env.ASTERISK_AMI_PASS as string;

    const socket = net.createConnection({ host, port });
    socket.setTimeout(8000);
    let done = false;
    let commandSent = false;
    let responseBuffer = "";
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      try {
        socket.write("Action: Logoff\r\n\r\n");
        socket.end();
      } catch (e) {
        /* ignore */
      }
      if (err) reject(err);
      else resolve();
    };

    socket.on("connect", () => {
      socket.write(
        `Action: Login\r\nUsername: ${user}\r\nSecret: ${pass}\r\n\r\n`
      );
    });
    socket.on("data", (data: Buffer) => {
      responseBuffer += data.toString("utf8");

      // AMI is line-oriented and may split a response across TCP packets. Only
      // send the command after Asterisk confirms the login.
      if (!commandSent && /Message: Authentication accepted\r?\n/i.test(responseBuffer)) {
        commandSent = true;
        responseBuffer = "";
        socket.write(`${payload}\r\n\r\n`);
      }

      if (/Message: Authentication failed\r?\n/i.test(responseBuffer)) {
        finish(new Error("AMI authentication failed"));
      }
      if (commandSent && /Response: Error\r?\n/i.test(responseBuffer)) {
        finish(new Error("AMI action rejected"));
      }
      if (commandSent && /Response: Success\r?\n/i.test(responseBuffer)) finish();
    });
    socket.on("timeout", () => finish(new Error("AMI timeout")));
    socket.on("error", err => finish(err));
  });

const sendAmiCommand = (command: string): Promise<void> =>
  sendAmiPayload(`Action: Command\r\nCommand: ${command}`);

export const reloadOutboundRegistration = async (): Promise<void> => {
  try {
    await sendAmiCommand("module reload res_pjsip_outbound_registration.so");
    logger.info("[Asterisk AMI] outbound registration recarregado");
  } catch (err: any) {
    logger.warn(`[Asterisk AMI] reload falhou: ${err?.message}`);
  }
};

export const setInboundEndpoint = async (
  companyId: number,
  endpoint: string
): Promise<void> => {
  try {
    await sendAmiCommand(`database put company ${companyId}/inbound_endpoint ${endpoint}`);
    logger.info(`[Asterisk AMI] inbound endpoint atualizado companyId=${companyId}`);
  } catch (err: any) {
    logger.warn(`[Asterisk AMI] falha ao registrar inbound endpoint companyId=${companyId}: ${err?.message}`);
  }
};

export const clearInboundEndpoint = async (companyId: number): Promise<void> => {
  try {
    await sendAmiCommand(`database del company ${companyId}/inbound_endpoint`);
    logger.info(`[Asterisk AMI] inbound endpoint removido companyId=${companyId}`);
  } catch (err: any) {
    logger.warn(`[Asterisk AMI] falha ao remover inbound endpoint companyId=${companyId}: ${err?.message}`);
  }
};

export const setVoiceInboundEnabled = async (
  companyId: number,
  enabled: boolean
): Promise<void> => {
  try {
    await sendAmiCommand(`database put company ${companyId}/voice_inbound_enabled ${enabled ? "1" : "0"}`);
  } catch (err: any) {
    logger.warn(`[Asterisk AMI] falha ao definir voice_inbound_enabled companyId=${companyId}: ${err?.message}`);
  }
};

export const originateVoiceAgentCall = async (input: {
  channel: string;
  exten: string;
  context: string;
  priority: string;
  callerId: string;
  variables: Record<string, string>;
}): Promise<void> => {
  if (!isAmiConfigured()) throw new Error("AMI unavailable");
  if (!/^Local\/\d{8,15}@voice-campaign-outbound$/.test(input.channel) || input.context !== "from-voice-agent" || input.exten !== "s" || input.priority !== "1") throw new Error("Invalid AMI originate route");
  if (!/^[0-9a-f-]{36}$/i.test(input.variables.VOICE_MEDIA_UUID || "") || !/^trunk_[1-9]\d*$/.test(input.variables.VOICE_TRUNK_ENDPOINT || "")) throw new Error("Invalid AMI voice scope");
  const lines = [
    "Action: Originate",
    `Channel: ${input.channel}`,
    `Context: ${input.context}`,
    `Exten: ${input.exten}`,
    `Priority: ${input.priority}`,
    `CallerID: ${input.callerId}`,
    `Variable: ${Object.entries(input.variables).map(([key, val]) => `${key}=${val}`).join(",")}`
  ];
  await sendAmiPayload(lines.join("\r\n"));
};
