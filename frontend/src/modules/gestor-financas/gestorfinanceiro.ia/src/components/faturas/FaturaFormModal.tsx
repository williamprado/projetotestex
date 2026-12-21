import { useEffect, useMemo, useState } from "react";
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
import { Loader2 } from "lucide-react";
import { gestorFinancasApiRequest } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

// Modal de fatura do Gestor Financeiro IA: mesmos campos, regras e
// endpoints do modal universal do CRM (FaturaModal), para a fatura gerada
// aqui aparecer igual na página Faturas do sistema. Cliente ou lead do CRM,
// referência a produto/serviço, gateway (gera link), forma de pagamento,
// vencimento, recorrência com ciclos e geração automática.

export type FaturaRecord = {
  id: number;
  descricao: string;
  valor: string | number;
  valorPago?: string | number;
  status: string;
  dataVencimento?: string;
  dataPagamento?: string | null;
  tipoRecorrencia?: string;
  quantidadeCiclos?: number | null;
  autoGerar?: boolean;
  ativa?: boolean;
  observacoes?: string | null;
  tipoReferencia?: string | null;
  referenciaId?: number | null;
  paymentProvider?: string | null;
  paymentLink?: string | null;
  checkoutToken?: string | null;
  formaPagamento?: string | null;
  clientId?: number | null;
  leadId?: number | null;
  client?: { id?: number; name?: string; companyName?: string; phone?: string } | null;
  lead?: { id?: number; name?: string; phone?: string } | null;
};

interface Props {
  open: boolean;
  onClose: () => void;
  fatura?: FaturaRecord | null;
  onSaved: (fatura: FaturaRecord, created: boolean) => void;
}

type ClientOption = { id: number; name?: string; companyName?: string; document?: string; email?: string; phone?: string };
type LeadOption = { id: number; name?: string; phone?: string; email?: string };
type ReferenceOption = { id: number; nome?: string; name?: string; descricao?: string; valor?: number | string | null };

const STATUS_OPTIONS = [
  { value: "aberta", label: "Aberta" },
  { value: "paga", label: "Paga" },
  { value: "vencida", label: "Vencida" },
  { value: "cancelada", label: "Cancelada" }
];
const RECURRENCE_OPTIONS = [
  { value: "unica", label: "Única" },
  { value: "semanal", label: "Semanal" },
  { value: "mensal", label: "Mensal" },
  { value: "trimestral", label: "Trimestral" },
  { value: "anual", label: "Anual" },
  { value: "ilimitado", label: "Ilimitado" }
];
const FORMA_OPTIONS = [
  { value: "", label: "Não informar" },
  { value: "pix", label: "Pix" },
  { value: "cartao", label: "Cartão" },
  { value: "boleto", label: "Boleto" }
];
const REFERENCIA_OPTIONS = [
  { value: "", label: "Sem referência" },
  { value: "servico", label: "Serviço" },
  { value: "produto", label: "Produto" }
];
const GATEWAY_OPTIONS = [
  { value: "", label: "Não gerar link" },
  { value: "asaas", label: "Asaas" },
  { value: "mercadopago", label: "Mercado Pago" },
  { value: "infinitepay", label: "InfinitePay" }
];

const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

const DEFAULT_FORM = {
  destinatario: "cliente" as "cliente" | "lead",
  clientId: "",
  leadId: "",
  descricao: "",
  valor: "",
  status: "aberta",
  dataVencimento: "",
  dataPagamento: "",
  tipoRecorrencia: "unica",
  quantidadeCiclos: "",
  observacoes: "",
  ativa: true,
  tipoReferencia: "",
  referenciaId: "",
  paymentProvider: "",
  formaPagamento: "",
  autoGerar: false
};

