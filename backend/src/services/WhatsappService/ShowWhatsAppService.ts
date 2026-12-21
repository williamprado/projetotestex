import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";
import Queue from "../../models/Queue";
import Chatbot from "../../models/Chatbot";
import { FindOptions } from "sequelize/types";
import Prompt from "../../models/Prompt";
import PromptToolSetting from "../../models/PromptToolSetting";
import { FlowBuilderModel } from "../../models/FlowBuilder";

const ShowWhatsAppService = async (
  id: string | number,
  companyId: number,
  session?: any
): Promise<Whatsapp> => {
  const findOptions: FindOptions = {
    include: [
      {
        model: FlowBuilderModel,
      },
      {
        model: Queue,
        as: "queues",
        attributes: ["id", "name", "color", "greetingMessage", "integrationId", "fileListId", "closeTicket"],
        include: [
          {
            model: Chatbot,
            as: "chatbots",
            attributes: ["id", "name", "greetingMessage", "closeTicket"]
          }
        ]
      },
      {
        model: Prompt,
        as: "prompt",
        include: [
          {
            model: PromptToolSetting,
            as: "toolSettings"
          }
        ]
      }
    ],
    order: [
      ["queues", "orderQueue", "ASC"],
      ["queues", "chatbots", "id", "ASC"]
    ]
  };

  if (session !== undefined && session == 0) {
    findOptions.attributes = { exclude: ["session"] };
  }

  const whatsapp = await Whatsapp.findByPk(id, findOptions);

  // O null-check precisa vir ANTES da checagem de empresa: com whatsapp
  // inexistente/deletado, "whatsapp?.companyId !== companyId" lançava o erro
  // enganoso de "outra empresa" (400) em vez de 404.
  if (!whatsapp) {
    throw new AppError("ERR_NO_WAPP_FOUND", 404);
  }

  if (whatsapp.companyId !== companyId) {
    throw new AppError("Não é possível acessar registros de outra empresa");
  }

  return whatsapp;
};

export default ShowWhatsAppService;
