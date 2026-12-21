import React, { useRef, useState, useEffect } from "react";
import ReactDOM from "react-dom";
import { makeStyles, IconButton, Tooltip } from "@material-ui/core";
import { Phone as PhoneIcon, DragIndicator as DragIndicatorIcon } from "@material-ui/icons";
import { useWebphone } from "../../context/WebphoneContext";
import { usePlanPermissions } from "../../context/PlanPermissionsContext";
import WebphoneWorkspace from "../WebphoneWorkspace";

const PANEL_WIDTH = 290;

const getInitialPosition = () => {
  const isMobile = typeof window !== "undefined" && window.innerWidth <= 600;
  const panelWidth = isMobile ? Math.min(340, window.innerWidth - 16) : PANEL_WIDTH;
  try {
    const saved = localStorage.getItem("webphone_float_pos");
    if (saved && !isMobile) {
      const pos = JSON.parse(saved);
      return {
        x: Math.min(Math.max(0, pos.x), window.innerWidth - panelWidth),
        y: Math.min(Math.max(0, pos.y), window.innerHeight - 100),
      };
    }
  } catch (_) {}
  if (isMobile) {
    return {
      x: Math.max(8, Math.round((window.innerWidth - panelWidth) / 2)),
      y: Math.max(8, Math.round(window.innerHeight - 560)),
    };
  }
  return {
    x: window.innerWidth - panelWidth - 24,
    y: Math.max(12, window.innerHeight - 560),
  };
};

const useStyles = makeStyles(() => ({
  floatingPanel: {
    position: "fixed",
    width: PANEL_WIDTH,
    maxWidth: "calc(100vw - 16px)",
    maxHeight: "calc(100vh - 16px)",
    zIndex: 1400,
    borderRadius: 22,
    boxShadow:
      "0 30px 60px rgba(15, 23, 42, 0.28), 0 10px 22px rgba(15, 23, 42, 0.16)",
    overflow: "hidden",
    border: "1px solid rgba(148, 163, 184, 0.32)",
    backgroundColor: "#0f172a",
    display: "flex",
    flexDirection: "column",
    "@media (max-width: 600px)": {
      width: "min(340px, calc(100vw - 16px))",
      maxHeight: "calc(100dvh - 16px)",
      borderRadius: 18,
    },
  },
  dragHandle: {
    height: 22,
    background: "linear-gradient(145deg, #0f172a 0%, #111827 100%)",
    cursor: "grab",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    color: "rgba(255,255,255,0.5)",
    touchAction: "none",
    "&:hover": {
      color: "rgba(255,255,255,0.85)",
    },
    "&:active": {
      cursor: "grabbing",
    },
    "& svg": {
      fontSize: 20,
    },
  },
  restoreButton: {
    position: "fixed",
    right: 20,
    bottom: 26,
    width: 58,
    height: 58,
    borderRadius: "50%",
    background: "linear-gradient(135deg, #111827 0%, #1f2937 100%)",
    color: "#fff",
    zIndex: 1400,
    boxShadow: "0 18px 32px rgba(15, 23, 42, 0.22)",
    border: "1px solid rgba(255,255,255,0.12)",
    "&:hover": {
      background: "linear-gradient(135deg, #0f172a 0%, #111827 100%)",
    },
  },
}));

const WebphoneSidePanel = () => {
  const classes = useStyles();
  const { webphone: canUseWebphone } = usePlanPermissions();
  const { panelOpen, panelMinimized, leadModalOpen, setPanelOpen, minimizePanel, restorePanel } = useWebphone();
  const [position, setPosition] = useState(getInitialPosition);
  const positionRef = useRef(position);
  const isDragging = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });

  // Keep ref in sync for use inside event listeners (avoids stale closures)
  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  const handleDragStart = (e) => {
    e.preventDefault();
    isDragging.current = true;
    const clientX = e.clientX ?? e.touches?.[0]?.clientX ?? 0;
    const clientY = e.clientY ?? e.touches?.[0]?.clientY ?? 0;
    dragOffset.current = {
      x: clientX - positionRef.current.x,
      y: clientY - positionRef.current.y,
    };
    document.body.style.cursor = "grabbing";
    document.body.style.userSelect = "none";
  };

  useEffect(() => {
    const handleMove = (clientX, clientY) => {
      if (!isDragging.current) return;
      const curWidth = window.innerWidth <= 600 ? Math.min(340, window.innerWidth - 16) : PANEL_WIDTH;
      const x = Math.min(
        Math.max(0, clientX - dragOffset.current.x),
        window.innerWidth - curWidth
      );
      const y = Math.min(
        Math.max(0, clientY - dragOffset.current.y),
        window.innerHeight - 60
      );
      setPosition({ x, y });
    };

    const handleEnd = () => {
      if (!isDragging.current) return;
      isDragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      try {
        localStorage.setItem(
          "webphone_float_pos",
          JSON.stringify(positionRef.current)
        );
      } catch (_) {}
    };

    const onMouseMove = (e) => handleMove(e.clientX, e.clientY);
    const onMouseUp = () => handleEnd();

    const onTouchMove = (e) => {
      if (e.touches && e.touches[0]) {
        handleMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchEnd = () => handleEnd();

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("touchmove", onTouchMove, { passive: true });
    document.addEventListener("touchend", onTouchEnd);
    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  if (!canUseWebphone || !panelOpen) return null;

  return ReactDOM.createPortal(
    <>
      {!panelMinimized && (
        <div
          className={classes.floatingPanel}
          style={{ left: position.x, top: position.y }}
        >
          <Tooltip title="Arraste para mover o webphone" placement="top">
            <div
              className={classes.dragHandle}
              onMouseDown={handleDragStart}
              onTouchStart={handleDragStart}
            >
              <DragIndicatorIcon />
            </div>
          </Tooltip>
          <WebphoneWorkspace
            closable
            allowMinimize
            onMinimize={() => minimizePanel("manual")}
            onClose={() => setPanelOpen(false)}
          />
        </div>
      )}

      {panelMinimized && !leadModalOpen && (
        <Tooltip title="Restaurar webphone">
          <IconButton className={classes.restoreButton} onClick={restorePanel}>
            <PhoneIcon />
          </IconButton>
        </Tooltip>
      )}
    </>,
    document.body
  );
};

export default WebphoneSidePanel;
