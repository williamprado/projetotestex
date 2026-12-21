import React, { useContext, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  FormControl,
  FormHelperText,
  Grid,
  InputLabel,
  Select,
  TextField,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import PublicIcon from "@material-ui/icons/Public";
import ScheduleIcon from "@material-ui/icons/Schedule";
import SaveIcon from "@material-ui/icons/Save";
import { toast } from "react-toastify";

import useSettings from "../../hooks/useSettings";
import { AuthContext } from "../../context/Auth/AuthContext";
import { writeCompanyTimezoneCache } from "../../hooks/useCompanyTimezone";
import {
  DEFAULT_TIMEZONE,
  TIMEZONE_GROUPS,
  TIMEZONE_SETTING_KEY,
  getAllTimezones,
  isValidTimezone,
  nowInTzLabel,
  timezoneOffsetLabel,
} from "../../utils/timezones";

// Fuso horário e região da empresa: configuração geral do sistema. Define o
// que é "hoje", "mês atual" e horário local para todo o ecossistema
// (Gestor Financeiro, faturas, IAs, agendamentos). Gravado em Settings com
// a chave "timezone"; padrão: São Paulo, Brasil.

const useStyles = makeStyles((theme) => ({
  header: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1.5),
    marginBottom: theme.spacing(2),
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(59, 130, 246, 0.12)",
    color: "#2563eb",
  },
  title: {
    fontWeight: 700,
  },
  subtitle: {
    color: theme.palette.text.secondary,
    fontSize: 13,
  },
  select: {
    backgroundColor: theme.palette.type === "dark" ? "transparent" : "white",
  },
  clockRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing(1.5),
    padding: theme.spacing(1.5),
    marginTop: theme.spacing(2),
    borderRadius: 8,
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.type === "dark" ? "rgba(255,255,255,0.04)" : "#f8fafc",
  },
  clock: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1),
    fontSize: 14,
    color: theme.palette.text.primary,
  },
  actions: {
    display: "flex",
    gap: theme.spacing(1),
    flexWrap: "wrap",
  },
}));

const findInitialTimezone = (oldSettings) => {
  if (!Array.isArray(oldSettings)) return DEFAULT_TIMEZONE;
  const saved = oldSettings.find((s) => s?.key === TIMEZONE_SETTING_KEY)?.value;
  return isValidTimezone(saved) ? saved : DEFAULT_TIMEZONE;
};

const TimezoneSettings = ({ oldSettings }) => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { update } = useSettings();
  const [timezone, setTimezone] = useState(() => findInitialTimezone(oldSettings));
  const [savedTimezone, setSavedTimezone] = useState(() => findInitialTimezone(oldSettings));
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    const initial = findInitialTimezone(oldSettings);
    setTimezone(initial);
    setSavedTimezone(initial);
  }, [oldSettings]);

  // Relógio ao vivo para conferir o fuso antes de salvar
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const otherTimezones = useMemo(() => getAllTimezones(), []);

  const normalizedSearch = search.trim().toLowerCase();
  const matches = (value, label) =>
    !normalizedSearch ||
    String(value).toLowerCase().includes(normalizedSearch) ||
    String(label).toLowerCase().includes(normalizedSearch);

  const filteredGroups = useMemo(
    () =>
      TIMEZONE_GROUPS.map((group) => ({
        ...group,
        options: group.options.filter((o) => matches(o.value, o.label) || matches(group.country, "")),
      })).filter((group) => group.options.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [normalizedSearch]
  );

  const filteredOthers = useMemo(
    () => otherTimezones.filter((tz) => matches(tz, tz.replace(/_/g, " "))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [otherTimezones, normalizedSearch]
  );

  const listedValues = useMemo(() => {
    const values = new Set(filteredOthers);
    filteredGroups.forEach((group) => group.options.forEach((o) => values.add(o.value)));
    return values;
  }, [filteredGroups, filteredOthers]);

  const handleSave = async () => {
    if (!isValidTimezone(timezone)) {
      toast.error("Escolha um fuso horário válido da lista.");
      return;
    }
    setSaving(true);
    try {
      await update({ key: TIMEZONE_SETTING_KEY, value: timezone });
      writeCompanyTimezoneCache(user?.companyId, timezone);
      setSavedTimezone(timezone);
      toast.success(`Fuso horário salvo: ${timezone} (${timezoneOffsetLabel(timezone)}).`);
    } catch (err) {
      const message = err?.response?.data?.error === "ERR_INVALID_TIMEZONE"
        ? "Fuso horário inválido. Escolha um da lista."
        : "Não foi possível salvar o fuso horário.";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const dirty = timezone !== savedTimezone;

  return (
    <Box>
      <Box className={classes.header}>
        <Box className={classes.headerIcon}>
          <PublicIcon />
        </Box>
        <Box>
          <Typography className={classes.title}>País e fuso horário da empresa</Typography>
          <Typography className={classes.subtitle}>
            Define o "hoje", o "mês atual" e o horário local usados por todo o sistema: Gestor Financeiro,
            faturas, IAs e agendamentos. Padrão: São Paulo, Brasil.
          </Typography>
        </Box>
      </Box>

      <Grid container spacing={2}>
        <Grid item xs={12} md={5}>
          <TextField
            fullWidth
            variant="outlined"
            margin="dense"
            label="Buscar fuso"
            placeholder="Ex.: Brasil, Nova York, Lisboa, Manaus"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Grid>
        <Grid item xs={12} md={7}>
          <FormControl fullWidth variant="outlined" margin="dense">
            <InputLabel htmlFor="company-timezone-select">Fuso horário</InputLabel>
            <Select
              native
              id="company-timezone-select"
              label="Fuso horário"
              className={classes.select}
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
              {filteredGroups.map((group) => (
                <optgroup key={group.country} label={group.country}>
                  {group.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label} ({timezoneOffsetLabel(o.value)})
                    </option>
                  ))}
                </optgroup>
              ))}
              {filteredOthers.length > 0 && (
                <optgroup label="Outros fusos (lista completa)">
                  {filteredOthers.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz.replace(/_/g, " ")} ({timezoneOffsetLabel(tz)})
                    </option>
                  ))}
                </optgroup>
              )}
              {!listedValues.has(timezone) && (
                <option value={timezone}>
                  {String(timezone).replace(/_/g, " ")} ({timezoneOffsetLabel(timezone)})
                </option>
              )}
            </Select>
            <FormHelperText>
              {dirty ? "Alteração pendente: clique em Salvar para aplicar." : "Fuso em uso em todo o sistema."}
            </FormHelperText>
          </FormControl>
        </Grid>
      </Grid>

      <Box className={classes.clockRow}>
        <Box className={classes.clock}>
          <ScheduleIcon fontSize="small" color="action" />
          <span>
            Agora em <b>{timezone}</b>: {nowInTzLabel(timezone)} ({timezoneOffsetLabel(timezone)})
          </span>
        </Box>
        <Box className={classes.actions}>
          <Button
            variant="outlined"
            onClick={() => setTimezone(DEFAULT_TIMEZONE)}
            disabled={saving || timezone === DEFAULT_TIMEZONE}
          >
            Usar padrão (Brasil)
          </Button>
          <Button
            variant="contained"
            color="primary"
            startIcon={<SaveIcon />}
            onClick={handleSave}
            disabled={saving || !dirty}
          >
            {saving ? "Salvando..." : "Salvar"}
          </Button>
        </Box>
      </Box>
    </Box>
  );
};

export default TimezoneSettings;
