import React, { useState } from "react";
import { Box, Button, Collapse, List, ListItem, ListItemIcon, ListItemText, Paper, Typography, useMediaQuery } from "@material-ui/core";
import DashboardIcon from "@material-ui/icons/Dashboard";
import PhoneIcon from "@material-ui/icons/Phone";
import PeopleIcon from "@material-ui/icons/People";
import DescriptionIcon from "@material-ui/icons/Description";
import BuildIcon from "@material-ui/icons/Build";
import SettingsIcon from "@material-ui/icons/Settings";
import CampaignIcon from "@material-ui/icons/Announcement";
import EventIcon from "@material-ui/icons/Event";
import { useHistory, useLocation } from "react-router-dom";

export const voiceCallMenu = [
  ["Dashboard", "/chamadas/dashboard", DashboardIcon], ["Chamadas", "/chamadas", PhoneIcon],
  ["Agentes de IA", "/agentes", PeopleIcon], ["Configurações", "/chamadas/configuracoes", SettingsIcon],
  ["Campanhas", "/chamadas/campanhas", CampaignIcon], ["Calendários", "/chamadas/calendarios", EventIcon],
];

const legacyMenu = [
  ["Agentes de voz antigos", "/chamadas/agentes", PeopleIcon],
  ["Base de voz antiga", "/chamadas/base-conhecimento", DescriptionIcon],
  ["Ferramentas de voz antigas", "/chamadas/ferramentas", BuildIcon]
];

const VoiceCalls = ({ children, title = "Chamadas" }) => {
  const narrow = useMediaQuery("(max-width:900px)");
  const history = useHistory(); const location = useLocation();
  const [legacyOpen, setLegacyOpen] = useState(() => legacyMenu.some(([, path]) => path === location.pathname));
  return <Box display="flex" flexDirection={narrow ? "column" : "row"} minHeight="calc(100vh - 64px)" p={2} gridGap={16}>
    <Paper elevation={0} style={{ width: narrow ? "100%" : 270, flexShrink: 0, border: "1px solid #e2e8f0", borderRadius: 16 }}>
      <Box p={2}><Typography variant="subtitle1" style={{ fontWeight: 800 }}>Central de Chamadas</Typography><Typography variant="caption" color="textSecondary">Wacalls VoIP e SIP/Webphone</Typography></Box>
      <List dense style={narrow ? { display: "flex", overflowX: "auto" } : undefined}>{voiceCallMenu.map(([label, path, Icon]) => <ListItem style={narrow ? { minWidth: 150, width: "auto", flexShrink: 0 } : undefined} button key={path} selected={location.pathname === path} onClick={() => history.push(path)}>
        <ListItemIcon><Icon fontSize="small" /></ListItemIcon><ListItemText primary={label} />
      </ListItem>)}</List>
      <Box px={2} pb={2}>
        <Button size="small" onClick={() => setLegacyOpen(value => !value)} aria-expanded={legacyOpen} aria-controls="voice-legacy-menu">{legacyOpen ? "Ocultar configuração antiga" : "Configuração antiga"}</Button>
        <Collapse in={legacyOpen}>
          <Box id="voice-legacy-menu">
            <Typography variant="caption" color="textSecondary">Acesse os dados antigos enquanto a migração para Agentes de IA é concluída.</Typography>
            <List dense>{legacyMenu.map(([label, path, Icon]) => <ListItem button key={path} selected={location.pathname === path} onClick={() => history.push(path)}><ListItemIcon><Icon fontSize="small" /></ListItemIcon><ListItemText primary={label} /></ListItem>)}</List>
          </Box>
        </Collapse>
      </Box>
    </Paper>
    <Box flex={1} minWidth={0}>{children || <Paper style={{ padding: 24, borderRadius: 16 }}><Typography variant="h5">{title}</Typography><Typography color="textSecondary">Configure este espaço pelo submenu de Chamadas.</Typography></Paper>}</Box>
  </Box>;
};
export default VoiceCalls;
