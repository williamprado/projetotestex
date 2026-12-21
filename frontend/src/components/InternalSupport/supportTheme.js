export const supportAccent = value => /^#[0-9a-f]{6}$/i.test(value || "") ? value : "#0f766e";
export const supportForeground = value => {
  const hex = supportAccent(value);
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
  return rgb.reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0) > 0.179 ? "#000000" : "#ffffff";
};
export const launcherChannel = (channels, session) => {
  const current = session?.publicId ? channels.find(channel => channel.publicId === session.publicId) : channels[0];
  return { ...session?.channel, ...current };
};
