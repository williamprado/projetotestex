import { verify } from "jsonwebtoken";
import * as Yup from "yup";
import { Request, Response } from "express";
import { Op } from "sequelize";
import sequelize from "../database";
import authConfig from "../config/auth";
// import { getIO } from "../libs/socket";
import AppError from "../errors/AppError";
import Company from "../models/Company";

import ListCompaniesService from "../services/CompanyService/ListCompaniesService";
import CreateCompanyService from "../services/CompanyService/CreateCompanyService";
import UpdateCompanyService from "../services/CompanyService/UpdateCompanyService";
import { companyUpdatePayload } from "../services/CompanyService/CompanyUpdatePolicy";
import ShowCompanyService from "../services/CompanyService/ShowCompanyService";
import UpdateSchedulesService from "../services/CompanyService/UpdateSchedulesService";
import DeleteCompanyService from "../services/CompanyService/DeleteCompanyService";
import FindAllCompaniesService from "../services/CompanyService/FindAllCompaniesService";
import ShowPlanCompanyService from "../services/CompanyService/ShowPlanCompanyService";
import User from "../models/User";
import ListCompaniesPlanService from "../services/CompanyService/ListCompaniesPlanService";
import Plan from "../models/Plan";
import Setting from "../models/Setting";
import logger from "../utils/logger";
import { useDate } from "../utils/useDate";
import { getTrialDays, getTrialDueDate } from "../helpers/TrialSettings";
import { sendSignupConfirmationEmail, getAppNameSetting } from "../services/SignupService/SendSignupConfirmationEmail";

// Visão geral de USUÁRIOS do sistema (módulo dentro de Empresas, só super):
// total geral + usuários por empresa com nome/email/perfil/online.
// Performance: 2 queries com atributos mínimos (sem senha/tokens) e
// agrupamento em memória — seguro mesmo com centenas de empresas.
export const usersOverview = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const requestUser = await User.findByPk(req.user.id);
  if (requestUser?.super !== true) {
    throw new AppError("Acesso restrito ao superadmin.", 403);
  }

  const [companies, users] = await Promise.all([
    Company.findAll({
      attributes: ["id", "name", "status"],
      order: [["name", "ASC"]]
    }),
    User.findAll({
      attributes: ["id", "name", "email", "profile", "online", "companyId"],
      order: [["name", "ASC"]]
    })
  ]);

  const usersByCompany = new Map<number, any[]>();
  users.forEach(user => {
    const list = usersByCompany.get(user.companyId) || [];
    list.push({
      id: user.id,
      name: user.name,
      email: user.email,
      profile: user.profile,
      online: Boolean(user.online)
    });
    usersByCompany.set(user.companyId, list);
  });

  const companiesPayload = companies.map(company => {
    const companyUsers = usersByCompany.get(company.id) || [];
    return {
      id: company.id,
      name: company.name,
      status: company.status,
      usersCount: companyUsers.length,
      adminsCount: companyUsers.filter(u => ["admin", "super"].includes(u.profile)).length,
      onlineCount: companyUsers.filter(u => u.online).length,
      users: companyUsers
    };
  });

  return res.json({
    totalCompanies: companies.length,
    totalUsers: users.length,
    totalAdmins: users.filter(u => ["admin", "super"].includes(u.profile)).length,
    totalOnline: users.filter(u => Boolean(u.online)).length,
    companies: companiesPayload
  });
};

interface TokenPayload {
  id: string;
  username: string;
  profile: string;
  companyId: number;
  iat: number;
  exp: number;
}

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
};

type CompanyData = {
  name: string;
  id?: number;
  phone?: string;
  email?: string;
  password?: string;
  status?: boolean;
  planId?: number;
  campaignsEnabled?: boolean;
  dueDate?: string;
  recurrence?: string;
  document?: string;
  paymentMethod?: string;
  expiration_date?: string;
  billing_cycle?: string;
};

