import { useCallback, useEffect, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ExternalLink,
  RefreshCw,
  Paperclip,
  FileText,
  FileCode2,
  Pencil,
  Trash2,
  Receipt,
  Settings2,
  Search
} from "lucide-react";
import { gestorFinancasApiRequest } from "@/integrations/supabase/client";
import { useTimezone } from "@/hooks/useTimezone";
import { useToast } from "@/hooks/use-toast";
import { NotaFiscalFormModal, type FaturaResumo, type NotaFiscalRecord } from "@/components/notas/NotaFiscalFormModal";

// Módulo NOTAS FISCAIS do Gestor Financeiro IA. Fluxo provisório (sem API
// fiscal): as faturas pagas sem nota ficam em "Aguardando emissão"; o botão
// "Gerar NFS-e" abre o emissor configurado em Sistema > Configurações
// (padrão: Emissor Nacional do gov.br) em nova aba; a nota emitida é anexada
// (PDF/XML) e vinculada à fatura, aparecendo em "Notas emitidas".

type Metrics = {
  emitidas: { count: number; valor: number };
  emitidasMes: { count: number; valor: number };
  aguardando: { count: number };
  faturasPagas: { count: number; valor: number };
};

const formatBRL = (value: number | string | null | undefined) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDate = (value?: string | null) =>
  value ? new Date(`${String(value).substring(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "-";

const NotasFiscais = () => {
  const { toast } = useToast();
  const { monthLabel } = useTimezone();
  const [tab, setTab] = useState<"aguardando" | "emitidas">("aguardando");
  const [emissorUrl, setEmissorUrl] = useState("");
  const [emissorIsDefault, setEmissorIsDefault] = useState(true);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [pendentes, setPendentes] = useState<FaturaResumo[]>([]);
  const [notas, setNotas] = useState<NotaFiscalRecord[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalFatura, setModalFatura] = useState<FaturaResumo | null>(null);
  const [modalNota, setModalNota] = useState<NotaFiscalRecord | null>(null);

  const loadConfig = useCallback(async () => {
    const response: any = await gestorFinancasApiRequest("/financeiro/notas-fiscais/config").catch(() => null);
    if (response?.emissorUrl) {
      setEmissorUrl(response.emissorUrl);
      setEmissorIsDefault(Boolean(response.isDefault));
    }
  }, []);

  const loadMetrics = useCallback(async () => {
    const response: any = await gestorFinancasApiRequest("/financeiro/notas-fiscais/metricas").catch(() => null);
    if (response?.emitidas) setMetrics(response);
  }, []);

  const loadPendentes = useCallback(async (term = "") => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (term) params.set("searchParam", term);
      const response: any = await gestorFinancasApiRequest(`/financeiro/notas-fiscais/pendentes?${params.toString()}`);
      setPendentes(Array.isArray(response?.faturas) ? response.faturas : []);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadNotas = useCallback(async (pageNumber = 1, term = "") => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ pageNumber: String(pageNumber) });
      if (term) params.set("searchParam", term);
      const response: any = await gestorFinancasApiRequest(`/financeiro/notas-fiscais?${params.toString()}`);
      const rows: NotaFiscalRecord[] = response?.notas || [];
      setNotas(prev => (pageNumber === 1 ? rows : [...prev, ...rows]));
      setHasMore(Boolean(response?.hasMore));
      setPage(pageNumber);
    } finally {
      setLoading(false);
    }
  }, []);

  const reloadAll = useCallback(() => {
    loadMetrics();
    loadPendentes(search.trim());
    loadNotas(1, search.trim());
  }, [loadMetrics, loadPendentes, loadNotas, search]);

  useEffect(() => {
    loadConfig();
    loadMetrics();
    loadPendentes();
    loadNotas(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Busca com debounce nas duas listas
  useEffect(() => {
    const handle = window.setTimeout(() => {
      loadPendentes(search.trim());
      loadNotas(1, search.trim());
    }, 350);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Faturas pagas pela IA/outras telas mudam a fila de "aguardando"
  useEffect(() => {
    const handler = () => reloadAll();
    window.addEventListener("gf-data-changed", handler);
    return () => window.removeEventListener("gf-data-changed", handler);
  }, [reloadAll]);

  const openEmissor = () => {
    if (!emissorUrl) {
      toast({ title: "Emissor não configurado", description: "Defina o link em Sistema > Configurações > Emissão de nota fiscal." });
      return;
    }
    window.open(emissorUrl, "_blank", "noopener");
  };

  const handleGerar = (fatura: FaturaResumo) => {
    openEmissor();
    setModalNota(null);
    setModalFatura(fatura);
    setModalOpen(true);
  };

  const handleAnexar = (fatura: FaturaResumo | null) => {
    setModalNota(null);
    setModalFatura(fatura);
    setModalOpen(true);
  };

  const handleEditar = (nota: NotaFiscalRecord) => {
    setModalFatura(null);
    setModalNota(nota);
    setModalOpen(true);
  };

  const handleExcluir = async (nota: NotaFiscalRecord) => {
    if (!window.confirm(`Excluir a nota ${nota.numero}? Os arquivos anexados também serão removidos.`)) return;
    setBusyId(nota.id);
    try {
      const response: any = await gestorFinancasApiRequest(`/financeiro/notas-fiscais/${nota.id}`, { method: "DELETE" });
      if (response?.error) throw response.error;
      setNotas(prev => prev.filter(n => n.id !== nota.id));
      loadMetrics();
      loadPendentes(search.trim());
      toast({ title: `Nota ${nota.numero} excluída` });
    } catch (err: any) {
      toast({ title: "Não foi possível excluir", description: err?.message || "Tente novamente.", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaved = (nota: NotaFiscalRecord, created: boolean) => {
    if (created) {
      setNotas(prev => [nota, ...prev]);
      if (nota.faturaId) setPendentes(prev => prev.filter(f => f.id !== nota.faturaId));
      setTab("emitidas");
    } else {
      setNotas(prev => prev.map(n => (n.id === nota.id ? { ...n, ...nota } : n)));
    }
    loadMetrics();
  };

  const metricCards = metrics
    ? [
        { label: "Aguardando emissão", value: String(metrics.aguardando.count), sub: "faturas pagas sem nota", color: "text-amber-600" },
        { label: `Emitidas em ${monthLabel}`, value: String(metrics.emitidasMes.count), sub: formatBRL(metrics.emitidasMes.valor), color: "text-emerald-700" },
        { label: "Notas emitidas (total)", value: String(metrics.emitidas.count), sub: formatBRL(metrics.emitidas.valor), color: "text-gray-900" },
        { label: "Faturas pagas", value: String(metrics.faturasPagas.count), sub: formatBRL(metrics.faturasPagas.valor), color: "text-blue-700" }
      ]
    : [];

  const tomadorLabel = (item: { client?: FaturaResumo["client"]; lead?: FaturaResumo["lead"]; tomador?: string }) =>
    item.tomador || item.client?.name || item.client?.companyName || item.lead?.name || "-";

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-gray-900">Notas Fiscais</h1>
            <p className="text-sm md:text-base text-gray-600">
              Emita a NFS-e no site do emissor e anexe a nota à fatura paga. Tudo fica guardado junto do cliente.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={reloadAll}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Atualizar
            </Button>
            <Button variant="outline" onClick={() => handleAnexar(null)}>
              <Paperclip className="w-4 h-4 mr-2" />
              Anexar nota avulsa
            </Button>
            <Button className="bg-green-600 hover:bg-green-700" onClick={openEmissor}>
              <ExternalLink className="w-4 h-4 mr-2" />
              Abrir emissor de NFS-e
            </Button>
          </div>
        </div>

        <div className="mb-6 rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-700 flex flex-col md:flex-row md:items-center gap-2">
          <Settings2 className="w-4 h-4 text-gray-500 shrink-0" />
          <span className="flex-1">
            Emissor em uso: <span className="font-medium break-all">{emissorUrl || "não configurado"}</span>
            {emissorIsDefault && emissorUrl ? " (Emissor Nacional da NFS-e, gov.br)" : ""}. Para trocar, vá em Sistema › Configurações › Emissão de nota fiscal.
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
          <Tabs value={tab} onValueChange={value => setTab(value as typeof tab)}>
            <TabsList className="grid grid-cols-2 w-full sm:w-auto">
              <TabsTrigger value="aguardando">Aguardando emissão {metrics ? `(${metrics.aguardando.count})` : ""}</TabsTrigger>
              <TabsTrigger value="emitidas">Notas emitidas {metrics ? `(${metrics.emitidas.count})` : ""}</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input className="pl-9" placeholder="Buscar por cliente, número ou descrição" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        {tab === "aguardando" ? (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50 text-left">
                  <th className="p-3">Fatura</th>
                  <th className="p-3">Descrição</th>
                  <th className="p-3">Cliente/Lead</th>
                  <th className="p-3 text-right">Valor</th>
                  <th className="p-3">Pagamento</th>
                  <th className="p-3 text-center">Ações</th>
                </tr>
              </thead>
              <tbody>
                {pendentes.map(fatura => (
                  <tr key={fatura.id} className="border-b hover:bg-gray-50">
                    <td className="p-3">#{fatura.id}</td>
                    <td className="p-3 font-medium">{fatura.descricao || "-"}</td>
                    <td className="p-3">{tomadorLabel(fatura)}</td>
                    <td className="p-3 text-right">{formatBRL(fatura.valor)}</td>
                    <td className="p-3">{formatDate(fatura.dataPagamento)}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => handleGerar(fatura)}>
                          <ExternalLink className="w-4 h-4 mr-1" /> Gerar NFS-e
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleAnexar(fatura)}>
                          <Paperclip className="w-4 h-4 mr-1" /> Anexar nota
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && pendentes.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-gray-500">
                      <Receipt className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                      Nenhuma fatura paga aguardando emissão de nota.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50 text-left">
                  <th className="p-3">Nº NFS-e</th>
                  <th className="p-3">Tomador</th>
                  <th className="p-3">Fatura</th>
                  <th className="p-3">Emissão</th>
                  <th className="p-3 text-right">Valor</th>
                  <th className="p-3 text-center">Arquivos</th>
                  <th className="p-3 text-center">Ações</th>
                </tr>
              </thead>
              <tbody>
                {notas.map(nota => {
                  const busy = busyId === nota.id;
                  return (
                    <tr key={nota.id} className={`border-b hover:bg-gray-50 ${busy ? "opacity-60" : ""}`}>
                      <td className="p-3 font-medium">
                        {nota.numero}
                        {nota.chaveAcesso ? <span className="block text-xs text-gray-400 truncate max-w-[180px]" title={nota.chaveAcesso}>{nota.chaveAcesso}</span> : null}
                      </td>
                      <td className="p-3">
                        {tomadorLabel(nota)}
                        {nota.tomadorDocumento ? <span className="block text-xs text-gray-500">{nota.tomadorDocumento}</span> : null}
                      </td>
                      <td className="p-3">{nota.fatura ? `#${nota.fatura.id} · ${nota.fatura.descricao || ""}` : nota.faturaId ? `#${nota.faturaId}` : <span className="text-gray-400">avulsa</span>}</td>
                      <td className="p-3">{formatDate(nota.dataEmissao)}</td>
                      <td className="p-3 text-right">{formatBRL(nota.valor)}</td>
                      <td className="p-3">
                        <div className="flex justify-center gap-2">
                          {nota.pdfUrl ? (
                            <a href={nota.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline" title={nota.pdfOriginalName || "PDF"}>
                              <FileText className="w-4 h-4" /> PDF
                            </a>
                          ) : null}
                          {nota.xmlUrl ? (
                            <a href={nota.xmlUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline" title={nota.xmlOriginalName || "XML"}>
                              <FileCode2 className="w-4 h-4" /> XML
                            </a>
                          ) : null}
                          {!nota.pdfUrl && !nota.xmlUrl ? <span className="text-xs text-gray-400">sem anexo</span> : null}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex justify-center gap-1">
                          <button type="button" className="p-1 rounded hover:bg-gray-100" title="Editar" disabled={busy} onClick={() => handleEditar(nota)}>
                            <Pencil className="w-4 h-4 text-gray-600" />
                          </button>
                          <button type="button" className="p-1 rounded hover:bg-gray-100" title="Excluir" disabled={busy} onClick={() => handleExcluir(nota)}>
                            <Trash2 className="w-4 h-4 text-red-600" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && notas.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-gray-500">
                      <Receipt className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                      Nenhuma nota registrada ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {hasMore && (
              <div className="p-3 text-center">
                <Button variant="outline" disabled={loading} onClick={() => loadNotas(page + 1, search.trim())}>
                  {loading ? "Carregando..." : "Carregar mais"}
                </Button>
              </div>
            )}
          </Card>
        )}
      </div>

      <NotaFiscalFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        nota={modalNota}
        fatura={modalFatura}
        emissorUrl={emissorUrl}
        onSaved={handleSaved}
      />
    </DashboardLayout>
  );
};

export default NotasFiscais;
