import React, { useState, useEffect, useCallback, useRef } from "react";
import { DragDropContext, Droppable, Draggable } from "react-beautiful-dnd";
import {
    makeStyles,
    Typography,
    IconButton,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    TextField,
    List,
    ListItem,
    ListItemText,
    ListItemSecondaryAction,
    Select,
    MenuItem as SelectItem,
    FormControl,
    Tooltip,
    Tabs,
    Tab
} from "@material-ui/core";
import PlayArrowIcon from "@material-ui/icons/PlayArrow";
import PauseIcon from "@material-ui/icons/Pause";
import StopIcon from "@material-ui/icons/Stop";
import SettingsIcon from "@material-ui/icons/Settings";
import DeleteIcon from "@material-ui/icons/Delete";
import EditIcon from "@material-ui/icons/Edit";
import AddIcon from "@material-ui/icons/Add";
import MinimizeIcon from "@material-ui/icons/Remove";
import MaximizeIcon from "@material-ui/icons/OpenInBrowser";
import CancelIcon from "@material-ui/icons/Cancel";
import DragIndicatorIcon from "@material-ui/icons/DragIndicator";
import api from "../services/api";
import { toast } from "react-toastify";

const useStyles = makeStyles(() => ({
    sidebarWidget: {
        backgroundColor: "rgba(0,0,0,0.2)",
        color: "#fff",
        borderRadius: 8,
        overflow: "hidden",
        transition: "all 0.2s ease",
        userSelect: "none",
        margin: "8px 8px 4px",
        width: "calc(100% - 16px)",
        boxSizing: "border-box",
    },
    // ── Collapsed sidebar (icon-only) view ─────────────────────────
    collapsedView: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "6px 4px",
        cursor: "pointer",
        backgroundColor: "rgba(0,0,0,0.2)",
        borderRadius: 8,
        margin: "4px auto",
        width: 52,
        gap: 2,
    },
    // ── Minimized bar ──────────────────────────────────────────────
    minimizedBar: {
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "6px 10px",
        cursor: "pointer",
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
    },
    miniTime: {
        fontFamily: "monospace",
        fontSize: 14,
        fontWeight: "bold",
        color: "#3b82f6",
        letterSpacing: 1,
    },
    miniTask: {
        flex: 1,
        fontSize: 11,
        color: "#a1a1aa",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    miniDot: {
        width: 7,
        height: 7,
        borderRadius: "50%",
        backgroundColor: "#22c55e",
        flexShrink: 0,
    },
    miniDotPaused: {
        backgroundColor: "#eab308",
    },
    miniDotIdle: {
        backgroundColor: "#4b5563",
    },
    // ── Expanded widget ────────────────────────────────────────────
    expanded: {
        width: "100%",
    },
    header: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "8px 10px 4px",
        borderBottom: "1px solid rgba(255,255,255,0.07)",
    },
    headerLabel: {
        fontSize: 10,
        color: "#6b7280",
        fontWeight: 700,
        letterSpacing: 1,
        textTransform: "uppercase",
    },
    body: {
        padding: "8px 10px 10px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
    },
    taskSelect: {
        width: "100%",
    },
    timerDisplay: {
        fontFamily: "monospace",
        fontSize: 26,
        fontWeight: "bold",
        letterSpacing: 2,
        color: "#3b82f6",
        margin: "4px 0",
    },
    controls: {
        display: "flex",
        justifyContent: "center",
        gap: 4,
        width: "100%",
    },
    iconBtn: {
        padding: 6,
        color: "#a1a1aa",
        "&:hover": {
            color: "#fff",
            backgroundColor: "rgba(255,255,255,0.1)",
        },
    },
    playBtn: { color: "#22c55e" },
    pauseBtn: { color: "#eab308" },
    stopBtn: { color: "#ef4444" },
    miniBtn: { color: "#6b7280", padding: 4 },
    // ── Mode toggle buttons ────────────────────────────────────────
    modeBtn: {
        minWidth: 90,
        fontSize: 12,
        padding: "3px 10px",
    },
    modeBtnActive: {
        minWidth: 90,
        fontSize: 12,
        padding: "3px 10px",
        fontWeight: "bold",
    },
    dragHandle: {
        color: "#9ca3af",
        cursor: "grab",
        display: "flex",
        alignItems: "center",
        marginRight: 8,
        "&:active": {
            cursor: "grabbing",
        },
    },
    draggableTaskItem: {
        borderRadius: 4,
        transition: "background-color 0.15s ease, box-shadow 0.15s ease",
    },
    draggingTaskItem: {
        backgroundColor: "#ffffff",
        boxShadow: "0 8px 18px rgba(15,23,42,0.18)",
    },
}));

