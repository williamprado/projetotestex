import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
  FileDown,
  ExternalLink,
  RefreshCw,
  MoreHorizontal,
  Pencil,
  MessageCircle,
  Copy,
  Trash2,
  BellRing,
  CheckCircle2,
  AlertCircle,
  Clock
} from "lucide-react";
import { gestorFinancasApiRequest } from "@/integrations/supabase/client";
import { useTimezone } from "@/hooks/useTimezone";
import { useToast } from "@/hooks/use-toast";
import { FaturaFormModal, type FaturaRecord } from "@/components/faturas/FaturaFormModal";
import { CobrancaDialog } from "@/components/faturas/CobrancaDialog";
import { LembretesDialog } from "@/components/faturas/LembretesDialog";

// Módulo FATURAS do WA Gestor: métricas + lista das faturas do CRM da
// empresa, com filtros (a vencer, vencidas, pagas, recorrentes), relatório
// CSV, geração e edição de fatura (mesmo modelo do CRM), mudança de status,
// baixa de pagamento, cobrança pelo WhatsApp e automações de lembrete.
// Dados via endpoints autenticados do backend (escopo por empresa no servidor).

type Fatura = FaturaRecord;

type FaturaMetrics = {
  total: number;
  abertas: { count: number; valor: number };
  pagas: { count: number; valor: number; valorPago: number };
  vencidas: { count: number; valor: number };
  recorrentes: { count: number; valor: number };
  recebidoMes: number;
  geradasMes?: { count: number; valor: number };
  somaGeral: number;
};

type ChargeSummary = { count: number; lastStatus: string | null; lastSentAt: string | null; lastOrigin: string | null };

