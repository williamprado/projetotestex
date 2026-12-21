import UserGoogleCalendarIntegration from "../../models/UserGoogleCalendarIntegration";

export const GetUserGoogleCalendarIntegrationService = async (
  userId: number
): Promise<UserGoogleCalendarIntegration | null> => {
  try {
    console.log("DEBUG GetUserGoogleCalendarIntegrationService - userId:", userId);
    console.log("DEBUG GetUserGoogleCalendarIntegrationService - Buscando integração...");
    
    const integration = await UserGoogleCalendarIntegration.findOne({
      where: { 
        userId,
        active: true
      }
    });

    console.log("DEBUG GetUserGoogleCalendarIntegrationService - integração encontrada:", Boolean(integration));
    return integration;
  } catch (err) {
    console.error("Erro ao consultar integração Google Calendar do usuário");
    throw err;
  }
};

export default GetUserGoogleCalendarIntegrationService;
