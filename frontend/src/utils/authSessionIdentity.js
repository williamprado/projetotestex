// Payloads are used only to detect a session change, never to grant access.
export function tokenIdentity(value) {
  try {
    const token = value?.startsWith('"') ? JSON.parse(value) : value;
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const data = JSON.parse(atob(part));
    return userIdentity(data);
  } catch (_) {
    return null;
  }
}

export function userIdentity(user) {
  const id = Number(user?.id), companyId = Number(user?.companyId);
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(companyId) || companyId <= 0) return null;
  return `${companyId}:${id}`;
}

export function sessionChanged(user, token) {
  const identity = userIdentity(user);
  return Boolean(identity && identity !== tokenIdentity(token));
}