type SchedulesData = {
  schedules: [];
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { searchParam, pageNumber } = req.query as IndexQuery;

  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { id, profile, companyId } = decoded as TokenPayload;
  const company = await Company.findByPk(companyId);
  const requestUser = await User.findByPk(id);

  if (requestUser.super === true) {
    const { companies, count, hasMore } = await ListCompaniesService({
      searchParam,
      pageNumber
    });

    return res.json({ companies, count, hasMore });

  } else {
    const { companies, count, hasMore } = await ListCompaniesService({
      searchParam: company.name,
      pageNumber
    });
    return res.json({ companies, count, hasMore });

  }

};

// Só o superadmin cria empresas por aqui (aba Cadastro / Empresas do painel)
const requireSuperUser = async (req: Request): Promise<User> => {
  const requestUser = await User.findByPk(req.user?.id);
  if (!requestUser || requestUser.super !== true) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
  return requestUser;
};

// Monta os dados de acesso da empresa recém-criada e envia o e-mail de
// credenciais pelo SMTP do superadmin. Usado no cadastro e no reenvio.
const buildAccessAndSendEmail = async (params: {
  companyName: string;
  email: string;
  password: string;
  phone?: string;
  planId?: number | null;
  dueDate?: string | null;
  sendEmail: boolean;
}) => {
  const { dateToClient } = useDate();
  const frontendUrl = String(process.env.FRONTEND_URL || "").replace(/\/+$/, "");
  const loginUrl = frontendUrl ? `${frontendUrl}/login` : "";
  const [appName, trialDays] = await Promise.all([getAppNameSetting(), getTrialDays()]);
  let planName = "Plano Padrão";
  if (params.planId) {
    const plan = await Plan.findByPk(params.planId).catch(() => null);
    if (plan?.name) planName = plan.name;
  }
  const dueDate = params.dueDate ? String(params.dueDate).substring(0, 10) : "";
  const dueDateLabel = dueDate ? dateToClient(dueDate) : "";

  let welcomeEmailText = "";
  try {
    const setting = await Setting.findOne({ where: { companyId: 1, key: "welcomeEmailText" } });
    welcomeEmailText = setting?.value || "";
  } catch {
    welcomeEmailText = "";
  }

  let emailSent = false;
  let emailError: string | undefined;
  if (params.sendEmail) {
    const result = await sendSignupConfirmationEmail({
      nome: params.companyName,
      email: params.email,
      empresa: params.companyName,
      telefone: params.phone || "",
      plano: planName,
      senha: params.password,
      diasTeste: trialDays,
      dataVencimento: dueDateLabel,
      link: loginUrl,
      sistema: appName,
      customText: welcomeEmailText || undefined
    });
    emailSent = result.sent;
    emailError = result.sent ? undefined : result.error;
  }

  return { appName, loginUrl, planName, trialDays, dueDate, dueDateLabel, emailSent, emailError };
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  await requireSuperUser(req);
  const body = req.body || {};
  const sendEmail = body.sendCredentialsEmail !== false && body.sendCredentialsEmail !== "false";

  const schema = Yup.object().shape({
    name: Yup.string().required(),
    email: Yup.string().email().nullable(),
    password: Yup.string().required().min(6)
  });

  try {
    await schema.validate(body);
  } catch (err: any) {
    throw new AppError(err.message);
  }

  // Vencimento do teste calculado aqui a partir de trialDays (superadmin),
  // a não ser que o cadastro informe uma data explicitamente.
  const trialDays = await getTrialDays();
  const dueDate = body.dueDate ? String(body.dueDate).substring(0, 10) : getTrialDueDate(trialDays);

  const newCompany: CompanyData = {
    name: String(body.name).trim(),
    email: body.email ? String(body.email).trim().toLowerCase() : undefined,
    password: String(body.password),
    phone: body.phone ? String(body.phone).replace(/\D/g, "") : undefined,
    planId: body.planId ? Number(body.planId) : undefined,
    status: body.status !== undefined ? Boolean(body.status) : true,
    recurrence: body.recurrence || "MENSAL",
    dueDate,
    campaignsEnabled: body.campaignsEnabled !== undefined ? Boolean(body.campaignsEnabled) : true,
    document: body.document,
    paymentMethod: body.paymentMethod
  };

  logger.info(`[Empresas] superadmin ${req.user.id} criando empresa "${newCompany.name}" (${newCompany.email}), teste até ${dueDate}`);
  const company = await CreateCompanyService(newCompany);

  // Sem e-mail cadastrado não há para quem enviar: só devolve os dados
  const access = await buildAccessAndSendEmail({
    companyName: newCompany.name,
    email: newCompany.email || "",
    password: newCompany.password,
    phone: newCompany.phone,
    planId: company.planId ?? newCompany.planId ?? null,
    dueDate,
    sendEmail: sendEmail && Boolean(newCompany.email)
  });

  const payload = company.toJSON() as Record<string, any>;
  delete payload.password;
  return res.status(200).json({
    ...payload,
    access: { email: newCompany.email || "", ...access }
  });
};

