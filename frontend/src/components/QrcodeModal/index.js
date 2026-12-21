import React, { useEffect, useState, useContext } from "react";
import QRCode from "qrcode.react";
import toastError from "../../errors/toastError";
import { makeStyles } from "@material-ui/core/styles";
import { Dialog, DialogContent, Paper, Typography } from "@material-ui/core";
import { i18n } from "../../translate/i18n";
import api from "../../services/api";
import g02 from "../QrcodeModal/g02.gif";

import { AuthContext } from "../../context/Auth/AuthContext";
import { useSocket } from "../../context/SocketContext";

const useStyles = makeStyles((theme) => ({
  root: {
    display: "flex",
    flexWrap: "wrap",
  },
}))

const QrcodeModal = ({ open, onClose, whatsAppId }) => {
  const classes = useStyles();
  const [qrCode, setQrCode] = useState("");
  const [isWhatsmeow, setIsWhatsmeow] = useState(false);
  const [isWacalls, setIsWacalls] = useState(false);
  const [engineDown, setEngineDown] = useState(false);
  const { user } = useContext(AuthContext);
  const { isConnected, on } = useSocket();

  useEffect(() => {
    const fetchSession = async () => {
      if (!whatsAppId) return;

      try {
        const { data } = await api.get(`/whatsapp/${whatsAppId}`);
        const wacalls = data.channel === "whatsapp_wacalls" || data.provider === "wacalls";
        setIsWacalls(wacalls);
        setIsWhatsmeow(!wacalls && (data.provider === "whatsmeow" || data.channel === "whatsapp_whatsmeow"));
        setQrCode(wacalls ? "" : data.qrcode);
      } catch (err) {
        toastError(err);
      }
    };
    fetchSession();
  }, [whatsAppId]);

  useEffect(() => {
    if (!isWacalls || !whatsAppId || !open) return;
    let active = true;
    const poll = async () => {
      try {
        const { data } = await api.get("/call-providers/wacalls/connections");
        if (!active) return;
        const connection = data.find(item => String(item.id) === String(whatsAppId));
        if (connection?.paired) {
          onClose();
          return;
        }
        setQrCode(connection?.qr || "");
      } catch (err) {
        if (active) setEngineDown(true);
      }
    };
    setEngineDown(false);
    poll();
    const interval = setInterval(poll, 2000);
    return () => { active = false; clearInterval(interval); };
  }, [isWacalls, whatsAppId, open, onClose]);

  // Engine whatsmeow: o QR vive no serviço Go, não na coluna qrcode do banco —
  // faz polling do proxy /whatsmeow/:id/qr até parear (qr null => conectado).
  // Circuit breaker: 8 erros consecutivos (~20s) param o polling e avisam,
  // em vez de martelar o backend indefinidamente com a engine fora do ar.
  useEffect(() => {
    if (!isWhatsmeow || !whatsAppId || !open) return;
    let active = true;
    let consecutiveErrors = 0;
    let interval = null;

    const poll = async () => {
      try {
        const { data } = await api.get(`/whatsmeow/${whatsAppId}/qr`);
        if (!active) return;
        consecutiveErrors = 0;
        setEngineDown(false);
        if (data.connected) {
          onClose();
          return;
        }
        if (data.qr) setQrCode(data.qr);
      } catch (err) {
        if (!active) return;
        consecutiveErrors += 1;
        const engineUnavailable =
          err?.response?.status === 503 || consecutiveErrors >= 8;
        if (engineUnavailable) {
          setEngineDown(true);
          if (interval) clearInterval(interval);
        }
      }
    };

    setEngineDown(false);
    poll();
    interval = setInterval(poll, 2500);
    return () => {
      active = false;
      if (interval) clearInterval(interval);
    };
  }, [isWhatsmeow, whatsAppId, open, onClose]);

  useEffect(() => {
    if (!isConnected || !user?.companyId || !whatsAppId) return;
    const companyId = user.companyId;

    const onWhatsappData = (data) => {
      if (data.action === "update" && data.session.id === whatsAppId) {
        // whatsmeow: fechar quando conectar (o QR vem pelo polling, não aqui)
        if (isWhatsmeow) {
          if (data.session.status === "CONNECTED") onClose();
          return;
        }
        setQrCode(data.session.qrcode);
      }

      if (!isWhatsmeow && data.action === "update" && data.session.qrcode === "") {
        onClose();
      }
    }
    const cleanup = on(`company-${companyId}-whatsappSession`, onWhatsappData);

    return () => {
      cleanup();
    };
  }, [isConnected, on, whatsAppId, onClose, user?.companyId, isWhatsmeow]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" scroll="paper">
      <DialogContent>
        <Paper elevation={0} style={{ display: "flex", alignItems: "center" }}>
          {/* GIF no lado esquerdo */}
          <img
            src={g02}
            alt="Gif de exemplo"
            style={{ width: "200px", height: "200px", marginRight: "20px" }}
          />

          <div>
            <Typography color="secondary" gutterBottom>
              {i18n.t("qrCode.message")}
            </Typography>
            <div className={classes.root}>
              {qrCode ? (
                <QRCode value={qrCode} size={360} style={{ backgroundColor: "white", padding: '5px' }} />
              ) : engineDown ? (
                <span style={{ color: "#d32f2f" }}>
                  Engine WhatsMeow indisponível no momento. Tente novamente em
                  instantes ou contate o suporte.
                </span>
              ) : (
                <span>Aguardando pelo QR Code</span>
              )}
            </div>
          </div>
        </Paper>
      </DialogContent>
    </Dialog>
  );
};

export default React.memo(QrcodeModal);
