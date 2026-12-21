import { FindOptions } from "sequelize/types";
import Queue from "../../models/Queue";
import Whatsapp from "../../models/Whatsapp";
import Prompt from "../../models/Prompt";
import PromptToolSetting from "../../models/PromptToolSetting";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import { isPlanChannelEnabled } from "../../helpers/planChannelRules";
import { visibleSupportConnections } from "../SupportChannelServices/SupportChannelLifecycle";

interface Request {
  companyId: number;
  session?: number | string;
  userId?: number;
}

const ListWhatsAppsService = async ({
  session,
  companyId,
  userId
}: Request): Promise<Whatsapp[]> => {
  const company = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan" }]
  });

  const options: FindOptions = {
    where: {
      companyId
    },
    include: [
      {
        model: Queue,
        as: "queues",
        attributes: ["id", "name", "color", "greetingMessage"]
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
    ]
  };

  if (session !== undefined && session == 0) {
    options.attributes = { exclude: ["session"] };
  }

  let whatsapps = await visibleSupportConnections(await Whatsapp.findAll(options));

  let userQueueIds: number[] = [];

  if (userId) {
    const UserObj = (await import("../../models/User")).default;
    const user = await UserObj.findOne({
      where: { id: userId, companyId },
      include: ["queues"]
    });
    userQueueIds = user?.queues?.map(q => q.id) || [];
    if (user && user.profile !== "admin") {
      if (userQueueIds.length === 0) {
        whatsapps = [];
      } else {
        whatsapps = whatsapps.filter(whatsapp => {
          if (!whatsapp.queues || whatsapp.queues.length === 0) return false;
          return whatsapp.queues.some(q => userQueueIds.includes(q.id));
        });
      }
    }
  }

  whatsapps.forEach(whatsapp => {
    const prompt = (whatsapp as any)?.prompt;
    if (prompt?.toolSettings) {
      const toolsEnabled =
        prompt.toolSettings
          .filter((tool: PromptToolSetting) => tool?.enabled)
          .map((tool: PromptToolSetting) => tool.toolName) || [];
      (prompt as any).setDataValue("toolsEnabled", toolsEnabled);
    }
  });

  return whatsapps
    .filter(whatsapp =>
      isPlanChannelEnabled(company?.plan, {
        channel: whatsapp.channel,
        notificameHub: whatsapp.notificameHub,
        provider: whatsapp.provider
      })
    )
    .sort((first, second) => {
      if (!userQueueIds.length) return 0;

      const firstMatches = first.queues?.some(queue =>
        userQueueIds.includes(queue.id)
      )
        ? 0
        : 1;
      const secondMatches = second.queues?.some(queue =>
        userQueueIds.includes(queue.id)
      )
        ? 0
        : 1;

      return firstMatches - secondMatches;
    });
};



export default ListWhatsAppsService;
