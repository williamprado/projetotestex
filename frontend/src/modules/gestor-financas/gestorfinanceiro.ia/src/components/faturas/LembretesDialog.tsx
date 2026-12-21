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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { BellRing, Loader2, Pencil, Plus, Trash2, ArrowLeft } from "lucide-react";
import { gestorFinancasApiRequest } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

// Automações de cobrança de fatura pelo WhatsApp. Usa o mesmo motor do menu
// Automações do sistema (ScheduledDispatcher): "Lembrete de Fatura" (X dias
// antes do vencimento) e "Cobrança em Atraso" (X dias depois). Aqui o gestor
// cria, edita, liga/desliga e exclui sem sair do módulo.

type Dispatcher = {
  id: number;
  title: string;
  eventType: "invoice_reminder" | "invoice_overdue" | string;
  whatsappId: number | null;
  startTime: string;
  sendIntervalSeconds: number;
  daysBeforeDue: number | null;
  daysAfterDue: number | null;
  active: boolean;
  messageTemplate: string;
};

type WhatsappOption = { id: number; name: string; status?: string; isDefault?: boolean };

interface Props {
  open: boolean;
  onClose: () => void;
}

const INVOICE_EVENTS = ["invoice_reminder", "invoice_overdue"];

const DEFAULT_TEMPLATE_REMINDER = `Olá {{firstName}}! 👋

Lembrete: a fatura *{{invoiceDescription}}* de *{{invoiceValue}}* vence em *{{invoiceDueDate}}* (daqui a {{daysUntilDue}} dia(s)).

{{#paymentLink}}Pague pelo link: {{paymentLink}}

{{/paymentLink}}Qualquer dúvida, é só responder por aqui.`;

const DEFAULT_TEMPLATE_OVERDUE = `Olá {{firstName}}, tudo bem?

A fatura *{{invoiceDescription}}* de *{{invoiceValue}}* venceu em *{{invoiceDueDate}}* ({{daysLate}} dia(s) de atraso).

{{#paymentLink}}Regularize pelo link: {{paymentLink}}

{{/paymentLink}}Se já pagou, desconsidere esta mensagem. Obrigado!`;

const TEMPLATE_VARIABLES = [
  "firstName",
  "contactName",
  "clientName",
  "invoiceDescription",
  "invoiceValue",
  "invoiceDueDate",
  "daysUntilDue",
  "daysLate",
  "paymentLink"
];

const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const emptyForm = (eventType: "invoice_reminder" | "invoice_overdue") => ({
  title: eventType === "invoice_reminder" ? "Lembrete de fatura" : "Cobrança de fatura em atraso",
  eventType,
  whatsappId: "",
  days: eventType === "invoice_reminder" ? "2" : "1",
  startTime: "09:00",
  sendIntervalSeconds: "30",
  messageTemplate: eventType === "invoice_reminder" ? DEFAULT_TEMPLATE_REMINDER : DEFAULT_TEMPLATE_OVERDUE,
  active: true
});

