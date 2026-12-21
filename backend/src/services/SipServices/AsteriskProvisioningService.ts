import { QueryTypes } from "sequelize";
import SipSetting from "../../models/SipSetting";
import sequelize from "../../database";
import logger from "../../utils/logger";
import { clearInboundEndpoint, reloadOutboundRegistration, setInboundEndpoint, setVoiceInboundEnabled } from "./AsteriskAmiService";
import SipDidRoute from "../../models/SipDidRoute";

// Provisiona o Asterisk (PJSIP Realtime, tabelas ps_* no mesmo banco) a partir
// do SipSetting da empresa. Convenção de nome multiempresa:
//   - ramal webphone: "<companyId>_<ramal>"  (context from-webphone, WebRTC)
//   - trunk operadora: "trunk_<companyId>"     (context from-pstn, registra na operadora)
// O dialplan deriva a empresa do nome do endpoint (sem set_var).

const wp = (companyId: number, username: string) => `${companyId}_${username}`;
const trunk = (companyId: number) => `trunk_${companyId}`;

const normalizeIncomingIps = (provider: any): string[] => {
  const value = provider?.incomingIps ?? provider?.inboundIps ?? [];
  const values = Array.isArray(value) ? value : String(value || "").split(/[;,\s]+/);

  return Array.from(new Set(values.map(item => String(item || "").trim()).filter(Boolean)));
};

const upsert = async (sql: string, replacements: any) => {
  await sequelize.query(sql, { replacements, type: QueryTypes.INSERT });
};

// Grava/atualiza o ramal WebRTC do webphone da empresa.
const provisionWebphone = async (
  companyId: number,
  username: string,
  password: string
): Promise<void> => {
  const id = wp(companyId, username);
  const authId = `${id}_auth`;

  await upsert(
    `INSERT INTO ps_auths(id,auth_type,username,password)
     VALUES(:id,'userpass',:username,:password)
     ON CONFLICT(id) DO UPDATE SET username=EXCLUDED.username, password=EXCLUDED.password`,
    { id: authId, username: id, password }
  );
  await upsert(
    `INSERT INTO ps_aors(id,max_contacts,remove_existing)
     VALUES(:id,1,'yes') ON CONFLICT(id) DO UPDATE SET max_contacts=1, remove_existing='yes'`,
    { id }
  );
  // allow=ulaw,alaw (SEM opus): o trunk PSTN só faz ulaw/alaw e a imagem não tem
  // codec_opus (transcoder). Forçando ulaw no ramal, as duas pernas ficam em
  // ulaw → sem transcoding → chamada completa. Qualidade = a do PSTN (ulaw).
  await upsert(
    `INSERT INTO ps_endpoints(id,transport,aors,auth,context,disallow,allow,
       webrtc,dtls_auto_generate_cert,ice_support,rtcp_mux,media_encryption,
       rewrite_contact,force_rport,direct_media)
     VALUES(:id,'transport-ws',:id,:authId,'from-webphone','all','ulaw,alaw',
       'yes','yes','yes','yes','dtls','yes','yes','no')
     ON CONFLICT(id) DO UPDATE SET aors=EXCLUDED.aors, auth=EXCLUDED.auth,
       transport='transport-ws', context='from-webphone', allow='ulaw,alaw'`,
    { id, authId }
  );
};