const formatBRL = (value: number | string | null | undefined) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const FaturaFormModal = ({ open, onClose, fatura, onSaved }: Props) => {
  const { toast } = useToast();
  const [form, setForm] = useState({ ...DEFAULT_FORM });
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [leads, setLeads] = useState<LeadOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [references, setReferences] = useState<ReferenceOption[]>([]);
  const [referencesLoading, setReferencesLoading] = useState(false);

  const isEdit = Boolean(fatura?.id);

  // Preenche o formulário ao abrir (edição ou novo)
  useEffect(() => {
    if (!open) return;
    setSearch("");
    if (fatura?.id) {
      setForm({
        destinatario: fatura.leadId && !fatura.clientId ? "lead" : "cliente",
        clientId: fatura.clientId ? String(fatura.clientId) : "",
        leadId: fatura.leadId ? String(fatura.leadId) : "",
        descricao: fatura.descricao || "",
        valor: fatura.valor != null ? Number(fatura.valor).toFixed(2) : "",
        status: fatura.status || "aberta",
        dataVencimento: fatura.dataVencimento ? String(fatura.dataVencimento).substring(0, 10) : "",
        dataPagamento: fatura.dataPagamento ? String(fatura.dataPagamento).substring(0, 10) : "",
        tipoRecorrencia: fatura.tipoRecorrencia || "unica",
        quantidadeCiclos: fatura.quantidadeCiclos != null ? String(fatura.quantidadeCiclos) : "",
        observacoes: fatura.observacoes || "",
        ativa: typeof fatura.ativa === "boolean" ? fatura.ativa : true,
        tipoReferencia: fatura.tipoReferencia || "",
        referenciaId: fatura.referenciaId ? String(fatura.referenciaId) : "",
        paymentProvider: fatura.paymentProvider || "",
        formaPagamento: fatura.formaPagamento || "",
        autoGerar: Boolean(fatura.autoGerar)
      });
      if (fatura.client?.id) setClients([{ id: fatura.client.id, name: fatura.client.name, companyName: fatura.client.companyName }]);
      if (fatura.lead?.id) setLeads([{ id: fatura.lead.id, name: fatura.lead.name }]);
    } else {
      setForm({ ...DEFAULT_FORM });
      setClients([]);
      setLeads([]);
    }
  }, [open, fatura]);

  // Busca de cliente/lead no CRM (debounce)
  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ searchParam: search, pageNumber: "1" });
        if (form.destinatario === "cliente") {
          const data: any = await gestorFinancasApiRequest(`/crm/clients?${params.toString()}`);
          const list = data?.clients || data?.records || (Array.isArray(data) ? data : []);
          setClients(prev => {
            const next: ClientOption[] = Array.isArray(list) ? list : [];
            const selected = prev.find(c => String(c.id) === form.clientId);
            return selected && !next.some(c => c.id === selected.id) ? [selected, ...next] : next;
          });
        } else {
          const data: any = await gestorFinancasApiRequest(`/crm/leads?${params.toString()}`);
          const list = data?.leads || data?.records || (Array.isArray(data) ? data : []);
          setLeads(prev => {
            const next: LeadOption[] = Array.isArray(list) ? list : [];
            const selected = prev.find(l => String(l.id) === form.leadId);
            return selected && !next.some(l => l.id === selected.id) ? [selected, ...next] : next;
          });
        }
      } catch {
        // busca silenciosa: o usuário ainda pode digitar de novo
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, open, form.destinatario]);

  // Produtos/serviços para a referência
  useEffect(() => {
    if (!open) return;
    if (!form.tipoReferencia) {
      setReferences([]);
      return;
    }
    let cancelled = false;
    setReferencesLoading(true);
    gestorFinancasApiRequest(form.tipoReferencia === "produto" ? "/produtos" : "/servicos")
      .then((data: any) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : data?.records || data?.produtos || data?.servicos || [];
        setReferences(Array.isArray(list) ? list : []);
      })
      .catch(() => !cancelled && setReferences([]))
      .finally(() => !cancelled && setReferencesLoading(false));
    return () => {
      cancelled = true;
    };
  }, [form.tipoReferencia, open]);

  const set = (field: keyof typeof DEFAULT_FORM, value: any) =>
    setForm(prev => {
      const next: any = { ...prev, [field]: value };
      if (field === "tipoReferencia") next.referenciaId = "";
      if (field === "referenciaId") {
        const selected = references.find(item => String(item.id) === String(value));
        if (selected && selected.valor != null) next.valor = Number(selected.valor).toFixed(2);
      }
      if (field === "destinatario") {
        next.clientId = "";
        next.leadId = "";
      }
      return next;
    });

  const recipientLabel = useMemo(() => {
    if (form.destinatario === "cliente") {
      const c = clients.find(item => String(item.id) === form.clientId);
      return c ? c.name || c.companyName || `Cliente #${c.id}` : "";
    }
    const l = leads.find(item => String(item.id) === form.leadId);
    return l ? l.name || `Lead #${l.id}` : "";
  }, [form.destinatario, form.clientId, form.leadId, clients, leads]);

  const handleSubmit = async () => {
    if (form.destinatario === "cliente" && !form.clientId) {
      toast({ title: "Selecione um cliente", variant: "destructive" });
      return;
    }
    if (form.destinatario === "lead" && !form.leadId) {
      toast({ title: "Selecione um lead", variant: "destructive" });
      return;
    }
    if (!form.descricao.trim()) {
      toast({ title: "Informe a descrição da fatura", variant: "destructive" });
      return;
    }
    const valor = Number(String(form.valor).replace(",", "."));
    if (!(valor > 0)) {
      toast({ title: "Informe um valor maior que zero", variant: "destructive" });
      return;
    }
    if (!form.dataVencimento) {
      toast({ title: "Informe a data de vencimento", variant: "destructive" });
      return;
    }
    if ((form.tipoReferencia && !form.referenciaId) || (!form.tipoReferencia && form.referenciaId)) {
      toast({ title: "Selecione o item referente ou limpe o tipo de referência", variant: "destructive" });
      return;
    }

    const payload: Record<string, any> = {
      clientId: form.destinatario === "cliente" && form.clientId ? Number(form.clientId) : undefined,
      leadId: form.destinatario === "lead" && form.leadId ? Number(form.leadId) : undefined,
      formaPagamento: form.formaPagamento || undefined,
      autoGerar: Boolean(form.autoGerar),
      descricao: form.descricao.trim(),
      valor,
      status: form.status,
      dataVencimento: form.dataVencimento,
      dataPagamento: form.dataPagamento || undefined,
      tipoRecorrencia: form.tipoRecorrencia,
      quantidadeCiclos: form.quantidadeCiclos ? Number(form.quantidadeCiclos) : undefined,
      observacoes: form.observacoes.trim() || undefined,
      ativa: form.ativa,
      tipoReferencia: form.tipoReferencia || undefined,
      referenciaId: form.referenciaId ? Number(form.referenciaId) : undefined,
      paymentProvider: form.paymentProvider || undefined
    };

    setSaving(true);
    try {
      const response: any = await gestorFinancasApiRequest(
        isEdit ? `/financeiro/faturas/${fatura!.id}` : "/financeiro/faturas",
        { method: isEdit ? "PUT" : "POST", body: JSON.stringify(payload) }
      );
      if (response?.error) throw response.error;
      toast({
        title: isEdit ? "Fatura atualizada" : "Fatura gerada",
        description: `${payload.descricao} · ${formatBRL(valor)}${recipientLabel ? ` · ${recipientLabel}` : ""}`
      });
      if (!isEdit && response?.paymentLink) {
        window.open(response.paymentLink, "_blank", "noopener");
      }
      onSaved(response, !isEdit);
      onClose();
    } catch (err: any) {
      toast({
        title: isEdit ? "Erro ao atualizar a fatura" : "Erro ao gerar a fatura",
        description: err?.message || "Tente novamente.",
        variant: "destructive"
      });
    } finally {
      setSaving(false);
    }
  };

  const showCycles = form.tipoRecorrencia !== "unica";
  const showAutoGerar = !["unica", "ilimitado"].includes(form.tipoRecorrencia);

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Editar fatura #${fatura?.id}` : "Nova fatura"}</DialogTitle>
          <DialogDescription>
            A fatura é da empresa e aparece também na página Faturas do sistema. Escolha um cliente ou lead do CRM.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 flex flex-col sm:flex-row gap-3">
            <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden shrink-0 self-start">
              {(["cliente", "lead"] as const).map(kind => (
                <button
                  key={kind}
                  type="button"
                  disabled={isEdit}
                  className={`px-4 py-2 text-sm ${form.destinatario === kind ? "bg-wa-green text-white" : "bg-white text-gray-700"} disabled:opacity-60`}
                  onClick={() => set("destinatario", kind)}
                >
                  {kind === "cliente" ? "Cliente" : "Lead"}
                </button>
              ))}
            </div>
            <div className="flex-1 space-y-1">
              <Label htmlFor="fatura-busca">Buscar {form.destinatario}</Label>
              <Input
                id="fatura-busca"
                placeholder="Nome, e-mail, telefone ou documento"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="fatura-destinatario">{form.destinatario === "cliente" ? "Cliente" : "Lead"} *</Label>
            <select
              id="fatura-destinatario"
              className={selectClass}
              value={form.destinatario === "cliente" ? form.clientId : form.leadId}
              onChange={e => set(form.destinatario === "cliente" ? "clientId" : "leadId", e.target.value)}
            >
              <option value="">{searching ? "Buscando..." : `Selecione um ${form.destinatario}`}</option>
              {form.destinatario === "cliente"
                ? clients.map(c => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name || c.companyName || `Cliente #${c.id}`}
                      {c.document ? ` · ${c.document}` : ""}
                      {c.phone ? ` · ${c.phone}` : ""}
                    </option>
                  ))
                : leads.map(l => (
                    <option key={l.id} value={String(l.id)}>
                      {l.name || `Lead #${l.id}`}
                      {l.phone ? ` · ${l.phone}` : ""}
                    </option>
                  ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="fatura-valor">Valor (R$) *</Label>
            <Input
              id="fatura-valor"
              type="number"
              min="0"
              step="0.01"
              value={form.valor}
              onChange={e => set("valor", e.target.value)}
            />
          </div>

          <div className="md:col-span-2 space-y-1">
            <Label htmlFor="fatura-descricao">Descrição *</Label>
            <Textarea
              id="fatura-descricao"
              rows={2}
              maxLength={255}
              value={form.descricao}
              onChange={e => set("descricao", e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label>Tipo de referência</Label>
            <select className={selectClass} value={form.tipoReferencia} onChange={e => set("tipoReferencia", e.target.value)}>
              {REFERENCIA_OPTIONS.map(o => (
                <option key={o.value || "none"} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label>Serviço ou produto</Label>
            <select
              className={selectClass}
              value={form.referenciaId}
              disabled={!form.tipoReferencia || referencesLoading}
              onChange={e => set("referenciaId", e.target.value)}
            >
              <option value="">
                {form.tipoReferencia ? (referencesLoading ? "Carregando..." : "Selecione uma opção") : "Selecione o tipo de referência"}
              </option>
              {references.map(item => (
                <option key={item.id} value={String(item.id)}>
                  {item.nome || item.name || item.descricao || `#${item.id}`}
                  {item.valor != null ? ` - ${formatBRL(item.valor)}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label>Status</Label>
            <select className={selectClass} value={form.status} onChange={e => set("status", e.target.value)}>
              {STATUS_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label>Gateway de pagamento</Label>
            <select className={selectClass} value={form.paymentProvider} onChange={e => set("paymentProvider", e.target.value)}>
              {GATEWAY_OPTIONS.map(o => (
                <option key={o.value || "none"} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label>Forma de pagamento</Label>
            <select className={selectClass} value={form.formaPagamento} onChange={e => set("formaPagamento", e.target.value)}>
              {FORMA_OPTIONS.map(o => (
                <option key={o.value || "none"} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="fatura-vencimento">Data de vencimento *</Label>
            <Input id="fatura-vencimento" type="date" value={form.dataVencimento} onChange={e => set("dataVencimento", e.target.value)} />
          </div>

          <div className="space-y-1">
            <Label htmlFor="fatura-pagamento">Data de pagamento</Label>
            <Input id="fatura-pagamento" type="date" value={form.dataPagamento} onChange={e => set("dataPagamento", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Recorrência</Label>
            <select className={selectClass} value={form.tipoRecorrencia} onChange={e => set("tipoRecorrencia", e.target.value)}>
              {RECURRENCE_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {showCycles && (
            <div className="space-y-1">
              <Label htmlFor="fatura-ciclos">Quantidade de ciclos</Label>
              <Input
                id="fatura-ciclos"
                type="number"
                min="1"
                value={form.quantidadeCiclos}
                onChange={e => set("quantidadeCiclos", e.target.value)}
              />
            </div>
          )}
          {showAutoGerar && (
            <div className="flex items-center gap-3 md:col-span-2">
              <Switch id="fatura-autogerar" checked={form.autoGerar} onCheckedChange={v => set("autoGerar", v)} />
              <Label htmlFor="fatura-autogerar">Gerar automaticamente a cada ciclo (3 dias antes do vencimento)</Label>
            </div>
          )}

          <div className="md:col-span-2 space-y-1">
            <Label htmlFor="fatura-obs">Observações</Label>
            <Textarea id="fatura-obs" rows={3} value={form.observacoes} onChange={e => set("observacoes", e.target.value)} />
          </div>

          <div className="flex items-center gap-3 md:col-span-2">
            <Switch id="fatura-ativa" checked={form.ativa} onCheckedChange={v => set("ativa", v)} />
            <Label htmlFor="fatura-ativa">Fatura ativa</Label>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button className="bg-wa-green hover:bg-wa-green-dark" onClick={handleSubmit} disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {saving ? (form.paymentProvider ? "Gerando link de pagamento..." : "Salvando...") : isEdit ? "Salvar alterações" : "Gerar fatura"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default FaturaFormModal;
