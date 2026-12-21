import React, { useEffect, useRef, useState } from "react";
import { Button, Box, Typography } from "@material-ui/core";
import { safeHref } from "./siteUtils";

let youtubeReady;
const loadYouTube = () => {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtubeReady)
    youtubeReady = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve(window.YT);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = () => {
        youtubeReady = null;
        reject(new Error("PLAYER_UNAVAILABLE"));
      };
      document.head.appendChild(s);
    });
  return youtubeReady;
};

export default function VideoPlayer({ video = {}, preview, onPlayed, onEvent = () => {} }) {
  const [started, setStarted] = useState(false),
    [error, setError] = useState(false);
  const last = useRef(0),
    played = useRef(0),
    checkpoints = useRef(new Set());
  const frame = useRef(null),
    handlers = useRef({ onPlayed, onEvent });
  handlers.current = { onPlayed, onEvent };
  useEffect(() => {
    last.current = 0;
    played.current = 0;
    checkpoints.current.clear();
    setStarted(false);
    setError(false);
  }, [video.url]);
  useEffect(() => {
    if (!started || video.type !== "youtube" || !frame.current) return;
    let active = true,
      player,
      timer;
    loadYouTube()
      .then((YT) => {
        if (!active) return;
        player = new YT.Player(frame.current, {
          events: {
            onError: () => {
              if (active) setError(true);
            },
            onStateChange: (e) => {
              last.current = 0;
              if (e.data === YT.PlayerState.PLAYING) handlers.current.onEvent("video_start");
            },
          },
        });
        timer = setInterval(() => {
          if (!active || player?.getPlayerState?.() !== YT.PlayerState.PLAYING) return;
          const current = player.getCurrentTime(),
            delta = current - last.current;
          if (last.current > 0 && delta > 0 && delta < 1.5) played.current += delta;
          last.current = current;
          handlers.current.onPlayed?.(played.current);
          const duration = player.getDuration();
          if (duration > 0)
            [25, 50, 75, 100].forEach((percent) => {
              if (
                (played.current / duration) * 100 >= percent - 1 &&
                !checkpoints.current.has(percent)
              ) {
                checkpoints.current.add(percent);
                handlers.current.onEvent("video_progress", { percent });
              }
            });
        }, 500);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      clearInterval(timer);
      player?.destroy?.();
    };
  }, [started, video.type, video.url]);
  if (!safeHref(video.url)) return null;
  const direct = video.type === "direct",
    src =
      video.type === "youtube"
        ? `${safeHref(video.url)}${
            video.url.includes("?") ? "&" : "?"
          }enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`
        : safeHref(video.url);
  return (
    <Box style={{ margin: "24px 0" }}>
      {!started ? (
        <Button
          fullWidth
          variant="outlined"
          aria-label="Carregar vídeo"
          onClick={() => setStarted(true)}
          style={{ minHeight: 180, background: "#eef3fa" }}
        >
          {video.cover && (
            <img
              src={safeHref(video.cover)}
              alt="Capa do vídeo"
              style={{ maxWidth: "70%", maxHeight: 240 }}
            />
          )}
          <span style={{ padding: 16 }}>Assistir ao vídeo</span>
        </Button>
      ) : direct ? (
        <video
          controls
          playsInline
          preload="metadata"
          poster={safeHref(video.cover)}
          style={{ width: "100%", maxHeight: 540, borderRadius: 16 }}
          src={safeHref(video.url)}
          onError={() => setError(true)}
          onPlay={() => {
            last.current = 0;
            onEvent("video_start");
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime,
              delta = t - last.current;
            if (delta > 0 && delta < 2 && !e.currentTarget.paused) played.current += delta;
            last.current = t;
            onPlayed?.(played.current);
            const duration = e.currentTarget.duration;
            if (duration > 0)
              [25, 50, 75, 100].forEach((p) => {
                if ((played.current / duration) * 100 >= p - 1 && !checkpoints.current.has(p)) {
                  checkpoints.current.add(p);
                  onEvent("video_progress", { percent: p });
                }
              });
          }}
        >
          {video.captions && (
            <track
              kind="captions"
              src={safeHref(video.captions)}
              srcLang="pt-BR"
              label="Português"
              default
            />
          )}
        </video>
      ) : preview && video.type === "embed" ? (
        <Typography>
          Player externo disponível apenas na página pública. Origem isolada autorizada.
        </Typography>
      ) : (
        <iframe
          ref={frame}
          title="Vídeo de apresentação"
          src={src}
          loading="lazy"
          sandbox={
            video.type === "youtube"
              ? "allow-scripts allow-same-origin allow-presentation"
              : "allow-scripts allow-presentation"
          }
          allow="fullscreen; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          style={{
            width: "100%",
            aspectRatio: "16/9",
            minHeight: 200,
            border: 0,
            borderRadius: 16,
          }}
        />
      )}
      {error && (
        <Typography role="alert">
          Não foi possível reproduzir.{" "}
          <a href={safeHref(video.url)} target="_blank" rel="noopener noreferrer">
            Abrir vídeo
          </a>
        </Typography>
      )}
      {video.type === "embed" && Number(video.delay) > 0 && (
        <Typography variant="caption">
          Este player não fornece tempo reproduzido confiável; o CTA fica disponível imediatamente.
        </Typography>
      )}
    </Box>
  );
}
