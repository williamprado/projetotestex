import { Fragment, useCallback, useEffect, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  RefreshCw,
  MoreHorizontal,
  Pencil,
  Eye,
  Send,
  RotateCw,
  Copy,
  Download,
  Trash2,
  Search,
  ScrollText,
  CheckCircle2,
  Clock,
  AlertCircle,
  Link2,
  Settings2
} from "lucide-react";
import { gestorFinancasApiRequest } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ContratoFormModal, type ContratoRecord, type Signatario } from "@/components/contratos/ContratoFormModal";
import { ContratoPreviewDialog } from "@/components/contratos/ContratoPreviewDialog";

// Módulo CONTRATOS do Gestor Financeiro IA: contratos gerados a partir de
// campos e enviados para assinatura eletrônica pela API do Autentique
// (chave em Sistema > Configurações > Assinatura eletrônica). Aqui o gestor
// cria, edita rascunhos, envia, acompanha as assinaturas (sincroniza com o
// Autentique), reenvia, copia links e baixa o documento assinado.

type Metrics = {
  total: number;
  rascunhos: { count: number; valor: number };
  aguardando: { count: number; valor: number };
  assinados: { count: number; valor: number };
  recusados: { count: number; valor: number };
};

const formatBRL = (value: number | string | null | undefined) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "-";

const STATUS_LABEL: Record<string, string> = {
  rascunho: "Rascunho",
  enviado: "Aguardando assinatura",
  parcialmente_assinado: "Parcialmente assinado",
  assinado: "Assinado",
  recusado: "Recusado",
  cancelado: "Cancelado",
  erro: "Erro no envio"
};

const STATUS_BADGE: Record<string, string> = {
  rascunho: "bg-gray-100 text-gray-700",
  enviado: "bg-amber-100 text-amber-800",
  parcialmente_assinado: "bg-blue-100 text-blue-800",
  assinado: "bg-green-100 text-green-800",
  recusado: "bg-red-100 text-red-800",
  cancelado: "bg-gray-100 text-gray-500",
  erro: "bg-red-100 text-red-800"
};

const PENDING = ["enviado", "parcialmente_assinado"];

