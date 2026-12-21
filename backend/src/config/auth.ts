const jwtSecret = process.env.JWT_SECRET;
const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET;

if (!jwtSecret) {
  throw new Error("JWT_SECRET não definido. Configure no ambiente (.env) antes de iniciar a aplicação.");
}
if (!jwtRefreshSecret) {
  throw new Error("JWT_REFRESH_SECRET não definido. Configure no ambiente (.env) antes de iniciar a aplicação.");
}

export default {
  secret: jwtSecret,
  expiresIn: "48h",
  refreshSecret: jwtRefreshSecret,
  refreshExpiresIn: "90d"
};
