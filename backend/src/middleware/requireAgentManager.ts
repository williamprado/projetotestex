import { Request, Response, NextFunction } from "express";
import AppError from "../errors/AppError";

// isAuth refreshes role and tenant from the current user record on every request.
export default function requireAgentManager(req: Request, _res: Response, next: NextFunction): void {
  if (!["admin", "super"].includes(req.user.profile)) throw new AppError("Somente administradores podem configurar e testar agentes de IA.", 403);
  next();
}
