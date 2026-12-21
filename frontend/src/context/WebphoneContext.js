import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import JsSIP from "jssip";
import { toast } from "react-toastify";
import api from "../services/api";
import {
  defaultCallProviderSettings,
  getCallProviderSettings,
  startProviderCall,
} from "../services/callProviderService";
import { openWaCallsCall, getWaCallsClientId, isWaCallsVideoSupported } from "../lib/wacallsCall";
import { AuthContext } from "./Auth/AuthContext";
import { usePlanPermissions } from "./PlanPermissionsContext";
import { useSocket } from "./SocketContext";

const WebphoneContext = createContext();

const resolveOutboundDid = async (payload) => {
  try {
    const { data } = await api.post("/sip/resolve-outbound-did", payload);
    return data;
  } catch (error) {
    console.warn("[Webphone] resolveOutboundDid failed", error);
    return null;
  }
};

const createSipCallLog = async (payload) => {
  try {
    const { data } = await api.post("/sip-call-logs", payload);
    return data;
  } catch (error) {
    console.warn("[Webphone] createSipCallLog failed", error);
    return null;
  }
};

const updateSipCallLogStatus = async (id, payload) => {
  try {
    const { data } = await api.put(`/sip-call-logs/${id}/status`, payload);
    return data;
  } catch (error) {
    console.warn("[Webphone] updateSipCallLogStatus failed", error);
    return null;
  }
};

const loadUserExtensionsFromApi = async () => {
  try {
    const { data } = await api.get("/sip-extensions");
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.warn("[Webphone] loadUserExtensions failed", error);
    return [];
  }
};

// Busca credenciais ICE (STUN/TURN) efêmeras no backend. Retorna null em falha
// para que o chamador aplique fallback STUN e não quebre o webphone.
const fetchIceServers = async () => {
  try {
    const { data } = await api.get("/sip/ice-servers");
    if (data && Array.isArray(data.iceServers) && data.iceServers.length) {
      return data.iceServers;
    }
  } catch (error) {
    console.warn("[Webphone] fetchIceServers failed, usando STUN fallback", error);
  }
  return null;
};

const normalizeBrazilianNumber = (value = "") => {
  let number = String(value || "").replace(/\D/g, "");

  if (number.startsWith("00")) {
    number = number.slice(2);
  }

  if (number.startsWith("0") && number.length >= 11) {
    number = number.slice(1);
  }

  if (!number.startsWith("55") && (number.length === 10 || number.length === 11)) {
    number = `55${number}`;
  }

  if (number.startsWith("55") && number.length === 12) {
    const subscriber = number.slice(4);
    if (/^[6-9]/.test(subscriber)) {
      number = `${number.slice(0, 4)}9${subscriber}`;
    }
  }

  return number;
};