const Contratos = () => {
  const { toast } = useToast();
  const [integration, setIntegration] = useState({ configured: false, sandbox: false });
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [contratos, setContratos] = useState<ContratoRecord[]>([]);
  const [filter, setFilter] = useState("todos");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ContratoRecord | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  const loadIntegration = useCallback(async () => {
    const response: any = await gestorFinancasApiRequest("/financeiro/contratos/integracao").catch(() => null);
    if (response && !response.error) setIntegration({ configured: Boolean(response.configured), sandbox: Boolean(response.sandbox) });
  }, []);

  const loadMetrics = useCallback(async () => {
    const response: any = await gestorFinancasApiRequest("/financeiro/contratos/metricas").catch(() => null);
    if (response?.rascunhos) setMetrics(response);
  }, []);

  const loadContratos = useCallback(async (pageNumber = 1, statusFilter = filter, term = search) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ pageNumber: String(pageNumber) });
      if (statusFilter !== "todos") params.set("status", statusFilter);
      if (term.trim()) params.set("searchParam", term.trim());
      const response: any = await gestorFinancasApiRequest(`/financeiro/contratos?${params.toString()}`);
      const rows: ContratoRecord[] = response?.contratos || [];
      setContratos(prev => (pageNumber === 1 ? rows : [...prev, ...rows]));
      setHasMore(Boolean(response?.hasMore));
      setPage(pageNumber);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, search]);

  const reloadAll = useCallback(() => {
    loadMetrics();
    loadContratos(1, filter, search);
  }, [loadMetrics, loadContratos, filter, search]);

  useEffect(() => {
    loadIntegration();
    loadMetrics();
    loadContratos(1, "todos", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => loadContratos(1, filter, search), 350);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const applyUpdated = (updated: ContratoRecord) => setContratos(prev => prev.map(c => (c.id === updated.id ? { ...c, ...updated } : c)));

  const handleFilterChange = (value: string) => {
    setFilter(value);
    loadContratos(1, value, search);
  };

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (contrato: ContratoRecord) => {
    if (!["rascunho", "erro", "cancelado"].includes(contrato.status)) {
      toast({ title: "Contrato já enviado", description: "Um contrato enviado para assinatura não pode ser editado. Exclua e crie um novo, se precisar." });
      return;
    }
    setEditing(contrato);
    setFormOpen(true);
  };

  const handlePreview = async (contrato: ContratoRecord) => {
    setPreviewTitle(contrato.titulo);
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewHtml(null);
    try {
      const response: any = await gestorFinancasApiRequest(`/financeiro/contratos/${contrato.id}/preview`);
      if (response?.error) throw response.error;
      setPreviewHtml(response.html || "");
    } catch (err: any) {
      toast({ title: "Não foi possível abrir o contrato", description: err?.message, variant: "destructive" });
      setPreviewOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const runAction = async (contrato: ContratoRecord, path: string, successTitle: string, body?: unknown) => {
    setBusyId(contrato.id);
    try {
      const response: any = await gestorFinancasApiRequest(`/financeiro/contratos/${contrato.id}/${path}`, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined
      });
      if (response?.error) throw response.error;
      if (response?.id) applyUpdated(response);
      loadMetrics();
      toast({ title: successTitle });
      return response;
    } catch (err: any) {
      toast({ title: "Ação não concluída", description: err?.message || "Tente novamente.", variant: "destructive" });
      return null;
    } finally {
      setBusyId(null);
    }
  };

  const handleSend = (contrato: ContratoRecord) => {
    if (!integration.configured) {
      toast({ title: "Autentique não configurado", description: "Cadastre a chave da API em Sistema › Configurações › Assinatura eletrônica.", variant: "destructive" });
      return;
    }
    if (!contrato.signatarios?.length) {
      toast({ title: "Sem signatários", description: "Edite o contrato e adicione quem vai assinar.", variant: "destructive" });
      return;
    }
    runAction(contrato, "enviar", `Contrato "${contrato.titulo}" enviado para assinatura`);
  };

  const handleSync = (contrato: ContratoRecord) => runAction(contrato, "sincronizar", "Status das assinaturas atualizado");

  const handleResend = async (contrato: ContratoRecord) => {
    const result = await runAction(contrato, "reenviar", "Assinaturas pendentes reenviadas");
    if (result) handleSync(contrato);
  };

  const handleDelete = async (contrato: ContratoRecord) => {
    const warn = contrato.autentiqueDocumentId ? " O documento também será removido do Autentique (se ainda não tiver assinaturas, é apagado; se tiver, vai para a lixeira de lá)." : "";
    if (!window.confirm(`Excluir o contrato "${contrato.titulo}"?${warn}`)) return;
    setBusyId(contrato.id);
    try {
      const response: any = await gestorFinancasApiRequest(`/financeiro/contratos/${contrato.id}`, { method: "DELETE" });
      if (response?.error) throw response.error;
      setContratos(prev => prev.filter(c => c.id !== contrato.id));
      loadMetrics();
      toast({ title: "Contrato excluído" });
    } catch (err: any) {
      toast({ title: "Não foi possível excluir", description: err?.message, variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${label} copiado` });
    } catch {
      window.prompt(`Copie o ${label.toLowerCase()}:`, text);
    }
  };

  // Sincroniza automaticamente os contratos pendentes ao abrir a página
  // (uma vez, respeitando o limite de requisições do Autentique)
  useEffect(() => {
    if (!integration.configured) return;
    const pending = contratos.filter(c => PENDING.includes(c.status) && c.autentiqueDocumentId);
    if (!pending.length) return;
    const stale = pending.filter(c => !c.lastSyncAt || Date.now() - new Date(c.lastSyncAt).getTime() > 10 * 60 * 1000).slice(0, 10);
    if (!stale.length) return;
    let cancelled = false;
    (async () => {
      for (const contrato of stale) {
        if (cancelled) break;
        const response: any = await gestorFinancasApiRequest(`/financeiro/contratos/${contrato.id}/sincronizar`, { method: "POST" }).catch(() => null);
        if (response?.id && !cancelled) applyUpdated(response);
      }
      if (!cancelled) loadMetrics();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [integration.configured, contratos.length]);

  const metricCards = metrics
    ? [
        { label: "Rascunhos", value: String(metrics.rascunhos.count), sub: formatBRL(metrics.rascunhos.valor), color: "text-gray-900" },
        { label: "Aguardando assinatura", value: String(metrics.aguardando.count), sub: formatBRL(metrics.aguardando.valor), color: "text-amber-600" },
        { label: "Assinados", value: String(metrics.assinados.count), sub: formatBRL(metrics.assinados.valor), color: "text-green-700" },
        { label: "Recusados / cancelados", value: String(metrics.recusados.count), sub: formatBRL(metrics.recusados.valor), color: "text-red-600" }
      ]
    : [];

  const signerIcon = (s: Signatario) => {
    if (s.signedAt) return <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />;
    if (s.rejectedAt) return <AlertCircle className="w-3.5 h-3.5 text-red-600" />;
    return <Clock className="w-3.5 h-3.5 text-amber-500" />;
  };

  const signerStatus = (s: Signatario) => {
    if (s.signedAt) return `assinou em ${formatDateTime(s.signedAt)}`;
    if (s.rejectedAt) return `recusou em ${formatDateTime(s.rejectedAt)}${s.rejectReason ? ` (${s.rejectReason})` : ""}`;
    if (s.viewedAt) return `visualizou em ${formatDateTime(s.viewedAt)}`;
    if (s.emailStatus) return `e-mail ${s.emailStatus}`;
    return "aguardando";
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-gray-900">Contratos</h1>
            <p className="text-sm md:text-base text-gray-600">
              Gere contratos a partir dos campos, envie para assinatura eletrônica pelo Autentique e acompanhe cada assinatura.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={reloadAll}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Atualizar
            </Button>
            <Button className="bg-green-600 hover:bg-green-700" onClick={openNew}>
              <Plus className="w-4 h-4 mr-2" />
              Novo contrato
            </Button>
          </div>
        </div>

        <div className={`mb-6 rounded-lg border p-3 text-sm flex flex-col md:flex-row md:items-center gap-2 ${integration.configured ? "border-gray-200 bg-white text-gray-700" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
          <Settings2 className="w-4 h-4 shrink-0" />
          <span className="flex-1">
            {integration.configured
              ? `Autentique conectado${integration.sandbox ? " em modo sandbox (documentos de teste, sem consumo de créditos)" : ""}. Para trocar a chave ou o modo, vá em Sistema › Configurações › Assinatura eletrônica.`
              : "Chave da API do Autentique não configurada. Você pode montar rascunhos, mas o envio para assinatura só funciona depois de cadastrar a chave em Sistema › Configurações › Assinatura eletrônica."}
          </span>
        </div>

        {metrics && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
            {metricCards.map(card => (
              <Card key={card.label} className="p-4">
                <p className="text-xs md:text-sm text-gray-600">{card.label}</p>
                <span className={`font-bold block text-lg md:text-xl ${card.color}`}>{card.value}</span>
                <p className="text-xs text-gray-500">{card.sub}</p>
              </Card>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
          <Tabs value={filter} onValueChange={handleFilterChange}>
            <TabsList className="grid grid-cols-5 w-full sm:w-auto">
              <TabsTrigger value="todos">Todos</TabsTrigger>
              <TabsTrigger value="rascunho">Rascunhos</TabsTrigger>
              <TabsTrigger value="aguardando">Aguardando</TabsTrigger>
              <TabsTrigger value="assinado">Assinados</TabsTrigger>
              <TabsTrigger value="recusado">Recusados</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input className="pl-9" placeholder="Buscar por título, tipo ou contratante" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-gray-50 text-left">
                <th className="p-3">#</th>
                <th className="p-3">Contrato</th>
                <th className="p-3">Contratante</th>
                <th className="p-3 text-right">Valor</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3">Assinaturas</th>
                <th className="p-3">Enviado em</th>
                <th className="p-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {contratos.map(contrato => {
                const busy = busyId === contrato.id;
                const isOpen = expanded === contrato.id;
                const signers = contrato.signatarios || [];
                const summary = contrato.assinaturas || { total: signers.length, assinadas: signers.filter(s => s.signedAt).length, recusadas: 0, visualizadas: 0 };
                const canEdit = ["rascunho", "erro", "cancelado"].includes(contrato.status);
                const isPending = PENDING.includes(contrato.status);
                return (
                  <Fragment key={contrato.id}>
                    <tr className={`border-b hover:bg-gray-50 ${busy ? "opacity-60" : ""}`}>
                      <td className="p-3">{contrato.id}</td>
                      <td className="p-3">
                        <div className="font-medium">{contrato.titulo}</div>
                        <div className="text-xs text-gray-500">{contrato.tipo || ""}{contrato.autentiqueSandbox ? " · sandbox" : ""}</div>
                        {contrato.lastError && contrato.status === "erro" && <div className="text-xs text-red-600 mt-1">{contrato.lastError}</div>}
                      </td>
                      <td className="p-3">
                        {contrato.contratante?.nome || contrato.client?.name || contrato.lead?.name || "-"}
                        {contrato.contratante?.documento ? <span className="block text-xs text-gray-500">{contrato.contratante.documento}</span> : null}
                      </td>
                      <td className="p-3 text-right">{formatBRL(contrato.valor)}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_BADGE[contrato.status] || STATUS_BADGE.rascunho}`}>
                          {STATUS_LABEL[contrato.status] || contrato.status}
                        </span>
                      </td>
                      <td className="p-3">
                        {signers.length ? (
                          <button type="button" className="inline-flex items-center gap-1 text-xs text-gray-700 hover:text-gray-900" onClick={() => setExpanded(isOpen ? null : contrato.id)} title="Ver signatários">
                            {summary.assinadas === summary.total && summary.total > 0 ? <CheckCircle2 className="w-3.5 h-3.5 text-green-600" /> : summary.recusadas ? <AlertCircle className="w-3.5 h-3.5 text-red-600" /> : <Clock className="w-3.5 h-3.5 text-amber-500" />}
                            {summary.assinadas}/{summary.total} assinaram
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400">nenhum</span>
                        )}
                      </td>
                      <td className="p-3 text-xs">{contrato.sentAt ? formatDateTime(contrato.sentAt) : "-"}</td>
                      <td className="p-3 text-center">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button type="button" className="p-1 rounded hover:bg-gray-100" title="Ações" disabled={busy}>
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-60">
                            <DropdownMenuItem onClick={() => handlePreview(contrato)}>
                              <Eye className="w-4 h-4 mr-2" /> Visualizar contrato
                            </DropdownMenuItem>
                            {canEdit && (
                              <DropdownMenuItem onClick={() => openEdit(contrato)}>
                                <Pencil className="w-4 h-4 mr-2" /> Editar
                              </DropdownMenuItem>
                            )}
                            {canEdit && (
                              <DropdownMenuItem onClick={() => handleSend(contrato)}>
                                <Send className="w-4 h-4 mr-2" /> Enviar para assinatura
                              </DropdownMenuItem>
                            )}
                            {contrato.autentiqueDocumentId && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuLabel className="text-xs text-gray-500">Autentique</DropdownMenuLabel>
                                <DropdownMenuItem onClick={() => handleSync(contrato)}>
                                  <RotateCw className="w-4 h-4 mr-2" /> Sincronizar status
                                </DropdownMenuItem>
                                {isPending && (
                                  <DropdownMenuItem onClick={() => handleResend(contrato)}>
                                    <Send className="w-4 h-4 mr-2" /> Reenviar para pendentes
                                  </DropdownMenuItem>
                                )}
                                {contrato.autentiqueFiles?.signed && (
                                  <DropdownMenuItem onClick={() => window.open(contrato.autentiqueFiles!.signed!, "_blank", "noopener")}>
                                    <Download className="w-4 h-4 mr-2" /> Baixar documento assinado
                                  </DropdownMenuItem>
                                )}
                                {contrato.autentiqueFiles?.original && (
                                  <DropdownMenuItem onClick={() => window.open(contrato.autentiqueFiles!.original!, "_blank", "noopener")}>
                                    <Download className="w-4 h-4 mr-2" /> Baixar original
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onClick={() => copyText(contrato.autentiqueDocumentId!, "ID do documento")}>
                                  <Copy className="w-4 h-4 mr-2" /> Copiar ID do documento
                                </DropdownMenuItem>
                              </>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-red-600 focus:text-red-700" onClick={() => handleDelete(contrato)}>
                              <Trash2 className="w-4 h-4 mr-2" /> Excluir contrato
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b bg-gray-50/60">
                        <td colSpan={8} className="p-3">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {signers.map((s, index) => (
                              <div key={index} className="flex items-start gap-2 rounded-md border bg-white p-2 text-xs">
                                {signerIcon(s)}
                                <div className="flex-1 min-w-0">
                                  <div className="font-medium text-gray-900 truncate">
                                    {s.nome}{s.papel ? ` · ${s.papel}` : ""}
                                  </div>
                                  <div className="text-gray-500 truncate">{s.email || s.telefone || "link manual"} · {s.envio}</div>
                                  <div className="text-gray-700">{signerStatus(s)}</div>
                                </div>
                                {s.link && (
                                  <button type="button" className="inline-flex items-center gap-1 text-blue-600 hover:underline shrink-0" onClick={() => copyText(s.link!, "Link de assinatura")} title="Copiar link de assinatura">
                                    <Link2 className="w-3.5 h-3.5" /> link
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                          {contrato.lastSyncAt && <div className="text-[11px] text-gray-400 mt-2">Última sincronização: {formatDateTime(contrato.lastSyncAt)}</div>}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!loading && contratos.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-gray-500">
                    <ScrollText className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                    Nenhum contrato ainda. Clique em "Novo contrato" para começar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {hasMore && (
            <div className="p-3 text-center">
              <Button variant="outline" disabled={loading} onClick={() => loadContratos(page + 1, filter, search)}>
                {loading ? "Carregando..." : "Carregar mais"}
              </Button>
            </div>
          )}
        </Card>
      </div>

      <ContratoFormModal
        open={formOpen}
        contrato={editing}
        integration={integration}
        onClose={() => setFormOpen(false)}
        onRefresh={reloadAll}
        onSaved={(saved, created) => {
          if (created) setContratos(prev => [saved, ...prev]);
          else applyUpdated(saved);
          loadMetrics();
        }}
      />
      <ContratoPreviewDialog open={previewOpen} html={previewHtml} loading={previewLoading} title={previewTitle} onClose={() => setPreviewOpen(false)} />
    </DashboardLayout>
  );
};

export default Contratos;
