import React, { useCallback, useContext, useEffect, useState } from "react";
import {
  Box,
  Typography,
  Paper,
  Grid,
  Button,
  Chip,
  CircularProgress,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  IconButton
} from "@material-ui/core";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import { AuthContext } from "../../context/Auth/AuthContext";
import { socketManager } from "../../context/Socket/SocketContext";
import { makeStyles } from "@material-ui/core/styles";
import FlashOnIcon from "@material-ui/icons/FlashOn";
import ShoppingCartIcon from "@material-ui/icons/ShoppingCart";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles(theme => ({
  root: {
    padding: theme.spacing(3),
    minHeight: "100vh",
    backgroundColor: "#f5f7fb",
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(3)
  },
  balanceCard: {
    padding: theme.spacing(3),
    borderRadius: 16,
    display: "flex",
    flexDirection: "column",
    gap: 4
  },
  balanceValue: {
    fontSize: "2rem",
    fontWeight: 700
  },
  packageCard: {
    padding: theme.spacing(3),
    borderRadius: 16,
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(1.5),
    height: "100%",
    position: "relative",
    border: "1px solid #e2e8f0"
  },
  highlightCard: {
    border: "2px solid #10b981",
    boxShadow: "0 12px 24px rgba(16, 185, 129, 0.15)"
  },
  price: {
    fontSize: "1.8rem",
    fontWeight: 700,
    color: "#0f172a"
  },
  credits: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    color: "#10b981",
    fontWeight: 600
  },
  buyButton: {
    marginTop: "auto",
    backgroundColor: "#10b981",
    color: "#fff",
    fontWeight: 600,
    "&:hover": { backgroundColor: "#059669" }
  },
  highlightChip: {
    position: "absolute",
    top: -12,
    right: 16,
    backgroundColor: "#10b981",
    color: "#fff",
    fontWeight: 700
  },
  listPaper: {
    padding: theme.spacing(3),
    borderRadius: 16
  },
  emptyState: {
    textAlign: "center",
    padding: theme.spacing(4),
    color: "#94a3b8"
  }
}));

const formatCurrency = value =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const statusLabel = {
  pending: { label: "Aguardando pagamento", color: "default" },
  paid: { label: "Pago", color: "primary" },
  cancelled: { label: "Cancelado", color: "secondary" }
};

const copyToClipboard = async (text, okMessage) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(okMessage);
  } catch (err) {
    toast.error("Não foi possível copiar. Selecione o código manualmente.");
  }
};

