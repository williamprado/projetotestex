// Directory IDs identify saved groups; `id` in the listing is the WhatsApp JID.
export const directoryId = (value) => {
  if (typeof value !== "number" && !(typeof value === "string" && /^[1-9]\d*$/.test(value))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

export const normalizeBotGroupIds = (values) => {
  if (!Array.isArray(values) || values.length > 100)
    throw new Error("Selecione até 100 grupos sincronizados.");
  const ids = values.map(directoryId);
  if (ids.some((id) => id === null))
    throw new Error("Grupo sem identificação válida. Sincronize os grupos e selecione novamente.");
  return [...new Set(ids)];
};

export const botGroupsForConnection = (groups, connectionId) => {
  const id = directoryId(connectionId);
  return id === null ? [] : groups.filter((group) => directoryId(group.whatsappId) === id);
};

export const botGroupSelection = (values, groups, connectionId) => {
  const ids = normalizeBotGroupIds(values);
  const available = new Set(botGroupsForConnection(groups, connectionId).map((group) => directoryId(group.groupId)).filter((id) => id !== null));
  if (ids.some((id) => !available.has(id)))
    throw new Error("Selecione somente grupos sincronizados da conexão escolhida.");
  return ids;
};
