import { createHash, randomBytes } from "crypto";
import { QueryTypes, Transaction } from "sequelize";
import sequelize from "../../database";
import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import User from "../../models/User";
import Company from "../../models/Company";
import GroupDirectory from "../../models/GroupDirectory";
import Contact from "../../models/Contact";
import GroupCampaignLog from "../../models/GroupCampaignLog";
import { getWbot } from "../../libs/wbot";
import { ProviderFactory } from "../whatsapp/providers/ProviderFactory";
import { executeGroupBotTool, scheduleInput } from "./GroupBotToolsService";
import { groupProviderType } from "../whatsapp/providers/GroupProviderType";
import { botOptions, validateBotCrm } from "./GroupBotOptions";
import { planGroupBotAction } from "./GroupBotAiService";
import { moderateGroupMessage } from "./GroupBotModerationService";
import { captureGroupParticipant } from "./GroupBotParticipantService";

const rows = async (
  sql: string,
  replacements: Record<string, any> = {},
  transaction?: Transaction
): Promise<any[]> =>
  sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
export const phone = (value: unknown) => String(value || "").replace(/\D/g, "");
const validPhone = (value: string) => /^[1-9]\d{9,14}$/.test(value);

export const readBot = async (companyId: number) =>
  (
    await rows(
      "SELECT * FROM group_control_settings WHERE company_id=:companyId",
      { companyId }
    )
  )[0] || null;

export const disableBot = async (companyId: number, whatsappId: number) => {
  if (!Number.isSafeInteger(whatsappId) || whatsappId < 1)
    throw new AppError("Selecione a conexão do bot.", 400);
  return sequelize.transaction(async transaction => {
    const updated = await rows(
      "UPDATE group_control_settings SET enabled=false,updated_at=now() WHERE company_id=:companyId AND whatsapp_id=:whatsappId RETURNING *",
      { companyId, whatsappId }, transaction
    );
    if (!updated.length) throw new AppError("Nenhum bot configurado nesta conexão.", 404);
    await rows(
      "UPDATE group_control_events SET consumed=true WHERE company_id=:companyId AND token IS NOT NULL RETURNING event_key",
      { companyId }, transaction
    );
    return updated[0];
  });
};

export const botConfig = (body: any) => {
  const whatsappId = Number(body.whatsapp_id);
  const numbers = body.allowed_numbers;
  const groupIds = body.group_ids;
  if (
    !Number.isSafeInteger(whatsappId) ||
    whatsappId <= 0 ||
    !Array.isArray(numbers) ||
    numbers.length > 20 ||
    !Array.isArray(groupIds) ||
    groupIds.length > 100 ||
    groupIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
  )
    throw new AppError(
      "Selecione uma conexão, até 100 grupos e até 20 números autorizados.",
      400
    );
  const normalized = [...new Set(numbers.map(phone))];
  if (
    normalized.some((value) => !validPhone(String(value))) ||
    (body.enabled && (!normalized.length || !groupIds.length))
  )
    throw new AppError(
      "Para ativar, informe números com país e DDD e selecione os grupos.",
      400
    );
  if (typeof body.welcome_text !== "string" || body.welcome_text.length > 2000)
    throw new AppError("Boas-vindas: máximo de 2000 caracteres.", 400);
  if (
    !Array.isArray(body.replies) ||
    body.replies.length > 20 ||
    body.replies.some(
      (item) =>
        typeof item?.keyword !== "string" ||
        !item.keyword.trim() ||
        item.keyword.length > 60 ||
        typeof item?.text !== "string" ||
        !item.text.trim() ||
        item.text.length > 2000 ||
        item.keyword.trim().toLowerCase().startsWith("/grupo")
    )
  )
    throw new AppError(
      "Configure até 20 respostas, com palavra-chave e texto. /grupo é reservado.",
      400
    );
  const replies = body.replies.map((item) => ({
    keyword: item.keyword.trim().toLowerCase(),
    text: item.text.trim()
  }));
  if (new Set(replies.map((item) => item.keyword)).size !== replies.length)
    throw new AppError("Palavras-chave repetidas.", 400);
  for (const key of ["enabled", "allow_changes", "capture_leads"])
    if (typeof body[key] !== "boolean")
      throw new AppError("Opção inválida.", 400);
  return {
    whatsapp_id: whatsappId,
    allowed_numbers: normalized,
    group_ids: [...new Set(groupIds)],
    enabled: body.enabled,
    allow_changes: body.allow_changes,
    capture_leads: body.capture_leads,
    welcome_text: body.welcome_text.trim(),
    replies,
    options: botOptions(body.options)
  };
};