const PixPaymentDialog = ({ open, purchase, onClose }) => {
  const pix = purchase?.pix || purchase?.metadata?.pix || null;
  const boleto = purchase?.boleto || purchase?.metadata?.boleto || null;
  const paymentLink = purchase?.paymentLink || null;
  const expiresAt = pix?.expiresAt ? new Date(pix.expiresAt) : null;
  const expired = expiresAt ? expiresAt.getTime() < Date.now() : false;
  const methods = [
    pix ? { key: "pix", label: "Pix" } : null,
    boleto ? { key: "boleto", label: "Boleto" } : null,
    paymentLink ? { key: "link", label: pix || boleto ? "Cartão / outras" : "Pagar" } : null
  ].filter(Boolean);
  const [method, setMethod] = useState(null);
  useEffect(() => {
    if (open) setMethod(methods[0]?.key || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, purchase]);
  const active = methods.find(m => m.key === method) ? method : methods[0]?.key;

  const handleCopy = () => copyToClipboard(pix?.qrcode || "", "Código Pix copiado.");

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{active === "boleto" ? "Pague com boleto" : active === "link" ? "Concluir pagamento" : "Pague com Pix"}</DialogTitle>
      <DialogContent style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        {methods.length > 1 && (
          <Box display="flex" style={{ gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
            {methods.map(m => (
              <Chip key={m.key} label={m.label} clickable color={active === m.key ? "primary" : "default"} onClick={() => setMethod(m.key)} />
            ))}
          </Box>
        )}
        {active === "link" && paymentLink && (
          <>
            <Typography variant="body2" color="textSecondary" align="center">
              O pagamento com cartão é concluído na página segura do gateway.
            </Typography>
            <Button variant="contained" color="primary" disableElevation fullWidth onClick={() => window.open(paymentLink, "_blank", "noopener")}>
              Abrir página de pagamento
            </Button>
          </>
        )}
        {active === "boleto" && boleto && (
          <>
            <Typography variant="body2" color="textSecondary" align="center">
              Copie a linha digitável e pague no app do seu banco. A compensação leva até 2 dias úteis.
            </Typography>
            {boleto.identificationField && (
              <TextField
                value={boleto.identificationField}
                variant="outlined"
                size="small"
                fullWidth
                multiline
                InputProps={{
                  readOnly: true,
                  endAdornment: (
                    <IconButton size="small" onClick={() => copyToClipboard(boleto.identificationField, "Linha digitável copiada.")} title="Copiar linha digitável">
                      <FileCopyIcon fontSize="small" />
                    </IconButton>
                  )
                }}
              />
            )}
            <Box display="flex" style={{ gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              {boleto.identificationField && (
                <Button variant="contained" color="primary" disableElevation startIcon={<FileCopyIcon />} onClick={() => copyToClipboard(boleto.identificationField, "Linha digitável copiada.")}>
                  Copiar código
                </Button>
              )}
              {boleto.bankSlipUrl && (
                <Button variant="outlined" onClick={() => window.open(boleto.bankSlipUrl, "_blank", "noopener")}>
                  Abrir boleto (PDF)
                </Button>
              )}
            </Box>
          </>
        )}
        {active === "pix" && !pix ? (
          <Typography color="textSecondary">Dados do Pix indisponíveis para esta compra.</Typography>
        ) : active === "pix" && (
          <>
            <Typography variant="body2" color="textSecondary" align="center">
              Escaneie o QR Code no app do seu banco ou copie o código abaixo.
              {purchase?.value ? ` Valor: ${formatCurrency(purchase.value)}.` : ""}
            </Typography>
            {pix.imagemQrcode && (
              <img
                src={pix.imagemQrcode}
                alt="QR Code Pix"
                style={{ width: 220, height: 220, borderRadius: 8, border: "1px solid #e2e8f0" }}
              />
            )}
            <TextField
              value={pix.qrcode || ""}
              variant="outlined"
              size="small"
              fullWidth
              multiline
              minRows={3}
              InputProps={{
                readOnly: true,
                endAdornment: (
                  <IconButton size="small" onClick={handleCopy} title="Copiar código">
                    <FileCopyIcon fontSize="small" />
                  </IconButton>
                )
              }}
            />
            <Typography variant="caption" color={expired ? "error" : "textSecondary"}>
              {expiresAt
                ? expired
                  ? "Este Pix expirou. Gere uma nova compra."
                  : `Válido até ${expiresAt.toLocaleString("pt-BR")}.`
                : ""}
              {" "}Os créditos entram automaticamente após a confirmação.
            </Typography>
          </>
        )}
      </DialogContent>
      <DialogActions>
        {active === "pix" && pix?.qrcode && (
          <Button onClick={handleCopy} startIcon={<FileCopyIcon />}>
            Copiar código
          </Button>
        )}
        <Button onClick={onClose} color="primary" variant="contained" disableElevation>
          Fechar
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const AiCreditStore = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const [pixDialog, setPixDialog] = useState(null);
  const [balance, setBalance] = useState(null);
  const [packages, setPackages] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [buyingId, setBuyingId] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [balanceRes, packagesRes, purchasesRes] = await Promise.all([
        api.get("/ai-credit-store/balance"),
        api.get("/ai-credit-store/packages"),
        api.get("/ai-credit-store/purchases")
      ]);
      setBalance(balanceRes.data);
      setPackages(Array.isArray(packagesRes.data) ? packagesRes.data : []);
      setPurchases(Array.isArray(purchasesRes.data) ? purchasesRes.data : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Quando o webhook do gateway confirma o pagamento, o backend avisa por
  // socket: atualiza o saldo e a lista sem o cliente precisar recarregar.
  useEffect(() => {
    const companyId = user?.companyId;
    if (!companyId) return undefined;
    const socket = socketManager.GetSocket();
    if (!socket) return undefined;
    const eventName = `company-${companyId}-ai-credits`;
    const handler = payload => {
      if (payload?.action === "purchase-paid") {
        toast.success(`Pagamento confirmado! ${payload.credits || ""} créditos adicionados.`);
        setPixDialog(null);
        loadData();
      }
    };
    socket.on(eventName, handler);
    return () => {
      socket.off(eventName, handler);
    };
  }, [user?.companyId, loadData]);

  const handleBuy = async pkg => {
    setBuyingId(pkg.id);
    try {
      const { data } = await api.post("/ai-credit-store/purchases", {
        packageId: pkg.id
      });
      if (data?.pix || data?.boleto) {
        setPixDialog(data);
        toast.success("Cobrança gerada! Pague por Pix ou boleto aqui mesmo. Os créditos entram após a confirmação.");
      } else if (data?.paymentLink) {
        window.open(data.paymentLink, "_blank", "noopener");
        toast.success(
          "Link de pagamento gerado! Após a confirmação, os créditos entram automaticamente."
        );
      }
      await loadData();
    } catch (err) {
      toastError(err);
    } finally {
      setBuyingId(null);
    }
  };

  if (loading) {
    return (
      <Box className={classes.root} alignItems="center" justifyContent="center" display="flex">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box className={classes.root}>
      <Box>
        <Typography variant="h5" style={{ fontWeight: 700 }}>
          Créditos de IA
        </Typography>
        <Typography variant="body2" color="textSecondary">
          Compre pacotes de créditos para continuar usando os recursos de IA quando a cota do seu plano acabar.
        </Typography>
      </Box>

      <Grid container spacing={2}>
        <Grid item xs={12} sm={4}>
          <Paper className={classes.balanceCard}>
            <Typography variant="body2" color="textSecondary">
              Cota diária do plano
            </Typography>
            <Typography className={classes.balanceValue}>
              {balance?.allowed === 0
                ? "Ilimitada"
                : `${Math.max(0, (balance?.allowed || 0) - (balance?.used || 0))} / ${balance?.allowed || 0}`}
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Paper className={classes.balanceCard}>
            <Typography variant="body2" color="textSecondary">
              Saldo comprado
            </Typography>
            <Typography className={classes.balanceValue} style={{ color: "#10b981" }}>
              {balance?.purchased || 0}
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Paper className={classes.balanceCard}>
            <Typography variant="body2" color="textSecondary">
              Usados hoje
            </Typography>
            <Typography className={classes.balanceValue}>{balance?.used || 0}</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Box>
        <Typography variant="h6" style={{ fontWeight: 700, marginBottom: 12 }}>
          Pacotes disponíveis
        </Typography>
        {!packages.length ? (
          <Paper className={classes.listPaper}>
            <Typography className={classes.emptyState}>
              Nenhum pacote disponível no momento. Fale com o suporte.
            </Typography>
          </Paper>
        ) : (
          <Grid container spacing={2}>
            {packages.map(pkg => (
              <Grid item xs={12} sm={6} md={3} key={pkg.id}>
                <Paper
                  className={`${classes.packageCard} ${pkg.highlight ? classes.highlightCard : ""}`}
                >
                  {pkg.highlight && (
                    <Chip size="small" label="Mais vendido" className={classes.highlightChip} />
                  )}
                  <Typography variant="h6" style={{ fontWeight: 700 }}>
                    {pkg.name}
                  </Typography>
                  <Typography className={classes.credits}>
                    <FlashOnIcon fontSize="small" /> {pkg.credits} créditos
                  </Typography>
                  {pkg.description && (
                    <Typography variant="body2" color="textSecondary">
                      {pkg.description}
                    </Typography>
                  )}
                  <Typography className={classes.price}>{formatCurrency(pkg.price)}</Typography>
                  <Typography variant="caption" color="textSecondary">
                    {pkg.gatewayReady && pkg.resolvedProviderLabel
                      ? `Pagamento: ${pkg.resolvedProviderMethods} via ${pkg.resolvedProviderLabel}`
                      : "Pagamento indisponível no momento. Fale com o suporte."}
                  </Typography>
                  <Button
                    variant="contained"
                    className={classes.buyButton}
                    startIcon={
                      buyingId === pkg.id ? (
                        <CircularProgress size={16} style={{ color: "#fff" }} />
                      ) : (
                        <ShoppingCartIcon />
                      )
                    }
                    disabled={Boolean(buyingId) || pkg.gatewayReady === false}
                    onClick={() => handleBuy(pkg)}
                  >
                    Comprar
                  </Button>
                </Paper>
              </Grid>
            ))}
          </Grid>
        )}
      </Box>

      <Paper className={classes.listPaper}>
        <Typography variant="h6" style={{ fontWeight: 700, marginBottom: 12 }}>
          Minhas compras
        </Typography>
        {!purchases.length ? (
          <Typography className={classes.emptyState}>Nenhuma compra realizada ainda.</Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Data</TableCell>
                <TableCell>Pacote</TableCell>
                <TableCell align="center">Créditos</TableCell>
                <TableCell align="right">Valor</TableCell>
                <TableCell align="center">Status</TableCell>
                <TableCell align="center">Pagamento</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {purchases.map(purchase => {
                const status = statusLabel[purchase.status] || statusLabel.pending;
                return (
                  <TableRow key={purchase.id}>
                    <TableCell>
                      {new Date(purchase.createdAt).toLocaleString("pt-BR")}
                    </TableCell>
                    <TableCell>{purchase.package?.name || "-"}</TableCell>
                    <TableCell align="center">{purchase.credits}</TableCell>
                    <TableCell align="right">{formatCurrency(purchase.value)}</TableCell>
                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={status.label}
                        color={status.color}
                        style={
                          purchase.status === "paid"
                            ? { backgroundColor: "#10b981", color: "#fff" }
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell align="center">
                      {purchase.status === "pending" && (purchase.metadata?.pix || purchase.metadata?.boleto) ? (
                        <Button size="small" color="primary" onClick={() => setPixDialog(purchase)}>
                          Pagar
                        </Button>
                      ) : purchase.status === "pending" && purchase.paymentLink ? (
                        <Button
                          size="small"
                          color="primary"
                          onClick={() => window.open(purchase.paymentLink, "_blank", "noopener")}
                        >
                          Pagar
                        </Button>
                      ) : purchase.status === "pending" && (purchase.metadata?.pix || purchase.metadata?.boleto) ? (
                        <Button size="small" color="primary" onClick={() => setPixDialog(purchase)}>
                          {purchase.metadata?.pix ? "Ver Pix" : "Ver boleto"}
                        </Button>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Paper>

      <PixPaymentDialog
        open={Boolean(pixDialog)}
        purchase={pixDialog}
        onClose={() => setPixDialog(null)}
      />
    </Box>
  );
};

export default AiCreditStore;
