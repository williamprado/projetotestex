import React, { useEffect, useRef, useState } from "react";
import { Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from "@material-ui/core";
import api from "../../services/api";
import { actionKey, cancellationNeedsReconciliation, dateLabel, invoiceStatus, isCompanyActive, money, safePaymentLink, statusLabel } from "./billingView";

const failure = error => error?.response?.data?.error || error?.response?.data?.message || "Não foi possível concluir. Tente novamente.";
const actionTitle = { settle: "Dar baixa manual", cancel: "Cancelar fatura", send: "Enviar cobrança" };

export default function SaasBillingPanel({ mode, plans, companyFilter, onSelectCompany, onClearCompany }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [planId, setPlanId] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ records: [], count: 0, hasMore: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [action, setAction] = useState(null);
  const [channels, setChannels] = useState({ whatsapps: [], emailConfigured: false });
  const [channel, setChannel] = useState("email");
  const [whatsappId, setWhatsappId] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const version = useRef(0);

  useEffect(() => {
    setPage(1); setSearch(""); setStatus(""); setPlanId("");
    setAction(null); setActionBusy(false); version.current++;
    return () => { version.current++; };
  }, [mode, companyFilter?.id]);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setResult({ records: [], count: 0, hasMore: false });
    const timer = setTimeout(() => {
      api.get(`/saas-admin/${mode === "companies" ? "plan-companies" : "invoices"}`, { params: { searchParam: search, pageNumber: page, companyId: companyFilter?.id || undefined, status: status || undefined, planId: planId || undefined } })
        .then(({ data }) => { if (active) setResult({ records: Array.isArray(data.records) ? data.records : [], count: Number(data.count) || 0, hasMore: Boolean(data.hasMore) }); })
        .catch(err => { if (active) setError(failure(err)); })
        .finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [mode, search, status, planId, page, companyFilter?.id, reload]);

  const openAction = async (row, type) => {
    const request = ++version.current;
    const reconcile = type === "cancel" && cancellationNeedsReconciliation(row);
    setAction({ row, type, reconcile, requestKey: actionKey() }); setActionBusy(false); setReason(reconcile ? "Conciliação administrativa de cancelamento no Asaas" : ""); setPreview(null); setActionError(""); setUncertain(false); setConfirmed(false); setChannel("email"); setWhatsappId("");
    if (type !== "send") return;
    setActionBusy(true); setChannels({ whatsapps: [], emailConfigured: false });
    try {
      const { data } = await api.get("/saas-admin/notification-channels");
      if (request !== version.current) return;
      setChannels({ whatsapps: Array.isArray(data.whatsapps) ? data.whatsapps : [], emailConfigured: Boolean(data.emailConfigured) });
      if (!data.emailConfigured) setChannel("whatsapp");
    } catch (err) { if (request === version.current) setActionError(failure(err)); }
    finally { if (request === version.current) setActionBusy(false); }
  };
  const closeAction = () => { if (!actionBusy) { version.current++; setAction(null); } };
  const prepare = async () => {
    const request = ++version.current;
    setActionBusy(true); setActionError(""); setPreview(null); setConfirmed(false);
    try {
      const { data } = await api.post(`/saas-admin/invoices/${action.row.id}/preview`, { channel, whatsappId: channel === "whatsapp" ? Number(whatsappId) : undefined });
      if (request === version.current) setPreview(data);
    } catch (err) { if (request === version.current) setActionError(failure(err)); }
    finally { if (request === version.current) setActionBusy(false); }
  };
  const execute = async () => {
    if (actionBusy || !action || (uncertain && !action.reconcile)) return;
    const request = ++version.current;
    setActionBusy(true); setActionError("");
    try {
      const { data } = await api.post(`/saas-admin/invoices/${action.row.id}/${action.type}`, { reason: reason.trim(), requestKey: action.requestKey, ...(action.type === "send" ? { channel, whatsappId: channel === "whatsapp" ? Number(whatsappId) : undefined } : {}) });
      if (request !== version.current) return;
      if (["uncertain", "pending"].includes(data.status) || cancellationNeedsReconciliation(data)) {
        setUncertain(true);
        if (action.type === "cancel") {
          setAction(previous => ({ ...previous, reconcile: true }));
          setActionError("O Asaas ainda não confirmou o cancelamento. Use Consultar cancelamento para conciliar a situação sem executar outro cancelamento. Se necessário, confira a cobrança diretamente no Asaas.");
          setReload(value => value + 1);
        } else setActionError("O envio tem resultado incerto. Confira o canal e o histórico antes de qualquer novo envio.");
        return;
      }
      setAction(null); setReload(value => value + 1);
    } catch (err) { if (request === version.current) setActionError(failure(err)); }
    finally { if (request === version.current) setActionBusy(false); }
  };
  const changeFilter = setter => event => { setter(event.target.value); setPage(1); };
  const sending = action?.type === "send";
  const reconciling = action?.type === "cancel" && action?.reconcile;
  const channelValid = channel === "email" ? channels.emailConfigured : Boolean(whatsappId);
  return <Box>
    <Box display="flex" flexWrap="wrap" alignItems="center" gridGap={12} mb={2}>
      <TextField id={`saas-${mode}-search`} label={mode === "companies" ? "Buscar empresa ou login" : "Buscar empresa ou e-mail"} value={search} onChange={changeFilter(setSearch)} size="small" variant="outlined" />
      <TextField id={`saas-${mode}-plan`} InputLabelProps={{ id: `saas-${mode}-plan-label` }} SelectProps={{ labelId: `saas-${mode}-plan-label` }} select label="Plano" value={planId} onChange={changeFilter(setPlanId)} size="small" variant="outlined" style={{ minWidth: 160 }}><MenuItem value="">Todos os planos</MenuItem>{plans.map(plan => <MenuItem key={plan.id} value={plan.id}>{plan.name}</MenuItem>)}</TextField>
      {mode === "invoices" && <TextField id="saas-invoices-status" InputLabelProps={{ id: "saas-invoices-status-label" }} SelectProps={{ labelId: "saas-invoices-status-label" }} select label="Situação" value={status} onChange={changeFilter(setStatus)} size="small" variant="outlined" style={{ minWidth: 150 }}><MenuItem value="">Todas</MenuItem>{Object.entries(statusLabel).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}</TextField>}
      <Button onClick={() => setReload(value => value + 1)} disabled={loading}>Atualizar</Button>
      {companyFilter && <Chip label={`Empresa: ${companyFilter.name}`} onDelete={onClearCompany} />}
    </Box>
    {error && <Box role="alert" mb={2}><Typography color="error">{error}</Typography><Button onClick={() => setReload(value => value + 1)}>Tentar novamente</Button></Box>}
    {loading ? <Box py={4} textAlign="center" role="status"><CircularProgress size={24} /><Typography>Carregando {mode === "companies" ? "empresas" : "faturas"}…</Typography></Box> : <Box overflow="auto"><Table size="small" aria-label={mode === "companies" ? "Empresas e assinaturas" : "Faturas das assinaturas"}>
      <TableHead><TableRow>{(mode === "companies" ? ["Empresa / login", "Plano", "Vencimento", "Acesso", "Pendências", "Ações"] : ["Fatura / empresa", "Vencimento", "Valor", "Situação", "Pagamento", "Ações"]).map(label => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
      <TableBody>{result.records.map(row => mode === "companies" ? <TableRow key={row.id} hover>
        <TableCell><strong>{row.name}</strong><Typography variant="caption" display="block">#{row.id} · {row.email || "Sem e-mail"}</Typography>{(row.users || []).map(user => <Typography key={user.id} variant="caption" display="block">{user.name}: {user.email}</Typography>)}</TableCell>
        <TableCell>{row.plan?.name || "Sem plano"}<Typography variant="caption" display="block">{money(row.plan?.amount)}</Typography></TableCell><TableCell>{dateLabel(row.dueDate)}</TableCell>
        <TableCell><Chip size="small" label={isCompanyActive(row.accessStatus ?? row.status) ? "Ativa" : "Inativa"} />{row.billingReason && <Typography variant="caption" display="block">{row.billingReason}</Typography>}</TableCell>
        <TableCell>{row.invoiceSummary?.overdue || 0} vencida(s)<Typography variant="caption" display="block">{row.invoiceSummary?.open || 0} aberta(s) · {money(row.invoiceSummary?.totalOpen)}</Typography></TableCell>
        <TableCell><Button size="small" onClick={() => onSelectCompany(row)}>Ver faturas</Button></TableCell>
      </TableRow> : <TableRow key={row.id} hover>
        <TableCell><strong>#{row.id} · {row.company?.name || `Empresa ${row.companyId}`}</strong><Typography variant="caption" display="block">{row.detail}</Typography></TableCell><TableCell>{dateLabel(row.dueDate)}</TableCell><TableCell>{money(row.value)}</TableCell>
        <TableCell><Chip size="small" label={statusLabel[invoiceStatus(row)]} /></TableCell><TableCell>{row.paymentProvider || "—"}<Typography variant="caption" display="block">{row.paidAt ? `Pago em ${dateLabel(row.paidAt)}` : ""}</Typography>{safePaymentLink(row.paymentLink) && <a href={safePaymentLink(row.paymentLink)} target="_blank" rel="noopener noreferrer">Abrir cobrança</a>}</TableCell>
        <TableCell>{["open", "overdue"].includes(invoiceStatus(row)) && <Box display="flex" flexWrap="wrap" gridGap={4}><Button size="small" disabled={cancellationNeedsReconciliation(row) || row.cancellationState === "blocked"} onClick={() => openAction(row, "send")}>Cobrar</Button><Button size="small" disabled={cancellationNeedsReconciliation(row)} onClick={() => openAction(row, "settle")}>Dar baixa</Button><Button size="small" disabled={row.canCancel !== true && !cancellationNeedsReconciliation(row)} onClick={() => openAction(row, "cancel")} title={row.canCancel || cancellationNeedsReconciliation(row) ? "Preserva o histórico da fatura" : "Cobranças emitidas precisam ser conciliadas no gateway antes do cancelamento"}>{cancellationNeedsReconciliation(row) ? "Conciliar cancelamento" : "Cancelar"}</Button>{cancellationNeedsReconciliation(row) && <Typography variant="caption" color="error">Cancelamento aguardando confirmação do Asaas; concilie antes de cobrar ou dar baixa.</Typography>}{row.cancellationState === "blocked" && <Typography variant="caption" color="error">Cobrança bloqueada após tentativa de cancelamento. Confira a situação no Asaas; a baixa manual exige recebimento comprovado.</Typography>}</Box>}</TableCell>
      </TableRow>)}</TableBody>
    </Table>{!result.records.length && !error && <Box p={3} textAlign="center">Nenhum registro encontrado.</Box>}</Box>}
    <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" mt={2} gridGap={8}><Typography variant="caption">{result.count} registro(s) · Página {page}</Typography><Box><Button disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>Anterior</Button><Button disabled={!result.hasMore || loading} onClick={() => setPage(value => value + 1)}>Próxima</Button></Box></Box>
    <Dialog open={Boolean(action)} onClose={closeAction} fullWidth maxWidth="sm" aria-labelledby="saas-billing-action-title">
      <DialogTitle id="saas-billing-action-title">{reconciling ? "Conciliar cancelamento" : actionTitle[action?.type] || "Fatura"} {action ? `#${action.row.id}` : ""}</DialogTitle>
      <DialogContent dividers>
        <Typography gutterBottom>{action?.row.company?.name} · {money(action?.row.value)} · Vencimento {dateLabel(action?.row.dueDate)}</Typography>
        {sending ? <Box display="flex" flexDirection="column" gridGap={16}>
          <TextField id="saas-invoice-send-channel" InputLabelProps={{ id: "saas-invoice-send-channel-label" }} SelectProps={{ labelId: "saas-invoice-send-channel-label" }} select label="Enviar por" value={channel} disabled={actionBusy || uncertain} onChange={event => { setChannel(event.target.value); setPreview(null); setConfirmed(false); }}><MenuItem value="email" disabled={!channels.emailConfigured}>E-mail{!channels.emailConfigured ? " · SMTP não configurado" : ""}</MenuItem><MenuItem value="whatsapp" disabled={!channels.whatsapps.length}>WhatsApp{!channels.whatsapps.length ? " · sem conexão disponível" : ""}</MenuItem></TextField>
          {channel === "whatsapp" && <TextField id="saas-invoice-send-connection" InputLabelProps={{ id: "saas-invoice-send-connection-label" }} SelectProps={{ labelId: "saas-invoice-send-connection-label" }} select label="Conexão de envio" value={whatsappId} disabled={actionBusy || uncertain} onChange={event => { setWhatsappId(event.target.value); setPreview(null); setConfirmed(false); }}>{channels.whatsapps.map(connection => <MenuItem key={connection.id} value={connection.id}>{connection.name}</MenuItem>)}</TextField>}
          <Button variant="outlined" disabled={!channelValid || actionBusy || uncertain} onClick={prepare}>Preparar prévia</Button>
          {preview && <Box><Typography variant="caption">Destinatário: {preview.recipient}</Typography>{preview.subject && <Typography>{preview.subject}</Typography>}<Box component="pre" whiteSpace="pre-wrap" style={{ fontFamily: "inherit", overflowWrap: "anywhere" }}>{preview.message}</Box>{!preview.paymentLink && <Typography color="textSecondary">A cobrança será emitida no gateway ao confirmar o envio.</Typography>}<FormControlLabel control={<Checkbox checked={confirmed} disabled={actionBusy || uncertain} onChange={event => setConfirmed(event.target.checked)} />} label="Conferi o destinatário e autorizo este envio." /></Box>}
        </Box> : <Box><Typography color="textSecondary" gutterBottom>{action?.type === "settle" ? "Registra pagamento manual e atualiza a assinatura. Use apenas após confirmar o recebimento. Não realiza cobrança no gateway." : reconciling ? "Consulta a situação da cobrança no Asaas e reconhece o cancelamento confirmado. Esta conciliação não envia um novo pedido de cancelamento. O histórico será preservado." : action?.row.cancellationSupported === "asaas" ? "Cancela a cobrança diretamente no Asaas e, após confirmação, encerra esta pendência no sistema. Não registra pagamento nem apaga o histórico." : "Cancela esta pendência local sem registrar pagamento. O histórico será preservado."}</Typography><TextField id="saas-invoice-action-reason" label="Motivo / comprovante" multiline rows={3} fullWidth value={reason} onChange={event => setReason(event.target.value)} disabled={actionBusy} inputProps={{ maxLength: 500 }} helperText="Informe ao menos 10 caracteres. A operação fica registrada para auditoria." /></Box>}
        {actionError && <Typography color="error" role="alert" style={{ marginTop: 16 }}>{actionError}</Typography>}{actionBusy && <Box role="status" mt={2}><CircularProgress size={20} /> Processando…</Box>}
      </DialogContent>
      <DialogActions><Button onClick={closeAction} disabled={actionBusy}>Fechar</Button><Button color="primary" variant="contained" onClick={execute} disabled={actionBusy || (uncertain && !reconciling) || (sending ? !preview || !confirmed : reason.trim().length < 10)}>{sending ? "Confirmar envio" : reconciling ? "Consultar cancelamento" : "Confirmar"}</Button></DialogActions>
    </Dialog>
  </Box>;
}
