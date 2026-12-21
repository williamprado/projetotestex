import Setting from "../../models/Setting";
import { DEFAULT_TRIAL_DAYS, TRIAL_DAYS_SETTING_KEY, normalizeTrialDays } from "../../helpers/TrialSettings";

interface Request {
  key: string;
}

const publicSettingsKeys = [
  "allowSignup",
  "primaryColorLight",
  "primaryColorDark",
  "buttonColorLight",
  "buttonColorDark",
  "sidebarGroupBackgroundColor",
  "sidebarSubmenuBackgroundColor",
  "sidebarGroupBackgroundColorLight",
  "sidebarGroupBackgroundColorDark",
  "sidebarSubmenuBackgroundColorLight",
  "sidebarSubmenuBackgroundColorDark",
  "sidebarBackgroundColorLight",
  "sidebarBackgroundColorDark",
  "appLogoLight",
  "appLogoDark",
  "appLogoFavicon",
  "appName",
  "termsImage",
  "termsText",
  "loginHeroPreset",
  "loginHeroTitle",
  "loginHeroSubtitle",
  "loginHeroCardColor",
  "loginHeroIconColor",
  "loginHeroTextColor",
  "loginHeroIconSet",
  "loginWelcomeTitle",
  "loginWelcomeSubtitle",
  "loginCopyrightName",
  "trialDays",
  // Landing page de vendas editável pelo superadmin
  "landingEnabled",
  "landingPageContent",
  "supportWhatsappNumber"
]

const GetPublicSettingService = async ({
  key
}: Request): Promise<string | undefined> => {
  

  console.log("|======== GetPublicSettingService ========|")
  console.log("key", key)
  console.log("|=========================================|")

  if (!publicSettingsKeys.includes(key)) {
    return null;
  }
  
  const setting = await Setting.findOne({
    where: {
      companyId: 1,
      key
    }
  });

  // Dias de teste: sempre devolve um número válido (padrão 14) para o cadastro
  if (key === TRIAL_DAYS_SETTING_KEY) {
    return String(setting?.value ? normalizeTrialDays(setting.value) : DEFAULT_TRIAL_DAYS);
  }

  return setting?.value;
};

export default GetPublicSettingService;
