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
import { Loader2, Plus, Trash2, Eye, Send, Save, ChevronUp, ChevronDown, Building2, Users, ListChecks } from "lucide-react";
import { gestorFinancasApiRequest } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ContratoPreviewDialog } from "./ContratoPreviewDialog";

// Formulário do contrato: dados gerais, contratante (cliente/lead do CRM ou
// manual), contratada (dados da empresa, salvos como padrão), valores e
// prazos, cláusulas editáveis (com modelo de prestação de serviços) e
// signatários (e-mail, WhatsApp, SMS ou link). Salva como rascunho ou já
// envia para assinatura pela API do Autentique.

export type Parte = {
  nome: string;
  documento: string;
  email: string;
  telefone: string;
  endereco: string;
  representante: string;
};

export type Clausula = { titulo: string; texto: string };

export type Signatario = {
  nome: string;
  email: string;
  telefone: string;
  envio: "email" | "whatsapp" | "sms" | "link";
  acao: "SIGN" | "SIGN_AS_A_WITNESS" | "APPROVE";
  papel: string;
  publicId?: string | null;
  link?: string | null;
  viewedAt?: string | null;
  signedAt?: string | null;
  rejectedAt?: string | null;
  rejectReason?: string | null;
  emailStatus?: string | null;
};

export type ContratoRecord = {
  id: number;
  titulo: string;
  tipo?: string | null;
  status: string;
  objeto?: string | null;
  valor: string | number;
  formaPagamento?: string | null;
  vigenciaInicio?: string | null;
  vigenciaFim?: string | null;
  prazoDescricao?: string | null;
  foro?: string | null;
  cidade?: string | null;
  dataDocumento?: string | null;
  observacoes?: string | null;
  mensagemAssinatura?: string | null;
  contratante: Partial<Parte>;
  contratada: Partial<Parte>;
  clausulas: Clausula[];
  signatarios: Signatario[];
  clientId?: number | null;
  leadId?: number | null;
  faturaId?: number | null;
  client?: { id?: number; name?: string; companyName?: string } | null;
  lead?: { id?: number; name?: string } | null;
  autentiqueDocumentId?: string | null;
  autentiqueSandbox?: boolean;
  autentiqueFiles?: { original?: string | null; signed?: string | null; pades?: string | null } | null;
  sentAt?: string | null;
  signedAt?: string | null;
  lastSyncAt?: string | null;
  lastError?: string | null;
  assinaturas?: { total: number; assinadas: number; recusadas: number; visualizadas: number };
  createdAt?: string;
};

interface Props {
  open: boolean;
  onClose: () => void;
  contrato?: ContratoRecord | null;
  integration: { configured: boolean; sandbox: boolean };
  onSaved: (contrato: ContratoRecord, created: boolean) => void;
  onRefresh?: () => void;
}

type ClientOption = { id: number; name?: string; companyName?: string; document?: string; email?: string; phone?: string; address?: string; number?: string; neighborhood?: string; city?: string; state?: string; zipCode?: string };
type LeadOption = { id: number; name?: string; phone?: string; email?: string; document?: string; cnpj?: string; companyName?: string; address?: string };

const emptyParte = (): Parte => ({ nome: "", documento: "", email: "", telefone: "", endereco: "", representante: "" });

const todayIso = () => new Date().toISOString().substring(0, 10);

