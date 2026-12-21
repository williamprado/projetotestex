import React from "react";
import InstagramIcon from "@mui/icons-material/Instagram";
import FacebookIcon from "@mui/icons-material/Facebook";
import LinkedInIcon from "@mui/icons-material/LinkedIn";
import YouTubeIcon from "@mui/icons-material/YouTube";
import TwitterIcon from "@mui/icons-material/Twitter";
import PinterestIcon from "@mui/icons-material/Pinterest";
import RedditIcon from "@mui/icons-material/Reddit";
import TelegramIcon from "@mui/icons-material/Telegram";
import MusicNoteIcon from "@mui/icons-material/MusicNote";
import AlternateEmailIcon from "@mui/icons-material/AlternateEmail";
import CloudIcon from "@mui/icons-material/Cloud";
import StorefrontIcon from "@mui/icons-material/Storefront";
import PublicIcon from "@mui/icons-material/Public";

import { getPlatformInfo } from "../../utils/socialPlatforms";

const ICONS = {
  instagram: InstagramIcon,
  facebook: FacebookIcon,
  linkedin: LinkedInIcon,
  youtube: YouTubeIcon,
  twitter: TwitterIcon,
  pinterest: PinterestIcon,
  reddit: RedditIcon,
  telegram: TelegramIcon,
  tiktok: MusicNoteIcon,
  threads: AlternateEmailIcon,
  bluesky: CloudIcon,
  google_business: StorefrontIcon,
};

// Selo circular da plataforma com o degradê da marca. Usado nos cards de
// conta, nos chips da listagem e no preview da publicação.
const SocialPlatformBadge = ({ platform, size = 36, style, className }) => {
  const info = getPlatformInfo(platform);
  const Icon = ICONS[String(platform || "").toLowerCase()] || PublicIcon;

  return (
    <span
      className={className}
      title={info.label}
      style={{
        width: size,
        height: size,
        minWidth: size,
        borderRadius: "50%",
        background: info.gradient,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#fff",
        boxShadow: `0 4px 12px ${info.color}40`,
        ...style,
      }}
    >
      <Icon style={{ fontSize: Math.round(size * 0.55) }} />
    </span>
  );
};

export default SocialPlatformBadge;
