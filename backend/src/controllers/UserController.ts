import { Request, Response } from "express";
import * as Yup from "yup";
import { getIO } from "../libs/socket";
import { isEmpty, isNil } from "lodash";
import CheckSettingsHelper from "../helpers/CheckSettings";
import AppError from "../errors/AppError";

import CreateUserService from "../services/UserServices/CreateUserService";
import ListUsersService from "../services/UserServices/ListUsersService";
import UpdateUserService from "../services/UserServices/UpdateUserService";
import ShowUserService from "../services/UserServices/ShowUserService";
import DeleteUserService from "../services/UserServices/DeleteUserService";
import SimpleListService from "../services/UserServices/SimpleListService";
import CreateCompanyService from "../services/CompanyService/CreateCompanyService";
import { replaceVariables } from "../helpers/SendMailWithSettings";
import { getTrialDays, getTrialDueDate } from "../helpers/TrialSettings";
import { sendSignupConfirmationEmail } from "../services/SignupService/SendSignupConfirmationEmail";
import logger from "../utils/logger";
import { useDate } from "../utils/useDate";
import Setting from "../models/Setting";
import Plan from "../models/Plan";
import { resolveSignupPlan } from "../services/PublicSiteServices/PublicPlanService";
import { getWbot } from "../libs/wbot";
import Whatsapp from "../models/Whatsapp";
import User from "../models/User";
import VerifyRecaptchaService from "../services/AuthServices/VerifyRecaptchaService";
import strongPasswordRegex, { passwordPolicyMessage } from "../helpers/passwordPolicy";

import { head } from "lodash";
import ToggleChangeWidthService from "../services/UserServices/ToggleChangeWidthService";
import APIShowEmailUserService from "../services/UserServices/APIShowEmailUserService";

const publicSignupSchema = Yup.object().shape({
  companyName: Yup.string()
    .trim()
    .min(2, "ERR_COMPANY_INVALID_NAME")
    .required("ERR_COMPANY_INVALID_NAME"),
  email: Yup.string()
    .trim()
    .email("ERR_INVALID_EMAIL")
    .required("ERR_INVALID_EMAIL"),
  password: Yup.string()
    .matches(strongPasswordRegex, passwordPolicyMessage)
    .required("ERR_INVALID_PASSWORD"),
});

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
};

const formatPhoneToWhatsappJid = (rawPhone?: string): string | null => {
  if (!rawPhone) return null;

  let digits = rawPhone.replace(/\D/g, "");
  if (!digits) return null;

  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    digits = `55${digits}`;
  }

  if (digits.startsWith("55") && digits.length > 13) {
    // remove duplicated country code if user already included 55
    digits = digits.replace(/^55+/, "55");
  }

  return `${digits}@s.whatsapp.net`;
};


