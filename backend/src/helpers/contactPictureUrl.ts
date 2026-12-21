/** Public image projection only; never fetches an arbitrary remote URL. */
export const remoteContactPicture = (value: unknown): string | null => {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > 4096 || /\/nopicture\.png(?:[?#]|$)/i.test(text)) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
};

export const contactPictureUrl = ({ file, remote, companyId, backendUrl, frontendUrl, proxyPort }: {
  file?: string; remote?: string; companyId: number; backendUrl?: string; frontendUrl?: string; proxyPort?: string;
}): string | null => {
  if (file && file !== "nopicture.png") {
    return `${backendUrl}${proxyPort ? `:${proxyPort}` : ""}/public/company${companyId}/contacts/${file}`;
  }
  return remoteContactPicture(remote) || (file === "nopicture.png" ? `${frontendUrl}/nopicture.png` : null);
};