const formatBRL = (value: number | string | null | undefined) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDate = (value?: string | null) =>
  value ? new Date(`${String(value).substring(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "-";

const formatDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "-";

const STATUS_BADGE: Record<string, string> = {
  aberta: "bg-blue-100 text-blue-800",
  paga: "bg-green-100 text-green-800",
  vencida: "bg-red-100 text-red-800",
  cancelada: "bg-gray-100 text-gray-600"
};

const STATUS_LABEL: Record<string, string> = {
  aberta: "Aberta",
  paga: "Paga",
  vencida: "Vencida",
  cancelada: "Cancelada"
};

const getCheckoutLink = (fatura: Fatura) => {
  if (fatura.paymentLink) return fatura.paymentLink;
  if (fatura.checkoutToken) return `${window.location.origin}/checkout/${fatura.checkoutToken}`;
  return "";
};

const Faturas = () => {
  const { toast } = useToast();
  const [metrics, setMetrics] = useState<FaturaMetrics | null>(null);
  const [faturas, setFaturas] = useState<Fatura[]>([]);
  const [charges, setCharges] = useState<Record<number, ChargeSummary>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("todas");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Fatura | null>(null);
  const [cobrancaFatura, setCobrancaFatura] = useState<Fatura | null>(null);
  const [lembretesOpen, setLembretesOpen] = useState(false);

  const { monthLabel } = useTimezone();

  const loadMetrics = useCallback(async () => {
    const response: any = await gestorFinancasApiRequest("/financeiro/faturas/metricas").catch(() => null);
    if (response?.data) setMetrics(response.data);
  }, []);

  const loadCharges = useCallback(async (rows: Fatura[]) => {
    const ids = rows.map(f => f.id).filter(Boolean);
    if (!ids.length) return;
    const response: any = await gestorFinancasApiRequest(
      `/financeiro/faturas/cobrancas/resumo?ids=${ids.join(",")}`
    ).catch(() => null);
    if (response?.summary) setCharges(prev => ({ ...prev, ...response.summary }));
  }, []);

  const loadFaturas = useCallback(
    async (pageNumber = 1, statusFilter = filter) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ pageNumber: String(pageNumber) });
        if (["aberta", "paga", "vencida"].includes(statusFilter)) params.set("status", statusFilter);
        const response: any = await gestorFinancasApiRequest(`/financeiro/faturas?${params.toString()}`);
        const rows: Fatura[] = response?.faturamentos || [];
        setFaturas(prev => (pageNumber === 1 ? rows : [...prev, ...rows]));
        setHasMore(Boolean(response?.hasMore));
        setPage(pageNumber);
        loadCharges(rows);
      } finally {
        setLoading(false);
      }
    },
    [filter, loadCharges]
  );

  const reloadAll = useCallback(() => {
    loadMetrics();
    loadFaturas(1, filter);
  }, [loadMetrics, loadFaturas, filter]);

  useEffect(() => {
    loadMetrics();
    loadFaturas(1, "todas");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A IA Financeira avisa quando cria/altera fatura ou envia cobrança
  useEffect(() => {
    const handler = () => reloadAll();
    window.addEventListener("gf-data-changed", handler);
    return () => window.removeEventListener("gf-data-changed", handler);
  }, [reloadAll]);

  const handleFilterChange = (value: string) => {
    setFilter(value);
    loadFaturas(1, value);
  };

  // "recorrentes" filtra localmente sobre as páginas carregadas
  const visibleFaturas = useMemo(() => {
    if (filter === "recorrentes") {
      return faturas.filter(f => f.tipoRecorrencia && f.tipoRecorrencia !== "unica");
    }
    return faturas;
  }, [faturas, filter]);

  const handleExportCsv = () => {
    const header = "ID;Descricao;Cliente/Lead;Valor;Valor Pago;Status;Vencimento;Pagamento;Recorrencia;Gateway;Cobrancas enviadas\n";
    const lines = visibleFaturas
      .map(f =>
        [
          f.id,
          `"${(f.descricao || "").replace(/"/g, "'")}"`,
          `"${f.client?.name || f.lead?.name || ""}"`,
          Number(f.valor || 0).toFixed(2),
          Number(f.valorPago || 0).toFixed(2),
          f.status,
          formatDate(f.dataVencimento),
          formatDate(f.dataPagamento),
          f.tipoRecorrencia || "unica",
          f.paymentProvider || "",
          charges[f.id]?.count || 0
        ].join(";")
      )
      .join("\n");
    const blob = new Blob([`﻿${header}${lines}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `relatorio-faturas-${new Date().toISOString().substring(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (fatura: Fatura) => {
    setEditing(fatura);
    setFormOpen(true);
  };

  const applyUpdated = (updated: Fatura) =>
    setFaturas(prev => prev.map(f => (f.id === updated.id ? { ...f, ...updated } : f)));

  const handleStatus = async (fatura: Fatura, status: string) => {
    if (fatura.status === status) return;
    setBusyId(fatura.id);
    try {
      const today = new Date().toISOString().substring(0, 10);
      if (status === "paga") {
        // Baixa via pagamento: o backend sincroniza valor pago e status
        const restante = Math.max(0, Number(fatura.valor || 0) - Number(fatura.valorPago || 0));
        if (restante > 0) {
          const pay: any = await gestorFinancasApiRequest("/financeiro/pagamentos", {
            method: "POST",
            body: JSON.stringify({
              faturaId: fatura.id,
              metodoPagamento: ["pix", "cartao", "boleto"].includes(fatura.formaPagamento || "") ? fatura.formaPagamento : "manual",
              valor: restante,
              dataPagamento: today,
              observacoes: "Baixa registrada pelo Gestor Financeiro IA"
            })
          });
          if (pay?.error) throw pay.error;
          // O pagamento já sincroniza valor pago e status no servidor
          const fresh: any = await gestorFinancasApiRequest(`/financeiro/faturas/${fatura.id}`);
          if (fresh?.error) throw fresh.error;
          applyUpdated({ ...fresh, status: fresh.status || "paga" });
          loadMetrics();
          toast({ title: `Fatura #${fatura.id} marcada como paga` });
          return;
        }
      }
      const response: any = await gestorFinancasApiRequest(`/financeiro/faturas/${fatura.id}`, {
        method: "PUT",
        body: JSON.stringify(status === "paga" ? { status, dataPagamento: today } : { status })
      });
      if (response?.error) throw response.error;
      applyUpdated(response);
      loadMetrics();
      toast({ title: `Fatura #${fatura.id} marcada como ${STATUS_LABEL[status].toLowerCase()}` });
    } catch (err: any) {
      toast({ title: "Não foi possível alterar o status", description: err?.message || "Tente novamente.", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (fatura: Fatura) => {
    if (!window.confirm(`Excluir a fatura #${fatura.id} "${fatura.descricao}"? Esta ação não pode ser desfeita.`)) return;
    setBusyId(fatura.id);
    try {
      const response: any = await gestorFinancasApiRequest(`/financeiro/faturas/${fatura.id}`, { method: "DELETE" });
      if (response?.error) throw response.error;
      setFaturas(prev => prev.filter(f => f.id !== fatura.id));
      loadMetrics();
      toast({ title: `Fatura #${fatura.id} excluída` });
    } catch (err: any) {
      toast({ title: "Não foi possível excluir", description: err?.message || "Tente novamente.", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyLink = async (fatura: Fatura) => {
    const link = getCheckoutLink(fatura);
    if (!link) {
      toast({ title: "Esta fatura não tem link de pagamento", description: "Edite a fatura e escolha um gateway para gerar o link." });
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: "Link copiado" });
    } catch {
      window.prompt("Copie o link de pagamento:", link);
    }
  };

  const metricCards = metrics
    ? [
        { label: "Faturas de todo o período", value: String(metrics.total), sub: `Soma geral: ${formatBRL(metrics.somaGeral)}`, color: "text-gray-900" },
        { label: `Faturas de ${monthLabel}`, value: String(metrics.geradasMes?.count || 0), sub: `Geradas no mês: ${formatBRL(metrics.geradasMes?.valor || 0)} · recebido no mês: ${formatBRL(metrics.recebidoMes)}`, color: "text-emerald-700" },
        { label: "A vencer (abertas)", value: formatBRL(metrics.abertas.valor), sub: `${metrics.abertas.count} fatura(s)`, color: "text-blue-700" },
        { label: "Vencidas", value: formatBRL(metrics.vencidas.valor), sub: `${metrics.vencidas.count} fatura(s)`, color: "text-red-600" },
        { label: "Pagas (recebido)", value: formatBRL(metrics.pagas.valorPago), sub: `${metrics.pagas.count} fatura(s) • mês: ${formatBRL(metrics.recebidoMes)}`, color: "text-green-700" },
        { label: "Recorrentes", value: formatBRL(metrics.recorrentes.valor), sub: `${metrics.recorrentes.count} fatura(s)`, color: "text-purple-700" }
      ]
    : [];

  const renderCharge = (fatura: Fatura) => {
    const summary = charges[fatura.id];
    if (!summary || !summary.count) {
      return <span className="text-xs text-gray-400">nenhuma</span>;
    }
    const Icon = summary.lastStatus === "sent" ? CheckCircle2 : summary.lastStatus === "error" ? AlertCircle : Clock;
    const color = summary.lastStatus === "sent" ? "text-green-600" : summary.lastStatus === "error" ? "text-red-600" : "text-amber-500";
    return (
      <button
        type="button"
        className="inline-flex items-center gap-1 text-xs text-gray-700 hover:text-gray-900"
        title="Ver histórico de cobranças"
        onClick={() => setCobrancaFatura(fatura)}
      >
        <Icon className={`w-3.5 h-3.5 ${color}`} />
        {summary.count}x · {formatDateTime(summary.lastSentAt)}
      </button>
    );
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-gray-900">Faturas</h1>
            <p className="text-sm md:text-base text-gray-600">
              Faturas do CRM da sua empresa: cobranças, recorrências, recebimentos e lembretes pelo WhatsApp
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={reloadAll}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Atualizar
            </Button>
            <Button variant="outline" onClick={handleExportCsv}>
              <FileDown className="w-4 h-4 mr-2" />
              Gerar relatório
            </Button>
            <Button variant="outline" onClick={() => setLembretesOpen(true)}>
              <BellRing className="w-4 h-4 mr-2" />
              Lembretes automáticos
            </Button>
            <Button className="bg-green-600 hover:bg-green-700" onClick={openNew}>
              <Plus className="w-4 h-4 mr-2" />
              Gerar fatura
            </Button>
          </div>
        </div>

        {/* Métricas */}
        {metrics && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-6">
            {metricCards.map(card => (
              <Card key={card.label} className="p-4">
                <p className="text-xs md:text-sm text-gray-600">{card.label}</p>
                <span className={`font-bold block text-lg md:text-xl ${card.color}`}>{card.value}</span>
                <p className="text-xs text-gray-500">{card.sub}</p>
              </Card>
            ))}
          </div>
        )}

        {/* Filtros */}
        <Tabs value={filter} onValueChange={handleFilterChange} className="mb-4">
          <TabsList className="grid grid-cols-5 w-full sm:w-auto">
            <TabsTrigger value="todas">Todas</TabsTrigger>
            <TabsTrigger value="aberta">A vencer</TabsTrigger>
            <TabsTrigger value="vencida">Vencidas</TabsTrigger>
            <TabsTrigger value="paga">Pagas</TabsTrigger>
            <TabsTrigger value="recorrentes">Recorrentes</TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Lista */}
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-gray-50 text-left">
                <th className="p-3">#</th>
                <th className="p-3">Descrição</th>
                <th className="p-3">Cliente/Lead</th>
                <th className="p-3 text-right">Valor</th>
                <th className="p-3">Vencimento</th>
                <th className="p-3">Recorrência</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3">Cobranças</th>
                <th className="p-3 text-center">Link</th>
                <th className="p-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visibleFaturas.map(fatura => {
                const link = getCheckoutLink(fatura);
                const busy = busyId === fatura.id;
                return (
                  <tr key={fatura.id} className={`border-b hover:bg-gray-50 ${busy ? "opacity-60" : ""}`}>
                    <td className="p-3">{fatura.id}</td>
                    <td className="p-3 font-medium">{fatura.descricao}</td>
                    <td className="p-3">{fatura.client?.name || fatura.client?.companyName || fatura.lead?.name || "-"}</td>
                    <td className="p-3 text-right">{formatBRL(fatura.valor)}</td>
                    <td className="p-3">{formatDate(fatura.dataVencimento)}</td>
                    <td className="p-3 capitalize">{fatura.tipoRecorrencia || "única"}</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_BADGE[fatura.status] || STATUS_BADGE.aberta}`}>
                        {STATUS_LABEL[fatura.status] || fatura.status}
                      </span>
                    </td>
                    <td className="p-3">{renderCharge(fatura)}</td>
                    <td className="p-3 text-center">
                      {link ? (
                        <button
                          type="button"
                          className="text-blue-600 hover:text-blue-800"
                          title="Abrir link de pagamento"
                          onClick={() => window.open(link, "_blank", "noopener")}
                        >
                          <ExternalLink className="w-4 h-4 inline" />
                        </button>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button type="button" className="p-1 rounded hover:bg-gray-100" title="Ações" disabled={busy}>
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuItem onClick={() => openEdit(fatura)}>
                            <Pencil className="w-4 h-4 mr-2" /> Editar fatura
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setCobrancaFatura(fatura)}>
                            <MessageCircle className="w-4 h-4 mr-2" /> Cobrar pelo WhatsApp
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleCopyLink(fatura)}>
                            <Copy className="w-4 h-4 mr-2" /> Copiar link de pagamento
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuLabel className="text-xs text-gray-500">Alterar status</DropdownMenuLabel>
                          {(["aberta", "paga", "vencida", "cancelada"] as const).map(status => (
                            <DropdownMenuItem
                              key={status}
                              disabled={fatura.status === status}
                              onClick={() => handleStatus(fatura, status)}
                            >
                              <span className={`w-2 h-2 rounded-full mr-2 ${STATUS_BADGE[status].split(" ")[0].replace("100", "500")}`} />
                              {status === "paga" ? "Marcar como paga (registra a baixa)" : STATUS_LABEL[status]}
                            </DropdownMenuItem>
                          ))}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-600 focus:text-red-700" onClick={() => handleDelete(fatura)}>
                            <Trash2 className="w-4 h-4 mr-2" /> Excluir fatura
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
              {!loading && visibleFaturas.length === 0 && (
                <tr>
                  <td colSpan={10} className="p-6 text-center text-gray-500">
                    Nenhuma fatura encontrada para este filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {hasMore && filter !== "recorrentes" && (
            <div className="p-3 text-center">
              <Button variant="outline" disabled={loading} onClick={() => loadFaturas(page + 1, filter)}>
                {loading ? "Carregando..." : "Carregar mais"}
              </Button>
            </div>
          )}
        </Card>
      </div>

      <FaturaFormModal
        open={formOpen}
        fatura={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(saved, created) => {
          if (created) {
            setFaturas(prev => [saved, ...prev]);
          } else {
            applyUpdated(saved);
          }
          loadMetrics();
        }}
      />
      <CobrancaDialog
        open={Boolean(cobrancaFatura)}
        fatura={cobrancaFatura}
        onClose={() => setCobrancaFatura(null)}
        onSent={() => cobrancaFatura && loadCharges([cobrancaFatura])}
      />
      <LembretesDialog open={lembretesOpen} onClose={() => setLembretesOpen(false)} />
    </DashboardLayout>
  );
};

export default Faturas;
