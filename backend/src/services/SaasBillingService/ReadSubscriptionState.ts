import { Transaction } from "sequelize";
import sequelize from "../../database";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import Invoices from "../../models/Invoices";
import AppError from "../../errors/AppError";

// One MVCC snapshot for access, plan and debt. No gateway requests or locks
// across I/O; a concurrent administrative change cannot mix old status with
// newly paid/cancelled invoices in the same response.
export const readSubscriptionState = async (companyId: number) =>
  sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async transaction => {
    const company = await Company.findByPk(companyId, { include: [{ model: Plan, as: "plan" }], transaction });
    if (!company) throw new AppError("Empresa não encontrada.", 404);
    const invoices = await Invoices.findAll({ where: { companyId },
      order: [["dueDate", "DESC"], ["id", "DESC"]], transaction });
    return { company, invoices };
  });