const playBeep = (freq = 440, duration = 200, vol = 100) => {
    try {
        const context = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.frequency.value = freq;
        oscillator.type = "sine";
        gain.gain.value = vol / 100;
        oscillator.start(context.currentTime);
        oscillator.stop(context.currentTime + duration * 0.001);
    } catch (e) {
        console.error("Audio playback not supported or blocked", e);
    }
};

const LS_STATE = (uid) => `timer_state_${uid}`;
const LS_MINI = "timer_minimized";
const LS_PROGRESSION = "timer_progression_mode";
const LS_TASK_SCOPE = "timer_task_scope";

const getTaskVisibility = (task, userId) =>
    task.visibility || (task.userId === userId ? "private" : "team");

const sortTimerTasks = (taskList = []) =>
    [...taskList].sort((a, b) => {
        const visibilityOrder = getTaskVisibility(a) === "private" ? 0 : 1;
        const otherVisibilityOrder = getTaskVisibility(b) === "private" ? 0 : 1;
        if (visibilityOrder !== otherVisibilityOrder) return visibilityOrder - otherVisibilityOrder;

        const orderA = Number.isFinite(Number(a.sortOrder)) ? Number(a.sortOrder) : 0;
        const orderB = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 0;
        if (orderA !== orderB) return orderA - orderB;

        return String(a.name || "").localeCompare(String(b.name || ""));
    });

const reorderList = (list, startIndex, endIndex) => {
    const result = Array.from(list);
    const [removed] = result.splice(startIndex, 1);
    result.splice(endIndex, 0, removed);
    return result;
};