// Reenvio do e-mail com os dados de acesso (a senha vem da tela, nunca do
// banco: o sistema não guarda senha em claro).
export const sendCredentialsEmail = async (req: Request, res: Response): Promise<Response> => {
  await requireSuperUser(req);
  const company = await Company.findByPk(Number(req.params.id));
  if (!company) throw new AppError("ERR_NO_COMPANY_FOUND", 404);
  const password = String(req.body?.password || "");
  const email = String(req.body?.email || company.email || "").trim().toLowerCase();
  if (!password) throw new AppError("Informe a senha que será enviada.", 400);
  if (!email) throw new AppError("A empresa não tem e-mail cadastrado.", 400);

  const access = await buildAccessAndSendEmail({
    companyName: company.name,
    email,
    password,
    phone: company.phone,
    planId: company.planId,
    dueDate: company.dueDate,
    sendEmail: true
  });
  return res.status(200).json({ email, ...access });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { id } = req.params;

  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { id: requestUserId, profile, companyId } = decoded as TokenPayload;
  const requestUser = await User.findByPk(requestUserId);

  if (requestUser.super === true) {
    const company = await ShowCompanyService(id);
    return res.status(200).json(company);
  } else if (id !== companyId.toString()) {
    return res.status(400).json({ error: "Você não possui permissão para acessar este recurso!" });
  } else if (id === companyId.toString()) {
    const company = await ShowCompanyService(id);
    return res.status(200).json(company);
  }
};

export const list = async (req: Request, res: Response): Promise<Response> => {

  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { id, profile, companyId } = decoded as TokenPayload;
  const requestUser = await User.findByPk(id);

  if (requestUser.super === true) {
    const companies: Company[] = await FindAllCompaniesService();
    return res.status(200).json(companies);
  } else {
    const companies: Company[] = await FindAllCompaniesService();
    let company = [];

    for (let i = 0; i < companies.length; i++) {
      const id = companies[i].id;

      if (id === companyId) {
        company.push(companies[i])
        return res.status(200).json(company);
      }
    }
  }

};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {

  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new AppError("Empresa inválida.", 400);
  const requestUser = await User.findOne({ where: { id: req.user.id, companyId: req.user.companyId } });
  if (!requestUser || (requestUser.super !== true && (requestUser.profile !== "admin" || Number(requestUser.companyId) !== id))) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
  const current = await Company.findByPk(id);
  if (!current) throw new AppError("ERR_NO_COMPANY_FOUND", 404);
  const companyData = companyUpdatePayload(requestUser, current, req.body || {});

  const schema = Yup.object().shape({
    name: Yup.string().trim().min(1).max(200),
    email: Yup.string().email().nullable(),
    status: Yup.boolean().strict(),
    campaignsEnabled: Yup.boolean().strict(),
    planId: Yup.number().integer().positive(),
    password: Yup.string().min(6)
  });

  try {
    await schema.validate(companyData);
  } catch (err: any) {
    throw new AppError(err.message);
  }

  const company = await UpdateCompanyService({ ...companyData, id, billingChangedBy: Number(requestUser.id) });
  return res.status(200).json(company);

};