export const saveBot = async (
  companyId: number,
  actorId: number,
  body: any
) => {
  const config = botConfig(body);
  await validateBotCrm(companyId, config.options);
  const connection = await Whatsapp.findOne({
    where: { id: config.whatsapp_id, companyId }
  });
  if (!connection || !supported(connection) || connection.allowGroup === false)
    throw new AppError(
      "Selecione uma conexão WhatsApp da empresa com grupos habilitados.",
      400
    );
  const groups = await GroupDirectory.findAll({
    where: { companyId, whatsappId: connection.id, isActive: true }
  });
  if (config.group_ids.some((id) => !groups.some((group) => group.id === id)))
    throw new AppError("Grupo inválido para esta conexão.", 400);
  await sequelize.transaction(async (transaction) => {
    await rows(
      `INSERT INTO group_control_settings
    (company_id,whatsapp_id,owner_id,enabled,allowed_numbers,group_ids,allow_changes,welcome_text,capture_leads,replies,options)
    VALUES (:companyId,:whatsapp_id,:actorId,:enabled,CAST(:numbers AS jsonb),CAST(:groups AS jsonb),:allow_changes,:welcome_text,:capture_leads,CAST(:replies AS jsonb),CAST(:optionsJson AS jsonb))
    ON CONFLICT(company_id) DO UPDATE SET whatsapp_id=EXCLUDED.whatsapp_id,owner_id=EXCLUDED.owner_id,
    enabled=EXCLUDED.enabled,allowed_numbers=EXCLUDED.allowed_numbers,group_ids=EXCLUDED.group_ids,
    allow_changes=EXCLUDED.allow_changes,welcome_text=EXCLUDED.welcome_text,capture_leads=EXCLUDED.capture_leads,replies=EXCLUDED.replies,options=EXCLUDED.options,updated_at=now()
    RETURNING company_id`,
      {
        ...config,
        companyId,
        actorId,
        optionsJson: JSON.stringify(config.options),
        numbers: JSON.stringify(config.allowed_numbers),
        groups: JSON.stringify(config.group_ids),
        replies: JSON.stringify(config.replies)
      },
      transaction
    );
    // Invalidate outstanding confirmations whenever permissions/configuration change.
    await rows(
      "UPDATE group_control_events SET consumed=true WHERE company_id=:companyId AND token IS NOT NULL RETURNING event_key",
      { companyId },
      transaction
    );
    await rows(
      `DELETE FROM group_control_events WHERE event_key IN (
    SELECT event_key FROM group_control_events WHERE company_id=:companyId AND kind<>'first-contact'
    AND created_at<now()-interval '30 days' LIMIT 1000) RETURNING event_key`,
      { companyId },
      transaction
    );
  });
  return readBot(companyId);
};

const supported = (wa: any) => Boolean(groupProviderType(wa));
const providerFor = (wa: any) =>
  ProviderFactory.createProvider(
    wa,
    ["wacalls", "whatsmeow"].includes(groupProviderType(wa))
      ? null
      : getWbot(wa.id),
    wa.companyId
  );

export const parseCommand = (text: string) => {
  const onlyAdmin = /^\/only-admin\s+([01])(?:\s+(\d+))?$/i.exec(text.trim());
  if (onlyAdmin) return { command: onlyAdmin[1] === "1" ? "fechar" : "abrir", args: onlyAdmin[2] || "" };
  const alias = /^\/(abrir|fechar|promover|rebaixar|ban|rename|link-grupo|hidetag|agendar-mensagem|painel|info)(?:\s+(.*))?$/is.exec(text.trim());
  if (alias) return { command: ({ ban: "remover", rename: "nome", "link-grupo": "link", hidetag: "marcar", "agendar-mensagem": "agendar", painel: "menu", info: "status" } as any)[alias[1].toLowerCase()] || alias[1].toLowerCase(), args: (alias[2] || "").trim() };
  const match =
    /^\/grupo(?:\s+(menu|grupos|status|membros|nome|descricao|remover|confirmar|promover|rebaixar|abrir|fechar|link|marcar|historico|agendar)(?:\s+(.*))?)?$/is.exec(
      text.trim()
    );
  return match
    ? {
        command: (match[1] || "menu").toLowerCase(),
        args: (match[2] || "").trim()
      }
    : null;
};
const log = (companyId: number, groupJid: string | null, message: string) =>
  GroupCampaignLog.create({
    companyId,
    groupJid,
    type: "bot",
    message,
    payload: { source: "group-control" }
  });