export const LembretesDialog = ({ open, onClose }: Props) => {
  const { toast } = useToast();
  const [dispatchers, setDispatchers] = useState<Dispatcher[]>([]);
  const [connections, setConnections] = useState<WhatsappOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<"list" | "form">("list");
  const [editing, setEditing] = useState<Dispatcher | null>(null);
  const [form, setForm] = useState(emptyForm("invoice_reminder"));

  const load = async () => {
    setLoading(true);
    try {
      const [list, wa]: any[] = await Promise.all([
        gestorFinancasApiRequest("/scheduled-dispatchers").catch(() => []),
        gestorFinancasApiRequest("/whatsapp").catch(() => [])
      ]);
      const rows: Dispatcher[] = Array.isArray(list) ? list : Array.isArray(list?.records) ? list.records : [];
      setDispatchers(rows.filter(d => INVOICE_EVENTS.includes(d.eventType)));
      const wlist: WhatsappOption[] = Array.isArray(wa) ? wa : Array.isArray(wa?.whatsapps) ? wa.whatsapps : [];
      setConnections(wlist);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setMode("list");
    setEditing(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const startNew = (eventType: "invoice_reminder" | "invoice_overdue") => {
    const base = emptyForm(eventType);
    const preferred = connections.find(w => w.status === "CONNECTED" && w.isDefault) || connections.find(w => w.status === "CONNECTED");
    setForm({ ...base, whatsappId: preferred ? String(preferred.id) : "" });
    setEditing(null);
    setMode("form");
  };

  const startEdit = (d: Dispatcher) => {
    setForm({
      title: d.title,
      eventType: d.eventType as any,
      whatsappId: d.whatsappId ? String(d.whatsappId) : "",
      days: String((d.eventType === "invoice_reminder" ? d.daysBeforeDue : d.daysAfterDue) ?? 0),
      startTime: d.startTime || "09:00",
      sendIntervalSeconds: String(d.sendIntervalSeconds || 30),
      messageTemplate: d.messageTemplate || "",
      active: Boolean(d.active)
    });
    setEditing(d);
    setMode("form");
  };

  const handleSave = async () => {
    if (!form.title.trim()) {
      toast({ title: "Informe o título da automação", variant: "destructive" });
      return;
    }
    if (!form.whatsappId) {
      toast({ title: "Escolha a conexão de WhatsApp que vai enviar", variant: "destructive" });
      return;
    }
    if (!form.messageTemplate.trim()) {
      toast({ title: "Escreva a mensagem", variant: "destructive" });
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(form.startTime)) {
      toast({ title: "Horário inválido (use HH:mm)", variant: "destructive" });
      return;
    }
    const days = Math.max(0, parseInt(form.days, 10) || 0);
    const interval = Math.min(3600, Math.max(10, parseInt(form.sendIntervalSeconds, 10) || 30));
    const payload: Record<string, any> = {
      title: form.title.trim(),
      eventType: form.eventType,
      whatsappId: Number(form.whatsappId),
      dispatchMode: "fixed",
      startTime: form.startTime,
      sendIntervalSeconds: interval,
      daysBeforeDue: form.eventType === "invoice_reminder" ? days : null,
      daysAfterDue: form.eventType === "invoice_overdue" ? days : null,
      messageTemplate: form.messageTemplate,
      active: form.active
    };
    setSaving(true);
    try {
      const response: any = await gestorFinancasApiRequest(
        editing ? `/scheduled-dispatchers/${editing.id}` : "/scheduled-dispatchers",
        { method: editing ? "PUT" : "POST", body: JSON.stringify(payload) }
      );
      if (response?.error) throw response.error;
      toast({ title: editing ? "Automação atualizada" : "Automação criada", description: payload.title });
      await load();
      setMode("list");
      setEditing(null);
    } catch (err: any) {
      toast({ title: "Erro ao salvar a automação", description: err?.message || "Tente novamente.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (d: Dispatcher) => {
    const response: any = await gestorFinancasApiRequest(`/scheduled-dispatchers/${d.id}/toggle`, {
      method: "PATCH",
      body: JSON.stringify({ active: !d.active })
    });
    if (response?.error) {
      toast({ title: "Erro ao alterar a automação", description: response.error.message, variant: "destructive" });
      return;
    }
    setDispatchers(prev => prev.map(item => (item.id === d.id ? { ...item, active: !d.active } : item)));
  };

  const handleDelete = async (d: Dispatcher) => {
    if (!window.confirm(`Excluir a automação "${d.title}"?`)) return;
    const response: any = await gestorFinancasApiRequest(`/scheduled-dispatchers/${d.id}`, { method: "DELETE" });
    if (response?.error) {
      toast({ title: "Erro ao excluir", description: response.error.message, variant: "destructive" });
      return;
    }
    setDispatchers(prev => prev.filter(item => item.id !== d.id));
    toast({ title: "Automação excluída" });
  };

  const connectionName = (id: number | null) => connections.find(w => w.id === id)?.name || "Conexão padrão";

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BellRing className="w-5 h-5 text-wa-green" />
            Lembretes automáticos de cobrança
          </DialogTitle>
          <DialogDescription>
            Mensagens pelo WhatsApp antes do vencimento e em atraso. As mesmas automações aparecem no menu Automações do sistema.
          </DialogDescription>
        </DialogHeader>

        {mode === "list" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => startNew("invoice_reminder")}>
                <Plus className="w-4 h-4 mr-2" />
                Lembrete antes do vencimento
              </Button>
              <Button variant="outline" onClick={() => startNew("invoice_overdue")}>
                <Plus className="w-4 h-4 mr-2" />
                Cobrança em atraso
              </Button>
            </div>
            {loading ? (
              <div className="py-8 text-center text-sm text-gray-500">Carregando...</div>
            ) : dispatchers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">
                Nenhuma automação de fatura ainda. Crie um lembrete de 2 dias antes do vencimento para começar.
              </div>
            ) : (
              <ul className="space-y-2">
                {dispatchers.map(d => (
                  <li key={d.id} className="flex items-center gap-3 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
                    <Switch checked={d.active} onCheckedChange={() => handleToggle(d)} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-gray-900 truncate">{d.title}</div>
                      <div className="text-xs text-gray-600">
                        {d.eventType === "invoice_reminder"
                          ? `${d.daysBeforeDue ?? 0} dia(s) antes do vencimento`
                          : `${d.daysAfterDue ?? 0} dia(s) após o vencimento`}
                        {" · "}
                        às {d.startTime} · {connectionName(d.whatsappId)}
                      </div>
                    </div>
                    <button type="button" className="text-gray-500 hover:text-gray-900" title="Editar" onClick={() => startEdit(d)}>
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" className="text-gray-400 hover:text-red-600" title="Excluir" onClick={() => handleDelete(d)}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <button type="button" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900" onClick={() => setMode("list")}>
              <ArrowLeft className="w-4 h-4" /> Voltar para a lista
            </button>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 space-y-1">
                <Label htmlFor="lembrete-titulo">Título</Label>
                <Input id="lembrete-titulo" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label>Quando</Label>
                <select
                  className={selectClass}
                  value={form.eventType}
                  onChange={e => {
                    const eventType = e.target.value as "invoice_reminder" | "invoice_overdue";
                    setForm(p => ({
                      ...p,
                      eventType,
                      messageTemplate:
                        p.messageTemplate === DEFAULT_TEMPLATE_REMINDER || p.messageTemplate === DEFAULT_TEMPLATE_OVERDUE
                          ? eventType === "invoice_reminder"
                            ? DEFAULT_TEMPLATE_REMINDER
                            : DEFAULT_TEMPLATE_OVERDUE
                          : p.messageTemplate
                    }));
                  }}
                >
                  <option value="invoice_reminder">Antes do vencimento (lembrete)</option>
                  <option value="invoice_overdue">Depois do vencimento (cobrança em atraso)</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="lembrete-dias">{form.eventType === "invoice_reminder" ? "Dias antes do vencimento" : "Dias após o vencimento"}</Label>
                <Input id="lembrete-dias" type="number" min="0" value={form.days} onChange={e => setForm(p => ({ ...p, days: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label>Conexão de WhatsApp</Label>
                <select className={selectClass} value={form.whatsappId} onChange={e => setForm(p => ({ ...p, whatsappId: e.target.value }))}>
                  <option value="">Selecione</option>
                  {connections.map(w => (
                    <option key={w.id} value={String(w.id)}>
                      {w.name}
                      {w.status === "CONNECTED" ? "" : ` (${w.status || "desconectada"})`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="lembrete-hora">Horário de envio</Label>
                  <Input id="lembrete-hora" type="time" value={form.startTime} onChange={e => setForm(p => ({ ...p, startTime: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="lembrete-intervalo">Intervalo (s)</Label>
                  <Input
                    id="lembrete-intervalo"
                    type="number"
                    min="10"
                    max="3600"
                    value={form.sendIntervalSeconds}
                    onChange={e => setForm(p => ({ ...p, sendIntervalSeconds: e.target.value }))}
                  />
                </div>
              </div>
              <div className="md:col-span-2 space-y-1">
                <Label htmlFor="lembrete-mensagem">Mensagem</Label>
                <Textarea id="lembrete-mensagem" rows={7} value={form.messageTemplate} onChange={e => setForm(p => ({ ...p, messageTemplate: e.target.value }))} />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {TEMPLATE_VARIABLES.map(name => (
                    <button
                      key={name}
                      type="button"
                      className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200"
                      onClick={() => setForm(p => ({ ...p, messageTemplate: `${p.messageTemplate}${p.messageTemplate.endsWith(" ") || !p.messageTemplate ? "" : " "}{{${name}}}` }))}
                    >
                      {`{{${name}}}`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-3 md:col-span-2">
                <Switch id="lembrete-ativo" checked={form.active} onCheckedChange={v => setForm(p => ({ ...p, active: v }))} />
                <Label htmlFor="lembrete-ativo">Automação ativa</Label>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Fechar
          </Button>
          {mode === "form" && (
            <Button className="bg-wa-green hover:bg-wa-green-dark" onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {saving ? "Salvando..." : editing ? "Salvar alterações" : "Criar automação"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default LembretesDialog;