export const index = async (req: Request, res: Response): Promise<Response> => {
  const { searchParam, pageNumber } = req.query as IndexQuery;
  const { companyId, profile } = req.user;

  const { users, count, hasMore } = await ListUsersService({
    searchParam,
    pageNumber,
    companyId,
    profile
  });

  return res.json({ users, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const {
    email,
    username,
    password,
    name,
    companyName,
    phone,
    profile,
    companyId: bodyCompanyId,
    queueIds,
    planId,
    startWork,
    endWork,
    whatsappId,
    allTicket,
    defaultTheme,
    defaultMenu,
    allowGroup,
    allHistoric,
    allUserChat,
    userClosePendingTicket,
    showDashboard,
    defaultTicketsManagerWidth = 550,
    allowRealTime,
    allowConnections,
    confirmPassword,
    status,
    dueDate: bodyDueDate,
    recurrence: bodyRecurrence,
    campaignsEnabled,
    document,
    type,
    segment,
    recaptchaToken
  } = req.body;
  let userCompanyId: number | null = null;

  const normalizedEmail = (email || "").trim().toLowerCase();
  if (req.url === "/signup" && !normalizedEmail) {
    throw new AppError("ERR_EMAIL_REQUIRED", 400);
  }

  if (!password || String(password).trim().length === 0) {
    throw new AppError("ERR_PASSWORD_REQUIRED", 400);
  }

  const sanitizedPhone = typeof phone === "string" ? phone.replace(/\D/g, "") : "";

  if (req.url === "/signup") {
    await VerifyRecaptchaService({
      token: recaptchaToken,
      remoteIp: req.ip
    });

    try {
      await publicSignupSchema.validate(
        { companyName, email: normalizedEmail, password },
        { abortEarly: false }
      );
    } catch (error: any) {
      const errMap: Record<string, string> = {
        "ERR_COMPANY_INVALID_NAME": "Nome da empresa inválido (mínimo 2 caracteres).",
        "ERR_INVALID_EMAIL": "E-mail inválido.",
        "ERR_INVALID_PASSWORD": passwordPolicyMessage,
      };
      throw new AppError(errMap[error.errors?.[0]] || "ERR_INVALID_SIGNUP_DATA");
    }
  }

  const generatedCompanyName =
    (companyName && companyName.trim()) ||
    (normalizedEmail.includes("@") ? normalizedEmail.split("@")[0] : "") ||
    `empresa-${Date.now()}`;
  const resolvedCompanyName =
    generatedCompanyName.length >= 2 ? generatedCompanyName : `empresa-${Date.now()}`;
  const resolvedUserName = (name && name.trim()) || resolvedCompanyName;

  const parsedPlanId = Number(planId);
  const envPlanId = process.env.DEFAULT_PLAN_ID ? Number(process.env.DEFAULT_PLAN_ID) : undefined;
  let resolvedPlanId = !Number.isNaN(parsedPlanId) && parsedPlanId > 0
    ? parsedPlanId
    : envPlanId && !Number.isNaN(envPlanId) && envPlanId > 0
      ? envPlanId
      : 1;

  const { dateToClient } = useDate();

  if (req.user !== undefined) {
    const { companyId: cId } = req.user;
    userCompanyId = cId;
  }

  if (
    req.url === "/signup" &&
    (await CheckSettingsHelper("userCreation")) === "disabled"
  ) {
    throw new AppError("ERR_USER_CREATION_DISABLED", 403);
  } else if (req.url !== "/signup" && req.user.profile !== "admin") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  if (process.env.DEMO === "ON") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  const signupPlan = req.url === "/signup" ? await resolveSignupPlan(planId) : null;
  if (signupPlan) resolvedPlanId = signupPlan.id;

  // const companyUser = bodyCompanyId || userCompanyId;
  const companyUser = userCompanyId;

  if (!companyUser) {

    // Dias de teste configurados pelo superadmin (padrão 14). O vencimento é
    // sempre calculado aqui: o cadastro público não pode escolher a própria
    // data de vencimento.
    const trialDays = await getTrialDays();
    const date = getTrialDueDate(trialDays);
    const isPublicSignup = req.url === "/signup";

      const resolvedStatus =
      typeof status === "boolean"
        ? status
        : status === "t" || status === "true" || status === "1" || status === 1 || status === "active" || status === "on";

    const resolvedDueDate = isPublicSignup ? date : bodyDueDate || date;
    const resolvedRecurrence = isPublicSignup
      ? signupPlan.recurrence || "MENSAL"
      : bodyRecurrence || "MENSAL";
    const resolvedCampaignsEnabled =
      typeof campaignsEnabled === "boolean" ? campaignsEnabled : true;

    const companyData = {
      name: resolvedCompanyName,
      email: normalizedEmail,
      phone: sanitizedPhone,
      planId: resolvedPlanId,
      status: isPublicSignup ? true : resolvedStatus !== undefined ? resolvedStatus : true,
      dueDate: resolvedDueDate,
      recurrence: resolvedRecurrence,
      document: document || "",
      paymentMethod: "",
      password: password,
      companyUserName: resolvedUserName,
      startWork: startWork,
      endWork: endWork,
      defaultTheme: "light",
      defaultMenu: "closed",
      allowGroup: false,
      allHistoric: false,
      userClosePendingTicket: "enabled",
      showDashboard: "disabled",
      defaultTicketsManagerWidth: 550,
      allowRealTime: "disabled",
      allowConnections: "disabled",
      campaignsEnabled: resolvedCampaignsEnabled,
      type: type || "pf",
      segment: segment || "outros"
    };

    logger.info(`[Signup] criando empresa "${resolvedCompanyName}" para ${normalizedEmail} (plano ${resolvedPlanId}, teste ${trialDays} dias até ${date})`);
    let user: any;
    try {
      user = await CreateCompanyService(companyData);
    } catch (err: any) {
      logger.error(`[Signup] falha ao criar empresa para ${normalizedEmail}: ${err?.message || err}`);
      throw err;
    }
    // CreateCompanyService devolve a empresa (o usuário admin é criado dentro dela)
    logger.info(`[Signup] empresa criada: companyId=${user?.id ?? "?"} email=${normalizedEmail}`);

    const frontendUrl = process.env.FRONTEND_URL || "";

    // Busca nome do plano
    let planName = "Plano Padrão";
    try {
      const plan = await Plan.findByPk(resolvedPlanId);
      if (plan) {
        planName = plan.name;
      }
    } catch (e) {
      console.log("Error fetching plan name");
    }

    // Busca nome do sistema
    let appName = "Sistema";
    try {
      const appNameSetting = await Setting.findOne({
        where: { companyId: 1, key: "appName" }
      });
      if (appNameSetting?.value) {
        appName = appNameSetting.value;
      }
    } catch (e) {
      console.log("Error fetching appName");
    }

    // Variáveis para substituição nas mensagens
    const messageVariables: Record<string, string> = {
      nome: name || resolvedUserName,
      email: normalizedEmail,
      empresa: resolvedCompanyName,
      telefone: sanitizedPhone,
      plano: planName,
      senha: password,
      diasTeste: String(trialDays),
      dataVencimento: dateToClient(date),
      link: frontendUrl,
      sistema: appName,
      suporte: ""
    };

    // Busca textos personalizados de boas-vindas
    let welcomeEmailText = "";
    let welcomeWhatsappText = "";
    let welcomeWhatsappId = "";
    let supportWhatsappNumber = "";
    try {
      const welcomeSettings = await Setting.findAll({
        where: { companyId: 1, key: ["welcomeEmailText", "welcomeWhatsappText", "welcomeWhatsappId", "supportWhatsappNumber"] }
      });
      welcomeEmailText = welcomeSettings.find(s => s.key === "welcomeEmailText")?.value || "";
      welcomeWhatsappText = welcomeSettings.find(s => s.key === "welcomeWhatsappText")?.value || "";
      welcomeWhatsappId = welcomeSettings.find(s => s.key === "welcomeWhatsappId")?.value || "";
      supportWhatsappNumber = welcomeSettings.find(s => s.key === "supportWhatsappNumber")?.value || "";
    } catch (e) {
      console.log("Error fetching welcome message settings");
    }
    messageVariables.suporte = supportWhatsappNumber;

    // E-mail de confirmação do cadastro pelo SMTP do superadmin (página SMTP
    // ou Whitelabel). Falha no envio não derruba o cadastro: o resultado vai
    // na resposta para a tela avisar o usuário.
    const emailResult = await sendSignupConfirmationEmail({
      nome: name || resolvedUserName,
      email: normalizedEmail,
      empresa: resolvedCompanyName,
      telefone: sanitizedPhone,
      plano: planName,
      senha: password,
      diasTeste: trialDays,
      dataVencimento: dateToClient(date),
      link: frontendUrl ? `${frontendUrl.replace(/\/+$/, "")}/login` : "",
      sistema: appName,
      customText: welcomeEmailText || undefined
    });

    // Envia WhatsApp de boas-vindas
    try {
      const firstWhatsapp = welcomeWhatsappId
        ? await Whatsapp.findOne({ where: { id: Number(welcomeWhatsappId), companyId: 1, status: "CONNECTED" } })
        : await Whatsapp.findOne({ where: { companyId: 1, isDefault: true, status: "CONNECTED" } });

      const phoneJid = formatPhoneToWhatsappJid(phone);

      if (
        firstWhatsapp?.status === "CONNECTED" &&
        phoneJid
      ) {
        const wbot = getWbot(firstWhatsapp.id);

        let whatsappBody = "";
        if (welcomeWhatsappText) {
          // Usa texto personalizado
          whatsappBody = replaceVariables(welcomeWhatsappText, messageVariables);
        } else {
          whatsappBody = `Olá ${name || resolvedUserName}! A conta da empresa ${resolvedCompanyName} foi criada no ${appName}. Seu plano é ${planName}, com ${trialDays} dias de teste. Acesse: ${frontendUrl ? `${frontendUrl.replace(/\/+$/, "")}/login` : ""}`;
        }

        const sendOptions: any = { createChat: false };

        await wbot.sendMessage(phoneJid, { text: whatsappBody }, sendOptions);
        console.log("Welcome WhatsApp sent successfully");
      }
    } catch (error) {
      console.log('Não consegui enviar a mensagem WhatsApp:', error);
    }

    if (isPublicSignup) {
      return res.status(200).json({
        ok: true,
        user: { name: name || resolvedUserName, email: normalizedEmail },
        company: { id: user?.id, name: resolvedCompanyName },
        trialDays,
        dueDate: date,
        dueDateLabel: dateToClient(date),
        plan: planName,
        emailSent: emailResult.sent,
        emailError: emailResult.sent ? undefined : emailResult.error
      });
    }

    return res.status(200).json(user);
  }

  if (companyUser) {
    const user = await CreateUserService({
      email,
      username,
      phone,
      password,
      name,
      profile,
      companyId: companyUser,
      queueIds,
      startWork,
      endWork,
      whatsappId,
      allTicket,
      defaultTheme,
      defaultMenu,
      allowGroup,
      allHistoric,
      allUserChat,
      userClosePendingTicket,
      showDashboard,
      defaultTicketsManagerWidth,
      allowRealTime,
      allowConnections
    });

    const io = getIO();
    io.of(userCompanyId.toString())
      .emit(`company-${userCompanyId}-user`, {
        action: "create",
        user
      });

    return res.status(200).json(user);
  }
};

// export const store = async (req: Request, res: Response): Promise<Response> => {
//   const {
//     email,
//     password,
//     name,
//     profile,
//     companyId: bodyCompanyId,
//     queueIds
//   } = req.body;
//   let userCompanyId: number | null = null;

//   if (req.user !== undefined) {
//     const { companyId: cId } = req.user;
//     userCompanyId = cId;
//   }

//   if (
//     req.url === "/signup" &&
//     (await CheckSettingsHelper("userCreation")) === "disabled"
//   ) {
//     throw new AppError("ERR_USER_CREATION_DISABLED", 403);
//   } else if (req.url !== "/signup" && req.user.profile !== "admin") {
//     throw new AppError("ERR_NO_PERMISSION", 403);
//   }

//   const user = await CreateUserService({
//     email,
//     password,
//     name,
//     profile,
//     companyId: bodyCompanyId || userCompanyId,
//     queueIds
//   });

//   const io = getIO();
//   io.of(String(companyId))
//  .emit(`company-${userCompanyId}-user`, {
//     action: "create",
//     user
//   });

//   return res.status(200).json(user);
// };

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { userId } = req.params;
  const { companyId } = req.user;

  const user = await ShowUserService(userId, companyId);

  return res.status(200).json(user);
};

export const showEmail = async (req: Request, res: Response): Promise<Response> => {
  const { email } = req.params;

  const user = await APIShowEmailUserService(email);

  return res.status(200).json(user);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {

  // if (req.user.profile !== "admin") {
  //   throw new AppError("ERR_NO_PERMISSION", 403);
  // }

  if (process.env.DEMO === "ON") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  const { id: requestUserId, companyId } = req.user;
  const { userId } = req.params;
  const userData = req.body;

  const user = await UpdateUserService({
    userData,
    userId,
    companyId,
    requestUserId: +requestUserId
  });


  const io = getIO();
  io.of(String(companyId))
    .emit(`company-${companyId}-user`, {
      action: "update",
      user
    });

  return res.status(200).json(user);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { userId } = req.params;
  const { companyId, id, profile } = req.user;

  if (profile !== "admin") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  if (process.env.DEMO === "ON") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  const user = await User.findOne({
    where: { id: userId }
  });

  if (companyId !== user.companyId) {
    return res.status(400).json({ error: "Você não possui permissão para acessar este recurso!" });
  } else {
    await DeleteUserService(userId, companyId);

    const io = getIO();
    io.of(String(companyId))
      .emit(`company-${companyId}-user`, {
        action: "delete",
        userId
      });

    return res.status(200).json({ message: "User deleted" });
  }

};

export const list = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.query;
  const { companyId: userCompanyId } = req.user;

  const users = await SimpleListService({
    companyId: companyId ? +companyId : userCompanyId
  });

  return res.status(200).json(users);
};

export const mediaUpload = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { userId } = req.params;
  const { companyId } = req.user;
  const files = req.files as Express.Multer.File[];
  const file = head(files);

  try {
    let user = await User.findByPk(userId);
    user.profileImage = file.filename.replace('/', '-');

    await user.save();

    user = await ShowUserService(userId, companyId);
    
    const io = getIO();
    io.of(String(companyId))
      .emit(`company-${companyId}-user`, {
        action: "update",
        user
      });


    return res.status(200).json({ user, message: "Imagem atualizada" });
  } catch (err: any) {
    throw new AppError(err.message);
  }
};

export const toggleChangeWidht = async (req: Request, res: Response): Promise<Response> => {
  var { userId } = req.params;
  const { defaultTicketsManagerWidth } = req.body;

  const { companyId } = req.user;
  const user = await ToggleChangeWidthService({ userId, defaultTicketsManagerWidth });

  const io = getIO();
  io.of(String(companyId))
    .emit(`company-${companyId}-user`, {
      action: "update",
      user
    });

  return res.status(200).json(user);
};

export const checkEmail = async (req: Request, res: Response): Promise<Response> => {
  const { email } = req.query;

  if (!email || typeof email !== "string") {
    return res.status(400).json({ error: "E-mail é obrigatório." });
  }

  const existingUser = await User.findOne({
    where: { email: email.trim().toLowerCase() }
  });

  return res.status(200).json({ exists: !!existingUser });
};
