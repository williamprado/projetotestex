import { Request, Response } from "express";
import SmtpSetting from "../models/SmtpSetting";
import { createTransporter } from "../services/SmtpServices/smtpService";
import { GetSmtpSettingByCompany } from "../helpers/GetSmtpSettingByCompany";
import AppError from "../errors/AppError";
import User from "../models/User";
import UpdateSettingService from "../services/SettingServices/UpdateSettingService";
import { encrypt } from "../helpers/crypto";
import Setting from "../models/Setting";

const ensureSuperAdmin = async (req: Request): Promise<boolean> => {
    const user = await User.findByPk(req.user.id, { attributes: ["super"] });
    if (user?.super) return true;
    if (Number(req.user.companyId) === 1) throw new AppError("ERR_NO_PERMISSION", 403);
    return false;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
    const { companyId } = req.user;

    if (await ensureSuperAdmin(req)) {
        const rows = await Setting.findAll({
            where: { companyId: 1, key: ["smtpHost", "smtpPort", "smtpUser", "smtpPass", "smtpFrom", "smtpFromName", "smtpSecure"] }
        });
        if (rows.length) {
            const get = (key: string) => String(rows.find(row => row.key === key)?.value || "");
            return res.json({
                host: get("smtpHost"),
                port: Number(get("smtpPort")) || 587,
                user: get("smtpUser"),
                password: "",
                passwordConfigured: Boolean(get("smtpPass")),
                secure: get("smtpSecure") === "true" || Number(get("smtpPort")) === 465,
                senderName: get("smtpFromName"),
                senderEmail: get("smtpFrom"),
                source: "whitelabel"
            });
        }
        const config = await GetSmtpSettingByCompany(1);
        if (!config) return res.json(null);
        return res.json({
            host: config.host,
            port: config.port,
            user: config.user,
            password: "",
            passwordConfigured: Boolean(config.password),
            secure: config.secure,
            senderName: config.senderName,
            senderEmail: config.senderEmail,
            source: config.source
        });
    }

    const smtpSetting = await SmtpSetting.findOne({
        where: { companyId },
        attributes: { exclude: ['password'] }
    });

    return res.json(smtpSetting);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
    const { companyId } = req.user;
    const { host, port, user, password, secure, senderName, senderEmail } = req.body;
    const isGlobalSuperAdmin = await ensureSuperAdmin(req);

    // Validações de input
    if (!host || !String(host).trim()) {
        throw new AppError("Host SMTP é obrigatório", 400);
    }
    const parsedPort = Number(port);
    if (!parsedPort || parsedPort < 1 || parsedPort > 65535) {
        throw new AppError("Porta SMTP inválida (deve ser entre 1 e 65535)", 400);
    }
    if (!user || !String(user).trim()) {
        throw new AppError("Usuário SMTP é obrigatório", 400);
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (senderEmail && !emailRegex.test(String(senderEmail).trim())) {
        throw new AppError("E-mail do remetente inválido", 400);
    }

    // Trim para evitar espaços acidentais em campos críticos
    const cleanPassword = password ? String(password).trim() : undefined;
    const secureConnection = parsedPort === 465 || Boolean(secure);

    if (isGlobalSuperAdmin) {
        const current = await GetSmtpSettingByCompany(1);
        const currentPasswordSetting = await Setting.findOne({ where: { companyId: 1, key: "smtpPass" } });
        if (!cleanPassword && !currentPasswordSetting?.value && !current?.password) {
            throw new AppError("Senha SMTP é obrigatória na primeira configuração", 400);
        }
        const values: Record<string, string> = {
            smtpHost: String(host).trim(),
            smtpPort: String(parsedPort),
            smtpUser: String(user).trim(),
            smtpFrom: String(senderEmail || user).trim(),
            smtpFromName: String(senderName || "").trim(),
            smtpSecure: String(secureConnection)
        };
        if (cleanPassword) values.smtpPass = encrypt(cleanPassword);
        else if (currentPasswordSetting?.value) values.smtpPass = currentPasswordSetting.value;
        else if (current?.password && current.source !== "env") values.smtpPass = encrypt(current.password);
        await Promise.all(Object.entries(values).map(([key, value]) =>
            UpdateSettingService({ key, value, companyId: 1 })
        ));
        const smtpObj = {
            host: values.smtpHost,
            port: parsedPort,
            user: values.smtpUser,
            password: "",
            passwordConfigured: Boolean(cleanPassword || currentPasswordSetting?.value || current?.password),
            secure: secureConnection,
            senderName: values.smtpFromName,
            senderEmail: values.smtpFrom,
            source: "whitelabel"
        };
        return res.status(200).json(smtpObj);
    }

    let smtpSetting = await SmtpSetting.findOne({
        where: { companyId }
    });

    if (smtpSetting) {
        await smtpSetting.update({
            host: host?.trim(),
            port: Number(port) || 587,
            user: user?.trim(),
            password: cleanPassword || undefined,
            secure: Boolean(secure),
            senderName,
            senderEmail
        });
    } else {
        smtpSetting = await SmtpSetting.create({
            host: host?.trim(),
            port: Number(port) || 587,
            user: user?.trim(),
            password: cleanPassword,
            secure: Boolean(secure),
            senderName,
            senderEmail,
            companyId
        });
    }

    const smtpObj = smtpSetting.toJSON() as any;
    delete smtpObj.password;

    return res.status(200).json(smtpObj);
};

export const test = async (req: Request, res: Response): Promise<Response> => {
    const { companyId } = req.user;
    const isGlobalSuperAdmin = await ensureSuperAdmin(req);
    const smtpCompanyId = isGlobalSuperAdmin ? 1 : companyId;
    const { emailDestino } = req.body;

    if (!emailDestino) {
        throw new AppError("O e-mail de destino é obrigatório", 400);
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(String(emailDestino).trim())) {
        throw new AppError("E-mail de destino inválido", 400);
    }

    try {
        const config = await GetSmtpSettingByCompany(smtpCompanyId);
        if (!config) {
            throw new AppError("SMTP não configurado para esta empresa", 400);
        }
        const transporter = await createTransporter(smtpCompanyId);

        // Verifica conexão e autenticação antes de tentar enviar
        await transporter.verify();
        console.log("SMTP verify OK - user:", config.user, "host:", config.host, "port:", config.port);

        await transporter.sendMail({
            from: `"${config.senderName || "Sistema CRM"}" <${config.senderEmail || "teste@crm"}>`,
            to: emailDestino,
            subject: "Teste de configuração SMTP",
            html: "Seu SMTP foi configurado com sucesso."
        });

        console.log("SMTP send success");
        return res.status(200).json({ message: "SMTP configurado com sucesso" });
    } catch (error: any) {
        console.error("SMTP Error:", error);
        throw new AppError(`Falha no teste SMTP: ${error.message}`, 400);
    }
};