export const updateSchedules = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { schedules }: SchedulesData = req.body;
  const { id } = req.params;

  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { id: requestUserId, profile, companyId } = decoded as TokenPayload;
  const requestUser = await User.findByPk(requestUserId);

  if (requestUser.super === true) {
    const company = await UpdateSchedulesService({ id, schedules });
    return res.status(200).json(company);
  } else if (companyId.toString() !== id) {
    return res.status(400).json({ error: "Você não possui permissão para acessar este recurso!" });
  } else {
    const company = await UpdateSchedulesService({ id, schedules });
    return res.status(200).json(company);
  }

};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { id } = req.params;
  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { id: requestUserId, profile, companyId } = decoded as TokenPayload;
  const requestUser = await User.findByPk(requestUserId);

  if (requestUser.super === true) {
    const company = await DeleteCompanyService(id);
    return res.status(200).json(company);
  } else {
    return res.status(400).json({ error: "Você não possui permissão para acessar este recurso!" });
  }

};

export const listPlan = async (req: Request, res: Response): Promise<Response> => {
  const { id } = req.params;

  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { id: requestUserId, profile, companyId } = decoded as TokenPayload;
  const requestUser = await User.findByPk(requestUserId);

  if (requestUser.super === true) {
    const company = await ShowPlanCompanyService(id);
    return res.status(200).json(company);
  } else if (companyId.toString() !== id) {
    return res.status(400).json({ error: "Você não possui permissão para acessar este recurso!" });
  } else {
    const company = await ShowPlanCompanyService(id);
    return res.status(200).json(company);
  }

};

export const indexPlan = async (req: Request, res: Response): Promise<Response> => {
  const { searchParam, pageNumber } = req.query as IndexQuery;

  const authHeader = req.headers.authorization;
  const [, token] = authHeader.split(" ");
  const decoded = verify(token, authConfig.secret);
  const { id, profile, companyId } = decoded as TokenPayload;
  // const company = await Company.findByPk(companyId);
  const requestUser = await User.findByPk(id);

  if (requestUser.super === true) {
    const companies = await ListCompaniesPlanService();
    return res.json({ companies });
  } else {
    return res.status(400).json({ error: "Você não possui permissão para acessar este recurso!" });
  }

};

export const setSuperAdmin = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const actor = await User.findByPk(req.user.id, {
    attributes: ["id", "super"]
  });
  if (!actor?.super) {
    throw new AppError("Acesso restrito ao superadmin.", 403);
  }

  const companyId = Number(req.params.id);
  const enabled = req.body?.enabled;
  if (!Number.isInteger(companyId) || companyId <= 0 || typeof enabled !== "boolean") {
    throw new AppError("Empresa ou estado de superadmin inválido.", 400);
  }
  if (companyId === 1 && !enabled) {
    throw new AppError("A empresa principal não pode perder o superadmin.", 400);
  }

  const transaction = await sequelize.transaction();
  try {
    const company = await Company.findByPk(companyId, { transaction });
    if (!company) throw new AppError("ERR_NO_COMPANY_FOUND", 404);

    await company.update({ superAdminEnabled: enabled }, { transaction });
    if (enabled) {
      await User.update(
        { super: true, companySuperAdminGrant: true },
        {
          where: {
            companyId,
            profile: "admin",
            [Op.and]: [
              { [Op.or]: [{ super: false }, { super: null }] },
              {
                [Op.or]: [
                  { companySuperAdminGrant: false },
                  { companySuperAdminGrant: null }
                ]
              }
            ]
          },
          transaction
        }
      );
    } else {
      await User.update(
        { super: false, companySuperAdminGrant: false },
        { where: { companyId, companySuperAdminGrant: true }, transaction }
      );
    }

    await transaction.commit();
    return res.json({
      id: company.id,
      superAdminEnabled: company.superAdminEnabled
    });
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};
