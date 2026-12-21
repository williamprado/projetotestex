import React from "react";
import { TextField, MenuItem, Box } from "@material-ui/core";
import Chat from "@material-ui/icons/ChatOutlined";
import Phone from "@material-ui/icons/PhoneOutlined";
import Robot from "@material-ui/icons/Android";
import Chart from "@material-ui/icons/BarChart";
import Users from "@material-ui/icons/PeopleOutline";
import Calendar from "@material-ui/icons/EventOutlined";
import Book from "@material-ui/icons/MenuBook";
import Video from "@material-ui/icons/PlayCircleOutline";
import Check from "@material-ui/icons/CheckCircleOutline";
import Briefcase from "@material-ui/icons/BusinessCenterOutlined";
import Home from "@material-ui/icons/HomeOutlined";
import Settings from "@material-ui/icons/SettingsOutlined";
import Shield from "@material-ui/icons/Security";
import Star from "@material-ui/icons/StarBorder";
import Help from "@material-ui/icons/HelpOutline";
import Megaphone from "@material-ui/icons/VolumeUpOutlined";
import Workflow from "@material-ui/icons/AccountTree";
import Mail from "@material-ui/icons/MailOutline";
import ThumbUp from "@material-ui/icons/ThumbUpOutlined";
import ThumbDown from "@material-ui/icons/ThumbDownOutlined";

// Material Icons: Apache 2.0, shipped with the existing application.
export const icons = {
  chat: [Chat, "Conversa"],
  phone: [Phone, "Telefonia"],
  robot: [Robot, "Inteligência artificial"],
  chart: [Chart, "Relatórios"],
  users: [Users, "Equipe"],
  calendar: [Calendar, "Agenda"],
  book: [Book, "Conhecimento"],
  video: [Video, "Vídeo"],
  check: [Check, "Confirmação"],
  briefcase: [Briefcase, "Negócios"],
  home: [Home, "Início"],
  settings: [Settings, "Configurações"],
  shield: [Shield, "Segurança"],
  star: [Star, "Destaque"],
  help: [Help, "Ajuda"],
  megaphone: [Megaphone, "Campanhas"],
  workflow: [Workflow, "Fluxos"],
  mail: [Mail, "E-mail"],
  thumbUp: [ThumbUp, "Útil"],
  thumbDown: [ThumbDown, "Não útil"],
};
const emojiMap = {
  "🏥": "briefcase",
  "⚖️": "shield",
  "📊": "chart",
  "🏠": "home",
  "🚀": "workflow",
  "🛠️": "settings",
  "🧩": "workflow",
  "📈": "chart",
  "📣": "megaphone",
  "🤖": "robot",
  "🗂️": "briefcase",
};
export const SiteIcon = ({ value, size }) => {
  const v = typeof value === "string" ? { name: emojiMap[value] || value } : value || {};
  const Component = (icons[v.name] || icons.help)[0];
  const style = {
    color: v.color || "inherit",
    width: size || v.size || 32,
    height: size || v.size || 32,
    opacity: v.style === "solid" ? 1 : 0.85,
  };
  return v.asset ? (
    <img src={v.asset} alt="" aria-hidden="true" style={{ ...style, objectFit: "contain" }} />
  ) : (
    <Component aria-hidden="true" style={style} />
  );
};
export const IconPicker = ({ value, onChange }) => {
  const [search, setSearch] = React.useState("");
  const v =
    typeof value === "string"
      ? { name: emojiMap[value] || "help" }
      : value || { name: "help", size: 32 };
  return (
    <Box display="flex" flexWrap="wrap" alignItems="center" style={{ gap: 12 }}>
      <SiteIcon value={v} />
      <TextField
        label="Buscar ícone"
        size="small"
        variant="outlined"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <TextField
        select
        label="Ícone vetorial"
        size="small"
        variant="outlined"
        value={v.name || "help"}
        onChange={(e) => onChange({ ...v, name: e.target.value, asset: "" })}
        style={{ minWidth: 170 }}
      >
        {Object.entries(icons)
          .filter(
            ([key, [, label]]) =>
              key === v.name || label.toLowerCase().includes(search.toLowerCase())
          )
          .map(([key, [, label]]) => (
            <MenuItem key={key} value={key}>
              {label}
            </MenuItem>
          ))}
      </TextField>
      <TextField
        label="Cor"
        type="color"
        size="small"
        variant="outlined"
        value={v.color || "#065183"}
        onChange={(e) => onChange({ ...v, color: e.target.value })}
      />
      <TextField
        label="Tamanho"
        type="number"
        size="small"
        variant="outlined"
        value={v.size || 32}
        inputProps={{ min: 16, max: 64 }}
        onChange={(e) => onChange({ ...v, size: Number(e.target.value) })}
        style={{ width: 90 }}
      />
      <TextField
        select
        label="Estilo"
        size="small"
        variant="outlined"
        value={v.style || "outline"}
        onChange={(e) => onChange({ ...v, style: e.target.value })}
      >
        <MenuItem value="outline">Leve</MenuItem>
        <MenuItem value="solid">Destaque</MenuItem>
      </TextField>
      {v.review && <span role="status">Ícone migrado: revise a equivalência.</span>}
    </Box>
  );
};