const normalizePhone = (value = "") => {
  const cleaned = String(value || "").replace(/[^\d*#]/g, "");

  if (!cleaned || /[*#]/.test(cleaned)) {
    return cleaned;
  }

  return normalizeBrazilianNumber(cleaned);
};

const sortSequenceTargets = (targets = []) =>
  [...targets].sort((left, right) => {
    const leftAttempts = Number(left.attempts || 0);
    const rightAttempts = Number(right.attempts || 0);

    if (leftAttempts !== rightAttempts) {
      return leftAttempts - rightAttempts;
    }

    return Number(left.orderIndex || 0) - Number(right.orderIndex || 0);
  });

const createTonePlayer = () => {
  let audioCtx = null;
  let toneTimers = [];

  const getCtx = () => {
    if (!audioCtx || audioCtx.state === "closed") {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  };

  const beep = (freq, durationMs, volume = 0.25, type = "sine") => {
    try {
      const c = getCtx();
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.value = volume;
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start();
      setTimeout(() => { try { osc.stop(); } catch (e) {} }, durationMs);
    } catch (e) {
      console.warn("[Webphone] tone error:", e);
    }
  };

  const stop = () => {
    if (toneTimers.length) {
      toneTimers.forEach(timer => clearTimeout(timer));
      toneTimers = [];
    }
  };

  const ringback = () => {
    // Brazilian ringback: 425 Hz, 1s on / 4s off
    stop();
    const cycle = () => {
      beep(425, 1000);
      toneTimers.push(setTimeout(cycle, 5000));
    };
    cycle();
  };

  const ringtone = () => {
    // Incoming ring: double beep (500 Hz, 400ms + 400ms), every 3s — differs
    // from the ringback so the operator can tell the call direction.
    stop();
    const cycle = () => {
      beep(500, 400, 0.35);
      toneTimers.push(setTimeout(() => beep(500, 400, 0.35), 700));
      toneTimers.push(setTimeout(cycle, 3000));
    };
    cycle();
  };

  const busy = () => {
    // Busy: 425 Hz, 250ms on / 250ms off × 6
    stop();
    [0, 500, 1000, 1500, 2000, 2500].forEach(t =>
      setTimeout(() => beep(425, 250, 0.3), t)
    );
  };

  const failed = () => {
    // 3 short descending beeps for invalid/failed
    stop();
    beep(880, 150, 0.2, "square");
    setTimeout(() => beep(660, 150, 0.2, "square"), 220);
    setTimeout(() => beep(440, 200, 0.2, "square"), 440);
  };

  return { ringback, ringtone, busy, failed, stop };
};

export const WebphoneProvider = ({ children }) => {
  const { user, isAuth } = useContext(AuthContext);
  const { loading: planLoading, webphone: canUseWebphone } = usePlanPermissions();
  const { on: socketOn } = useSocket();

  const [ua, setUa] = useState(null);
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState("disconnected");
  const [sipSettings, setSipSettings] = useState(null);
  const [callProviderSettings, setCallProviderSettings] = useState(defaultCallProviderSettings);
  const [wacallsConnections, setWacallsConnections] = useState([]);
  const [sipLoading, setSipLoading] = useState(false);
  const [currentLead, setCurrentLead] = useState(null);
  const [currentCallContext, setCurrentCallContext] = useState(null);
  const [muted, setMuted] = useState(false);
  const [callVideoStreams, setCallVideoStreams] = useState({ local: null, remote: null });
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelMinimized, setPanelMinimized] = useState(false);
  // Chamada entrante wacalls: a IA atende automaticamente pela engine — o
  // botão "Atender chamada" do Webfone não se aplica (a mídia é da bridge,
  // não do navegador).
  const [incomingManaged, setIncomingManaged] = useState(false);
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [dialNumber, setDialNumber] = useState("");
  const [recentCalls, setRecentCalls] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("dialer");
  const [activeSequence, setActiveSequence] = useState(null);
  // "Ligar com IA": com provider wacalls, a chamada de saída é iniciada e
  // conduzida pelo agente de voz IA — a mídia nunca passa pelo navegador.
  // Vale para o discador e para as sequências.
  const [voiceAgentDial, setVoiceAgentDial] = useState(() => {
    try {
      return window.localStorage.getItem("webphone_voice_agent_dial") === "true";
    } catch (err) {
      return false;
    }
  });
  const [sequenceLoading, setSequenceLoading] = useState(false);
  const [activeCallRecord, setActiveCallRecord] = useState(null);
  const [recordingState, setRecordingState] = useState("idle");
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [selectedDid, setSelectedDid] = useState("");
  const [currentExtension, setCurrentExtension] = useState(null);
  const [availableDids, setAvailableDids] = useState([]);
  const [selectedDidInfo, setSelectedDidInfo] = useState(null);
  const [currentSipCallLogId, setCurrentSipCallLogId] = useState(null);

  const uaRef = useRef(null);
  const sessionRef = useRef(null);
  const activeCallRecordIdRef = useRef(null);
  const callStartedAtRef = useRef(null);
  const callAnsweredRef = useRef(false);
  const currentSequenceTargetRef = useRef(null);
  const sequenceTimerRef = useRef(null);
  const isPlacingSequenceCallRef = useRef(false);
  const voiceAgentDialRef = useRef(voiceAgentDial);
  const activeSequenceRef = useRef(null);
  const aiSequencePendingTargetRef = useRef(null);
  const scheduleNextSequenceDialRef = useRef(null);
  // Chamada recebida do canal Wacalls aguardando o operador atender. Guarda o
  // par sessão/chamada da engine para o aceite e o WebRTC.
  const wacallsIncomingRef = useRef(null);

  useEffect(() => {
    voiceAgentDialRef.current = voiceAgentDial;
    try {
      window.localStorage.setItem("webphone_voice_agent_dial", voiceAgentDial ? "true" : "false");
    } catch (err) {}
  }, [voiceAgentDial]);

  useEffect(() => {
    activeSequenceRef.current = activeSequence;
  }, [activeSequence]);
  const autoRestorePanelOnLeadCloseRef = useRef(false);
  const mediaRecorderRef = useRef(null);
  const recordingChunksRef = useRef([]);
  const recordingCleanupRef = useRef(null);
  const recordingStopResolverRef = useRef(null);
  const recordingStartedAtRef = useRef(null);
  const recordingIntervalRef = useRef(null);
  const callMediaStreamRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const shouldAutoReconnectRef = useRef(false);
  const startRecordingRef = useRef(null);
  const tonePlayerRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const currentSipCallLogIdRef = useRef(null);
  const iceServersRef = useRef(null);
  // Chamada nativa WhatsMeow ativa: { callId, pc } (RTCPeerConnection browser↔voip-bridge)
  const whatsmeowCallRef = useRef(null);

  // Resolve iceServers (STUN/TURN) com cache + fallback STUN, sem quebrar a chamada.
  const resolveIceServers = useCallback(async (stunFallback) => {
    const fetched = await fetchIceServers();
    if (fetched && fetched.length) {
      iceServersRef.current = fetched;
      return fetched;
    }
    if (iceServersRef.current) {
      return iceServersRef.current;
    }
    return [{ urls: stunFallback || "stun:stun.l.google.com:19302" }];
  }, []);

  useEffect(() => {
    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.style.display = "none";
    document.body.appendChild(audio);
    remoteAudioRef.current = audio;
    return () => {
      audio.srcObject = null;
      try { document.body.removeChild(audio); } catch (e) {}
    };
  }, []);

  const clearSequenceTimer = useCallback(() => {
    if (sequenceTimerRef.current) {
      window.clearTimeout(sequenceTimerRef.current);
      sequenceTimerRef.current = null;
    }
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const getRegisteredStatus = useCallback(() => {
    const currentUa = uaRef.current;

    if (!currentUa) {
      return "disconnected";
    }

    return currentUa.isRegistered?.() ? "connected" : "connecting";
  }, []);

  const scheduleSipReconnect = useCallback(() => {
    if (!shouldAutoReconnectRef.current) {
      return;
    }

    clearReconnectTimer();
    setStatus("connecting");

    reconnectTimerRef.current = window.setTimeout(() => {
      const currentUa = uaRef.current;

      if (!currentUa || !shouldAutoReconnectRef.current) {
        return;
      }

      try {
        if (currentUa.isConnected?.() === false) {
          currentUa.start();
          return;
        }

        if (!currentUa.isRegistered?.()) {
          currentUa.register();
        }
      } catch (error) {
        console.error("[Webphone] SIP reconnect failed", error);
        setStatus("disconnected");
      }
    }, 1500);
  }, [clearReconnectTimer]);

  const releaseCallMediaStream = useCallback(() => {
    if (!callMediaStreamRef.current) {
      return;
    }

    try {
      callMediaStreamRef.current.getTracks().forEach((track) => track.stop());
    } catch (error) {
      console.error("[Webphone] Failed to release call media stream", error);
    }

    callMediaStreamRef.current = null;
  }, []);

  const resetCallState = useCallback(() => {
    releaseCallMediaStream();
    if (whatsmeowCallRef.current?.pc) {
      try { whatsmeowCallRef.current.pc.close(); } catch (e) {}
      whatsmeowCallRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    setCallVideoStreams({ local: null, remote: null });
    setSession(null);
    setMuted(false);
    setCallDuration(0);
    setActiveCallRecord(null);
    setSelectedDidInfo(null);
    setCurrentSipCallLogId(null);
    sessionRef.current = null;
    activeCallRecordIdRef.current = null;
    currentSipCallLogIdRef.current = null;
    callStartedAtRef.current = null;
    callAnsweredRef.current = false;
    wacallsIncomingRef.current = null;
  }, [releaseCallMediaStream]);

  const closePanel = useCallback(() => {
    setPanelOpen(false);
    setPanelMinimized(false);
    autoRestorePanelOnLeadCloseRef.current = false;
  }, []);

  const minimizePanel = useCallback((reason = "manual") => {
    setPanelOpen(true);
    setPanelMinimized(true);
    autoRestorePanelOnLeadCloseRef.current = reason === "lead-modal";
  }, []);

  const restorePanel = useCallback(() => {
    if (!panelOpen) {
      setPanelOpen(true);
      if (leadModalOpen) {
        setPanelMinimized(true);
      }
    }
    if (!leadModalOpen) {
      setPanelMinimized(false);
    }
    autoRestorePanelOnLeadCloseRef.current = false;
  }, [leadModalOpen, panelOpen]);

  const syncLeadModalState = useCallback((isOpen) => {
    setLeadModalOpen(isOpen);

    if (isOpen) {
      if (panelOpen && !panelMinimized) {
        setPanelMinimized(true);
        autoRestorePanelOnLeadCloseRef.current = true;
      } else {
        autoRestorePanelOnLeadCloseRef.current = false;
      }
      return;
    }

    if (autoRestorePanelOnLeadCloseRef.current && panelOpen) {
      setPanelMinimized(false);
    }
    autoRestorePanelOnLeadCloseRef.current = false;
  }, [panelMinimized, panelOpen]);

  const loadRecordings = useCallback(async (filters = {}) => {
    try {
      const { data } = await api.get("/call-recordings", { params: filters });
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.error("[Webphone] Failed to load recordings", error);
      return [];
    }
  }, []);

  const clearRecordingInterval = useCallback(() => {
    if (recordingIntervalRef.current) {
      window.clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
  }, []);

  const cleanupRecordingResources = useCallback(() => {
    clearRecordingInterval();
    if (typeof recordingCleanupRef.current === "function") {
      try {
        recordingCleanupRef.current();
      } catch (error) {
        console.error("[Webphone] Failed to cleanup recording resources", error);
      }
    }
    recordingCleanupRef.current = null;
    mediaRecorderRef.current = null;
    recordingChunksRef.current = [];
    recordingStartedAtRef.current = null;
    setRecordingState("idle");
    setRecordingDuration(0);
  }, [clearRecordingInterval]);

  const buildRecordingStream = useCallback(async () => {
    const currentSession = sessionRef.current;
    const peerConnection =
      currentSession?.connection ||
      currentSession?._connection ||
      currentSession?.rtcSession?.connection ||
      null;

    if (!peerConnection) {
      throw new Error("Conexão de mídia da chamada não encontrada.");
    }

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) {
      throw new Error("Seu navegador não suporta captura de áudio.");
    }

    const audioContext = new AudioContextCtor();
    await audioContext.resume();
    const destination = audioContext.createMediaStreamDestination();
    const sources = [];

    const connectTrack = (track) => {
      if (!track || track.kind !== "audio") {
        return;
      }

      const sourceStream = new MediaStream([track]);
      const sourceNode = audioContext.createMediaStreamSource(sourceStream);
      sourceNode.connect(destination);
      sources.push(sourceNode);
    };

    (peerConnection.getSenders?.() || []).forEach((sender) => connectTrack(sender.track));
    (peerConnection.getReceivers?.() || []).forEach((receiver) => connectTrack(receiver.track));

    if (!destination.stream.getAudioTracks().length) {
      throw new Error("Nenhuma trilha de áudio disponível para gravação.");
    }

    return {
      stream: destination.stream,
      cleanup: () => {
        sources.forEach((source) => {
          try {
            source.disconnect();
          } catch (_error) {}
        });
        destination.stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch (_error) {}
        });
        audioContext.close().catch(() => {});
      },
    };
  }, []);

  const uploadRecording = useCallback(async (blob, durationSeconds) => {
    if (!activeCallRecordIdRef.current) {
      return null;
    }

    const formData = new FormData();
    formData.append("file", blob, `call-${activeCallRecordIdRef.current}.webm`);
    formData.append("callRecordId", String(activeCallRecordIdRef.current));
    formData.append("leadId", String(currentLead?.id || currentCallContext?.leadId || ""));
    formData.append("opportunityId", String(currentLead?.opportunityId || currentCallContext?.opportunityId || ""));
    formData.append("pipelineId", String(currentLead?.pipelineId || currentCallContext?.pipelineId || ""));
    formData.append("stageId", String(currentLead?.stageId || currentCallContext?.stageId || ""));
    formData.append("duration", String(durationSeconds || 0));
    formData.append("source", "browser");
    formData.append("metadata", JSON.stringify({
      fileType: blob.type || "audio/webm",
    }));

    const { data } = await api.post("/call-recordings/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });

    return data;
  }, [currentCallContext, currentLead]);

  const stopRecording = useCallback(async () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      cleanupRecordingResources();
      return null;
    }

    return new Promise((resolve) => {
      recordingStopResolverRef.current = resolve;
      setRecordingState("uploading");
      recorder.stop();
    });
  }, [cleanupRecordingResources]);

  const startRecording = useCallback(async () => {
    if (status !== "in-call") {
      toast.info("A gravação só pode começar com a chamada em andamento.");
      return false;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      return true;
    }

    try {
      const { stream, cleanup } = await buildRecordingStream();
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      recordingChunksRef.current = [];
      recordingCleanupRef.current = cleanup;
      mediaRecorderRef.current = recorder;
      recordingStartedAtRef.current = Date.now();
      setRecordingState("recording");
      setRecordingDuration(0);

      clearRecordingInterval();
      recordingIntervalRef.current = window.setInterval(() => {
        if (!recordingStartedAtRef.current) {
          return;
        }
        setRecordingDuration(Math.max(0, Math.round((Date.now() - recordingStartedAtRef.current) / 1000)));
      }, 1000);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = (event) => {
        console.error("[Webphone] Recording error", event);
        toast.error("Não foi possível gravar a ligação.");
        const resolver = recordingStopResolverRef.current;
        cleanupRecordingResources();
        recordingStopResolverRef.current = null;
        if (typeof resolver === "function") {
          resolver(null);
        }
      };

      recorder.onstop = async () => {
        const resolver = recordingStopResolverRef.current;
        try {
          const durationSeconds = recordingStartedAtRef.current
            ? Math.max(0, Math.round((Date.now() - recordingStartedAtRef.current) / 1000))
            : recordingDuration;
          const recordingBlob = new Blob(recordingChunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });

          let createdRecording = null;
          if (recordingBlob.size > 0) {
            createdRecording = await uploadRecording(recordingBlob, durationSeconds);
            if (currentLead?.id) {
              await loadRecordings({ leadId: currentLead.id });
            }
          }

          cleanupRecordingResources();
          recordingStopResolverRef.current = null;
          if (createdRecording) {
            toast.success("Gravação salva com sucesso.");
          }
          if (typeof resolver === "function") {
            resolver(createdRecording);
          }
        } catch (error) {
          console.error("[Webphone] Failed to upload recording", error);
          cleanupRecordingResources();
          recordingStopResolverRef.current = null;
          toast.error("Não foi possível salvar a gravação.");
          if (typeof resolver === "function") {
            resolver(null);
          }
        }
      };

      recorder.start(1000);
      return true;
    } catch (error) {
      console.error("[Webphone] Failed to start recording", error);
      toast.error(error?.message || "Não foi possível iniciar a gravação.");
      cleanupRecordingResources();
      return false;
    }
  }, [
    buildRecordingStream,
    cleanupRecordingResources,
    clearRecordingInterval,
    currentLead?.id,
    loadRecordings,
    recordingDuration,
    status,
    uploadRecording,
  ]);

  useEffect(() => {
    startRecordingRef.current = startRecording;
  }, [startRecording]);

  const loadHistory = useCallback(async (filters = {}) => {
    setHistoryLoading(true);
    try {
      const { data } = await api.get("/call-records", {
        params: {
          pageNumber: 1,
          ...filters,
        },
      });
      setRecentCalls(data.records || []);
      return data.records || [];
    } catch (error) {
      console.error("[Webphone] Failed to load call history", error);
      return [];
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadSequenceById = useCallback(async (sequenceId) => {
    if (!sequenceId) {
      setActiveSequence(null);
      return null;
    }

    try {
      const { data } = await api.get(`/call-sequences/${sequenceId}`);
      setActiveSequence(data || null);
      return data || null;
    } catch (error) {
      console.error("[Webphone] Failed to load sequence", error);
      return null;
    }
  }, []);

  const loadSequences = useCallback(async () => {
    setSequenceLoading(true);
    try {
      const { data } = await api.get("/call-sequences", {
        params: { status: "ACTIVE" },
      });
      const nextSequence = Array.isArray(data) && data.length > 0 ? data[0] : null;
      if (nextSequence?.id) {
        await loadSequenceById(nextSequence.id);
      } else {
        setActiveSequence(null);
      }
      return nextSequence;
    } catch (error) {
      console.error("[Webphone] Failed to load active sequences", error);
      return null;
    } finally {
      setSequenceLoading(false);
    }
  }, [loadSequenceById]);

  const stopUA = useCallback(() => {
    clearSequenceTimer();
    clearReconnectTimer();
    cleanupRecordingResources();
    shouldAutoReconnectRef.current = false;
    if (uaRef.current) {
      try {
        uaRef.current.stop();
      } catch (error) {
        console.error("[Webphone] Failed to stop UA", error);
      }
    }

    uaRef.current = null;
    setUa(null);
    setSipSettings(null);
    setStatus("disconnected");
    closePanel();
    resetCallState();
  }, [cleanupRecordingResources, clearReconnectTimer, clearSequenceTimer, closePanel, resetCallState]);

  const persistCallUpdate = useCallback(async (payload) => {
    if (!activeCallRecordIdRef.current) {
      return;
    }

    try {
      const { data } = await api.put(`/call-records/${activeCallRecordIdRef.current}`, payload);
      setActiveCallRecord(data || null);
      return data || null;
    } catch (error) {
      console.error("[Webphone] Failed to update call record", error);
      return null;
    }
  }, []);

  const updateSequenceTarget = useCallback(
    async (sequenceId, targetId, payload) => {
      if (!sequenceId || !targetId) {
        return null;
      }

      try {
        const { data } = await api.post(`/call-sequences/${sequenceId}/targets/${targetId}`, payload);
        setActiveSequence(data || null);
        return data || null;
      } catch (error) {
        console.error("[Webphone] Failed to update sequence target", error);
        return null;
      }
    },
    []
  );

  const finalizeSequenceAttempt = useCallback(
    async ({ callStatus, duration, answered }) => {
      const runtime = currentSequenceTargetRef.current;
      if (!runtime) {
        return;
      }

      currentSequenceTargetRef.current = null;

      const nextStatus = answered
        ? "answered"
        : callStatus === "busy"
          ? "busy"
          : callStatus === "failed"
            ? "failed"
            : "no_answer";

      await updateSequenceTarget(runtime.sequenceId, runtime.targetId, {
        status: nextStatus,
        callStatus,
        callRecordId: activeCallRecordIdRef.current,
        incrementAttempt: false,
        metadata: {
          duration,
        },
      });
    },
    [updateSequenceTarget]
  );

  const finalizeCall = useCallback(
    async ({ finalStatus, failureCause }) => {
      if (recordingState === "recording" || recordingState === "uploading") {
        await stopRecording();
      }

      const duration = callStartedAtRef.current
        ? Math.max(0, Math.round((Date.now() - callStartedAtRef.current) / 1000))
        : callDuration;

      const normalizedStatus = callAnsweredRef.current
        ? "answered"
        : finalStatus || (failureCause === "Busy" ? "busy" : "missed");

      await persistCallUpdate({
        status: normalizedStatus,
        duration,
        callEndedAt: new Date().toISOString(),
        answeredAt: callAnsweredRef.current ? new Date().toISOString() : undefined,
        metadata: failureCause ? { failureCause } : undefined,
      });

      await finalizeSequenceAttempt({
        callStatus: normalizedStatus,
        duration,
        answered: callAnsweredRef.current,
      });

      if (currentLead?.id) {
        await loadHistory({ leadId: currentLead.id });
      } else {
        await loadHistory();
      }

      resetCallState();
      setStatus(getRegisteredStatus());
    },
    [
      callDuration,
      currentLead?.id,
      finalizeSequenceAttempt,
      loadHistory,
      persistCallUpdate,
      resetCallState,
      recordingState,
      stopRecording,
      getRegisteredStatus,
    ]
  );

  const finalizeCallRef = useRef(null);
  useEffect(() => {
    finalizeCallRef.current = finalizeCall;
  }, [finalizeCall]);

  useEffect(() => {
    if (!tonePlayerRef.current) {
      tonePlayerRef.current = createTonePlayer();
    }
    if (status === "calling") {
      tonePlayerRef.current.ringback();
    } else if (status === "incoming") {
      tonePlayerRef.current.ringtone();
    } else {
      tonePlayerRef.current.stop();
    }
  }, [status]);

  // Listener para chamadas recebidas via socket
  useEffect(() => {
    if (!socketOn || !isAuth) return;

    const cleanup = socketOn("sip-call", (event) => {
      if (!event || !event.type) return;

      // Eventos de chamada wacalls atendida pela IA (engine cuida da mídia).
      if (event.type === "wa_call_answered") {
        setIncomingManaged(false);
        if (event.direction === "outbound") {
          setStatus("in-call");
          toast.success(`Destino atendeu (${event.toNumber || "número"}). Conversa da IA em andamento.`, { autoClose: 8000 });
        } else if (
          wacallsIncomingRef.current?.accepting ||
          (whatsmeowCallRef.current &&
            String(whatsmeowCallRef.current.callId || "") ===
              String(event.providerCallId || event.callId || ""))
        ) {
          // Este operador está atendendo (claim em andamento ou WebRTC já
          // aberto): mantém a tela da chamada. O evento é o eco do próprio
          // aceite feito por ele.
          wacallsIncomingRef.current = null;
        } else {
          // Outro operador (ou a IA) atendeu: para de tocar aqui.
          wacallsIncomingRef.current = null;
          setStatus(getRegisteredStatus());
          toast.info("Atendimento pela IA em andamento — a ligação ficará no histórico de Chamadas.", { autoClose: 8000 });
        }
        return;
      }
      if (event.type === "wa_call_ended") {
        setIncomingManaged(false);
        const pendingInbound = wacallsIncomingRef.current;
        wacallsIncomingRef.current = null;
        const activeWaCall = whatsmeowCallRef.current;
        const endedThisOperatorCall =
          event.direction !== "outbound" &&
          activeWaCall &&
          String(activeWaCall.callId || "") ===
            String(event.providerCallId || event.callId || "");
        if (endedThisOperatorCall) {
          // A chamada atendida por este operador caiu do outro lado (ou foi
          // encerrada pela engine): fecha a mídia e o registro local.
          whatsmeowCallRef.current = null;
          try {
            if (activeWaCall.close) activeWaCall.close();
            else activeWaCall.pc?.close?.();
          } catch (e) {}
          void finalizeCallRef.current?.({
            finalStatus: callAnsweredRef.current ? "answered" : "missed",
          });
        } else if (pendingInbound) {
          // Tocava no Webfone e caiu antes de alguém atender.
          void finalizeCallRef.current?.({ finalStatus: "missed" });
        } else {
          setStatus(getRegisteredStatus());
        }
        if (event.direction === "outbound") {
          toast.info(`Ligação da IA para ${event.toNumber || "número"} encerrada — registro disponível em Chamadas.`, { autoClose: 8000 });
        } else if (!pendingInbound || !endedThisOperatorCall) {
          toast.info(`Ligação de ${event.fromNumber || "número desconhecido"} encerrada — registro disponível em Chamadas.`, { autoClose: 8000 });
        }
        // Sequência no modo IA: só dispara o próximo lead depois que a
        // ligação atual termina no servidor (o backend já fechou o alvo).
        const pendingTargetId = aiSequencePendingTargetRef.current;
        if (
          pendingTargetId != null &&
          event.direction === "outbound" &&
          (!event.sequenceTargetId || Number(event.sequenceTargetId) === Number(pendingTargetId))
        ) {
          aiSequencePendingTargetRef.current = null;
          const schedule = scheduleNextSequenceDialRef.current;
          if (schedule) {
            // Recarrega a sequência: o backend fechou o alvo e o estado local
            // está stale — sem isso o loop re-dispararia o mesmo lead.
            Promise.resolve(loadSequenceById(activeSequenceRef.current?.id))
              .then((fresh) => {
                if (fresh?.status === "ACTIVE") {
                  schedule(fresh, Number(fresh.intervalSeconds || 30) * 1000);
                }
              })
              .catch(() => {});
          }
        }
        return;
      }
      if (event.type !== "incoming_call") return;

      const currentUserId = Number(user?.id);
      const eventUserId = event.userId ? Number(event.userId) : null;

      // Só notificar se a chamada for para o usuário atual ou se não houver userId específico
      if (eventUserId && eventUserId !== currentUserId) return;

      // Chamada do canal Wacalls aguardando o operador: guarda a identidade da
      // chamada na engine para o aceite (claim) e o WebRTC do navegador.
      const isWacallsInbound =
        event.provider === "whatsmeow" &&
        Boolean(event.providerCallId) &&
        Boolean(event.sessionId);
      if (isWacallsInbound) {
        wacallsIncomingRef.current = {
          sessionId: event.sessionId,
          callId: event.providerCallId,
          fromNumber: event.fromNumber || "",
          accepting: false,
        };
        if (event.callRecordId) {
          activeCallRecordIdRef.current = event.callRecordId;
          setActiveCallRecord({
            id: event.callRecordId,
            fromNumber: event.fromNumber || "",
            type: "incoming",
            status: "ringing",
            provider: "whatsmeow",
          });
        }
        if (event.sipCallLogId) {
          currentSipCallLogIdRef.current = event.sipCallLogId;
          setCurrentSipCallLogId(event.sipCallLogId);
        }
        callStartedAtRef.current = Date.now();
        callAnsweredRef.current = false;
      }

      setDialNumber(event.fromNumber || "");
      setStatus("incoming");
      setPanelOpen(true);
      setPanelMinimized(false);
      setIncomingManaged(Boolean(event.voiceAgentManaged));

      if (event.contactId) {
        setCurrentLead((prev) => ({
          ...(prev || {}),
          id: prev?.id || null,
          name: prev?.name || `Chamada recebida`,
          phone: event.fromNumber || "",
          contactId: event.contactId,
        }));
      }

      const callerLabel = event.voiceAgentManaged
        ? `${event.fromNumber || "número desconhecido"} — atendimento pela IA${event.voiceAgentName ? ` (${event.voiceAgentName})` : ""}`
        : event.fromNumber || "número desconhecido";
      toast.info(`Chamada recebida de ${callerLabel}`, {
        autoClose: 8000,
      });
    });

    return cleanup;
  }, [socketOn, isAuth, user?.id, loadSequenceById]);

  const hydrateLeadContext = useCallback((lead, callContext = {}, options = {}) => {
    const nextLead = lead
      ? {
          id: lead.id || callContext.leadId || null,
          name: lead.name || lead.contactName || lead.title || "Lead",
          phone: normalizePhone(lead.phone || lead.number || callContext.toNumber || ""),
          companyName: lead.companyName || lead.company || "",
          stageId: lead.stageId || callContext.stageId || null,
          pipelineId: lead.pipelineId || callContext.pipelineId || null,
          opportunityId: lead.opportunityId || callContext.opportunityId || null,
          contactId: lead.contactId || callContext.contactId || null,
          leadStatus: lead.status || lead.leadStatus || null,
          meetingScheduledAt: lead.meetingScheduledAt || null,
        }
      : null;

    setCurrentLead(nextLead);
    setCurrentCallContext(callContext || null);
    setDialNumber(nextLead?.phone || normalizePhone(callContext?.toNumber || ""));
    if (options.openPanel) {
      setPanelOpen(true);
      if (leadModalOpen) {
        setPanelMinimized(true);
      } else if (!options.minimized) {
        setPanelMinimized(false);
      }
    }
    setActiveTab(options.tab || "dialer");
  }, [leadModalOpen]);

  const createCallRecord = useCallback(async (number, callMetadata = {}, options = {}) => {
    const payload = {
      toNumber: number,
      fromNumber: options.fromNumber || callMetadata.fromNumber || "",
      contactId: callMetadata.contactId || null,
      ticketId: callMetadata.ticketId || null,
      whatsappId: callMetadata.whatsappId || null,
      leadId: callMetadata.leadId || null,
      opportunityId: callMetadata.opportunityId || null,
      pipelineId: callMetadata.pipelineId || null,
      stageId: callMetadata.stageId || null,
      sequenceId: callMetadata.sequenceId || null,
      status: "ringing",
      type: "outgoing",
      source: options.source || callMetadata.source || "manual",
      provider: options.provider || callMetadata.provider || "sip",
      metadata: options.metadata || {},
    };

    const { data } = await api.post("/call-records", payload);
    activeCallRecordIdRef.current = data?.id || null;
    setActiveCallRecord(data || null);
    return data;
  }, []);

  const requestCallMediaStream = useCallback(async (includeVideo = false) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Este navegador nao permite acesso ao microfone.");
      return null;
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: includeVideo ? { width: { ideal: 640 }, height: { ideal: 480 } } : false,
      });
    } catch (error) {
      console.error("[Webphone] Microphone access failed", error);

      if (["NotAllowedError", "PermissionDeniedError", "SecurityError"].includes(error?.name)) {
        toast.error("Permita o acesso ao microfone no navegador para usar o Webphone.");
      } else if (["NotFoundError", "DevicesNotFoundError"].includes(error?.name)) {
        toast.error("Nenhum microfone foi encontrado neste dispositivo.");
      } else {
        toast.error("Nao foi possivel acessar o microfone.");
      }

      return null;
    }
  }, []);

  // --- Chamada nativa WhatsMeow (voip-bridge) ---
  // Sinalização via backend (proxy autenticado); áudio direto browser↔bridge
  // por WebRTC/SRTP. O bridge não faz trickle ICE: o SDP vai completo, então
  // espera o gathering terminar (com teto de 3s) antes de enviar a oferta.
  const endWhatsmeowCall = useCallback(async () => {
    const current = whatsmeowCallRef.current;
    if (!current) {
      return;
    }
    whatsmeowCallRef.current = null;

    try {
      // WaCalls: encerra a chamada da empresa (proxy autenticado no backend).
      await api.delete(`/call-providers/wacalls/call/${current.callId}`, {
        params: { sessionId: current.sessionId, clientId: getWaCallsClientId() },
      });
    } catch (error) {
      console.error("[Webphone] Failed to end wacalls call", error);
    }
    try {
      if (current.close) current.close();
      else current.pc.close();
    } catch (e) {}

    await finalizeCall({
      finalStatus: callAnsweredRef.current ? "answered" : "missed",
    });
  }, [finalizeCall]);

  const requestWacallsVideo = useCallback(async () => {
    const current = whatsmeowCallRef.current;
    if (!current?.callId || !current?.sessionId) return;
    try {
      await api.post(
        `/call-providers/wacalls/call/${encodeURIComponent(current.callId)}/video/request`,
        { sessionId: current.sessionId, clientId: getWaCallsClientId() }
      );
      toast.success("Solicitação de vídeo enviada para a outra pessoa.");
    } catch (error) {
      toast.error(error?.response?.data?.error || "Não foi possível solicitar vídeo.");
    }
  }, []);

  // Ligação de SAÍDA conduzida pelo agente de voz IA: o backend inicia a
  // chamada e entrega a mídia à engine — nada passa pelo navegador, então não
  // criamos CallRecord/session aqui (o backend registra tudo e notifica via
  // eventos wa_call_answered / wa_call_ended).
  const startWhatsmeowAgentCall = useCallback(
    async (sanitizedNumber, callMetadata = {}, options = {}) => {
      if (!callProviderSettings?.whatsmeowVoipEnabled) {
        toast.error("Wacalls não está ativado nas Configurações de Chamadas.");
        return null;
      }

      const context = callMetadata || {};
      try {
        const { data } = await api.post("/call-providers/wacalls/agent-call", {
          phone: sanitizedNumber,
          connectionId: options.connectionId || undefined,
          source: options.source || "webphone_dialer",
          leadId: context.leadId || undefined,
          opportunityId: context.opportunityId || undefined,
          pipelineId: context.pipelineId || undefined,
          stageId: context.stageId || undefined,
          contactId: context.contactId || undefined,
          sequenceId: options.sequenceId || context.sequenceId || undefined,
          sequenceTargetId: options.sequenceTargetId || undefined,
        });
        setDialNumber(sanitizedNumber);
        setStatus("calling");
        toast.info(`Agente de IA ligando para ${sanitizedNumber} — acompanhe em Chamadas.`, { autoClose: 8000 });
        if (options.sequenceTargetId) {
          aiSequencePendingTargetRef.current = Number(options.sequenceTargetId);
        }
        return data || null;
      } catch (error) {
        toast.error(
          error?.response?.data?.error ||
            "Não foi possível iniciar a ligação com o agente de IA."
        );
        return null;
      }
    },
    [callProviderSettings]
  );

  // Chamada WhatsMeow VoIP via WaCalls (multi-sessão, número da própria empresa).
  // O áudio é PCM sobre DataChannel (openWaCallsCall); o backend só faz proxy da
  // sinalização (/call-providers/wacalls/*). Mantém a "fakeSession" para hangup/
  // gravação/finalize funcionarem como no SIP.
  const startWhatsmeowCall = useCallback(
    async (sanitizedNumber, callMetadata = {}, options = {}) => {
      if (!callProviderSettings?.whatsmeowVoipEnabled) {
        toast.error("Wacalls não está ativado nas Configurações de Chamadas.");
        return null;
      }

      const clientId = getWaCallsClientId();

      // 1) Inicia a chamada no servidor de voz da empresa.
      let callId = null;
      let sessionId = null;
      try {
        const { data } = await api.post(
          "/call-providers/wacalls/call",
          { phone: sanitizedNumber, connectionId: options.connectionId || undefined, video: Boolean(options.video && isWaCallsVideoSupported()), clientId }
        );
        // AstraCalls returns { callId } (not { call: { callId } }).
        callId = data?.callId || data?.call?.callId || null;
        sessionId = data?.sessionId || null;
      } catch (error) {
        const message =
          error?.response?.data?.error ||
          error?.response?.data?.message ||
          "Não foi possível iniciar a chamada.";
        toast.error(message);
        return null;
      }
      if (!callId) {
        toast.error("A chamada não retornou identificador.");
        return null;
      }

      try {
        await createCallRecord(sanitizedNumber, callMetadata || {}, {
          ...options,
          provider: "whatsmeow",
          source: options.source || callMetadata?.source || "webphone",
        });
      } catch (error) {
        console.error("[Webphone] Failed to create wacalls call record", error);
      }

      // 2) Abre a perna de áudio do navegador (mic + DataChannel PCM) e negocia.
      let conn = null;
      try {
        conn = await openWaCallsCall(callId, null, clientId, {
          video: Boolean(options.video && isWaCallsVideoSupported()),
          sessionId,
        });
      } catch (error) {
        console.error("[Webphone] wacalls webrtc negotiation failed", error);
        const message =
          error?.response?.data?.error ||
          "Falha na negociação de áudio da chamada.";
        toast.error(message);
        try {
          await api.delete(`/call-providers/wacalls/call/${callId}`, {
            params: { sessionId, clientId },
          });
        } catch (e) {}
        return null;
      }

      const pc = conn.pc;
      whatsmeowCallRef.current = { callId, sessionId, pc, close: conn.close };
      setCallVideoStreams({ local: conn.localVideoStream, remote: conn.remoteVideoStream });

      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = conn.remoteStream;
      }

      const fakeSession = {
        isWhatsmeow: true,
        connection: pc,
        terminate: () => endWhatsmeowCall(),
      };
      sessionRef.current = fakeSession;
      setSession(fakeSession);

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          callAnsweredRef.current = true;
          setStatus("in-call");
          if (options.video && sessionId) {
            api.post(
              `/call-providers/wacalls/call/${encodeURIComponent(callId)}/video/request`,
              { sessionId, clientId }
            ).catch((error) => {
              toast.error(error?.response?.data?.error || "Não foi possível solicitar vídeo.");
            });
          }
        }
        if (["failed", "disconnected"].includes(pc.connectionState)) {
          if (whatsmeowCallRef.current?.pc === pc) {
            whatsmeowCallRef.current = null;
            try { conn.close(); } catch (e) {}
            finalizeCall({
              finalStatus: callAnsweredRef.current ? "answered" : "missed",
            });
          }
        }
      };

      callStartedAtRef.current = Date.now();
      callAnsweredRef.current = false;
      setCallDuration(0);
      setStatus("calling");

      toast.info("Chamada iniciada — aguardando o destino atender.");
      return fakeSession;
    },
    [
      callProviderSettings,
      createCallRecord,
      endWhatsmeowCall,
      finalizeCall,
    ]
  );

  const makeCall = useCallback(
    async (number = dialNumber, leadContext = currentLead, callMetadata = currentCallContext, options = {}) => {
      const sanitizedNumber = normalizePhone(number);
      const didOptions = Array.isArray(sipSettings?.dids) ? sipSettings.dids : [];
      const selectedDidConfig =
        didOptions.find((did) => did.number === (options.fromNumber || selectedDid)) ||
        didOptions.find((did) => did.default) ||
        didOptions[0] ||
        null;
      const selectedFromNumber = options.fromNumber || selectedDidConfig?.number || "";

      if (!sanitizedNumber) {
        toast.info("Informe um número para ligar.");
        return null;
      }

      if (!canUseWebphone) {
        toast.error("Webphone SIP nao esta disponivel no plano desta empresa.");
        return null;
      }

      const selectedProvider = String(
        options.provider || callMetadata?.provider || callProviderSettings?.defaultProvider || "sip"
      ).toLowerCase();



      if (selectedProvider === "whatsmeow") {
        if (options.useVoiceAgent || voiceAgentDial) {
          return startWhatsmeowAgentCall(sanitizedNumber, callMetadata || {}, options);
        }
        return startWhatsmeowCall(sanitizedNumber, callMetadata || {}, options);
      }

      if (selectedProvider !== "sip") {
        toast.info("Provider de chamada nao suportado para discagem direta.");
        return null;
      }

      if (callProviderSettings?.sipEnabled === false) {
        toast.error("Provider SIP esta desativado nas configuracoes de chamadas.");
        return null;
      }

      if (!uaRef.current || status === "disconnected" || status === "disabled") {
        toast.error("Webphone SIP não está conectado.");
        return null;
      }

      if (
        !uaRef.current.isConnected() ||
        (sipSettings?.registerOnStartup !== false && !uaRef.current.isRegistered())
      ) {
        toast.info("Aguarde o Webphone conectar e registrar antes de ligar.");
        return null;
      }

      const mediaStream = await requestCallMediaStream(Boolean(options.video));
      if (!mediaStream) {
        return null;
      }
      callMediaStreamRef.current = mediaStream;
      setCallVideoStreams({
        local: mediaStream.getVideoTracks().length ? new MediaStream(mediaStream.getVideoTracks()) : null,
        remote: null,
      });

      // Resolve DID via call center SIP (se disponível)
      let resolvedDidInfo = null;
      let effectiveFromNumber = selectedFromNumber;
      try {
        const didResult = await resolveOutboundDid({
          userId: Number(user?.id),
          leadPhone: sanitizedNumber,
          queueId: callMetadata?.queueId || options.queueId || null,
          channelId: callMetadata?.whatsappId || options.channelId || null
        });
        if (didResult?.didId) {
          resolvedDidInfo = didResult;
          effectiveFromNumber = didResult.didNumber || selectedFromNumber;
        }
      } catch (_err) {
        // Fallback: mantém fluxo antigo
      }
      setSelectedDidInfo(resolvedDidInfo);

      try {
        const callRecord = await createCallRecord(sanitizedNumber, callMetadata || {}, {
          ...options,
          fromNumber: effectiveFromNumber,
          metadata: {
            ...(options.metadata || {}),
            selectedDid: selectedDidConfig || null,
            resolvedDid: resolvedDidInfo || null,
          },
        });

        if (options.sequenceId && options.sequenceTargetId) {
          currentSequenceTargetRef.current = {
            sequenceId: options.sequenceId,
            targetId: options.sequenceTargetId,
          };

          await updateSequenceTarget(options.sequenceId, options.sequenceTargetId, {
            status: "calling",
            callStatus: "ringing",
            callRecordId: callRecord?.id,
            incrementAttempt: true,
          });
        }

        // Cria log SIP
        let sipLogId = null;
        try {
          const sipLog = await createSipCallLog({
            direction: "outbound",
            status: "created",
            fromNumber: effectiveFromNumber,
            toNumber: sanitizedNumber,
            didId: resolvedDidInfo?.didId || null,
            extensionId: currentExtension?.id || null,
            userId: Number(user?.id),
            ticketId: callMetadata?.ticketId || options.ticketId || null,
            contactId: callMetadata?.contactId || null,
            metadata: {
              selectionReason: resolvedDidInfo?.selectionReason || null,
              fallbackUsed: resolvedDidInfo?.fallbackUsed || false,
              source: resolvedDidInfo?.source || "manual"
            }
          });
          if (sipLog?.id) {
            sipLogId = sipLog.id;
            currentSipCallLogIdRef.current = sipLogId;
            setCurrentSipCallLogId(sipLogId);
          }
        } catch (_err) {
          // log opcional, não quebra chamada
        }

        setCurrentLead(leadContext || currentLead || null);
        setCurrentCallContext(callMetadata || currentCallContext || null);
        setDialNumber(sanitizedNumber);
        setPanelOpen(true);
        setPanelMinimized(leadModalOpen);
        setStatus("calling");
        callStartedAtRef.current = Date.now();
        callAnsweredRef.current = false;

        const destinationDomain = sipSettings?.sipDomain || sipSettings?.host;
        const iceServers = await resolveIceServers(sipSettings?.stunServer);
        const optionsUa = {
          mediaConstraints: { audio: true, video: Boolean(options.video) },
          mediaStream,
          pcConfig: { iceServers },
          rtcOfferConstraints: { offerToReceiveAudio: 1, offerToReceiveVideo: options.video ? 1 : 0 },
          extraHeaders: selectedFromNumber ? [
            `X-AtendZappy-DID: ${effectiveFromNumber}`,
            ...(resolvedDidInfo?.didId ? [`X-CRM-DID-ID: ${resolvedDidInfo.didId}`] : []),
          ] : [],
        };

        uaRef.current.call(`sip:${sanitizedNumber}@${destinationDomain}`, optionsUa);
        return callRecord;
      } catch (error) {
        console.error("[Webphone] Failed to initiate SIP call", error);
        await persistCallUpdate({
          status: "failed",
          duration: 0,
          metadata: {
            failureCause: error?.message || error?.name || "call-init-error",
          },
        });
        currentSequenceTargetRef.current = null;
        setStatus("connected");
        resetCallState();
        toast.error("Não foi possível iniciar a chamada.");
        return null;
      }
    },
    [
      createCallRecord,
      currentCallContext,
      currentExtension,
      currentLead,
      dialNumber,
      persistCallUpdate,
      requestCallMediaStream,
      resetCallState,
      selectedDid,
      sipSettings,
      status,
      updateSequenceTarget,
      leadModalOpen,
      canUseWebphone,
      callProviderSettings,
      startWhatsmeowCall,
      startWhatsmeowAgentCall,
      voiceAgentDial,
      user?.id,
    ]
  );

  const getNextSequenceTarget = useCallback((sequence) => {
    if (!sequence || sequence.status !== "ACTIVE") {
      return null;
    }

    const candidates = sortSequenceTargets(sequence.targets || []).filter(
      (target) => target.status === "PENDING"
    );

    return candidates[0] || null;
  }, []);

  const scheduleNextSequenceDial = useCallback(
    (sequence, delayMs = 500) => {
      clearSequenceTimer();

      if (!sequence || sequence.status !== "ACTIVE") {
        return;
      }

      const nextTarget = getNextSequenceTarget(sequence);
      if (!nextTarget) {
        return;
      }

      sequenceTimerRef.current = window.setTimeout(async () => {
        if (voiceAgentDialRef.current) {
          // Modo IA: não há UA SIP nem sessão no navegador; a próxima ligação
          // só parte depois que a atual terminar (wa_call_ended limpa o alvo
          // pendente). O backend já incrementa tentativas e fecha o alvo.
          if (
            isPlacingSequenceCallRef.current ||
            sessionRef.current ||
            aiSequencePendingTargetRef.current != null
          ) {
            return;
          }
        } else if (
          !uaRef.current ||
          isPlacingSequenceCallRef.current ||
          sessionRef.current ||
          status !== "connected"
        ) {
          return;
        }

        isPlacingSequenceCallRef.current = true;

        try {
          let currentSequence = sequence;
          if (voiceAgentDialRef.current) {
            // O alvo pode ter sido fechado no servidor (desfecho da ligação
            // anterior): confere na fonte antes de disparar para nunca
            // re-ligar para um lead já atendido/encerrado.
            const fresh = await loadSequenceById(sequence.id);
            if (!fresh || fresh.status !== "ACTIVE") {
              return;
            }
            const stillPending = (fresh.targets || []).some(
              (target) => Number(target.id) === Number(nextTarget.id) && target.status === "PENDING"
            );
            if (!stillPending) {
              scheduleNextSequenceDialRef.current?.(fresh, Number(fresh.intervalSeconds || 30) * 1000);
              return;
            }
            currentSequence = fresh;
          }
          const leadContext = nextTarget.lead
            ? {
                ...nextTarget.lead,
                opportunityId: nextTarget.opportunityId,
                contactId: nextTarget.contactId,
                pipelineId: currentSequence.pipelineId,
              }
            : {
                id: nextTarget.leadId,
                name: nextTarget.contactName || nextTarget.contact?.name || nextTarget.phone,
                phone: nextTarget.phone,
                opportunityId: nextTarget.opportunityId,
                contactId: nextTarget.contactId,
                pipelineId: currentSequence.pipelineId,
                stageId: currentSequence.stageId,
              };

          hydrateLeadContext(leadContext, {
            contactId: nextTarget.contactId,
            leadId: nextTarget.leadId,
            opportunityId: nextTarget.opportunityId,
            pipelineId: currentSequence.pipelineId,
            stageId: currentSequence.stageId,
            sequenceId: currentSequence.id,
          });

          if (voiceAgentDialRef.current) {
            // Marcador de ritmo: mantém o intervalo entre ligações da IA
            // (finalizeSequenceAttempt não roda neste modo).
            currentSequenceTargetRef.current = {
              sequenceId: currentSequence.id,
              targetId: nextTarget.id,
            };
          }

          await makeCall(
            nextTarget.phone,
            leadContext,
            {
              contactId: nextTarget.contactId,
              leadId: nextTarget.leadId,
              opportunityId: nextTarget.opportunityId,
              pipelineId: currentSequence.pipelineId,
              stageId: currentSequence.stageId,
              sequenceId: currentSequence.id,
            },
            {
              source: "sequence",
              sequenceId: currentSequence.id,
              sequenceTargetId: nextTarget.id,
              ...(voiceAgentDialRef.current
                ? { useVoiceAgent: true, provider: "whatsmeow" }
                : {}),
            }
          );
        } finally {
          isPlacingSequenceCallRef.current = false;
        }
      }, Math.max(500, delayMs));
    },
    [clearSequenceTimer, getNextSequenceTarget, hydrateLeadContext, loadSequenceById, makeCall, status]
  );

  useEffect(() => {
    scheduleNextSequenceDialRef.current = scheduleNextSequenceDial;
  }, [scheduleNextSequenceDial]);

  const loadAvailableDids = useCallback(async () => {
    try {
      const { data } = await api.get("/sip-dids");
      setAvailableDids(Array.isArray(data) ? data : []);
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.warn("[Webphone] Failed to load DIDs", error);
      setAvailableDids([]);
      return [];
    }
  }, []);

  const loadUserExtension = useCallback(async () => {
    try {
      const { data } = await api.get("/sip-extensions");
      const extensions = Array.isArray(data) ? data : [];
      const userExt = extensions.find((ext) => {
        const extUserId = ext.userId || ext.UserId;
        return Number(extUserId) === Number(user?.id);
      });
      setCurrentExtension(userExt || null);
      return userExt || null;
    } catch (error) {
      console.warn("[Webphone] Failed to load user extension", error);
      setCurrentExtension(null);
      return null;
    }
  }, [user?.id]);

  const loadSipSettings = useCallback(async () => {
    if (!canUseWebphone) {
      setSipSettings(null);
      setStatus("disabled");
      return null;
    }

    setSipLoading(true);
    try {
      const { data } = await api.get("/sip-settings/runtime");
      setSipSettings(data || null);
      if (!data) {
        setStatus("disabled");
      }
      return data || null;
    } catch (error) {
      console.error("[Webphone] Failed to load SIP settings", error);
      setSipSettings(null);
      setStatus("disabled");
      return null;
    } finally {
      setSipLoading(false);
    }
  }, [canUseWebphone]);

  const loadCallProviderSettings = useCallback(async () => {
    if (!canUseWebphone) {
      setCallProviderSettings(defaultCallProviderSettings);
      setWacallsConnections([]);
      return defaultCallProviderSettings;
    }

    try {
      const settings = await getCallProviderSettings();
      setCallProviderSettings(settings);
      try {
        if (!settings.whatsmeowVoipEnabled) {
          setWacallsConnections([]);
          return settings;
        }
        const { data } = await api.get("/call-providers/wacalls/status");
        setWacallsConnections(Array.isArray(data.connections) ? data.connections : []);
      } catch (_error) { setWacallsConnections([]); }
      return settings;
    } catch (error) {
      console.warn("[Webphone] Failed to load call provider settings", error);
      setCallProviderSettings(defaultCallProviderSettings);
      setWacallsConnections([]);
      return defaultCallProviderSettings;
    }
  }, [canUseWebphone]);

  useEffect(() => {
    if (!canUseWebphone || !callProviderSettings?.whatsmeowVoipEnabled) {
      setWacallsConnections([]);
      return undefined;
    }
    const refreshConnections = async () => {
      try {
        const { data } = await api.get("/call-providers/wacalls/status");
        setWacallsConnections(Array.isArray(data.connections) ? data.connections : []);
      } catch (_error) { setWacallsConnections([]); }
    };
    refreshConnections();
    const timer = window.setInterval(refreshConnections, 15000);
    return () => window.clearInterval(timer);
  }, [canUseWebphone, callProviderSettings?.whatsmeowVoipEnabled]);

  const startUA = useCallback(
    (runtimeConfig) => {
      if (!runtimeConfig?.enabled) {
        setStatus("disabled");
        return;
      }

      if (uaRef.current) {
        stopUA();
      }

      shouldAutoReconnectRef.current = true;

      // Usa proxy interno (wss://) quando o servidor SIP só oferece ws:// (porta 80)
      // para evitar bloqueio de mixed content no navegador.
      const wsUrl = runtimeConfig.proxyWebsocketUrl || runtimeConfig.websocketUrl;
      const sessionToken = localStorage.getItem("token");
      let authenticatedWsUrl = wsUrl;
      if (sessionToken && runtimeConfig.proxyWebsocketUrl) {
        const url = new URL(wsUrl, window.location.origin);
        url.searchParams.set("token", sessionToken.replace(/^"|"$/g, ""));
        authenticatedWsUrl = url.toString();
      }
      const socket = new JsSIP.WebSocketInterface(authenticatedWsUrl);
      const configuration = {
        sockets: [socket],
        uri: runtimeConfig.userUri || `sip:${runtimeConfig.username}@${runtimeConfig.sipDomain || runtimeConfig.host}`,
        password: runtimeConfig.password,
        authorization_user: runtimeConfig.authUser || runtimeConfig.username,
        display_name: runtimeConfig.displayName || user?.name,
        session_timers: false,
        register: runtimeConfig.registerOnStartup !== false,
      };

      const nextUa = new JsSIP.UA(configuration);

      nextUa.on("connecting", () => {
        if (uaRef.current === nextUa) {
          setStatus("connecting");
        }
      });
      nextUa.on("connected", () => {
        if (uaRef.current === nextUa) {
          setStatus(nextUa.isRegistered?.() ? "connected" : "connecting");
        }
      });
      nextUa.on("registered", () => {
        if (uaRef.current !== nextUa) {
          return;
        }

        clearReconnectTimer();
        setStatus("connected");
      });
      nextUa.on("unregistered", () => {
        if (uaRef.current === nextUa) {
          scheduleSipReconnect();
        }
      });
      nextUa.on("disconnected", () => {
        if (uaRef.current === nextUa) {
          scheduleSipReconnect();
        }
      });
      nextUa.on("registrationFailed", (error) => {
        console.error("[Webphone] SIP registration failed", error);
        if (uaRef.current === nextUa) {
          scheduleSipReconnect();
        }
      });

      nextUa.on("newRTCSession", ({ session: nextSession }) => {
        sessionRef.current = nextSession;
        setSession(nextSession);
        setPanelOpen(true);
        setPanelMinimized(leadModalOpen);

        // Route remote RTP audio to the hidden <audio> element
        nextSession.on("peerconnection", ({ peerconnection: pc }) => {
          setCallVideoStreams({
            local: new MediaStream((pc.getSenders?.() || []).map((sender) => sender.track).filter((track) => track?.kind === "video")),
            remote: null,
          });
          pc.addEventListener("track", (event) => {
            const audio = remoteAudioRef.current;
            if (event.streams && event.streams[0]) {
              if (audio) audio.srcObject = event.streams[0];
              if (event.track.kind === "video") {
                setCallVideoStreams((current) => ({ ...current, remote: event.streams[0] }));
              }
            } else {
              // fallback: build stream from individual tracks
              const mediaStream = audio?.srcObject instanceof MediaStream ? audio.srcObject : new MediaStream();
              if (!mediaStream.getTracks().some((track) => track.id === event.track.id)) {
                mediaStream.addTrack(event.track);
              }
              if (audio) audio.srcObject = mediaStream;
              if (event.track.kind === "video") {
                setCallVideoStreams((current) => ({ ...current, remote: mediaStream }));
              }
            }
          });
        });

        if (nextSession.direction === "incoming") {
          setStatus("incoming");
          const remoteNumber = normalizePhone(nextSession.remote_identity?.uri?.user || "");
          setDialNumber(remoteNumber);
          if (!currentLead) {
            setCurrentLead({
              id: null,
              name:
                nextSession.remote_identity?.display_name ||
                nextSession.remote_identity?.uri?.user ||
                "Ligação recebida",
              phone: remoteNumber,
            });
          }
        } else {
          setStatus("calling");
        }

        nextSession.on("progress", () => {
          if (nextSession.direction !== "incoming") {
            setStatus("calling");
          }
        });

        const markAnswered = async () => {
          callAnsweredRef.current = true;
          setStatus("in-call");
          setCallDuration(0);

          if (currentSipCallLogIdRef.current) {
            await updateSipCallLogStatus(currentSipCallLogIdRef.current, {
              status: "answered",
              answeredAt: new Date().toISOString()
            });
          }

          // Fallback: if track event already fired before listener was set up
          const audio = remoteAudioRef.current;
          if (audio && !audio.srcObject) {
            const pc =
              nextSession.connection ||
              nextSession._connection ||
              null;
            if (pc) {
              const remoteStream = new MediaStream();
              (pc.getReceivers?.() || []).forEach(({ track }) => {
                if (track) remoteStream.addTrack(track);
              });
              if (remoteStream.getTracks().length > 0) {
                audio.srcObject = remoteStream;
              }
            }
          }

          await persistCallUpdate({
            status: "answered",
            duration: 0,
            answeredAt: new Date().toISOString(),
          });
          setTimeout(() => {
            startRecordingRef.current?.().catch((err) => {
              console.error("[Webphone] Auto-recording failed:", err);
            });
          }, 1500);
        };

        nextSession.on("accepted", markAnswered);
        nextSession.on("confirmed", markAnswered);

        nextSession.on("ended", async () => {
          if (currentSipCallLogIdRef.current && callAnsweredRef.current) {
            await updateSipCallLogStatus(currentSipCallLogIdRef.current, {
              status: "completed",
              endedAt: new Date().toISOString()
            });
          } else if (currentSipCallLogIdRef.current && !callAnsweredRef.current) {
            await updateSipCallLogStatus(currentSipCallLogIdRef.current, {
              status: "missed",
              endedAt: new Date().toISOString()
            });
          }
          await finalizeCallRef.current?.({
            finalStatus: callAnsweredRef.current ? "answered" : "missed",
          });
        });

        nextSession.on("failed", async (error) => {
          const failureStatus = error?.cause === "Busy" ? "busy" : "failed";
          if (currentSipCallLogIdRef.current) {
            await updateSipCallLogStatus(currentSipCallLogIdRef.current, {
              status: failureStatus,
              endedAt: new Date().toISOString()
            });
          }
          const player = tonePlayerRef.current;
          if (player) {
            if (failureStatus === "busy") {
              player.busy();
            } else {
              player.failed();
            }
          }
          toast.error(`Chamada falhou${error?.cause ? `: ${error.cause}` : "."}`);
          await finalizeCallRef.current?.({
            finalStatus: failureStatus,
            failureCause: error?.cause,
          });
        });
      });

      nextUa.start();
      uaRef.current = nextUa;
      setUa(nextUa);
    },
    [clearReconnectTimer, currentLead, leadModalOpen, persistCallUpdate, scheduleSipReconnect, stopUA, user?.name]
  );

  const createSequence = useCallback(async (payload) => {
    setSequenceLoading(true);
    try {
      const { data } = await api.post("/call-sequences", payload);
      setActiveSequence(data || null);
      setActiveTab("sequence");
      setPanelOpen(true);
      if (leadModalOpen) {
        setPanelMinimized(true);
      }
      toast.success("Sequência de ligações iniciada.");
      return data || null;
    } catch (error) {
      console.error("[Webphone] Failed to create sequence", error);
      toast.error("Não foi possível iniciar a sequência.");
      return null;
    } finally {
      setSequenceLoading(false);
    }
  }, [leadModalOpen]);

  const controlSequence = useCallback(async (sequenceId, action) => {
    if (!sequenceId) {
      return null;
    }

    setSequenceLoading(true);
    try {
      const { data } = await api.post(`/call-sequences/${sequenceId}/control`, { action });
      setActiveSequence(data || null);
      return data || null;
    } catch (error) {
      console.error("[Webphone] Failed to control sequence", error);
      toast.error("Não foi possível atualizar a sequência.");
      return null;
    } finally {
      setSequenceLoading(false);
    }
  }, []);

  const hangup = useCallback(() => {
    // Ainda tocando uma chamada Wacalls: recusa na engine (não há sessão SIP).
    const pending = wacallsIncomingRef.current;
    if (pending) {
      wacallsIncomingRef.current = null;
      const clientId = getWaCallsClientId();
      api.post(
        `/call-providers/wacalls/incoming/${encodeURIComponent(pending.callId)}/reject`,
        { sessionId: pending.sessionId, clientId }
      ).catch(() => {});
      finalizeCall({ finalStatus: "missed" });
      return;
    }
    if (whatsmeowCallRef.current) {
      endWhatsmeowCall();
      return;
    }
    if (sessionRef.current) {
      sessionRef.current.terminate();
    }
  }, [endWhatsmeowCall, finalizeCall]);

  const toggleMute = useCallback(() => {
    // WhatsMeow: mute local desabilitando as tracks de microfone (não há UA SIP)
    if (whatsmeowCallRef.current) {
      const next = !muted;
      (callMediaStreamRef.current?.getAudioTracks?.() || []).forEach((track) => {
        track.enabled = !next;
      });
      setMuted(next);
      return;
    }

    if (!sessionRef.current) {
      return;
    }

    if (muted) {
      sessionRef.current.unmute({ audio: true });
      setMuted(false);
      return;
    }

    sessionRef.current.mute({ audio: true });
    setMuted(true);
  }, [muted]);

  const answer = useCallback(async () => {
    // Chamada recebida do Wacalls: atende na engine (claim para este
    // operador) e abre a perna WebRTC do navegador. Não existe sessão SIP.
    const pending = wacallsIncomingRef.current;
    if (pending && status === "incoming") {
      const clientId = getWaCallsClientId();
      pending.accepting = true;
      try {
        await api.post(
          `/call-providers/wacalls/incoming/${encodeURIComponent(pending.callId)}/accept`,
          { sessionId: pending.sessionId, clientId }
        );
      } catch (error) {
        pending.accepting = false;
        toast.error(
          error?.response?.data?.error ||
            "Não foi possível atender a chamada recebida."
        );
        return;
      }

      let conn = null;
      try {
        conn = await openWaCallsCall(pending.callId, null, clientId, {
          sessionId: pending.sessionId,
        });
      } catch (error) {
        // A chamada já está reivindicada para este operador; mantém o toque na
        // tela para ele tentar de novo (o accept é idempotente).
        pending.accepting = false;
        wacallsIncomingRef.current = pending;
        toast.error(
          error?.response?.data?.error ||
            "Falha na negociação de áudio da chamada."
        );
        return;
      }

      wacallsIncomingRef.current = null;
      callMediaStreamRef.current = conn.micStream;
      whatsmeowCallRef.current = {
        callId: pending.callId,
        sessionId: pending.sessionId,
        pc: conn.pc,
        close: conn.close,
      };
      setCallVideoStreams({
        local: conn.localVideoStream,
        remote: conn.remoteVideoStream,
      });
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = conn.remoteStream;
      }

      const fakeSession = {
        isWhatsmeow: true,
        connection: conn.pc,
        terminate: () => endWhatsmeowCall(),
      };
      sessionRef.current = fakeSession;
      setSession(fakeSession);

      conn.pc.onconnectionstatechange = () => {
        if (conn.pc.connectionState === "connected") {
          callAnsweredRef.current = true;
          setStatus("in-call");
        }
        if (["failed", "disconnected"].includes(conn.pc.connectionState)) {
          if (whatsmeowCallRef.current?.pc === conn.pc) {
            whatsmeowCallRef.current = null;
            try { conn.close(); } catch (e) {}
            finalizeCall({
              finalStatus: callAnsweredRef.current ? "answered" : "missed",
            });
          }
        }
      };

      callStartedAtRef.current = Date.now();
      callAnsweredRef.current = false;
      setCallDuration(0);
      setStatus("in-call");
      return;
    }

    if (sessionRef.current && status === "incoming") {
      const incomingSdp = sessionRef.current?.connection?.remoteDescription?.sdp || "";
      const mediaStream = await requestCallMediaStream(incomingSdp.includes("m=video"));
      if (!mediaStream) {
        return;
      }
      callMediaStreamRef.current = mediaStream;
      setCallVideoStreams({
        local: mediaStream.getVideoTracks().length ? new MediaStream(mediaStream.getVideoTracks()) : null,
        remote: null,
      });

      const iceServers = await resolveIceServers();
      sessionRef.current.answer({
        mediaConstraints: { audio: true, video: Boolean(mediaStream.getVideoTracks().length) },
        mediaStream,
        pcConfig: { iceServers },
      });
    }
  }, [requestCallMediaStream, status, endWhatsmeowCall, finalizeCall]);

  const appendDialDigit = useCallback((digit) => {
    setDialNumber((previous) => `${previous}${digit}`);
  }, []);

  useEffect(() => {
    const dids = Array.isArray(sipSettings?.dids) ? sipSettings.dids : [];
    if (!dids.length) {
      setSelectedDid("");
      return;
    }

    if (!selectedDid || !dids.some((did) => did.number === selectedDid)) {
      setSelectedDid((dids.find((did) => did.default) || dids[0]).number);
    }
  }, [selectedDid, sipSettings?.dids]);

  const backspaceDialDigit = useCallback(() => {
    setDialNumber((previous) => previous.slice(0, -1));
  }, []);

  const clearLeadContext = useCallback(() => {
    setCurrentLead(null);
    setCurrentCallContext(null);
    setDialNumber("");
  }, []);

  const setPanelVisibility = useCallback((nextOpen) => {
    const shouldOpen = Boolean(nextOpen);
    setPanelOpen(shouldOpen);

    if (!shouldOpen) {
      setPanelMinimized(false);
      autoRestorePanelOnLeadCloseRef.current = false;
      return;
    }

    setPanelMinimized(leadModalOpen);
  }, [leadModalOpen]);

  useEffect(() => {
    if (!isAuth || !user || planLoading || !canUseWebphone) {
      stopUA();
      setActiveSequence(null);
      setRecentCalls([]);
      setSipSettings(null);
      setStatus("disabled");
      setPanelOpen(false);
      clearLeadContext();
      return;
    }

    let cancelled = false;

    const boot = async () => {
      const runtimeConfig = await loadSipSettings();
      if (!cancelled && runtimeConfig?.enabled && !uaRef.current) {
        startUA(runtimeConfig);
      }
      if (!cancelled) {
        await loadCallProviderSettings();
        await loadHistory();
        await loadSequences();
        await loadUserExtension();
        await loadAvailableDids();
      }
    };

    boot();

    return () => {
      cancelled = true;
    };
  }, [canUseWebphone, clearLeadContext, isAuth, loadCallProviderSettings, loadHistory, loadSequences, loadSipSettings, loadUserExtension, loadAvailableDids, planLoading, startUA, stopUA, user]);

  useEffect(() => {
    if (status !== "in-call" && status !== "calling") {
      if (status !== "incoming") {
        setCallDuration(0);
      }
      return undefined;
    }

    const interval = window.setInterval(() => {
      if (!callStartedAtRef.current) {
        return;
      }

      setCallDuration(Math.max(0, Math.round((Date.now() - callStartedAtRef.current) / 1000)));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [status]);

  useEffect(() => {
    if (!activeSequence || activeSequence.status !== "ACTIVE") {
      clearSequenceTimer();
      return;
    }

    if (voiceAgentDialRef.current) {
      // Modo IA: status fica "registered" (sem UA); agenda se não houver
      // ligação da IA em andamento. O timer revalida o alvo no servidor
      // antes de disparar. Falha na criação da chamada para o loop (o
      // operador vê o toast e pode parar/reiniciar a sequência).
      if (sessionRef.current || isPlacingSequenceCallRef.current || aiSequencePendingTargetRef.current != null) {
        return;
      }
    } else if (status !== "connected" || sessionRef.current || isPlacingSequenceCallRef.current) {
      return;
    }

    const nextTarget = getNextSequenceTarget(activeSequence);
    if (!nextTarget) {
      return;
    }

    scheduleNextSequenceDial(
      activeSequence,
      currentSequenceTargetRef.current ? Number(activeSequence.intervalSeconds || 30) * 1000 : 500
    );
  }, [
    activeSequence,
    clearSequenceTimer,
    getNextSequenceTarget,
    scheduleNextSequenceDial,
    status,
  ]);

  const contextValue = useMemo(
    () => ({
      ua,
      session,
      status,
      sipSettings,
      callProviderSettings,
      wacallsConnections,
      canUseWebphone,
      sipLoading,
      currentLead,
      currentCallContext,
      muted,
      callVideoStreams,
      panelOpen,
      panelMinimized,
      leadModalOpen,
      callDuration,
      activeCallRecord,
      incomingManaged,
      recordingState,
      recordingDuration,
      dialNumber,
      selectedDid,
      setSelectedDid,
      recentCalls,
      historyLoading,
      activeTab,
      activeSequence,
      sequenceLoading,
      voiceAgentDial,
      currentExtension,
      availableDids,
      selectedDidInfo,
      currentSipCallLogId,
      setPanelOpen: setPanelVisibility,
      closePanel,
      minimizePanel,
      restorePanel,
      syncLeadModalState,
      setActiveTab,
      setDialNumber,
      appendDialDigit,
      backspaceDialDigit,
      hydrateLeadContext,
      clearLeadContext,
      makeCall,
      requestWacallsVideo,
      startWhatsmeowAgentCall,
      setVoiceAgentDial,
      hangup,
      answer,
      toggleMute,
      startRecording,
      stopRecording,
      loadHistory,
      loadRecordings,
      loadSipSettings,
      loadCallProviderSettings,
      loadSequences,
      loadSequenceById,
      createSequence,
      controlSequence,
      updateSequenceTarget,
      loadUserExtension,
      loadAvailableDids,
    }),
    [
      activeSequence,
      activeTab,
      activeCallRecord,
      answer,
      appendDialDigit,
      backspaceDialDigit,
      callDuration,
      callVideoStreams,
      incomingManaged,
      callProviderSettings,
      wacallsConnections,
      clearLeadContext,
      closePanel,
      controlSequence,
      createSequence,
      currentCallContext,
      currentExtension,
      availableDids,
      selectedDidInfo,
      currentSipCallLogId,
      currentLead,
      dialNumber,
      selectedDid,
      hangup,
      historyLoading,
      hydrateLeadContext,
      leadModalOpen,
      loadHistory,
      loadRecordings,
      loadSequenceById,
      loadSequences,
      loadSipSettings,
      loadCallProviderSettings,
      loadUserExtension,
      loadAvailableDids,
      makeCall,
      requestWacallsVideo,
      startWhatsmeowAgentCall,
      setVoiceAgentDial,
      voiceAgentDial,
      minimizePanel,
      muted,
      panelOpen,
      panelMinimized,
      recentCalls,
      recordingDuration,
      recordingState,
      restorePanel,
      sequenceLoading,
      session,
      setPanelVisibility,
      sipLoading,
      sipSettings,
      canUseWebphone,
      startRecording,
      status,
      stopRecording,
      syncLeadModalState,
      toggleMute,
      ua,
      updateSequenceTarget,
    ]
  );

  return (
    <WebphoneContext.Provider value={contextValue}>
      {children}
    </WebphoneContext.Provider>
  );
};

export const useWebphone = () => {
  const context = useContext(WebphoneContext);
  if (!context) {
    throw new Error("useWebphone deve ser usado dentro de um WebphoneProvider");
  }
  return context;
};
