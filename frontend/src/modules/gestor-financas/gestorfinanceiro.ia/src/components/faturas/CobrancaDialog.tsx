import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, MessageCircle, CheckCircle2, AlertCircle, Clock } from "lucide-react";
import { gestorFinancasApiRequest } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import type { FaturaRecord } from "./FaturaFormModal";

// Cobrança manual pelo WhatsApp: escolhe a conexão, ajusta a mensagem (com
// as variáveis da fatura) e envia na hora. Mostra o histórico de cobranças
// da fatura (manuais e das automações de lembrete).

type WhatsappOption = { id: number; name: string; status?: string; isDefault?: boolean };
type ChargeLog = {
  id: number;
  origin: string;
  status: string;
  sentAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  contactName: string | null;
  dispatcherTitle: string | null;
};

interface Props {
  open: boolean;
  onClose: () => void;
  fatura: FaturaRecord | null;
  onSent?: () => void;
}

const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const formatDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "-";

export const CobrancaDialog = ({ open, onClose, fatura, onSent }: Props) => {
  const { toast } = useToast();
  const [connections, setConnections] = useState<WhatsappOption[]>([]);
  const [whatsappId, setWhatsappId] = useState("");
  const [template, setTemplate] = useState("");
  const [variables, setVariables] = useState<string[]>([]);
  const [history, setHistory] = useState<ChargeLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const loadHistory = async (invoiceId: number) => {
    const data: any = await gestorFinancasApiRequest(`/financeiro/faturas/${invoiceId}/cobrancas`);
    if (data?.error) throw data.error;
    setHistory(Array.isArray(data?.charges) ? data.charges : []);
    setVariables(Array.isArray(data?.variables) ? data.variables : []);
    setTemplate(prev => prev || data?.defaultTemplate || "");
  };

  useEffect(() => {
    if (!open || !fatura?.id) return;
    let cancelled = false;
    setLoading(true);
    setTemplate("");
    Promise.all([
      gestorFinancasApiRequest("/whatsapp").catch(() => []),
      loadHistory(fatura.id).catch(() => undefined)
    ])
      .then(([wa]: any[]) => {
        if (cancelled) return;
        const list: WhatsappOption[] = Array.isArray(wa) ? wa : Array.isArray(wa?.whatsapps) ? wa.whatsapps : [];
        const ordered = [...list].sort((a, b) => {
          const ca = a.status === "CONNECTED" ? 0 : 1;
          const cb = b.status === "CONNECTED" ? 0 : 1;
          if (ca !== cb) return ca - cb;
          return Number(b.isDefault) - Number(a.isDefault);
        });
        setConnections(ordered);
        const preferred = ordered.find(w => w.status === "CONNECTED" && w.isDefault) || ordered.find(w => w.status === "CONNECTED");
        setWhatsappId(preferred ? String(preferred.id) : "");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fatura?.id]);

  const insertVariable = (name: string) => setTemplate(prev => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}{{${name}}}`);

  const handleSend = async () => {
    if (!fatura?.id) return;
    setSending(true);
    try {
      const response: any = await gestorFinancasApiRequest(`/financeiro/faturas/${fatura.id}/cobrancas`, {
        method: "POST",
        body: JSON.stringify({ whatsappId: whatsappId ? Number(whatsappId) : undefined, template })
      });
      if (response?.error) throw response.error;
      toast({
        title: "Cobrança enviada",
        description: `Para ${response?.contact?.name || "o cliente"} pela conexão ${response?.whatsapp?.name || ""}`
      });
      await loadHistory(fatura.id).catch(() => undefined);
      onSent?.();
    } catch (err: any) {
      toast({ title: "Não foi possível enviar a cobrança", description: err?.message || "Tente novamente.", variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  const recipient = fatura?.client?.name || fatura?.client?.companyName || fatura?.lead?.name || "-";
  const canSend = Boolean(fatura) && !["paga", "cancelada"].includes(fatura?.status || "");

  return (
    <Dialog open={open} onOpenChange={value => !value && !sending && onClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-wa-green" />
            Cobrar pelo WhatsApp · fatura #{fatura?.id}
          </DialogTitle>
          <DialogDescription>
            {fatura?.descricao} · {Number(fatura?.valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · para {recipient}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-8 text-center text-sm text-gray-500">Carregando...</div>
        ) : (
          <div className="space-y-4">
            {!canSend && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                Esta fatura está {fatura?.status}. Não há cobrança a enviar, mas o histórico segue abaixo.
              </div>
            )}
            <div className="space-y-1">
              <Label>Conexão de WhatsApp</Label>
              <select className={selectClass} value={whatsappId} onChange={e => setWhatsappId(e.target.value)}>
                <option value="">Conexão padrão da empresa</option>
                {connections.map(w => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
                    {w.status === "CONNECTED" ? "" : ` (${w.status || "desconectada"})`}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cobranca-template">Mensagem</Label>
              <Textarea id="cobranca-template" rows={6} value={template} onChange={e => setTemplate(e.target.value)} />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {variables.map(name => (
                  <button
                    key={name}
                    type="button"
                    className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200"
                    onClick={() => insertVariable(name)}
                  >
                    {`{{${name}}}`}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-gray-900 mb-2">Histórico de cobranças ({history.length})</h4>
              {history.length === 0 ? (
                <p className="text-sm text-gray-500">Nenhuma cobrança enviada para esta fatura ainda.</p>
              ) : (
                <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {history.map(log => (
                    <li key={log.id} className="flex items-start gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs">
                      {log.status === "sent" ? (
                        <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      ) : log.status === "error" ? (
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <div className="flex-1">
                        <div className="text-gray-900">
                          {log.status === "sent" ? "Enviada" : log.status === "error" ? "Falhou" : "Na fila"} ·{" "}
                          {formatDateTime(log.sentAt || log.createdAt)} ·{" "}
                          {log.origin === "manual" ? "envio manual" : `automação${log.dispatcherTitle ? ` "${log.dispatcherTitle}"` : ""}`}
                          {log.contactName ? ` · ${log.contactName}` : ""}
                        </div>
                        {log.errorMessage && <div className="text-red-600">{log.errorMessage}</div>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={sending}>
            Fechar
          </Button>
          <Button className="bg-wa-green hover:bg-wa-green-dark" onClick={handleSend} disabled={sending || loading || !canSend || !template.trim()}>
            {sending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {sending ? "Enviando..." : "Enviar cobrança agora"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CobrancaDialog;
