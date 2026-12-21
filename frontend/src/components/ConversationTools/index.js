import React, { useMemo, useState } from "react";
import { Badge, IconButton, Tooltip } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import GroupWorkIcon from "@material-ui/icons/GroupWork";
import ScheduleIcon from "@material-ui/icons/Schedule";
import SmartToyOutlinedIcon from "@mui/icons-material/SmartToyOutlined";

import InternalChat from "../InternalChat";

// Larguras fixas: o rail fica na borda esquerda da area de conversas, colado
// na lista, e o painel da ferramenta ativa abre a direita dele, no mesmo padrao
// do GoHighLevel (rail de icones -> painel -> lista de conversas -> conversa).
const RAIL_WIDTH = 52;

// Altura da barra de módulos (Atendimentos > moduleBar: 52px de minHeight +
// 1px de borda). O rail é irmão dessa barra e começa no topo da tela; sem este
// recuo os ícones ficariam na mesma altura dos botões. Com ele, o primeiro
// ícone nasce logo abaixo da barra, na linha das abas Aguardando/Atendendo.
const MODULE_BAR_OFFSET = 63;

const useStyles = makeStyles(() => ({
  rail: {
    width: RAIL_WIDTH,
    minWidth: RAIL_WIDTH,
    maxWidth: RAIL_WIDTH,
    height: "100%",
    flexShrink: 0,
    backgroundColor: "#f0f2f5",
    borderRight: "1px solid #e9edef",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    paddingTop: MODULE_BAR_OFFSET,
    gap: 6,
    zIndex: 6,
  },
  railButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    color: "#54656f",
    "&:hover": {
      backgroundColor: "rgba(0, 168, 132, 0.12)",
      color: "#00a884",
    },
  },
  railButtonActive: {
    backgroundColor: "rgba(0, 168, 132, 0.18)",
    color: "#008069",
    "& .MuiSvgIcon-root": {
      color: "#008069",
    },
  },
  // Separador entre as ferramentas de chat e os módulos que abrem na área
  // de conversa (Gestão de Grupos / Chat Agendamento).
  railDivider: {
    width: 28,
    height: 1,
    margin: "6px 0",
    backgroundColor: "#d1d7db",
    flexShrink: 0,
  },
}));

const ConversationTools = ({
  internalChatEnabled = true,
  onOpenModule,
  activeModule = null,
  canManageGroups = false,
}) => {
  const classes = useStyles();

  const [activeTool, setActiveTool] = useState(null);
  const [totalUnread, setTotalUnread] = useState(0);

  const tools = useMemo(() => {
    const items = [];
    if (internalChatEnabled) {
      items.push({
        key: "internal-chat",
        label: "Chat Interno",
        icon: <ForumOutlinedIcon />,
      });
    }
    return items;
  }, [internalChatEnabled]);

  // Ferramentas que abrem um módulo inteiro na área de conversa (não no painel
  // estreito ao lado do rail). Gestão de Grupos é restrita a administradores,
  // igual ao item correspondente no menu lateral.
  const moduleTools = useMemo(() => {
    if (typeof onOpenModule !== "function") return [];
    const items = [];
    if (canManageGroups) {
      items.push({
        key: "group-management",
        label: "Gestão de Grupos",
        icon: <GroupWorkIcon />,
      });
    }
    items.push({
      key: "chat-agendamento",
      label: "Chat Agendamento",
      icon: <ScheduleIcon />,
    });
    // Copiloto IA: abre a mesma área de conversa, com a lista de conversas do
    // copiloto à esquerda e o chat completo à direita.
    items.push({
      key: "ai-copilot",
      label: "Copiloto IA",
      icon: <SmartToyOutlinedIcon />,
    });
    return items;
  }, [onOpenModule, canManageGroups]);

  // Sem ferramentas habilitadas no plano, a coluna lateral não deve ocupar
  // espaço na tela de conversas.
  if (!tools.length && !moduleTools.length) return null;

  return (
    <>
      <div className={classes.rail}>
        {tools.map((tool) => (
          <Tooltip key={tool.key} title={tool.label} placement="left">
            <IconButton
              className={`${classes.railButton} ${
                activeTool === tool.key ? classes.railButtonActive : ""
              }`}
              aria-label={tool.label}
              onClick={() =>
                setActiveTool((prev) => (prev === tool.key ? null : tool.key))
              }
            >
              <Badge
                color="error"
                badgeContent={tool.key === "internal-chat" ? totalUnread : 0}
                max={99}
                overlap="circle"
              >
                {tool.icon}
              </Badge>
            </IconButton>
          </Tooltip>
        ))}

        {moduleTools.length > 0 && <div className={classes.railDivider} />}

        {moduleTools.map((tool) => (
          <Tooltip key={tool.key} title={tool.label} placement="left">
            <IconButton
              className={`${classes.railButton} ${
                activeModule === tool.key ? classes.railButtonActive : ""
              }`}
              aria-label={tool.label}
              onClick={() => {
                // Fecha o painel estreito para não disputar espaço com o
                // módulo, que ocupa a área de conversa inteira.
                setActiveTool(null);
                onOpenModule(tool.key);
              }}
            >
              {tool.icon}
            </IconButton>
          </Tooltip>
        ))}
      </div>

      {internalChatEnabled && (
        <InternalChat
          visible={activeTool === "internal-chat"}
          onUnreadChange={setTotalUnread}
          onClose={() => setActiveTool(null)}
        />
      )}
    </>
  );
};

export default ConversationTools;
