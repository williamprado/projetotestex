import api from "../services/api";

// AstraCalls browser media uses SDP/WebRTC. The API key remains server-side.
export const isWaCallsVideoSupported = () => Boolean(window.RTCPeerConnection && navigator.mediaDevices?.getUserMedia);

// Identificador estável desta aba/navegador — mantido para compatibilidade
// com servidores Wacalls que usam X-Client-Id para identificar o operador.
export const getWaCallsClientId = () => {
  try {
    let id = window.localStorage.getItem("wacalls_client_id");
    if (!id) {
      id = `c-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      window.localStorage.setItem("wacalls_client_id", id);
    }
    return id;
  } catch (e) {
    return "c-anon";
  }
};

const waitForIceGathering = (pc) => new Promise((resolve) => {
  if (pc.iceGatheringState === "complete") return resolve();
  const timeout = window.setTimeout(resolve, 12000);
  pc.addEventListener("icegatheringstatechange", () => {
    if (pc.iceGatheringState === "complete") {
      window.clearTimeout(timeout);
      resolve();
    }
  });
});

// Abre uma chamada WebRTC contra uma chamada Wacalls existente.
export const openWaCallsCall = async (callId, micDeviceId, clientId, options = {}) => {
  const localStream = await navigator.mediaDevices.getUserMedia({
    audio: micDeviceId ? { deviceId: { exact: micDeviceId } } : true,
    video: Boolean(options.video),
  });

  // AstraCalls documents direct UDP and one complete offer/answer exchange,
  // without STUN/TURN or trickle ICE. Adding a public STUN server changes the
  // candidate set and can make its SDP negotiation fail.
  const pc = new RTCPeerConnection({ iceServers: [] });
  const remoteStreamRef = { current: new MediaStream() };
  const remoteVideoStreamRef = { current: new MediaStream() };
  pc.addEventListener("track", (event) => {
    const target = event.track.kind === "video" ? remoteVideoStreamRef.current : remoteStreamRef.current;
    const stream = event.streams?.[0];
    if (stream) {
      stream.getTracks().forEach((track) => {
        if (track.kind !== event.track.kind) return;
        if (!target.getTracks().some((current) => current.id === track.id)) {
          target.addTrack(track);
        }
      });
    } else if (!remoteStreamRef.current.getTracks().some((track) => track.id === event.track.id)) {
      target.addTrack(event.track);
    }
  });
  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);
    const { data } = await api.post(
      `/call-providers/wacalls/call/${encodeURIComponent(callId)}/webrtc`,
      { sdpOffer: pc.localDescription.sdp, sessionId: options.sessionId, clientId }
    );
    await pc.setRemoteDescription({ type: "answer", sdp: data.sdpAnswer });
  } catch (error) {
    localStream.getTracks().forEach((track) => track.stop());
    try { pc.close(); } catch (e) {}
    throw error;
  }

  return {
    pc,
    micStream: localStream,
    get remoteStream() { return remoteStreamRef.current; },
    localVideoStream: localStream.getVideoTracks().length ? new MediaStream(localStream.getVideoTracks()) : null,
    get remoteVideoStream() { return remoteVideoStreamRef.current; },
    close: () => {
      localStream.getTracks().forEach((track) => track.stop());
      try { pc.close(); } catch (e) {}
    },
  };
};
