import { v4 as uuid } from "uuid";
import { Request, Response } from "express";
import SendMail from "../services/ForgotPassWordServices/SendMail";
import ResetPassword from "../services/ResetPasswordService/ResetPassword";
import logger from "../utils/logger";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_RECOVERY_MESSAGE =
  "Se o e-mail estiver cadastrado, enviaremos um código de recuperação.";

export const store = async (req: Request, res: Response): Promise<Response> => {
  const email = typeof req.body?.email === "string"
    ? req.body.email.trim().toLowerCase()
    : "";
  if (!EMAIL_PATTERN.test(email)) {
    return res.status(400).json({ error: "Informe um e-mail válido." });
  }

  try {
    await SendMail(email, uuid());
  } catch (error: any) {
    logger.error(
      { errorCode: error?.code || "PASSWORD_RECOVERY_FAILED" },
      "[PasswordRecovery] falha ao processar solicitação"
    );
    return res.status(500).json({ error: "Não foi possível processar a solicitação agora." });
  }

  // The same response is returned whether the account exists or not.
  return res.status(202).json({ message: GENERIC_RECOVERY_MESSAGE });
};

export const resetPasswords = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { email, token, password } = req.body || {};
  if (
    typeof email !== "string" ||
    !EMAIL_PATTERN.test(email.trim()) ||
    typeof token !== "string" ||
    token.length < 20 ||
    typeof password !== "string"
  ) {
    return res.status(400).json({ error: "Código ou dados de redefinição inválidos." });
  }

  try {
    const updated = await ResetPassword(email, token, password);
    if (!updated) {
      return res.status(400).json({ error: "Código inválido ou expirado." });
    }
    return res.status(200).json({ message: "Senha redefinida com sucesso." });
  } catch (error: any) {
    logger.error(
      { errorCode: error?.code || "PASSWORD_RESET_FAILED" },
      "[PasswordRecovery] falha ao redefinir senha"
    );
    return res.status(500).json({ error: "Não foi possível redefinir a senha agora." });
  }
};