const ProductivityTimer = ({ userId, collapsed }) => {
    const classes = useStyles();

    const [minimized, setMinimized] = useState(
        () => localStorage.getItem(LS_MINI) === "true"
    );

    const [tasks, setTasks] = useState([]);
    const [selectedTaskId, setSelectedTaskId] = useState("");
    const [timeLeft, setTimeLeft] = useState(10 * 60);
    const [isActive, setIsActive] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [sessionId, setSessionId] = useState(null);
    const [defaultGlobalTime] = useState(10);

    const [newTaskName, setNewTaskName] = useState("");
    const [newTaskTime, setNewTaskTime] = useState(10);
    // null = creating new task; taskId = editing existing task
    const [editingTaskId, setEditingTaskId] = useState(null);
    const [tabValue, setTabValue] = useState(0);

    // 'manual' = auto-select next task but don't start; 'automatic' = auto-select and auto-start
    const [progressionMode, setProgressionMode] = useState(
        () => localStorage.getItem(LS_PROGRESSION) || "manual"
    );
    const [taskScope, setTaskScope] = useState(
        () => localStorage.getItem(LS_TASK_SCOPE) || "private"
    );

    const timerRef = useRef(null);
    const tasksRef = useRef(tasks);
    tasksRef.current = tasks;
    const hydratedRef = useRef(false);

    // Wall-clock based timing: store when current run started and timeLeft at that point.
    // This makes the countdown immune to browser tab throttling.
    const runStartedAtRef = useRef(null);      // Date.now() when timer last started/resumed
    const timeLeftAtRunStartRef = useRef(null); // timeLeft value at that moment
    const lastMinuteBeepAtRef = useRef(null);

    // Refs to access latest state inside event listeners without stale closures
    const isActiveRef = useRef(isActive);
    const isPausedRef = useRef(isPaused);
    const sessionIdRef = useRef(sessionId);
    const timeLeftRef = useRef(timeLeft);
    const selectedTaskIdRef = useRef(selectedTaskId);
    const progressionModeRef = useRef(progressionMode);
    const taskScopeRef = useRef(taskScope);
    const userIdRef = useRef(userId);
    isActiveRef.current = isActive;
    isPausedRef.current = isPaused;
    sessionIdRef.current = sessionId;
    timeLeftRef.current = timeLeft;
    selectedTaskIdRef.current = selectedTaskId;
    progressionModeRef.current = progressionMode;
    taskScopeRef.current = taskScope;
    userIdRef.current = userId;

    // Compute remaining seconds using wall clock (accurate even after tab throttling)
    const computeRemaining = useCallback(() => {
        if (!runStartedAtRef.current || timeLeftAtRunStartRef.current === null) {
            return timeLeftRef.current;
        }
        const sinceStart = Math.floor((Date.now() - runStartedAtRef.current) / 1000);
        return Math.max(0, timeLeftAtRunStartRef.current - sinceStart);
    }, []);

    // ── Persist minimize state ─────────────────────────────────────
    useEffect(() => {
        localStorage.setItem(LS_MINI, minimized ? "true" : "false");
    }, [minimized]);

    // ── Persist progression mode ───────────────────────────────────
    useEffect(() => {
        localStorage.setItem(LS_PROGRESSION, progressionMode);
    }, [progressionMode]);

    useEffect(() => {
        localStorage.setItem(LS_TASK_SCOPE, taskScope);
    }, [taskScope]);

    // ── Load timer state on mount ──────────────────────────────────
    useEffect(() => {
        if (!userId) return;
        hydratedRef.current = false;
        fetchTasks();
        loadState();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId]);

    const fetchTasks = async () => {
        try {
            const { data } = await api.get("/timer-tasks");
            setTasks(sortTimerTasks(data));
        } catch (err) {
            console.error(err);
        }
    };

    const loadState = () => {
        const raw = localStorage.getItem(LS_STATE(userId));
        if (!raw) {
            hydratedRef.current = true;
            return;
        }
        try {
            const state = JSON.parse(raw);
            setSelectedTaskId(state.selectedTaskId || "");
            setTaskScope(state.taskScope || localStorage.getItem(LS_TASK_SCOPE) || "private");
            setIsActive(state.isActive || false);
            setIsPaused(state.isPaused || false);
            setSessionId(state.sessionId || null);

            if (state.isActive && !state.isPaused && state.runStartedAt != null) {
                // Restore using absolute run start timestamp — immune to throttling
                const sinceStart = Math.floor((Date.now() - state.runStartedAt) / 1000);
                const restored = Math.max(0, (state.timeLeftAtRunStart || 0) - sinceStart);
                runStartedAtRef.current = state.runStartedAt;
                timeLeftAtRunStartRef.current = state.timeLeftAtRunStart || 0;
                setTimeLeft(restored);
                if (restored === 0) {
                    handleComplete(state.sessionId);
                }
            } else {
                setTimeLeft(state.timeLeft || 10 * 60);
            }
        } catch (e) {
            console.error("Error loading timer state", e);
        } finally {
            window.setTimeout(() => {
                hydratedRef.current = true;
            }, 0);
        }
    };

    const saveState = useCallback(() => {
        if (!userId || !hydratedRef.current) return;

        const state = {
            selectedTaskId,
            taskScope,
            timeLeft,
            isActive,
            isPaused,
            sessionId,
            runStartedAt: runStartedAtRef.current,
            timeLeftAtRunStart: timeLeftAtRunStartRef.current,
        };
        localStorage.setItem(LS_STATE(userId), JSON.stringify(state));
    }, [selectedTaskId, taskScope, timeLeft, isActive, isPaused, sessionId, userId]);

    // Save on every state change
    useEffect(() => {
        saveState();
    }, [saveState]);

    // ── Timer tick (wall-clock based) ──────────────────────────────
    useEffect(() => {
        if (isActive && !isPaused && timeLeft > 0) {
            timerRef.current = setInterval(() => {
                const remaining = computeRemaining();
                if (remaining <= 0) {
                    clearInterval(timerRef.current);
                    handleComplete(sessionIdRef.current);
                    setTimeLeft(0);
                    return;
                }
                const elapsedInCurrentRun = (timeLeftAtRunStartRef.current || 0) - remaining;
                if (
                    remaining > 30 &&
                    elapsedInCurrentRun >= 60 &&
                    elapsedInCurrentRun % 60 === 0 &&
                    lastMinuteBeepAtRef.current !== elapsedInCurrentRun
                ) {
                    lastMinuteBeepAtRef.current = elapsedInCurrentRun;
                    playBeep(660, 120, 45);
                }
                if (remaining === 30) playBeep(200, 100, 50);
                if (remaining <= 10 && remaining > 0) playBeep(440, 150, 70);
                setTimeLeft(remaining);
            }, 500); // poll at 500ms for smooth display even after wake-up
        } else {
            clearInterval(timerRef.current);
        }
        return () => clearInterval(timerRef.current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isActive, isPaused]);

    // ── Correct time when tab regains focus ────────────────────────
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (
                document.visibilityState === "visible" &&
                isActiveRef.current &&
                !isPausedRef.current
            ) {
                const remaining = computeRemaining();
                if (remaining <= 0) {
                    clearInterval(timerRef.current);
                    handleComplete(sessionIdRef.current);
                    setTimeLeft(0);
                } else {
                    setTimeLeft(remaining);
                }
            }
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);
        return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [computeRemaining]);

    // ── Timer actions ──────────────────────────────────────────────
    const handleStart = async (overrideTaskId) => {
        const taskId = overrideTaskId || selectedTaskIdRef.current;
        if (!taskId) {
            toast.warning("Selecione uma tarefa para iniciar o cronômetro.");
            return;
        }
        if (!isActiveRef.current && !isPausedRef.current) {
            try {
                const { data } = await api.post("/timer-sessions", {
                    taskId,
                    status: "active",
                });
                setSessionId(data.id);
                sessionIdRef.current = data.id;
            } catch (err) {
                console.error(err);
                toast.error("Erro ao iniciar sessão de tarefa.");
                return;
            }
        } else if (isPausedRef.current && sessionIdRef.current) {
            try {
                await api.put(`/timer-sessions/${sessionIdRef.current}`, { status: "active" });
            } catch (e) { /* non-critical */ }
        }
        // Record wall-clock start point for accurate background countdown
        runStartedAtRef.current = Date.now();
        timeLeftAtRunStartRef.current = timeLeftRef.current;
        lastMinuteBeepAtRef.current = null;
        setIsActive(true);
        setIsPaused(false);
    };

    const handlePause = async () => {
        // Correct timeLeft to wall-clock value before pausing
        const remaining = computeRemaining();
        setTimeLeft(remaining);
        runStartedAtRef.current = null;
        timeLeftAtRunStartRef.current = null;
        lastMinuteBeepAtRef.current = null;
        setIsPaused(true);
        if (sessionId) {
            try {
                const task = tasksRef.current.find((t) => t.id === selectedTaskId);
                const timeSpent = (task?.defaultTime * 60 || defaultGlobalTime * 60) - remaining;
                await api.put(`/timer-sessions/${sessionId}`, {
                    status: "paused",
                    timeSpent: Math.max(0, timeSpent),
                });
            } catch (err) { /* non-critical */ }
        }
    };

    const handleReset = async () => {
        runStartedAtRef.current = null;
        timeLeftAtRunStartRef.current = null;
        lastMinuteBeepAtRef.current = null;
        setIsActive(false);
        setIsPaused(false);
        if (sessionId) {
            try {
                const task = tasksRef.current.find((t) => t.id === selectedTaskId);
                const timeSpent = (task?.defaultTime * 60 || defaultGlobalTime * 60) - timeLeft;
                await api.put(`/timer-sessions/${sessionId}`, {
                    status: "completed",
                    timeSpent: Math.max(0, timeSpent),
                    endTime: new Date(),
                });
            } catch (err) { /* non-critical */ }
        }
        setSessionId(null);
        const task = tasksRef.current.find((t) => t.id === selectedTaskId);
        setTimeLeft(task ? task.defaultTime * 60 : defaultGlobalTime * 60);
    };

    // ── Task completion: auto-select next task + handle progression mode ──
    const handleComplete = async (sid) => {
        const currentSelectedTaskId = selectedTaskIdRef.current;
        const currentTasks = tasksRef.current.filter(
            (task) => getTaskVisibility(task, userIdRef.current) === taskScopeRef.current
        );
        const mode = progressionModeRef.current;

        runStartedAtRef.current = null;
        timeLeftAtRunStartRef.current = null;
        lastMinuteBeepAtRef.current = null;
        setIsActive(false);
        setIsPaused(false);
        playBeep(880, 500, 100);
        setTimeout(() => playBeep(880, 500, 100), 600);
        toast.success("Tempo finalizado! 🎉");

        if (sid) {
            try {
                const task = currentTasks.find((t) => t.id === currentSelectedTaskId);
                await api.put(`/timer-sessions/${sid}`, {
                    status: "completed",
                    timeSpent: task ? task.defaultTime * 60 : defaultGlobalTime * 60,
                    endTime: new Date(),
                });
            } catch (err) { /* non-critical */ }
        }
        setSessionId(null);

        // ── Auto-select next task in list ──────────────────────────
        const currentIdx = currentTasks.findIndex((t) => t.id === currentSelectedTaskId);
        const nextTask =
            currentIdx >= 0 && currentIdx < currentTasks.length - 1
                ? currentTasks[currentIdx + 1]
                : null;

        if (nextTask) {
            setSelectedTaskId(nextTask.id);
            setTimeLeft(nextTask.defaultTime * 60);

            if (mode === "automatic") {
                // Automatic mode: create session and start timer immediately
                try {
                    const { data } = await api.post("/timer-sessions", {
                        taskId: nextTask.id,
                        status: "active",
                    });
                    const newSid = data.id;
                    setSessionId(newSid);
                    sessionIdRef.current = newSid;
                    runStartedAtRef.current = Date.now();
                    timeLeftAtRunStartRef.current = nextTask.defaultTime * 60;
                    lastMinuteBeepAtRef.current = null;
                    timeLeftRef.current = nextTask.defaultTime * 60;
                    setIsActive(true);
                    setIsPaused(false);
                    toast.info(`▶ Iniciando: ${nextTask.name}`);
                } catch (err) {
                    console.error("Erro ao iniciar próxima tarefa automaticamente", err);
                }
            } else {
                // Manual mode: select task, user starts manually
                toast.info(`Próxima tarefa: ${nextTask.name}`);
            }
        } else {
            // No next task — reset time to current task's default
            const task = currentTasks.find((t) => t.id === currentSelectedTaskId);
            setTimeLeft(task ? task.defaultTime * 60 : defaultGlobalTime * 60);
        }
    };

    const handleTaskChange = (e) => {
        if (isActive && !isPaused) {
            toast.warning("Pause o cronômetro para trocar de tarefa.");
            return;
        }
        const val = e.target.value;
        setSelectedTaskId(val);
        const task = tasksRef.current.find((t) => t.id === val);
        setTimeLeft(task ? task.defaultTime * 60 : defaultGlobalTime * 60);
    };

    const handleTaskScopeChange = (e) => {
        if (isActive && !isPaused) {
            toast.warning("Pause o cronometro para trocar o quadro de tarefas.");
            return;
        }

        const nextScope = e.target.value;
        const nextTasks = tasksRef.current.filter(
            (task) => getTaskVisibility(task, userIdRef.current) === nextScope
        );
        const nextTask = nextTasks[0] || null;

        setTaskScope(nextScope);
        setSelectedTaskId(nextTask ? nextTask.id : "");
        setTimeLeft(nextTask ? nextTask.defaultTime * 60 : defaultGlobalTime * 60);
    };

    const formatTime = (seconds) => {
        const m = Math.floor(seconds / 60).toString().padStart(2, "0");
        const s = (seconds % 60).toString().padStart(2, "0");
        return `${m}:${s}`;
    };

    // ── Settings handlers ──────────────────────────────────────────
    const handleSaveTask = async () => {
        if (!newTaskName.trim()) return;
        try {
            if (editingTaskId) {
                await api.put(`/timer-tasks/${editingTaskId}`, {
                    name: newTaskName,
                    defaultTime: newTaskTime,
                    visibility: tabValue === 0 ? "private" : "team"
                });
                // If the edited task is currently selected, update its timeLeft
                if (selectedTaskId === editingTaskId) {
                    setTimeLeft(newTaskTime * 60);
                }
                toast.success("Tarefa atualizada");
            } else {
                await api.post("/timer-tasks", {
                    name: newTaskName,
                    defaultTime: newTaskTime,
                    visibility: tabValue === 0 ? "private" : "team",
                    sortOrder: displayedTasks.length
                });
                toast.success("Tarefa criada");
            }
            setNewTaskName("");
            setNewTaskTime(10);
            setEditingTaskId(null);
            fetchTasks();
        } catch (err) {
            toast.error(editingTaskId ? "Erro ao atualizar tarefa" : "Erro ao criar tarefa");
        }
    };

    const handleEditTask = (task) => {
        setEditingTaskId(task.id);
        setNewTaskName(task.name);
        setNewTaskTime(task.defaultTime);
    };

    const handleCancelEdit = () => {
        setEditingTaskId(null);
        setNewTaskName("");
        setNewTaskTime(10);
    };

    const handleDeleteTask = async (id) => {
        // If deleting the task being edited, cancel edit first
        if (editingTaskId === id) handleCancelEdit();
        try {
            await api.delete(`/timer-tasks/${id}`);
            fetchTasks();
            if (selectedTaskId === id) setSelectedTaskId("");
        } catch (err) {
            toast.error("Erro ao deletar");
        }
    };

    const handleReorderTasks = async ({ source, destination }) => {
        if (!destination || source.index === destination.index) return;

        const visibility = tabValue === 0 ? "private" : "team";
        const previousTasks = tasks;
        const reordered = reorderList(displayedTasks, source.index, destination.index)
            .map((task, index) => ({ ...task, sortOrder: index }));
        const reorderedIds = new Set(reordered.map((task) => task.id));

        setTasks(sortTimerTasks([
            ...tasks.filter((task) => !reorderedIds.has(task.id)),
            ...reordered
        ]));

        try {
            await api.patch("/timer-tasks/reorder", {
                visibility,
                taskIds: reordered.map((task) => task.id)
            });
            toast.success("Sequencia de tarefas atualizada");
        } catch (err) {
            setTasks(previousTasks);
            toast.error("Erro ao reordenar tarefas");
        }
    };

    const selectedTask = tasks.find((t) => t.id === selectedTaskId);
    const dotClass = isActive && !isPaused
        ? classes.miniDot
        : isPaused
            ? `${classes.miniDot} ${classes.miniDotPaused}`
            : `${classes.miniDot} ${classes.miniDotIdle}`;

    const privateTasks = sortTimerTasks(tasks.filter(t => getTaskVisibility(t, userId) === "private"));
    const teamTasks = sortTimerTasks(tasks.filter(t => getTaskVisibility(t, userId) === "team"));
    const scopedTasks = taskScope === "private" ? privateTasks : teamTasks;
    const displayedTasks = tabValue === 0 ? privateTasks : teamTasks;

    // ── Render ─────────────────────────────────────────────────────
    return (
        <>
            {collapsed ? (
                // Compact icon-only view when sidebar is collapsed (72px)
                <Tooltip title="Cronômetro de Tarefa" placement="right">
                    <div
                        className={classes.collapsedView}
                        onClick={() => setMinimized(false)}
                    >
                        <div className={dotClass} />
                        <span className={classes.miniTime} style={{ fontSize: 11 }}>
                            {formatTime(timeLeft)}
                        </span>
                    </div>
                </Tooltip>
            ) : (
            <div className={classes.sidebarWidget}>
                {minimized ? (
                    // ── Minimized bar ──────────────────────────────
                    <div
                        className={classes.minimizedBar}
                        onClick={() => setMinimized(false)}
                        title="Expandir cronômetro"
                    >
                        <div className={dotClass} />
                        <span className={classes.miniTime}>⏱ {formatTime(timeLeft)}</span>
                        <span className={classes.miniTask}>
                            {selectedTask ? selectedTask.name : "Sem tarefa"}
                        </span>
                        <MaximizeIcon style={{ fontSize: 14, color: "#6b7280", flexShrink: 0 }} />
                    </div>
                ) : (
                    // ── Expanded widget ────────────────────────────
                    <div className={classes.expanded}>
                        <div className={classes.header}>
                            <Typography className={classes.headerLabel}>Tarefa Atual</Typography>
                            <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                                <Tooltip title="Configurações">
                                    <IconButton className={classes.miniBtn} size="small" onClick={() => setSettingsOpen(true)}>
                                        <SettingsIcon style={{ fontSize: 14 }} />
                                    </IconButton>
                                </Tooltip>
                                <Tooltip title="Minimizar">
                                    <IconButton className={classes.miniBtn} size="small" onClick={() => setMinimized(true)}>
                                        <MinimizeIcon style={{ fontSize: 14 }} />
                                    </IconButton>
                                </Tooltip>
                            </div>
                        </div>

                        <div className={classes.body}>
                            <FormControl className={classes.taskSelect} size="small">
                                <Select
                                    value={taskScope}
                                    onChange={handleTaskScopeChange}
                                    disableUnderline
                                    style={{
                                        color: "#fff",
                                        fontSize: 12,
                                        background: "rgba(255,255,255,0.07)",
                                        borderRadius: 4,
                                        padding: "2px 8px",
                                    }}
                                >
                                    <SelectItem value="private">Minhas tarefas</SelectItem>
                                    <SelectItem value="team">Tarefas da equipe</SelectItem>
                                </Select>
                            </FormControl>

                            {scopedTasks.length > 0 ? (
                                <FormControl className={classes.taskSelect} size="small">
                                    <Select
                                        value={selectedTaskId}
                                        onChange={handleTaskChange}
                                        disableUnderline
                                        displayEmpty
                                        style={{
                                            color: "#fff",
                                            fontSize: 12,
                                            background: "rgba(255,255,255,0.07)",
                                            borderRadius: 4,
                                            padding: "2px 8px",
                                        }}
                                    >
                                        <SelectItem value="" disabled>Selecione uma tarefa</SelectItem>
                                        {scopedTasks.map((t) => (
                                            <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                                        ))}
                                    </Select>
                                </FormControl>
                            ) : (
                                <Typography style={{ color: "#6b7280", fontSize: 11 }}>
                                    Nenhuma tarefa. Clique em ⚙️ para criar.
                                </Typography>
                            )}

                            <div className={classes.timerDisplay}>
                                {formatTime(timeLeft)}
                            </div>

                            <div className={classes.controls}>
                                {!isActive || isPaused ? (
                                    <Tooltip title="Iniciar">
                                        <IconButton
                                            className={`${classes.iconBtn} ${classes.playBtn}`}
                                            onClick={() => handleStart()}
                                            size="small"
                                        >
                                            <PlayArrowIcon fontSize="small" />
                                        </IconButton>
                                    </Tooltip>
                                ) : (
                                    <Tooltip title="Pausar">
                                        <IconButton
                                            className={`${classes.iconBtn} ${classes.pauseBtn}`}
                                            onClick={handlePause}
                                            size="small"
                                        >
                                            <PauseIcon fontSize="small" />
                                        </IconButton>
                                    </Tooltip>
                                )}
                                <Tooltip title="Parar/Resetar">
                                    <IconButton
                                        className={`${classes.iconBtn} ${classes.stopBtn}`}
                                        onClick={handleReset}
                                        size="small"
                                    >
                                        <StopIcon fontSize="small" />
                                    </IconButton>
                                </Tooltip>
                            </div>
                        </div>
                    </div>
                )}
            </div>
            )}

            {/* Settings dialog */}
            <Dialog open={settingsOpen} onClose={() => { setSettingsOpen(false); handleCancelEdit(); }} maxWidth="sm" fullWidth>
                <DialogTitle>Configurações de Produtividade ⏱️</DialogTitle>
                <DialogContent dividers>

                    <Tabs value={tabValue} onChange={(e, val) => { setTabValue(val); handleCancelEdit(); }} indicatorColor="primary" textColor="primary" variant="fullWidth" style={{ marginBottom: 15 }}>
                        <Tab label="Minhas Tarefas" />
                        <Tab label="Tarefas da Equipe" />
                    </Tabs>

                    {/* ── Task form: create or edit ──────────────────────────── */}
                    <Typography variant="subtitle2" gutterBottom>
                        {editingTaskId ? "Editar Tarefa" : "Nova Tarefa Rápida"}
                    </Typography>
                    <div style={{ display: "flex", gap: 10, marginBottom: 20, alignItems: "flex-start" }}>
                        <TextField
                            label="Nome da Tarefa"
                            variant="outlined"
                            size="small"
                            fullWidth
                            value={newTaskName}
                            onChange={(e) => setNewTaskName(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") handleSaveTask(); }}
                        />
                        <TextField
                            label="Minutos"
                            variant="outlined"
                            size="small"
                            type="number"
                            style={{ width: 110 }}
                            value={newTaskTime}
                            onChange={(e) => setNewTaskTime(Number(e.target.value))}
                            inputProps={{ min: 1 }}
                        />
                        <Button
                            variant="contained"
                            color="primary"
                            onClick={handleSaveTask}
                            startIcon={editingTaskId ? null : <AddIcon />}
                            style={{ whiteSpace: "nowrap", minWidth: editingTaskId ? 80 : undefined }}
                        >
                            {editingTaskId ? "Salvar" : "Add"}
                        </Button>
                        {editingTaskId && (
                            <Tooltip title="Cancelar edição">
                                <IconButton size="small" onClick={handleCancelEdit} style={{ color: "#6b7280" }}>
                                    <CancelIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        )}
                    </div>

                    {/* ── Task list ──────────────────────────────────────────── */}
                    <Typography variant="subtitle2" gutterBottom>
                        {tabValue === 0 ? "Minhas Tarefas" : "Tarefas da Equipe"} ({displayedTasks.length})
                    </Typography>
                    <DragDropContext onDragEnd={handleReorderTasks}>
                        <Droppable droppableId={tabValue === 0 ? "private-timer-tasks" : "team-timer-tasks"}>
                            {(provided) => (
                                <List
                                    dense
                                    ref={provided.innerRef}
                                    {...provided.droppableProps}
                                    style={{ backgroundColor: "#f5f5f5", borderRadius: 4, maxHeight: 220, overflow: "auto" }}
                                >
                                    {displayedTasks.map((t, index) => (
                                        <Draggable key={t.id} draggableId={`timer-task-${t.id}`} index={index}>
                                            {(dragProvided, snapshot) => (
                                                <ListItem
                                                    ref={dragProvided.innerRef}
                                                    {...dragProvided.draggableProps}
                                                    className={`${classes.draggableTaskItem} ${snapshot.isDragging ? classes.draggingTaskItem : ""}`}
                                                    style={{
                                                        ...dragProvided.draggableProps.style,
                                                        backgroundColor: editingTaskId === t.id ? "#e3f2fd" : undefined,
                                                    }}
                                                >
                                                    <span className={classes.dragHandle} {...dragProvided.dragHandleProps}>
                                                        <DragIndicatorIcon fontSize="small" />
                                                    </span>
                                                    <ListItemText
                                                        primary={t.name}
                                                        secondary={`${t.defaultTime} min`}
                                                    />
                                                    <ListItemSecondaryAction>
                                                        <Tooltip title="Editar">
                                                            <IconButton
                                                                edge="end"
                                                                size="small"
                                                                style={{ color: "#1976d2", marginRight: 2 }}
                                                                onClick={() => handleEditTask(t)}
                                                            >
                                                                <EditIcon fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>
                                                        <Tooltip title="Excluir">
                                                            <IconButton
                                                                edge="end"
                                                                size="small"
                                                                style={{ color: "#ef4444" }}
                                                                onClick={() => handleDeleteTask(t.id)}
                                                            >
                                                                <DeleteIcon fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>
                                                    </ListItemSecondaryAction>
                                                </ListItem>
                                            )}
                                        </Draggable>
                                    ))}
                                    {provided.placeholder}
                                    {displayedTasks.length === 0 && (
                                        <ListItem><ListItemText primary="Sem tarefas. Adicione uma acima." /></ListItem>
                                    )}
                                </List>
                            )}
                        </Droppable>
                    </DragDropContext>

                    {/* ── Progression mode ──────────────────────────────────── */}
                    <div style={{ marginTop: 20 }}>
                        <Typography variant="subtitle2" gutterBottom>Modo de Progressão</Typography>
                        <div style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                            <Button
                                size="small"
                                variant={progressionMode === "manual" ? "contained" : "outlined"}
                                color="primary"
                                className={progressionMode === "manual" ? classes.modeBtnActive : classes.modeBtn}
                                onClick={() => setProgressionMode("manual")}
                            >
                                Manual
                            </Button>
                            <Button
                                size="small"
                                variant={progressionMode === "automatic" ? "contained" : "outlined"}
                                color="primary"
                                className={progressionMode === "automatic" ? classes.modeBtnActive : classes.modeBtn}
                                onClick={() => setProgressionMode("automatic")}
                            >
                                Automático
                            </Button>
                        </div>
                        <Typography variant="body2" color="textSecondary">
                            {progressionMode === "manual"
                                ? "Ao concluir uma tarefa, a próxima é selecionada automaticamente mas você inicia manualmente."
                                : "Ao concluir uma tarefa, a próxima é selecionada e iniciada automaticamente."}
                        </Typography>
                    </div>

                    {/* ── Audio alerts ───────────────────────────────────────── */}
                    <div style={{ marginTop: 20 }}>
                        <Typography variant="subtitle2" gutterBottom>Aviso Sonoro</Typography>
                        <Typography variant="body2" color="textSecondary">
                            Alertas sonoros aos 30 segundos finais e contagem regressiva nos últimos 10 segundos.
                        </Typography>
                    </div>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => { setSettingsOpen(false); handleCancelEdit(); }} color="primary">Fechar</Button>
                </DialogActions>
            </Dialog>
        </>
    );
};

export default ProductivityTimer;
