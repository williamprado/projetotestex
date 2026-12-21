import { createHash } from "crypto";
import { Op } from "sequelize";
import { hash } from "bcryptjs";
import User from "../../models/User";

const PASSWORD_PATTERN = /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{8,}$/;

const ResetPassword = async (
  email: string,
  token: string,
  password: string
): Promise<boolean> => {
  if (!email || !token || !password) return false;
  const normalizedEmail = email.trim().toLowerCase();
  if (!PASSWORD_PATTERN.test(password)) return false;

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const passwordHash = await hash(password, 10);
  const [updated] = await User.update(
    {
      passwordHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null
    },
    {
      where: {
        email: normalizedEmail,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { [Op.gt]: new Date() }
      }
    }
  );

  // The token check and update happen in one SQL statement, so it can only
  // succeed once and cannot be reused by concurrent reset requests.
  return updated === 1;
};

export default ResetPassword;
