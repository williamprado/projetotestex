import React, { useRef, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";
import api from "../../services/api";

export const confirmationName = value => typeof value === "string" ? value.normalize("NFC").replace(/\s+/gu, " ").trim() : "";

export const validGroupInvite = value => {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && url.hostname === "chat.whatsapp.com" && !url.port && !url.username && !url.password && !url.hash && /^[A-Za-z0-9_-]{20,24}$/.test(url.pathname.slice(1));
  } catch (_) { return false; }
};

export default function GroupLifecycleActions({ mode = "group", group, connections = [], canEdit, onChanged }) {
  const [action, setAction] = useState("");
  const [value, setValue] = useState("");
  const [connection, setConnection] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  if (!canEdit) return null;
  const open = next => { setAction(next); setValue(next === "rename" ? group.subject : ""); };
  const close = () => { if (!saving.current) setAction(""); };
  const submit = async () => {
    if (saving.current) return;
    saving.current = true; setBusy(true);
    try {
      let result;
      if (action === "join") {
        result = await api.post("/group-management/groups/join", { whatsappId: Number(connection), link: value.trim() });
      } else {
        const base = `/group-management/groups/${encodeURIComponent(group.id)}`;
        result = action === "rename"
          ? await api.put(`${base}/subject`, { whatsappId: group.whatsappId, subject: value.trim() })
          : await api.post(`${base}/${action}`, { whatsappId: group.whatsappId, confirmationJid: group.id, confirmationName: value });
      }
      toast.success(result.data.message || (action === "rename" ? "Nome atualizado." : action === "leave" ? "A conexão saiu do grupo." : "Grupo encerrado. O histórico dos participantes não é apagado."));
      setAction("");
      await onChanged(action, { ...result.data, whatsappId: Number(connection) });
    } catch (error) {
      toast.error(error?.response?.data?.error || "Não foi possível confirmar a operação. Atualize os grupos antes de tentar novamente.");
    } finally { saving.current = false; setBusy(false); }
  };
  const disabled = busy || (action === "join" ? !connection || !validGroupInvite(value) : action === "rename" ? !value.trim() || [...value.trim()].length > 100 : action === "close" ? !confirmationName(value) || confirmationName(value) !== confirmationName(group?.subject) : false);
  return <>
    {mode === "join" ? <Button variant="outlined" onClick={() => open("join")}>Entrar por convite</Button> : <>
      <Button variant="outlined" onClick={() => open("rename")}>Editar nome</Button>
      <Button variant="outlined" onClick={() => open("leave")}>Sair do grupo</Button>
      <Button variant="outlined" color="secondary" onClick={() => open("close")}>Excluir / encerrar grupo</Button>
    </>}
    <Dialog open={!!action} onClose={close} maxWidth="sm" fullWidth disableEscapeKeyDown={busy}>
      <DialogTitle>{({ join: "Entrar em grupo por convite", rename: "Editar nome do grupo", leave: "Sair do grupo", close: "Excluir / encerrar grupo" })[action]}</DialogTitle>
      <DialogContent>
        {action === "join" ? <>
          <TextField select fullWidth label="Conexão WhatsApp" margin="normal" value={connection} disabled={busy} onChange={event => setConnection(event.target.value)}>
            {connections.filter(item => item.status === "CONNECTED").map(item => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
          </TextField>
          <TextField fullWidth label="Link de convite" margin="normal" value={value} disabled={busy} onChange={event => setValue(event.target.value)} placeholder="https://chat.whatsapp.com/…" error={!!value && !validGroupInvite(value)} helperText="Cole o convite para habilitar Entrar no grupo. A entrada pode depender de aprovação dos administradores."/>
        </> : <>
          <Typography variant="subtitle1">{group?.subject}</Typography>
          {action === "rename" && <TextField autoFocus fullWidth label="Novo nome" margin="normal" value={value} disabled={busy} onChange={event => setValue(event.target.value)} helperText="Até 100 caracteres. O número conectado precisa ser administrador do grupo."/>}
          {action === "leave" && <Typography>A conexão selecionada sairá deste grupo. O grupo continuará existindo para os outros participantes. Para voltar, será necessário novo convite ou inclusão.</Typography>}
          {action === "close" && <>
            <Typography color="error">Esta ação revoga o convite, remove os outros participantes e sai do grupo. Não apaga mensagens nem o histórico nos aparelhos. Exige que o número conectado seja administrador; o criador original não pode ser removido. Remoções já feitas não podem ser desfeitas automaticamente se houver falha.</Typography>
            <TextField fullWidth margin="normal" label="Digite o nome atual do grupo para confirmar" value={value} disabled={busy} onChange={event => setValue(event.target.value)} helperText="Espaços repetidos e nas extremidades são ignorados; o nome precisa corresponder ao grupo selecionado."/>
          </>}
        </>}
      </DialogContent>
      <DialogActions><Button disabled={busy} onClick={close}>Cancelar</Button><Button variant="contained" color={action === "close" ? "secondary" : "primary"} disabled={disabled} onClick={submit}>{busy ? "Processando…" : action === "join" ? "Entrar no grupo" : "Confirmar"}</Button></DialogActions>
    </Dialog>
  </>;
}