// Cláusulas-modelo de um contrato de prestação de serviços. Texto genérico,
// pensado para ser ajustado pelo usuário antes do envio.
export const CLAUSULAS_PADRAO: Clausula[] = [
  {
    titulo: "Do objeto",
    texto: "O presente contrato tem por objeto a prestação, pela CONTRATADA à CONTRATANTE, dos serviços descritos no campo \"Objeto\" deste instrumento, nas condições aqui estabelecidas."
  },
  {
    titulo: "Das obrigações da contratada",
    texto: "A CONTRATADA se obriga a executar os serviços com zelo, diligência e boa técnica, observando os prazos acordados, mantendo a CONTRATANTE informada sobre o andamento e guardando sigilo sobre as informações a que tiver acesso."
  },
  {
    titulo: "Das obrigações da contratante",
    texto: "A CONTRATANTE se obriga a fornecer as informações, acessos e materiais necessários à execução dos serviços, a efetuar os pagamentos nas datas e condições previstas e a comunicar por escrito qualquer alteração de escopo."
  },
  {
    titulo: "Do preço e das condições de pagamento",
    texto: "Pelos serviços, a CONTRATANTE pagará à CONTRATADA o valor e a forma de pagamento descritos no resumo comercial deste contrato. O atraso no pagamento sujeitará a CONTRATANTE a multa de 2% (dois por cento) sobre o valor em atraso, acrescida de juros de 1% (um por cento) ao mês, sem prejuízo da suspensão dos serviços até a regularização."
  },
  {
    titulo: "Do prazo e da vigência",
    texto: "Este contrato vigorará pelo prazo indicado no resumo comercial, contado da data de sua assinatura, podendo ser prorrogado por acordo escrito entre as partes."
  },
  {
    titulo: "Da rescisão",
    texto: "Qualquer das partes poderá rescindir este contrato mediante comunicação escrita com antecedência mínima de 30 (trinta) dias. Em caso de rescisão, serão devidos os valores proporcionais aos serviços já prestados até a data do encerramento."
  },
  {
    titulo: "Da confidencialidade",
    texto: "As partes se comprometem a manter sigilo sobre todas as informações comerciais, técnicas e estratégicas trocadas em razão deste contrato, durante sua vigência e por 2 (dois) anos após seu término."
  },
  {
    titulo: "Das disposições gerais",
    texto: "Este contrato não estabelece vínculo empregatício, societário ou de exclusividade entre as partes. As partes reconhecem a validade jurídica da assinatura eletrônica realizada por meio da plataforma Autentique, nos termos da legislação vigente."
  },
  {
    titulo: "Do foro",
    texto: "Fica eleito o foro indicado no resumo comercial deste contrato para dirimir quaisquer dúvidas ou controvérsias dele decorrentes, com renúncia expressa a qualquer outro, por mais privilegiado que seja."
  }
];

const buildAddress = (c: ClientOption) =>
  [c.address, c.number ? `nº ${c.number}` : "", c.neighborhood, c.city && c.state ? `${c.city}/${c.state}` : c.city || c.state || "", c.zipCode ? `CEP ${c.zipCode}` : ""]
    .filter(Boolean)
    .join(", ");

const emptyForm = () => ({
  titulo: "Contrato de Prestação de Serviços",
  tipo: "Prestação de serviços",
  objeto: "",
  valor: "",
  formaPagamento: "",
  vigenciaInicio: todayIso(),
  vigenciaFim: "",
  prazoDescricao: "",
  foro: "",
  cidade: "",
  dataDocumento: todayIso(),
  observacoes: "",
  mensagemAssinatura: "Olá! Segue o contrato para sua assinatura eletrônica. Qualquer dúvida, é só falar com a gente."
});

const selectClass = "w-full h-10 rounded-md border border-input bg-background px-3 text-sm";

