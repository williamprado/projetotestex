import { Request, Response, NextFunction } from "express";

import AppError from "../errors/AppError";

const isAuthCompany = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  // This principal belongs to the existing global integration token, not to a
  // human user. Never derive it from request body/query/header flags.
  delete (req as any).companyApiAuthenticated;
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    throw new AppError("ERR_SESSION_EXPIRED", 401);
  }

  const [, token] = authHeader.split(" ");
  
  try {
    const getToken = process.env.COMPANY_TOKEN;
    if (!getToken) {
      throw new AppError("ERR_SESSION_EXPIRED", 401);
    }

    if (getToken !== token) {
      throw new AppError("ERR_SESSION_EXPIRED", 401);
    }
  } catch (err) {
    throw new AppError(
      "Invalid token. We'll try to assign a new one on next request",
      403
    );
  }

  Object.defineProperty(req, "companyApiAuthenticated", { value: true, writable: false, enumerable: false, configurable: true });
  return next();
};

export default isAuthCompany;
