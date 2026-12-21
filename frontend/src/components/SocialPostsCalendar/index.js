import React, { useCallback, useEffect, useMemo, useState } from "react";
import moment from "moment";
import "moment/locale/pt-br";

import { Typography, IconButton, Button, Tooltip, CircularProgress } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import ChevronLeftIcon from "@material-ui/icons/ChevronLeft";
import ChevronRightIcon from "@material-ui/icons/ChevronRight";
import AddIcon from "@material-ui/icons/Add";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import SocialPlatformBadge from "../SocialPlatformBadge";
import { getStatusInfo, getFormatInfo } from "../../utils/socialPlatforms";

moment.locale("pt-br");

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  const line = dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)";
  return {
    root: {
      borderRadius: 16,
      border: `1px solid ${line}`,
      background: dark ? "rgba(255,255,255,0.02)" : "#fff",
      overflow: "hidden",
    },
    toolbar: {
      display: "flex",
      alignItems: "center",
      gap: 10,
      padding: "12px 16px",
      borderBottom: `1px solid ${line}`,
      flexWrap: "wrap",
    },
    modeToggle: {
      display: "flex",
      borderRadius: 10,
      overflow: "hidden",
      border: `1px solid ${line}`,
    },
    modeButton: {
      padding: "6px 16px",
      fontSize: 13,
      fontWeight: 700,
      cursor: "pointer",
      color: dark ? "#8696a0" : "#667781",
      background: "transparent",
      transition: "all .18s ease",
      "&:hover": { color: "#00a884" },
    },
    modeButtonActive: {
      color: "#fff",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
      "&:hover": { color: "#fff" },
    },
    todayButton: {
      textTransform: "none",
      fontWeight: 700,
      fontSize: 13,
      borderRadius: 10,
    },
    title: {
      fontSize: 17,
      fontWeight: 800,
      textTransform: "capitalize",
      color: dark ? "#e9edef" : "#111b21",
      minWidth: 180,
      textAlign: "center",
    },
    spacer: { marginLeft: "auto" },
    legend: {
      display: "flex",
      alignItems: "center",
      gap: 10,
      fontSize: 11,
      fontWeight: 600,
      color: dark ? "#8696a0" : "#667781",
      flexWrap: "wrap",
    },
    legendItem: { display: "inline-flex", alignItems: "center", gap: 4 },
    legendDot: { width: 8, height: 8, borderRadius: "50%" },
    weekHeader: {
      display: "grid",
      gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
      borderBottom: `1px solid ${line}`,
    },
    weekHeaderCell: {
      padding: "8px 6px",
      textAlign: "center",
      fontSize: 11,
      fontWeight: 800,
      letterSpacing: 0.4,
      textTransform: "uppercase",
      color: dark ? "#8696a0" : "#667781",
    },
    monthGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
    },
    dayCell: {
      position: "relative",
      minHeight: 108,
      padding: 6,
      borderRight: `1px solid ${line}`,
      borderBottom: `1px solid ${line}`,
      cursor: "pointer",
      transition: "background .15s ease",
      "&:hover": { background: dark ? "rgba(0,168,132,0.08)" : "rgba(0,168,132,0.05)" },
      "&:hover $addHint": { opacity: 1 },
    },
    dayCellOutside: { opacity: 0.4 },
    dayCellToday: {
      background: dark ? "rgba(0,168,132,0.12)" : "rgba(0,168,132,0.07)",
    },
    dayNumber: {
      fontSize: 12,
      fontWeight: 700,
      color: dark ? "#e9edef" : "#111b21",
      display: "flex",
      alignItems: "center",
      gap: 6,
    },
    dayNumberToday: {
      width: 22,
      height: 22,
      borderRadius: "50%",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      color: "#fff",
      background: "#00a884",
    },
    addHint: {
      opacity: 0,
      marginLeft: "auto",
      fontSize: 16,
      color: "#00a884",
      transition: "opacity .15s ease",
    },
    dayPosts: {
      marginTop: 4,
      display: "flex",
      flexDirection: "column",
      gap: 3,
    },
    postChip: {
      display: "flex",
      alignItems: "center",
      gap: 5,
      padding: "3px 6px",
      borderRadius: 7,
      fontSize: 11,
      lineHeight: 1.25,
      cursor: "pointer",
      border: `1px solid ${line}`,
      background: dark ? "rgba(255,255,255,0.04)" : "#fff",
      overflow: "hidden",
      transition: "all .15s ease",
      "&:hover": { borderColor: "#00a884", transform: "translateY(-1px)" },
    },
    postChipBar: { width: 3, alignSelf: "stretch", borderRadius: 3, minHeight: 14 },
    postChipTime: { fontWeight: 800, whiteSpace: "nowrap" },
    postChipText: {
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
      color: dark ? "#e9edef" : "#111b21",
    },
    moreLink: {
      fontSize: 10,
      fontWeight: 700,
      color: "#00a884",
      paddingLeft: 4,
    },
    weekGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
      minHeight: 420,
    },
    weekColumn: {
      borderRight: `1px solid ${line}`,
      padding: 8,
      cursor: "pointer",
      display: "flex",
      flexDirection: "column",
      gap: 6,
      transition: "background .15s ease",
      "&:hover": { background: dark ? "rgba(0,168,132,0.07)" : "rgba(0,168,132,0.04)" },
    },
    weekCard: {
      borderRadius: 10,
      padding: 8,
      border: `1px solid ${line}`,
      background: dark ? "rgba(255,255,255,0.04)" : "#fff",
      display: "flex",
      flexDirection: "column",
      gap: 5,
      cursor: "pointer",
      transition: "all .15s ease",
      "&:hover": { borderColor: "#00a884", transform: "translateY(-1px)" },
    },
    weekCardTop: { display: "flex", alignItems: "center", gap: 5 },
    weekCardTime: {
      fontSize: 11,
      fontWeight: 800,
      color: dark ? "#e9edef" : "#111b21",
    },
    weekCardText: {
      fontSize: 11.5,
      lineHeight: 1.35,
      color: dark ? "#c9d1d5" : "#3f4a52",
      display: "-webkit-box",
      WebkitLineClamp: 3,
      WebkitBoxOrient: "vertical",
      overflow: "hidden",
    },
    emptyColumn: {
      fontSize: 11,
      fontStyle: "italic",
      color: dark ? "#55636b" : "#aab4b9",
      textAlign: "center",
      marginTop: 12,
    },
    loading: { display: "flex", justifyContent: "center", padding: 40 },
  };
});