export const ContratoFormModal = ({ open, onClose, contrato, integration, onSaved, onRefresh }: Props) => {
  const { toast } = useToast();
  const isEdit = Boolean(contrato?.id);

  const [form, setForm] = useState(emptyForm());
  const [contratante, setContratante] = useState<Parte>(emptyParte());
  const [contratada, setContratada] = useState<Parte>(emptyParte());
  const [clausulas, setClausulas] = useState<Clausula[]>(CLAUSULAS_PADRAO.map(c => ({ ...c })));
  const [signatarios, setSignatarios] = useState<Signatario[]>([]);
  const [origem, setOrigem] = useState<"cliente" | "lead" | "manual">("cliente");
  const [clientId, setClientId] = useState("");
  const [leadId, setLeadId] = useState("");
  const [search, setSearch] = useState("");
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [leads, setLeads] = useState<LeadOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [saveContratada, setSaveContratada] = useState(true);
  const [saving, setSaving] = useState<"draft" | "send" | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [step, setStep] = useState<"dados" | "partes" | "clausulas" | "signatarios">("dados");

  // Carrega o formulário ao abrir (novo ou edição) e os dados padrão da contratada
  useEffect(() => {
    if (!open) return;
    setStep("dados");
    setSearch("");
    setClients([]);
    setLeads([]);
    if (contrato) {
      setForm({
        titulo: contrato.titulo || "",
        tipo: contrato.tipo || "",
        objeto: contrato.objeto || "",
        valor: contrato.valor !== undefined && contrato.valor !== null ? String(Number(contrato.valor).toFixed(2)) : "",
        formaPagamento: contrato.formaPagamento || "",
        vigenciaInicio: contrato.vigenciaInicio ? String(contrato.vigenciaInicio).substring(0, 10) : "",
        vigenciaFim: contrato.vigenciaFim ? String(contrato.vigenciaFim).substring(0, 10) : "",
        prazoDescricao: contrato.prazoDescricao || "",
        foro: contrato.foro || "",
        cidade: contrato.cidade || "",
        dataDocumento: contrato.dataDocumento ? String(contrato.dataDocumento).substring(0, 10) : todayIso(),
        observacoes: contrato.observacoes || "",
        mensagemAssinatura: contrato.mensagemAssinatura || ""
      });
      setContratante({ ...emptyParte(), ...(contrato.contratante || {}) } as Parte);
      setContratada({ ...emptyParte(), ...(contrato.contratada || {}) } as Parte);
      setClausulas((contrato.clausulas || []).map(c => ({ titulo: c.titulo || "", texto: c.texto || "" })));
      setSignatarios((contrato.signatarios || []).map(s => ({ ...s })));
      setOrigem(contrato.clientId ? "cliente" : contrato.leadId ? "lead" : "manual");
      setClientId(contrato.clientId ? String(contrato.clientId) : "");
      setLeadId(contrato.leadId ? String(contrato.leadId) : "");
      if (contrato.client?.id) setClients([{ id: contrato.client.id, name: contrato.client.name, companyName: contrato.client.companyName }]);
      if (contrato.lead?.id) setLeads([{ id: contrato.lead.id, name: contrato.lead.name }]);
      setSaveContratada(false);
    } else {
      setForm(emptyForm());
      setContratante(emptyParte());
      setClausulas(CLAUSULAS_PADRAO.map(c => ({ ...c })));
      setSignatarios([]);
      setOrigem("cliente");
      setClientId("");
      setLeadId("");
      setSaveContratada(true);
      gestorFinancasApiRequest("/financeiro/contratos/contratada-padrao")
        .then((data: any) => {
          if (data && !data.error) setContratada({ ...emptyParte(), ...data });
        })
        .catch(() => undefined);
    }
  }, [open, contrato]);

  // Busca de cliente/lead no CRM (debounce)
  useEffect(() => {
    if (!open || origem === "manual") return;
    const handle = window.setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ searchParam: search, pageNumber: "1" });
        if (origem === "cliente") {
          const data: any = await gestorFinancasApiRequest(`/crm/clients?${params.toString()}`);
          const list = data?.clients || data?.records || (Array.isArray(data) ? data : []);
          setClients(prev => {
            const next: ClientOption[] = Array.isArray(list) ? list : [];
            const selected = prev.find(c => String(c.id) === clientId);
            return selected && !next.some(c => c.id === selected.id) ? [selected, ...next] : next;
          });
        } else {
          const data: any = await gestorFinancasApiRequest(`/crm/leads?${params.toString()}`);
          const list = data?.leads || data?.records || (Array.isArray(data) ? data : []);
          setLeads(prev => {
            const next: LeadOption[] = Array.isArray(list) ? list : [];
            const selected = prev.find(l => String(l.id) === leadId);
            return selected && !next.some(l => l.id === selected.id) ? [selected, ...next] : next;
          });
        }
      } catch {
        // busca silenciosa
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, open, origem]);

  const set = (key: keyof ReturnType<typeof emptyForm>, value: string) => setForm(prev => ({ ...prev, [key]: value }));
  const setParte = (which: "contratante" | "contratada", key: keyof Parte, value: string) => {
    const setter = which === "contratante" ? setContratante : setContratada;
    setter(prev => ({ ...prev, [key]: value }));
  };

  // Preenche a contratante com o cliente/lead escolhido
  const applyClient = (id: string) => {
    setClientId(id);
    const c = clients.find(item => String(item.id) === id);
    if (!c) return;
    setContratante(prev => ({
      ...prev,
      nome: c.companyName || c.name || prev.nome,
      documento: c.document || prev.documento,
      email: c.email || prev.email,
      telefone: c.phone || prev.telefone,
      endereco: buildAddress(c) || prev.endereco,
      representante: c.companyName && c.name && c.companyName !== c.name ? c.name : prev.representante
    }));
    addSignerFromParty(c.companyName && c.name ? c.name : c.name || c.companyName || "", c.email || "", c.phone || "");
  };

  const applyLead = (id: string) => {
    setLeadId(id);
    const l = leads.find(item => String(item.id) === id);
    if (!l) return;
    setContratante(prev => ({
      ...prev,
      nome: l.companyName || l.name || prev.nome,
      documento: l.cnpj || l.document || prev.documento,
      email: l.email || prev.email,
      telefone: l.phone || prev.telefone,
      endereco: l.address || prev.endereco,
      representante: l.companyName && l.name ? l.name : prev.representante
    }));
    addSignerFromParty(l.name || l.companyName || "", l.email || "", l.phone || "");
  };

  const addSignerFromParty = (nome: string, email: string, telefone: string) => {
    if (!nome) return;
    setSignatarios(prev => {
      if (prev.some(s => (email && s.email === email) || (s.nome === nome && s.papel === "Contratante"))) return prev;
      const withoutOldContratante = prev.filter(s => s.papel !== "Contratante");
      return [
        { nome, email, telefone, envio: email ? "email" : telefone ? "whatsapp" : "link", acao: "SIGN", papel: "Contratante" },
        ...withoutOldContratante
      ];
    });
  };

  const addSigner = (preset?: Partial<Signatario>) =>
    setSignatarios(prev => [
      ...prev,
      { nome: "", email: "", telefone: "", envio: "email", acao: "SIGN", papel: "", ...preset }
    ]);

  const updateSigner = (index: number, patch: Partial<Signatario>) =>
    setSignatarios(prev => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  const removeSigner = (index: number) => setSignatarios(prev => prev.filter((_, i) => i !== index));

  const updateClause = (index: number, patch: Partial<Clausula>) =>
    setClausulas(prev => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  const moveClause = (index: number, direction: -1 | 1) =>
    setClausulas(prev => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const payload = useMemo(
    () => ({
      ...form,
      valor: form.valor,
      contratante,
      contratada,
      clausulas,
      signatarios: signatarios.map(s => ({ nome: s.nome, email: s.email, telefone: s.telefone, envio: s.envio, acao: s.acao, papel: s.papel })),
      clientId: origem === "cliente" && clientId ? Number(clientId) : null,
      leadId: origem === "lead" && leadId ? Number(leadId) : null
    }),
    [form, contratante, contratada, clausulas, signatarios, origem, clientId, leadId]
  );

  const validate = (forSending: boolean) => {
    if (!form.titulo.trim()) return "Informe o título do contrato.";
    if (!contratante.nome.trim()) return "Informe o nome da contratante.";
    if (!contratada.nome.trim()) return "Informe o nome da contratada (sua empresa).";
    if (forSending) {
      if (!integration.configured) return "Configure a chave da API do Autentique em Sistema › Configurações › Assinatura eletrônica.";
      if (!signatarios.length) return "Adicione ao menos um signatário.";
      for (const s of signatarios) {
        if (!s.nome.trim()) return "Todo signatário precisa de nome.";
        if (s.envio === "email" && !/^\S+@\S+\.\S+$/.test(s.email.trim())) return `Informe um e-mail válido para ${s.nome}.`;
        if ((s.envio === "whatsapp" || s.envio === "sms") && s.telefone.replace(/\D/g, "").length < 10) return `Informe um telefone com DDD para ${s.nome}.`;
      }
    }
    return null;
  };

  const persistContratada = async () => {
    if (!saveContratada) return;
    await gestorFinancasApiRequest("/financeiro/contratos/contratada-padrao", { method: "PUT", body: JSON.stringify(contratada) }).catch(() => undefined);
  };

  const handleSubmit = async (enviar: boolean) => {
    const error = validate(enviar);
    if (error) {
      toast({ title: error, variant: "destructive" });
      return;
    }
    setSaving(enviar ? "send" : "draft");
    try {
      await persistContratada();
      const response: any = await gestorFinancasApiRequest(isEdit ? `/financeiro/contratos/${contrato!.id}` : "/financeiro/contratos", {
        method: isEdit ? "PUT" : "POST",
        body: JSON.stringify({ ...payload, enviar })
      });
      if (response?.error) throw response.error;
      toast({
        title: enviar ? `Contrato "${response.titulo}" enviado para assinatura` : isEdit ? "Contrato atualizado" : "Rascunho salvo",
        description: enviar && integration.sandbox ? "Modo sandbox: documento de teste, sem consumo de créditos." : undefined
      });
      onSaved(response, !isEdit);
      onClose();
    } catch (err: any) {
      toast({ title: enviar ? "Não foi possível enviar o contrato" : "Não foi possível salvar", description: err?.message || "Tente novamente.", variant: "destructive" });
      // O rascunho pode ter sido criado antes da falha no envio: recarrega a lista
      if (enviar) onRefresh?.();
    } finally {
      setSaving(null);
    }
  };

  const handlePreview = async () => {
    const error = validate(false);
    if (error) {
      toast({ title: error, variant: "destructive" });
      return;
    }
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewHtml(null);
    try {
      const response: any = await gestorFinancasApiRequest("/financeiro/contratos/preview", { method: "POST", body: JSON.stringify(payload) });
      if (response?.error) throw response.error;
      setPreviewHtml(response.html || "");
    } catch (err: any) {
      toast({ title: "Não foi possível gerar a pré-visualização", description: err?.message, variant: "destructive" });
      setPreviewOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const steps: { key: typeof step; label: string; icon: JSX.Element }[] = [
    { key: "dados", label: "Dados do contrato", icon: <Save className="w-4 h-4" /> },
    { key: "partes", label: "Partes", icon: <Building2 className="w-4 h-4" /> },
    { key: "clausulas", label: `Cláusulas (${clausulas.length})`, icon: <ListChecks className="w-4 h-4" /> },
    { key: "signatarios", label: `Signatários (${signatarios.length})`, icon: <Users className="w-4 h-4" /> }
  ];

  const parteFields = (which: "contratante" | "contratada", parte: Parte) => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className="space-y-1 md:col-span-2">
        <Label>Nome / razão social *</Label>
        <Input value={parte.nome} onChange={e => setParte(which, "nome", e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>CPF / CNPJ</Label>
        <Input value={parte.documento} onChange={e => setParte(which, "documento", e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>Representante legal</Label>
        <Input value={parte.representante} onChange={e => setParte(which, "representante", e.target.value)} placeholder="Quem assina pela empresa" />
      </div>
      <div className="space-y-1">
        <Label>E-mail</Label>
        <Input type="email" value={parte.email} onChange={e => setParte(which, "email", e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label>Telefone / WhatsApp</Label>
        <Input value={parte.telefone} onChange={e => setParte(which, "telefone", e.target.value)} placeholder="(DDD) número" />
      </div>
      <div className="space-y-1 md:col-span-2">
        <Label>Endereço completo</Label>
        <Input value={parte.endereco} onChange={e => setParte(which, "endereco", e.target.value)} placeholder="Rua, número, bairro, cidade/UF, CEP" />
      </div>
    </div>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isEdit ? `Editar contrato #${contrato?.id}` : "Novo contrato"}</DialogTitle>
            <DialogDescription>
              Preencha os campos, revise as cláusulas e envie para assinatura eletrônica pelo Autentique.
              {!integration.configured && (
                <span className="block mt-1 text-amber-700">Chave do Autentique não configurada: você pode salvar rascunhos, mas o envio para assinatura fica bloqueado.</span>
              )}
              {integration.configured && integration.sandbox && (
                <span className="block mt-1 text-blue-700">Modo sandbox ligado: os envios criam documentos de teste no Autentique.</span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap gap-2 border-b pb-3">
            {steps.map(item => (
              <button
                key={item.key}
                type="button"
                onClick={() => setStep(item.key)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm border ${step === item.key ? "bg-green-600 text-white border-green-600" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>

          {step === "dados" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="ct-titulo">Título do contrato *</Label>
                <Input id="ct-titulo" value={form.titulo} onChange={e => set("titulo", e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ct-tipo">Tipo</Label>
                <Input id="ct-tipo" value={form.tipo} onChange={e => set("tipo", e.target.value)} placeholder="Prestação de serviços, assessoria, licença..." />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ct-valor">Valor (R$)</Label>
                <Input id="ct-valor" inputMode="decimal" value={form.valor} onChange={e => set("valor", e.target.value)} placeholder="0,00" />
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="ct-objeto">Objeto do contrato</Label>
                <Textarea id="ct-objeto" rows={4} value={form.objeto} onChange={e => set("objeto", e.target.value)} placeholder="Descreva os serviços/produtos contratados, entregas e escopo." />
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="ct-pagamento">Forma de pagamento</Label>
                <Input id="ct-pagamento" value={form.formaPagamento} onChange={e => set("formaPagamento", e.target.value)} placeholder="Ex.: 12 parcelas mensais de R$ 5.500,00 via Pix, todo dia 10" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ct-inicio">Início da vigência</Label>
                <Input id="ct-inicio" type="date" value={form.vigenciaInicio} onChange={e => set("vigenciaInicio", e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ct-fim">Término da vigência</Label>
                <Input id="ct-fim" type="date" value={form.vigenciaFim} onChange={e => set("vigenciaFim", e.target.value)} />
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="ct-prazo">Prazo (descrição)</Label>
                <Input id="ct-prazo" value={form.prazoDescricao} onChange={e => set("prazoDescricao", e.target.value)} placeholder="Ex.: 12 meses, renovável por igual período" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ct-cidade">Cidade de assinatura</Label>
                <Input id="ct-cidade" value={form.cidade} onChange={e => set("cidade", e.target.value)} placeholder="Ex.: São Paulo/SP" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ct-data">Data do documento</Label>
                <Input id="ct-data" type="date" value={form.dataDocumento} onChange={e => set("dataDocumento", e.target.value)} />
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="ct-foro">Foro</Label>
                <Input id="ct-foro" value={form.foro} onChange={e => set("foro", e.target.value)} placeholder="Ex.: Comarca de São Paulo/SP" />
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="ct-obs">Disposições finais / observações</Label>
                <Textarea id="ct-obs" rows={3} value={form.observacoes} onChange={e => set("observacoes", e.target.value)} />
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="ct-msg">Mensagem enviada aos signatários</Label>
                <Textarea id="ct-msg" rows={2} value={form.mensagemAssinatura} onChange={e => set("mensagemAssinatura", e.target.value)} />
              </div>
            </div>
          )}

          {step === "partes" && (
            <div className="space-y-6">
              <section className="rounded-lg border p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <h3 className="font-semibold text-gray-900">Contratante (cliente)</h3>
                  <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden">
                    {(["cliente", "lead", "manual"] as const).map(kind => (
                      <button
                        key={kind}
                        type="button"
                        className={`px-3 py-1.5 text-sm ${origem === kind ? "bg-green-600 text-white" : "bg-white text-gray-700"}`}
                        onClick={() => setOrigem(kind)}
                      >
                        {kind === "cliente" ? "Cliente do CRM" : kind === "lead" ? "Lead do CRM" : "Manual"}
                      </button>
                    ))}
                  </div>
                </div>
                {origem !== "manual" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Buscar {origem}</Label>
                      <Input placeholder="Nome, e-mail, telefone ou documento" value={search} onChange={e => setSearch(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>{origem === "cliente" ? "Cliente" : "Lead"}</Label>
                      <select className={selectClass} value={origem === "cliente" ? clientId : leadId} onChange={e => (origem === "cliente" ? applyClient(e.target.value) : applyLead(e.target.value))}>
                        <option value="">{searching ? "Buscando..." : `Selecione um ${origem}`}</option>
                        {origem === "cliente"
                          ? clients.map(c => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name || c.companyName || `Cliente #${c.id}`}{c.document ? ` · ${c.document}` : ""}
                              </option>
                            ))
                          : leads.map(l => (
                              <option key={l.id} value={String(l.id)}>
                                {l.name || `Lead #${l.id}`}{l.phone ? ` · ${l.phone}` : ""}
                              </option>
                            ))}
                      </select>
                      <p className="text-xs text-gray-500">Ao escolher, os dados abaixo são preenchidos e a pessoa entra como signatária.</p>
                    </div>
                  </div>
                )}
                {parteFields("contratante", contratante)}
              </section>

              <section className="rounded-lg border p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <h3 className="font-semibold text-gray-900">Contratada (sua empresa)</h3>
                  <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                    <Switch checked={saveContratada} onCheckedChange={setSaveContratada} />
                    Salvar como padrão para os próximos contratos
                  </label>
                </div>
                {parteFields("contratada", contratada)}
              </section>
            </div>
          )}

          {step === "clausulas" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-gray-600">Edite, reordene ou remova as cláusulas. O texto-modelo é genérico: ajuste ao seu negócio.</p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setClausulas(CLAUSULAS_PADRAO.map(c => ({ ...c })))}>Restaurar modelo</Button>
                  <Button type="button" size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => setClausulas(prev => [...prev, { titulo: "", texto: "" }])}>
                    <Plus className="w-4 h-4 mr-1" /> Cláusula
                  </Button>
                </div>
              </div>
              {clausulas.map((clause, index) => (
                <div key={index} className="rounded-lg border p-3 space-y-2 bg-white">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-gray-500 w-16 shrink-0">Cláusula {index + 1}ª</span>
                    <Input value={clause.titulo} onChange={e => updateClause(index, { titulo: e.target.value })} placeholder="Título da cláusula" />
                    <button type="button" className="p-1 rounded hover:bg-gray-100" title="Subir" onClick={() => moveClause(index, -1)} disabled={index === 0}><ChevronUp className="w-4 h-4" /></button>
                    <button type="button" className="p-1 rounded hover:bg-gray-100" title="Descer" onClick={() => moveClause(index, 1)} disabled={index === clausulas.length - 1}><ChevronDown className="w-4 h-4" /></button>
                    <button type="button" className="p-1 rounded hover:bg-red-50" title="Remover" onClick={() => setClausulas(prev => prev.filter((_, i) => i !== index))}><Trash2 className="w-4 h-4 text-red-600" /></button>
                  </div>
                  <Textarea rows={3} value={clause.texto} onChange={e => updateClause(index, { texto: e.target.value })} placeholder="Texto da cláusula" />
                </div>
              ))}
              {clausulas.length === 0 && <p className="text-sm text-gray-400 text-center py-6">Nenhuma cláusula. Adicione ou restaure o modelo.</p>}
            </div>
          )}

          {step === "signatarios" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-gray-600">Quem assina o contrato. Cada um recebe o link por e-mail, WhatsApp ou SMS; "link" gera um endereço para você mesmo enviar.</p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => addSigner({ nome: contratada.representante || contratada.nome, email: contratada.email, telefone: contratada.telefone, papel: "Contratada" })} disabled={!contratada.nome}>
                    <Plus className="w-4 h-4 mr-1" /> Contratada
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => addSigner({ nome: contratante.representante || contratante.nome, email: contratante.email, telefone: contratante.telefone, papel: "Contratante" })} disabled={!contratante.nome}>
                    <Plus className="w-4 h-4 mr-1" /> Contratante
                  </Button>
                  <Button type="button" size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => addSigner({ acao: "SIGN_AS_A_WITNESS", papel: "Testemunha" })}>
                    <Plus className="w-4 h-4 mr-1" /> Testemunha
                  </Button>
                </div>
              </div>
              {signatarios.map((s, index) => (
                <div key={index} className="rounded-lg border p-3 grid grid-cols-1 md:grid-cols-6 gap-2 bg-white items-end">
                  <div className="space-y-1 md:col-span-2">
                    <Label>Nome *</Label>
                    <Input value={s.nome} onChange={e => updateSigner(index, { nome: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>Papel</Label>
                    <Input value={s.papel} onChange={e => updateSigner(index, { papel: e.target.value })} placeholder="Contratante, testemunha..." />
                  </div>
                  <div className="space-y-1">
                    <Label>Envio por</Label>
                    <select className={selectClass} value={s.envio} onChange={e => updateSigner(index, { envio: e.target.value as Signatario["envio"] })}>
                      <option value="email">E-mail</option>
                      <option value="whatsapp">WhatsApp</option>
                      <option value="sms">SMS</option>
                      <option value="link">Link (envio manual)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>Ação</Label>
                    <select className={selectClass} value={s.acao} onChange={e => updateSigner(index, { acao: e.target.value as Signatario["acao"] })}>
                      <option value="SIGN">Assinar</option>
                      <option value="SIGN_AS_A_WITNESS">Assinar como testemunha</option>
                      <option value="APPROVE">Aprovar</option>
                    </select>
                  </div>
                  <div className="flex justify-end">
                    <button type="button" className="p-2 rounded hover:bg-red-50" title="Remover" onClick={() => removeSigner(index)}><Trash2 className="w-4 h-4 text-red-600" /></button>
                  </div>
                  {s.envio === "email" && (
                    <div className="space-y-1 md:col-span-3">
                      <Label>E-mail *</Label>
                      <Input type="email" value={s.email} onChange={e => updateSigner(index, { email: e.target.value })} />
                    </div>
                  )}
                  {(s.envio === "whatsapp" || s.envio === "sms") && (
                    <div className="space-y-1 md:col-span-3">
                      <Label>Telefone com DDD *</Label>
                      <Input value={s.telefone} onChange={e => updateSigner(index, { telefone: e.target.value })} placeholder="(11) 99999-9999" />
                    </div>
                  )}
                  {s.envio === "link" && <p className="md:col-span-3 text-xs text-gray-500 self-center">O link de assinatura aparece na lista depois do envio, para você mandar por onde preferir.</p>}
                </div>
              ))}
              {signatarios.length === 0 && <p className="text-sm text-gray-400 text-center py-6">Nenhum signatário ainda. Adicione a contratante, a contratada e, se quiser, testemunhas.</p>}
            </div>
          )}

          <DialogFooter className="gap-2 flex-wrap">
            <Button variant="outline" onClick={onClose} disabled={Boolean(saving)}>Cancelar</Button>
            <Button variant="outline" onClick={handlePreview} disabled={Boolean(saving)}>
              <Eye className="w-4 h-4 mr-2" /> Pré-visualizar
            </Button>
            <Button variant="outline" onClick={() => handleSubmit(false)} disabled={Boolean(saving)}>
              {saving === "draft" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Salvar rascunho
            </Button>
            <Button className="bg-green-600 hover:bg-green-700" onClick={() => handleSubmit(true)} disabled={Boolean(saving) || !integration.configured}>
              {saving === "send" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
              Enviar para assinatura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ContratoPreviewDialog open={previewOpen} html={previewHtml} loading={previewLoading} title={form.titulo} onClose={() => setPreviewOpen(false)} />
    </>
  );
};

export default ContratoFormModal;
