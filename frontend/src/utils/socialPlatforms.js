// Plataformas de publicação atendidas pela API de posts do Zernio.
// Rótulos em português, cor da marca e limite de caracteres — usados tanto na
// listagem de postagens quanto no modal de criação.

export const SOCIAL_PLATFORMS = {
  instagram: {
    label: "Instagram",
    color: "#E1306C",
    gradient: "linear-gradient(135deg, #833AB4 0%, #E1306C 55%, #F77737 100%)",
    limit: 2200,
  },
  facebook: {
    label: "Facebook",
    color: "#1877F2",
    gradient: "linear-gradient(135deg, #1877F2 0%, #0A58CA 100%)",
    limit: 63206,
  },
  tiktok: {
    label: "TikTok",
    color: "#010101",
    gradient: "linear-gradient(135deg, #25F4EE 0%, #010101 50%, #FE2C55 100%)",
    limit: 2200,
  },
  linkedin: {
    label: "LinkedIn",
    color: "#0A66C2",
    gradient: "linear-gradient(135deg, #0A66C2 0%, #004182 100%)",
    limit: 3000,
  },
  youtube: {
    label: "YouTube",
    color: "#FF0000",
    gradient: "linear-gradient(135deg, #FF0000 0%, #C4302B 100%)",
    limit: 5000,
  },
  threads: {
    label: "Threads",
    color: "#101010",
    gradient: "linear-gradient(135deg, #3A3A3A 0%, #101010 100%)",
    limit: 500,
  },
  twitter: {
    label: "X (Twitter)",
    color: "#14171A",
    gradient: "linear-gradient(135deg, #2B3137 0%, #14171A 100%)",
    limit: 280,
  },
  pinterest: {
    label: "Pinterest",
    color: "#E60023",
    gradient: "linear-gradient(135deg, #E60023 0%, #AD081B 100%)",
    limit: 500,
  },
  bluesky: {
    label: "Bluesky",
    color: "#0085FF",
    gradient: "linear-gradient(135deg, #0085FF 0%, #0060B9 100%)",
    limit: 300,
  },
  reddit: {
    label: "Reddit",
    color: "#FF4500",
    gradient: "linear-gradient(135deg, #FF4500 0%, #D93A00 100%)",
    limit: 40000,
  },
  telegram: {
    label: "Telegram",
    color: "#229ED9",
    gradient: "linear-gradient(135deg, #37BBFE 0%, #007DBB 100%)",
    limit: 4096,
  },
  // O WhatsApp oficial não é rede de postagem (o modal de publicação só lista
  // as contas que a API de posts aceita), mas aparece na análise de inbox —
  // por isso ele existe aqui apenas como rótulo e cor.
  whatsapp: {
    label: "WhatsApp",
    color: "#25D366",
    gradient: "linear-gradient(135deg, #25D366 0%, #128C7E 100%)",
    limit: 4096,
  },
  google_business: {
    label: "Google Empresas",
    color: "#4285F4",
    gradient: "linear-gradient(135deg, #4285F4 0%, #34A853 100%)",
    limit: 1500,
  },
};

export const getPlatformInfo = (platform) =>
  SOCIAL_PLATFORMS[String(platform || "").toLowerCase()] || {
    label: platform || "Canal",
    color: "#667781",
    gradient: "linear-gradient(135deg, #8696A0 0%, #667781 100%)",
    limit: 5000,
  };

// Menor limite entre as plataformas escolhidas — é ele que vale para o texto.
export const getEffectiveLimit = (platforms = []) => {
  const limits = platforms
    .map((platform) => getPlatformInfo(platform).limit)
    .filter(Boolean);
  return limits.length ? Math.min(...limits) : 5000;
};

export const POST_STATUS = {
  draft: { label: "Rascunho", color: "#667781" },
  scheduled: { label: "Agendado", color: "#0A66C2" },
  publishing: { label: "Publicando", color: "#F5A623" },
  published: { label: "Publicado", color: "#00A884" },
  failed: { label: "Falhou", color: "#E53935" },
};

export const getStatusInfo = (status) =>
  POST_STATUS[status] || { label: status || "—", color: "#667781" };

export const TONE_OPTIONS = [
  { value: "profissional", label: "Profissional" },
  { value: "descontraido", label: "Descontraído" },
  { value: "vendedor", label: "Vendedor" },
  { value: "informativo", label: "Informativo" },
  { value: "inspirador", label: "Inspirador" },
];

// Formatos de publicação. O Zernio deriva Reels (vídeo único) e carrossel
// (várias imagens) da mídia; o Story exige contentType explícito. As regras
// abaixo espelham as do backend para o usuário ver o aviso antes de enviar.
export const POST_FORMATS = [
  {
    value: "post",
    label: "Publicação",
    hint: "Vai para o feed. Uma ou mais mídias, ou só texto.",
    platforms: null,
  },
  {
    value: "story",
    label: "Story",
    hint: "Some em 24h. Uma mídia. A legenda não aparece no story.",
    platforms: ["instagram", "facebook"],
  },
  {
    value: "reel",
    label: "Reels",
    hint: "Um vídeo. Também aparece no feed.",
    platforms: ["instagram"],
  },
  {
    value: "carousel",
    label: "Carrossel",
    hint: "De 2 a 10 imagens, na ordem em que você adicionar.",
    platforms: ["instagram", "facebook"],
  },
];

export const getFormatInfo = (value) =>
  POST_FORMATS.find((format) => format.value === value) || POST_FORMATS[0];

export const platformSupportsFormat = (platform, format) => {
  const info = getFormatInfo(format);
  return !info.platforms || info.platforms.includes(platform);
};

// Devolve a mensagem do problema, ou null quando a mídia atende ao formato.
export const validateFormatMedia = (format, mediaItems = []) => {
  const isImage = (item) => String(item.type || "").startsWith("image");
  const isVideo = (item) => String(item.type || "").startsWith("video");

  if (format === "story" && mediaItems.length !== 1) {
    return "O Story aceita exatamente uma imagem ou vídeo.";
  }

  if (format === "reel" && (mediaItems.length !== 1 || !isVideo(mediaItems[0]))) {
    return "O Reels precisa de exatamente um vídeo.";
  }

  if (format === "carousel") {
    if (mediaItems.length < 2) return "O carrossel precisa de pelo menos duas imagens.";
    if (mediaItems.length > 10) return "O carrossel aceita no máximo 10 imagens.";
    if (!mediaItems.every(isImage)) return "O carrossel aceita somente imagens.";
  }

  return null;
};