// Grava/atualiza o trunk da operadora (BR Fone etc.) + registro outbound.
const provisionTrunk = async (
  companyId: number,
  provider: any
): Promise<boolean> => {
  const host = String(provider?.host || provider?.trunkHost || provider?.domain || "").trim();
  const puser = String(provider?.username || provider?.authUser || "").trim();
  const ppass = String(provider?.password || provider?.providerPassword || "").trim();
  if (!host || !puser || !ppass) {
    return false; // trunk incompleto — só o webphone é provisionado
  }
  const id = trunk(companyId);
  const authId = `${id}_auth`;
  const port = Number(provider?.port) || 5060;
  const mainDid = String(provider?.mainDid || puser).trim();

  await upsert(
    `INSERT INTO ps_auths(id,auth_type,username,password)
     VALUES(:id,'userpass',:username,:password)
     ON CONFLICT(id) DO UPDATE SET username=EXCLUDED.username, password=EXCLUDED.password`,
    { id: authId, username: puser, password: ppass }
  );
  await upsert(
    `INSERT INTO ps_aors(id,contact,qualify_frequency)
     VALUES(:id,:contact,60) ON CONFLICT(id) DO UPDATE SET contact=EXCLUDED.contact`,
    { id, contact: `sip:${host}:${port}` }
  );
  await upsert(
    `INSERT INTO ps_endpoints(id,transport,aors,outbound_auth,context,disallow,allow,
       from_user,from_domain,direct_media,rewrite_contact,force_rport,callerid)
     VALUES(:id,'transport-udp',:id,:authId,'from-pstn','all','ulaw,alaw',
       :fromUser,:host,'no','yes','yes',:callerid)
     ON CONFLICT(id) DO UPDATE SET aors=EXCLUDED.aors, outbound_auth=EXCLUDED.outbound_auth,
       from_user=EXCLUDED.from_user, from_domain=EXCLUDED.from_domain, callerid=EXCLUDED.callerid`,
    { id, authId, fromUser: puser, host, callerid: `"${mainDid}" <${mainDid}>` }
  );
  await upsert(
    `INSERT INTO ps_registrations(id,transport,outbound_auth,server_uri,client_uri,
       retry_interval,expiration,forbidden_retry_interval,fatal_retry_interval)
     VALUES(:id,'transport-udp',:authId,:serverUri,:clientUri,60,120,60,60)
     ON CONFLICT(id) DO UPDATE SET server_uri=EXCLUDED.server_uri, client_uri=EXCLUDED.client_uri,
       outbound_auth=EXCLUDED.outbound_auth`,
    {
      id: `${id}_reg`,
      authId,
      serverUri: `sip:${host}`,
      clientUri: `sip:${puser}@${host}`
    }
  );
  const incomingIps = normalizeIncomingIps(provider);
  const identifyMatches = incomingIps.length ? incomingIps : [host];

  // A provider may deliver inbound INVITEs from more than one source IP.
  // Replace all old identifiers for this trunk so removed provider IPs stop
  // matching while the remaining IPs are available immediately in realtime.
  await sequelize.query(
    `DELETE FROM ps_endpoint_id_ips WHERE endpoint = :endpoint`,
    { replacements: { endpoint: id }, type: QueryTypes.DELETE }
  );

  for (const [index, match] of identifyMatches.entries()) {
    await upsert(
      `INSERT INTO ps_endpoint_id_ips(id,endpoint,"match")
       VALUES(:id,:endpoint,:match)
       ON CONFLICT(id) DO UPDATE SET endpoint=EXCLUDED.endpoint,"match"=EXCLUDED."match"`,
      { id: `${id}_ip_${index + 1}`, endpoint: id, match }
    );
  }
  return true;
};

// Ponto de entrada: (re)provisiona tudo da empresa a partir do SipSetting.
export const provisionCompanySip = async (companyId: number): Promise<void> => {
  const setting = await SipSetting.findOne({ where: { companyId } });
  if (!setting || !setting.enabled) {
    await deprovisionCompanySip(companyId, setting?.username);
    return;
  }
  const username = String(setting.username || "").trim();
  if (!username) return;

  try {
    await provisionWebphone(companyId, username, setting.password || "");
    const provider = (setting.metadata as any)?.providerConfig || {};
    const hasTrunk = await provisionTrunk(companyId, provider);
    logger.info(
      `[Asterisk] provisionado companyId=${companyId} ramal=${wp(companyId, username)} trunk=${hasTrunk ? trunk(companyId) : "nenhum"}`
    );
    if (hasTrunk) {
      await setInboundEndpoint(companyId, wp(companyId, username));
      const voiceRoute = await SipDidRoute.findOne({ where: { companyId, routeType: "voice_agent", isActive: true } });
      await setVoiceInboundEnabled(companyId, Boolean(voiceRoute));
    }
    // Registrations do realtime não recarregam sozinhas — força o reload via AMI.
    if (hasTrunk) {
      reloadOutboundRegistration().catch(() => undefined);
    }
  } catch (err: any) {
    logger.error(`[Asterisk] falha ao provisionar companyId=${companyId}: ${err?.message}`);
  }
};

// Remove os objetos da empresa (SIP desabilitado/removido).
export const deprovisionCompanySip = async (
  companyId: number,
  username?: string
): Promise<void> => {
  const ids: string[] = [`trunk_${companyId}`, `trunk_${companyId}_auth`, `trunk_${companyId}_reg`, `trunk_${companyId}_ip`];
  if (username) {
    const id = wp(companyId, username);
    ids.push(id, `${id}_auth`);
  }
  try {
    await sequelize.query(
      `DELETE FROM ps_registrations WHERE id = :reg`,
      { replacements: { reg: `trunk_${companyId}_reg` }, type: QueryTypes.DELETE }
    );
    for (const table of ["ps_endpoints", "ps_auths", "ps_aors", "ps_endpoint_id_ips"]) {
      await sequelize.query(`DELETE FROM ${table} WHERE id = ANY(:ids)`, {
        replacements: { ids },
        type: QueryTypes.DELETE
      });
    }
    reloadOutboundRegistration().catch(() => undefined);
    clearInboundEndpoint(companyId).catch(() => undefined);
    setVoiceInboundEnabled(companyId, false).catch(() => undefined);
  } catch (err: any) {
    logger.warn(`[Asterisk] falha ao desprovisionar companyId=${companyId}: ${err?.message}`);
  }
};