// Called only for newly persisted incoming messages, independently of the provider.
export const handleBotMessage = async (
  message: any,
  companyId: number
): Promise<void> => {
  if (message.fromMe || message.isPrivate || !message.ticket || !message.wid)
    return;
  const ticket = message.ticket;
  let parsed = parseCommand(String(message.body || ""));
  let plannedByAi = false;
  const aiRequested = /^\/(ia|bot)(?:\s|$)/i.test(String(message.body || ""));
  const config = await readBot(companyId);
  if (
    !config?.enabled ||
    Number(config.whatsapp_id) !== Number(ticket.whatsappId)
  )
    return;
  config.options = botOptions(config.options || {});
  if (!ticket.isGroup && !parsed && !config.options.ai_enabled) return;
  const owner = await User.findOne({
    where: { id: config.owner_id, companyId, profile: "admin" }
  });
  const company = await Company.findOne({
    where: { id: companyId, status: true }
  });
  if (!owner || !company) return;
  const wa = await Whatsapp.findOne({
    where: { id: ticket.whatsappId, companyId }
  });
  if (!wa || !supported(wa) || wa.allowGroup === false) return;
  const contact = await Contact.findOne({
    where: {
      id: ticket.isGroup ? message.contactId : ticket.contactId,
      companyId
    }
  });
  // Do not interpret LIDs as phone numbers or authorize by display name.
  if (
    !contact ||
    contact.isGroup ||
    String(contact.remoteJid || "").endsWith("@lid")
  )
    return;
  const sender = phone(contact.number);
  if (!validPhone(sender)) return;
  if (!ticket.isGroup && !config.allowed_numbers.includes(sender)) return;
  let targetGroup: GroupDirectory = null;
  if (ticket.isGroup) {
    const groupContact = await Contact.findOne({
      where: { id: ticket.contactId, companyId, isGroup: true }
    });
    if (!groupContact) return;
    targetGroup = await GroupDirectory.findOne({
      where: {
        companyId,
        whatsappId: wa.id,
        groupJid:
          groupContact.remoteJid ||
          `${String(groupContact.number).replace(/@g\.us$/, "")}@g.us`,
        isActive: true
      }
    });
    if (!targetGroup || !config.group_ids.includes(targetGroup.id)) return;
  }
  const eventKey = hash(`${companyId}:${wa.id}:${message.wid}`);
  const claimed = await rows(
    `INSERT INTO group_control_events(event_key,company_id,whatsapp_id,sender,kind)
    VALUES (:eventKey,:companyId,:whatsappId,:sender,:kind) ON CONFLICT DO NOTHING RETURNING event_key`,
    {
      eventKey,
      companyId,
      whatsappId: wa.id,
      sender,
      kind: ticket.isGroup && !parsed && !aiRequested ? "member" : "command"
    }
  );
  if (!claimed.length) return;
  const provider = providerFor(wa);
  // Opportunistic bounded cleanup; first-contact markers remain to prevent repeated welcomes.
  await rows(
    `DELETE FROM group_control_events WHERE event_key IN (
    SELECT event_key FROM group_control_events WHERE company_id=:companyId AND kind<>'first-contact'
    AND created_at<now()-interval '30 days' LIMIT 100) RETURNING event_key`,
    { companyId }
  );
  const reply = (text: string) => ticket.isGroup
    ? provider.sendGroupMessage(targetGroup.groupJid, { text })
    : provider.sendMessage(`${sender}@s.whatsapp.net`, { text });
  if (ticket.isGroup && await moderateGroupMessage({ companyId, wa, group: targetGroup, contact, message, config, provider })) return;
  if (ticket.isGroup && !parsed && !aiRequested) {
    const group = targetGroup;
    const rate = await rows(
      `SELECT count(*)::integer AS total FROM group_control_events
      WHERE company_id=:companyId AND whatsapp_id=:whatsappId AND sender=:sender AND kind='member' AND created_at>now()-interval '1 minute'`,
      { companyId, whatsappId: wa.id, sender }
    );
    if (Number(rate[0]?.total) > 5) return;
    await captureGroupParticipant(config, companyId, wa, group, contact, "first_message");
    const reply = config.replies.find(
      (item) =>
        item.keyword ===
        String(message.body || "")
          .trim()
          .toLowerCase()
    );
    if (reply && config.options.public_menu)
      await provider.sendGroupMessage(group.groupJid, { text: reply.text });
    return;
  }
  const count = await rows(
    `SELECT count(*)::integer AS total FROM group_control_events
    WHERE company_id=:companyId AND whatsapp_id=:whatsappId AND sender=:sender AND kind='command' AND created_at>now()-interval '1 minute'`,
    { companyId, whatsappId: wa.id, sender }
  );
  if (Number(count[0]?.total) > 20) return;
  try {
    const groups = await GroupDirectory.findAll({
      where: { companyId, whatsappId: wa.id, isActive: true }
    });
    let allowed = groups.filter((group) =>
      config.group_ids.includes(group.id) && (!ticket.isGroup || group.id === targetGroup.id)
    );
    if (ticket.isGroup && (!config.allowed_numbers.includes(sender) || !config.options.ai_in_groups)) {
      await reply(config.allowed_numbers.includes(sender) ? "Use o menu no privado ou habilite administração no grupo pelo painel." : config.options.denied_reply);
      return;
    }
    if (!parsed) {
      if (!config.options.ai_enabled) { await reply("Habilite a IA global na configuração do bot para usar /ia."); return; }
      const plan = await planGroupBotAction(companyId, config.options, ticket.isGroup ? [targetGroup] : allowed, String(message.body || "").replace(/^\/(ia|bot)\s*/i, ""));
      const current = await readBot(companyId);
      const [activeCompany, activeChannel] = await Promise.all([
        Company.findOne({ where: { id: companyId, status: true } }),
        Whatsapp.findOne({ where: { id: wa.id, companyId } })
      ]);
      if (!current?.enabled || Number(current.whatsapp_id) !== wa.id || String(current.updated_at) !== String(config.updated_at) ||
          current.owner_id !== config.owner_id || !current.allowed_numbers.includes(sender) ||
          !activeCompany || !activeChannel || activeChannel.allowGroup === false || !supported(activeChannel) ||
          activeChannel.status !== "CONNECTED" || activeChannel.provider !== wa.provider || activeChannel.channel !== wa.channel ||
          !await User.findOne({ where: { id: current.owner_id, companyId, profile: "admin" } }))
        throw new AppError("A configuração ou autorização mudou durante a consulta. Tente novamente.", 409);
      const currentGroups = await GroupDirectory.findAll({ where: { companyId, whatsappId: wa.id, isActive: true } });
      allowed = currentGroups.filter(group => current.group_ids.includes(group.id) && (!ticket.isGroup || group.id === targetGroup.id));
      if (!plan.command) { await reply(plan.text); return; }
      plannedByAi = true;
      parsed = { command: plan.command, args: plan.args };
      if (ticket.isGroup && Number(parsed.args.split(/\s+/)[0]) !== targetGroup.id && !["menu", "grupos"].includes(parsed.command)) throw new AppError("A IA só pode atuar no grupo desta conversa.", 403);
    } else if (ticket.isGroup && !["menu", "grupos", "confirmar"].includes(parsed.command)) {
      parsed.args = `${targetGroup.id} ${parsed.args}`.trim();
    }
    if (parsed.command === "menu") {
      await reply(
        "Olá, administrador! Como posso ajudar?\n/grupo grupos\n/grupo status ID\n/grupo membros ID\n/grupo nome ID novo nome\n/grupo descricao ID nova descrição\n/grupo remover ID telefone\n/grupo promover ID telefone\n/grupo rebaixar ID telefone\n/grupo abrir ID\n/grupo fechar ID\n/grupo link ID\n/grupo marcar ID texto\n/grupo historico ID palavra\n/grupo agendar ID data-ISO-com-fuso | mensagem\n/ia seu pedido (se habilitada)\nAlterações de participantes exigem /grupo confirmar CÓDIGO. No grupo, omita o ID nos comandos."
      );
      return;
    }
    if (parsed.command === "grupos") {
      await reply(
        allowed.map((group) => `${group.id} · ${group.subject}`).join("\n") ||
          "Nenhum grupo autorizado."
      );
      return;
    }
    if (parsed.command === "confirmar") {
      if (!config.allow_changes)
        throw new AppError("Alterações desabilitadas.", 403);
      const pending = await rows(
        `UPDATE group_control_events SET consumed=true WHERE company_id=:companyId AND whatsapp_id=:whatsappId
        AND sender=:sender AND token=:token AND consumed=false AND created_at>now()-interval '2 minutes' RETURNING payload`,
        { companyId, whatsappId: wa.id, sender, token: parsed.args }
      );
      const action = pending[0]?.payload;
      const group = allowed.find((item) => item.id === action?.groupId);
      if (!group || (ticket.isGroup && group.id !== targetGroup.id) || !["remove", "promote", "demote", "schedule"].includes(action?.action))
        throw new AppError("Confirmação inválida ou expirada.", 400);
      if (action.action === "schedule") {
        const result = await executeGroupBotTool({ command: "agendar", args: action.args, companyId, wa, group, provider, allowChanges: config.allow_changes });
        await log(companyId, group.groupJid, "Bot: agendamento proposto pela IA confirmado pelo administrador.");
        await reply(result); return;
      }
      const operation = action.action === "promote" ? "promoteMember" : action.action === "demote" ? "demoteMember" : "removeMember";
      await provider[operation](
        group.groupJid,
        `${action.target}@s.whatsapp.net`
      );
      await log(
        companyId,
        group.groupJid,
        `Bot: ${action.action} de participante confirmado pelo administrador.`
      );
      await reply(
        "Alteração solicitada ao provider. Consulte os membros para verificar o resultado."
      );
      return;
    }
    const [idText, ...rest] = parsed.args.split(/\s+/);
    const group = allowed.find((item) => item.id === Number(idText));
    if (!group)
      throw new AppError("Grupo não autorizado. Consulte /grupo grupos.", 404);
    if (parsed.command === "status") {
      await reply(
        `${group.subject}\nID ${group.id}\nMembros: ${
          group.memberCount
        }\nÚltima sincronização: ${group.lastSyncAt || "pendente"}\nConexão: ${
          wa.name
        } (${wa.status})`
      );
      return;
    }
    if (parsed.command === "membros") {
      const result = await provider.getGroupMembers(group.groupJid);
      const members = Array.isArray(result)
        ? result
        : result?.participants || result?.members || [];
      await reply(
        members
          .slice(0, 100)
          .map((item) => String(item.id || item.jid || item.memberJid || ""))
          .join("\n") ||
          "Nenhum membro retornado. Verifique as permissões do bot."
      );
      return;
    }
    const text = rest.join(" ").trim();
    if (plannedByAi && parsed.command === "agendar") {
      if (!config.allow_changes) throw new AppError("Habilite alterações administrativas no painel.", 403);
      scheduleInput(text);
      const token = randomBytes(6).toString("hex");
      await rows("UPDATE group_control_events SET token=:token,payload=CAST(:payload AS jsonb) WHERE event_key=:eventKey RETURNING event_key",
        { eventKey, token, payload: JSON.stringify({ action: "schedule", groupId: group.id, args: text }) });
      await reply(`Confira o agendamento em ${group.subject}: ${text}\nPara confirmar em até 2 minutos: /grupo confirmar ${token}`); return;
    }
    const toolReply = await executeGroupBotTool({ command: parsed.command, args: text, companyId, wa, group, provider, allowChanges: config.allow_changes });
    if (toolReply !== null) { await log(companyId, group.groupJid, `Bot: ${parsed.command} solicitado pelo administrador.`); await reply(toolReply); return; }
    if (!config.allow_changes)
      throw new AppError(
        "Habilite alterações administrativas na configuração do bot.",
        403
      );
    if (["remover", "promover", "rebaixar"].includes(parsed.command)) {
      const target = phone(text);
      if (
        !validPhone(target) ||
        config.allowed_numbers.includes(target) ||
        target === phone(wa.number)
      )
        throw new AppError("Número inválido ou protegido.", 400);
      const token = randomBytes(6).toString("hex");
      await rows(
        "UPDATE group_control_events SET token=:token,payload=CAST(:payload AS jsonb) WHERE event_key=:eventKey RETURNING event_key",
        {
          eventKey,
          token,
          payload: JSON.stringify({
            action: parsed.command === "promover" ? "promote" : parsed.command === "rebaixar" ? "demote" : "remove",
            groupId: group.id,
            target
          })
        }
      );
      await reply(
        `${parsed.command}: ${target} em ${group.subject}? Confirme em até 2 minutos: /grupo confirmar ${token}`
      );
      return;
    }
    if (!text || text.length > (parsed.command === "nome" ? 100 : 2000))
      throw new AppError("Informe um texto dentro do limite permitido.", 400);
    if (parsed.command === "nome") {
      await provider.updateGroupSubject(group.groupJid, text);
      await group.update({ subject: text });
    } else if (parsed.command === "descricao") {
      await provider.updateGroupDescription(group.groupJid, text);
      await group.update({ description: text });
    }
    await log(
      companyId,
      group.groupJid,
      `Bot: ${parsed.command} atualizado pelo administrador privado.`
    );
    await reply("Alteração enviada ao provider.");
  } catch (error) {
    await log(
      companyId,
      null,
      "Bot: comando privado não concluído; verifique conexão e permissões."
    );
    await reply(
      error instanceof AppError
        ? error.message
        : "Não foi possível concluir. Verifique se o bot é administrador e se a conexão está ativa."
    );
  }
};
