import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import GroupCampaignLog from "../../models/GroupCampaignLog";

const fields = [
  "name",
  "messageType",
  "message",
  "buttons",
  "listItems",
  "listButtonText",
  "listFooter",
  "carouselCards",
  "pollName",
  "pollOptions",
  "pollSelectableCount",
  "segmentedMentions",
  "mediaPath",
  "mediaName",
  "isFavorite"
];
export const templateValues = (body: any) => {
  const value: any = {};
  for (const key of fields)
    if (Object.prototype.hasOwnProperty.call(body || {}, key))
      value[key] = body[key];
  if (
    typeof value.name !== "string" ||
    !value.name.trim() ||
    value.name.length > 255
  )
    throw new AppError(
      "Informe um nome de template com até 255 caracteres.",
      400
    );
  value.name = value.name.trim();
  if (
    value.mediaPath != null &&
    (typeof value.mediaPath !== "string" ||
      /[\\/]/.test(value.mediaPath) ||
      value.mediaPath.includes(".."))
  )
    throw new AppError("Arquivo de mídia inválido.", 400);
  if (
    value.messageType &&
    ![
      "text",
      "imagem",
      "image",
      "video",
      "audio",
      "documento",
      "document",
      "buttons",
      "list",
      "carousel",
      "poll"
    ].includes(value.messageType)
  )
    throw new AppError("Tipo de template inválido.", 400);
  for (const key of [
    "buttons",
    "listItems",
    "carouselCards",
    "pollOptions",
    "segmentedMentions"
  ])
    if (
      value[key] !== undefined &&
      (!Array.isArray(value[key]) || value[key].length > 100)
    )
      throw new AppError("Lista de template inválida.", 400);
  if (
    value.pollSelectableCount !== undefined &&
    (!Number.isSafeInteger(value.pollSelectableCount) ||
      value.pollSelectableCount < 1 ||
      value.pollSelectableCount > 100)
  )
    throw new AppError("Quantidade de escolhas inválida.", 400);
  if (JSON.stringify(value).length > 100000)
    throw new AppError("Template muito grande.", 400);
  return value;
};

export const deleteHistory = async (companyId: number, ids: unknown) => {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 500 ||
    ids.some((id) => !Number.isSafeInteger(id) || id <= 0)
  )
    throw new AppError("Selecione de 1 a 500 registros válidos.", 400);
  return GroupCampaignLog.destroy({
    where: { companyId, id: { [Op.in]: [...new Set(ids)] } }
  });
};