const WEEK_DAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MAX_CHIPS_PER_DAY = 3;

// Planner das publicações: visão de mês e de semana sobre os mesmos posts da
// listagem. Clicar num dia abre a criação já com a data preenchida.
const SocialPostsCalendar = ({ onCreateAt, onOpenPost, refreshKey }) => {
  const classes = useStyles();

  const [mode, setMode] = useState("month");
  const [cursor, setCursor] = useState(() => moment());
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);

  const range = useMemo(() => {
    if (mode === "week") {
      return {
        start: cursor.clone().startOf("week"),
        end: cursor.clone().endOf("week"),
      };
    }
    return {
      start: cursor.clone().startOf("month").startOf("week"),
      end: cursor.clone().endOf("month").endOf("week"),
    };
  }, [cursor, mode]);

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/social-posts", {
        params: {
          from: range.start.toISOString(),
          to: range.end.toISOString(),
        },
      });
      setPosts(data.posts || []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts, refreshKey]);

  // Agrupa por dia uma única vez: cada célula só consulta a própria chave.
  const postsByDay = useMemo(() => {
    const map = {};
    posts.forEach((post) => {
      const reference = post.scheduledFor || post.createdAt;
      const key = moment(reference).format("YYYY-MM-DD");
      if (!map[key]) map[key] = [];
      map[key].push(post);
    });
    Object.values(map).forEach((list) =>
      list.sort(
        (a, b) =>
          moment(a.scheduledFor || a.createdAt).valueOf() -
          moment(b.scheduledFor || b.createdAt).valueOf()
      )
    );
    return map;
  }, [posts]);

  const days = useMemo(() => {
    const list = [];
    const cursorDay = range.start.clone();
    while (cursorDay.isSameOrBefore(range.end, "day")) {
      list.push(cursorDay.clone());
      cursorDay.add(1, "day");
    }
    return list;
  }, [range]);

  const shift = (direction) => {
    setCursor((prev) =>
      prev.clone().add(direction, mode === "week" ? "week" : "month")
    );
  };

  const title =
    mode === "week"
      ? `${range.start.format("DD MMM")} — ${range.end.format("DD MMM YYYY")}`
      : cursor.format("MMMM YYYY");

  const handleDayClick = (day) => {
    // Agendamento novo cai às 09:00 do dia escolhido; dias passados não abrem.
    if (day.isBefore(moment(), "day")) return;
    onCreateAt?.(day.clone().hour(9).minute(0).second(0));
  };

  const renderChip = (post) => {
    const statusInfo = getStatusInfo(post.status);
    const platform = post.targets?.[0]?.platform;
    const time = moment(post.scheduledFor || post.createdAt).format("HH:mm");

    return (
      <Tooltip
        key={post.id}
        arrow
        title={`${statusInfo.label} • ${
          post.contentFormat && post.contentFormat !== "post"
            ? `${getFormatInfo(post.contentFormat).label} • `
            : ""
        }${post.content || "(publicação apenas com mídia)"}`}
      >
        <div
          className={classes.postChip}
          onClick={(event) => {
            event.stopPropagation();
            onOpenPost?.(post);
          }}
        >
          <span
            className={classes.postChipBar}
            style={{ background: statusInfo.color }}
          />
          <span className={classes.postChipTime}>{time}</span>
          {platform && <SocialPlatformBadge platform={platform} size={14} />}
          <span className={classes.postChipText}>
            {post.content || "mídia"}
          </span>
        </div>
      </Tooltip>
    );
  };

  return (
    <div className={classes.root}>
      <div className={classes.toolbar}>
        <div className={classes.modeToggle}>
          <div
            className={`${classes.modeButton} ${
              mode === "week" ? classes.modeButtonActive : ""
            }`}
            onClick={() => setMode("week")}
          >
            Semana
          </div>
          <div
            className={`${classes.modeButton} ${
              mode === "month" ? classes.modeButtonActive : ""
            }`}
            onClick={() => setMode("month")}
          >
            Mês
          </div>
        </div>

        <IconButton size="small" onClick={() => shift(-1)}>
          <ChevronLeftIcon />
        </IconButton>
        <Button
          size="small"
          className={classes.todayButton}
          onClick={() => setCursor(moment())}
        >
          Hoje
        </Button>
        <IconButton size="small" onClick={() => shift(1)}>
          <ChevronRightIcon />
        </IconButton>

        <Typography className={classes.title}>{title}</Typography>

        <div className={classes.spacer} />

        <div className={classes.legend}>
          {["scheduled", "published", "failed", "draft"].map((status) => {
            const info = getStatusInfo(status);
            return (
              <span key={status} className={classes.legendItem}>
                <span
                  className={classes.legendDot}
                  style={{ background: info.color }}
                />
                {info.label}
              </span>
            );
          })}
        </div>
      </div>

      {loading && posts.length === 0 ? (
        <div className={classes.loading}>
          <CircularProgress size={26} />
        </div>
      ) : mode === "month" ? (
        <>
          <div className={classes.weekHeader}>
            {WEEK_DAYS.map((day) => (
              <div key={day} className={classes.weekHeaderCell}>
                {day}
              </div>
            ))}
          </div>
          <div className={classes.monthGrid}>
            {days.map((day) => {
              const key = day.format("YYYY-MM-DD");
              const dayPosts = postsByDay[key] || [];
              const isToday = day.isSame(moment(), "day");
              const isOutside = !day.isSame(cursor, "month");

              return (
                <div
                  key={key}
                  className={`${classes.dayCell} ${
                    isOutside ? classes.dayCellOutside : ""
                  } ${isToday ? classes.dayCellToday : ""}`}
                  onClick={() => handleDayClick(day)}
                >
                  <div className={classes.dayNumber}>
                    <span className={isToday ? classes.dayNumberToday : ""}>
                      {day.date()}
                    </span>
                    <AddIcon className={classes.addHint} />
                  </div>

                  <div className={classes.dayPosts}>
                    {dayPosts.slice(0, MAX_CHIPS_PER_DAY).map(renderChip)}
                    {dayPosts.length > MAX_CHIPS_PER_DAY && (
                      <span className={classes.moreLink}>
                        +{dayPosts.length - MAX_CHIPS_PER_DAY} publicação(ões)
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className={classes.weekHeader}>
            {days.map((day) => (
              <div key={day.format("YYYY-MM-DD")} className={classes.weekHeaderCell}>
                {day.format("ddd DD")}
              </div>
            ))}
          </div>
          <div className={classes.weekGrid}>
            {days.map((day) => {
              const key = day.format("YYYY-MM-DD");
              const dayPosts = postsByDay[key] || [];
              const isToday = day.isSame(moment(), "day");

              return (
                <div
                  key={key}
                  className={`${classes.weekColumn} ${
                    isToday ? classes.dayCellToday : ""
                  }`}
                  onClick={() => handleDayClick(day)}
                >
                  {dayPosts.length === 0 ? (
                    <span className={classes.emptyColumn}>—</span>
                  ) : (
                    dayPosts.map((post) => {
                      const statusInfo = getStatusInfo(post.status);
                      const platforms = Array.from(
                        new Set((post.targets || []).map((t) => t.platform))
                      );
                      return (
                        <div
                          key={post.id}
                          className={classes.weekCard}
                          style={{ borderLeft: `3px solid ${statusInfo.color}` }}
                          onClick={(event) => {
                            event.stopPropagation();
                            onOpenPost?.(post);
                          }}
                        >
                          <div className={classes.weekCardTop}>
                            <span className={classes.weekCardTime}>
                              {moment(post.scheduledFor || post.createdAt).format(
                                "HH:mm"
                              )}
                            </span>
                            {platforms.slice(0, 3).map((platform) => (
                              <SocialPlatformBadge
                                key={platform}
                                platform={platform}
                                size={16}
                              />
                            ))}
                            {post.aiGenerated && (
                              <AutoAwesomeIcon
                                style={{ fontSize: 12, color: "#9333ea", marginLeft: "auto" }}
                              />
                            )}
                          </div>
                          <div className={classes.weekCardText}>
                            {post.content || "(publicação apenas com mídia)"}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

export default SocialPostsCalendar;
