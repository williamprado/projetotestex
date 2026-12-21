import { useState, useMemo, useEffect } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Home,
  Utensils,
  TrendingUp as Investment,
  Car,
  AlertTriangle,
  Package,
  CreditCard,
  FileDown,
  Plus,
} from "lucide-react";
import { SmartInsightCard } from "@/components/SmartInsightCard";
import { EnhancedTransactionList } from "@/components/EnhancedTransactionList";
import { useNavigate } from "react-router-dom";
import { useTransacoes } from "@/hooks/useTransacoes";
import { useItensMercado } from "@/hooks/useItensMercado";
import { useDividas } from "@/hooks/useDividas";
import { NovaReceitaModal } from "@/components/NovaReceitaModal";
import { NovaDespesaModal } from "@/components/NovaDespesaModal";
import { Skeleton } from "@/components/ui/skeleton";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { useManutencoesPendentes } from "@/hooks/useManutencoesPendentes";
import { useProfile } from "@/hooks/useProfile";
import { useVeiculos } from "@/hooks/useVeiculos";
import { useTiposManutencao } from "@/hooks/useTiposManutencao";
import { CashFlowChart } from "@/components/charts/CashFlowChart";
import { CategoryChart } from "@/components/charts/CategoryChart";
import { FinancialGoalProgress } from "@/components/FinancialGoalProgress";
import { gestorFinancasApiRequest } from "@/integrations/supabase/client";
import { useTimezone } from "@/hooks/useTimezone";
import {
  todayInTz,
  todayLongLabel,
  weekStartInTz,
  currentMonthKey,
  currentYearKey,
  isCurrentMonth,
  isToday,
} from "@/lib/timezone";
import { MovimentacoesTab } from "@/components/financeiro/MovimentacoesTab";
import { CategoriasTab } from "@/components/financeiro/CategoriasTab";
import { ExtratoTab } from "@/components/financeiro/ExtratoTab";
import { Wallet, ArrowDownCircle, ArrowUpCircle, Scale } from "lucide-react";

// Resumo financeiro do CRM (faturas, funil, vendas) — endpoint escopado por
// empresa no backend (/gestor-financas-ia/crm-summary)
type CrmSummary = {
  faturas: {
    total: number;
    abertas: { count: number; valor: number };
    pagas: { count: number; valor: number; valorPago: number };
    vencidas: { count: number; valor: number };
    recebidoMes: number;
  };
  funil: {
    abertas: { count: number; valor: number };
    ganhas: { count: number; valor: number };
    ganhasMes: { count: number; valor: number };
    perdidas: { count: number };
  };
  leadsConvertidos: { count: number; valorCompras: number };
  catalogo: { produtos: number; servicos: number };
};

const formatBRL = (value: number) =>
  (value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Função para formatar a data corretamente
const formatarData = (dataString: string) => {
  if (!dataString) return "";
  const [ano, mes, dia] = dataString.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
};

// Datas de referência no FUSO DO USUÁRIO (Configurações > País e fuso
// horário). Antes usavam o relógio do navegador com UTC-3 fixo.
const getDataAtual = (tz: string) => todayInTz(tz);
const getPrimeiroDiaSemana = (tz: string) => weekStartInTz(tz);
const getPrimeiroDiaMes = (tz: string) => `${currentMonthKey(tz)}-01`;
const getPrimeiroDiaAno = (tz: string) => `${currentYearKey(tz)}-01-01`;

// Mês anterior ("YYYY-MM") a partir de uma chave "YYYY-MM".
const previousMonthKey = (monthKey: string) => {
  const [y, m] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};

// Função para comparar datas no formato do banco (YYYY-MM-DD)
const compararDatas = (data1: string, data2: string) => {
  return data1.split("T")[0] === data2;
};

// Função para formatar o nome do mês
const formatarMes = (data: Date) => {
  const meses = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];
  return `${meses[data.getMonth()]} de ${data.getFullYear()}`;
};

const Dashboard = () => {
  const navigate = useNavigate();
  const [selectedPeriod, setSelectedPeriod] = useState("mês");
  const [activeTab, setActiveTab] = useState("fluxo");
  const { timezone, monthKey, monthLabel } = useTimezone();
  const [isNovaReceitaOpen, setIsNovaReceitaOpen] = useState(false);
  const [isNovaDespesaOpen, setIsNovaDespesaOpen] = useState(false);

  // Usar dados reais dos hooks
  const { transacoes, loading: loadingTransacoes } = useTransacoes();
  const { itensMercado, loading: loadingItens } = useItensMercado();
  const { dividas, loading: loadingDividas } = useDividas();
  const { veiculos, loading: loadingVeiculos } = useVeiculos();
  const { tiposManutencao } = useTiposManutencao();
  const { profile } = useProfile();
  const { manutencoesPendentes } = useManutencoesPendentes(veiculos || [], tiposManutencao || []);

  // Identidade para o cabeçalho: nome da empresa (Configurações > Empresa)
  // e nome do usuário logado, vindos do backend do CRM.
  const [identity, setIdentity] = useState<{ name?: string | null; company_name?: string | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    gestorFinancasApiRequest("/gestor-financas-ia/me")
      .then((response: any) => {
        if (!cancelled && response?.data?.user) setIdentity(response.data.user);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Financeiro do CRM (faturas, funil de vendas, vendas ganhas)
  const [crmSummary, setCrmSummary] = useState<CrmSummary | null>(null);
  useEffect(() => {
    let cancelled = false;
    gestorFinancasApiRequest("/gestor-financas-ia/crm-summary")
      .then((response: any) => {
        if (!cancelled && response?.data) setCrmSummary(response.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [timezone]);

  // Usar apenas um veículo para as manutenções se existir
  const primeiroVeiculo = veiculos && veiculos.length > 0 ? veiculos[0] : null;
  // Remover o hook de manutenções pendentes por enquanto até resolver as dependências

  // Processar dados com useMemo para performance
  const processedData = useMemo(() => {
    if (loadingTransacoes || !transacoes.length) {
      return {
        transacoesFiltradas: [],
        totalReceitas: 0,
        totalDespesas: 0,
        saldoPeriodo: 0,
        percentualDespesas: 0,
      };
    }

    const hoje = getDataAtual(timezone);

    const transacoesFiltradas = transacoes.filter((transacao) => {
      const dataTransacao = transacao.data.split("T")[0];

      switch (selectedPeriod) {
        case "dia":
          return dataTransacao === hoje;
        case "semana":
          return dataTransacao >= getPrimeiroDiaSemana(timezone);
        case "mes":
        case "mês":
          return dataTransacao >= getPrimeiroDiaMes(timezone);
        case "ano":
          return dataTransacao >= getPrimeiroDiaAno(timezone);
        default:
          return true;
      }
    });

    const totalReceitas = transacoesFiltradas
      .filter((t) => t.tipo === "receita")
      .reduce((total, transacao) => total + Number(transacao.valor), 0);

    const totalDespesas = transacoesFiltradas
      .filter((t) => t.tipo === "despesa")
      .reduce((total, transacao) => total + Number(transacao.valor), 0);

    const saldoPeriodo = totalReceitas - totalDespesas;
    const percentualDespesas =
      totalReceitas > 0 ? (totalDespesas / totalReceitas) * 100 : 0;

    return {
      transacoesFiltradas: transacoesFiltradas.sort((a, b) =>
        b.data.localeCompare(a.data)
      ),
      totalReceitas,
      totalDespesas,
      saldoPeriodo,
      percentualDespesas,
    };
  }, [transacoes, selectedPeriod, loadingTransacoes, timezone]);

  // Fluxo de caixa: saldo atual (todo o histórico), entradas e saídas do
  // MÊS ATUAL no fuso do usuário, e variação contra o mês anterior.
  const cashFlow = useMemo(() => {
    const soma = (lista: typeof transacoes, tipo: "receita" | "despesa") =>
      lista.filter((t) => t.tipo === tipo).reduce((acc, t) => acc + Number(t.valor || 0), 0);
    const doMes = transacoes.filter((t) => isCurrentMonth(t.data, timezone));
    const doDia = transacoes.filter((t) => isToday(t.data, timezone));
    const mesAnterior = previousMonthKey(monthKey);
    const doMesAnterior = transacoes.filter((t) => String(t.data || "").slice(0, 7) === mesAnterior);
    const entradasMes = soma(doMes, "receita");
    const saidasMes = soma(doMes, "despesa");
    const entradasMesAnterior = soma(doMesAnterior, "receita");
    const saidasMesAnterior = soma(doMesAnterior, "despesa");
    const receitasTotal = soma(transacoes, "receita");
    const despesasTotal = soma(transacoes, "despesa");
    const variacao = (atual: number, anterior: number) =>
      anterior > 0 ? ((atual - anterior) / anterior) * 100 : null;
    return {
      entradasDia: soma(doDia, "receita"),
      saidasDia: soma(doDia, "despesa"),
      lancamentosDia: doDia.length,
      entradasMes,
      saidasMes,
      resultadoMes: entradasMes - saidasMes,
      lancamentosMes: doMes.length,
      variacaoEntradas: variacao(entradasMes, entradasMesAnterior),
      variacaoSaidas: variacao(saidasMes, saidasMesAnterior),
      receitasTotal,
      despesasTotal,
      saldoAtual: receitasTotal - despesasTotal,
      lancamentosTotal: transacoes.length,
      percentualDespesasTotal: receitasTotal > 0 ? (despesasTotal / receitasTotal) * 100 : 0,
    };
  }, [transacoes, timezone, monthKey]);

  const {
    transacoesFiltradas,
    totalReceitas,
    totalDespesas,
    saldoPeriodo,
    percentualDespesas,
  } = processedData;

  // Função para obter ícone da categoria
  const obterIconeCategoria = (
    categoria: string,
    tipo: "receita" | "despesa"
  ) => {
    const icones: {
      [key: string]: React.ComponentType<{ className?: string }>;
    } = {
      Salário: DollarSign,
      Freelances: DollarSign,
      Investimentos: Investment,
      Moradia: Home,
      Alimentação: Utensils,
      Transporte: Car,
      default: tipo === "receita" ? DollarSign : TrendingDown,
    };
    return icones[categoria] || icones.default;
  };

  // Função para obter cor da categoria baseada na cor real da categoria
  const obterCorCategoria = (
    categoriaObj: { cor?: string } | null | undefined,
    tipo: "receita" | "despesa"
  ) => {
    if (categoriaObj?.cor) {
      // Converter cor hex para classe Tailwind ou usar a cor diretamente
      return "bg-primary"; // Usar cor do design system
    }

    const cores: { [key: string]: string } = {
      default: tipo === "receita" ? "bg-green-500" : "bg-red-500",
    };
    return cores.default;
  };

  // Cálculos adicionais
  const despesasPendentes = totalDespesas * 0.1; // Estimativa

  // Itens com estoque baixo (usar nomes corretos das propriedades)
  const itensEstoqueBaixo = itensMercado.filter(
    (item) => item.status === "estoque_baixo" || item.status === "sem_estoque"
  );

  // Dívidas vencidas (usar nomes corretos das propriedades)
  const dividasVencidas = dividas.filter(
    (divida) => divida.status === "vencida"
  );
  const totalDividasVencidas = dividasVencidas.reduce(
    (total, divida) => total + Number(divida.valor_restante),
    0
  );

  // Preparar transações para exibição (últimas 5)
  const transacoesParaExibicao = transacoesFiltradas
    .slice(0, 5)
    .map((transacao) => ({
      id: transacao.id,
      description: transacao.descricao,
      date: formatarData(transacao.data),
      category: transacao.categorias?.nome || "Sem categoria",
      categoryColor: obterCorCategoria(transacao.categorias, transacao.tipo),
      amount: `${transacao.tipo === "receita" ? "+" : "-"}R$ ${Number(
        transacao.valor
      ).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
      type: transacao.tipo === "receita" ? "income" : "expense",
      icon: obterIconeCategoria(
        transacao.categorias?.nome || "default",
        transacao.tipo
      ),
    }));

  const user = {
    // Prioridade: nome da empresa em Configurações; depois o nome do usuário.
    name: identity?.company_name || identity?.name || profile?.name || "Usuário",
    getCurrentPeriod: () => {
      switch (selectedPeriod) {
        case "dia":
          return formatarData(getDataAtual(timezone));
        case "semana":
          return `Semana de ${formatarData(getPrimeiroDiaSemana(timezone))}`;
        case "mes":
        case "mês":
          return monthLabel;
        case "ano":
          return currentYearKey(timezone);
        default:
          return "Período atual";
      }
    },
  };

  const formatPercent = (value: number | null) =>
    value === null ? null : `${value >= 0 ? "+" : ""}${value.toFixed(1)}% vs. mês anterior`;

  // Linha 1: fluxo de caixa do MÊS ATUAL (o que entrou, o que saiu, resultado)
  // e o saldo atual do caixa (todo o histórico).
  const monthStats = [
    {
      title: "Saldo atual do caixa",
      value: cashFlow.saldoAtual,
      subtitle: `${cashFlow.lancamentosTotal} lançamento(s) em todo o período`,
      icon: Wallet,
      highlight: true,
      tone: cashFlow.saldoAtual >= 0 ? "positive" : "negative",
    },
    {
      title: "Entradas do dia",
      value: cashFlow.entradasDia,
      subtitle: `${todayLongLabel(timezone)}`,
      icon: ArrowDownCircle,
      tone: "positive",
    },
    {
      title: "Saídas do dia",
      value: cashFlow.saidasDia,
      subtitle: `${cashFlow.lancamentosDia} lançamento(s) hoje`,
      icon: ArrowUpCircle,
      tone: "negative",
    },
    {
      title: `Entradas de ${monthLabel}`,
      value: cashFlow.entradasMes,
      change: formatPercent(cashFlow.variacaoEntradas),
      icon: ArrowDownCircle,
      tone: "positive",
    },
    {
      title: `Saídas de ${monthLabel}`,
      value: cashFlow.saidasMes,
      change: formatPercent(cashFlow.variacaoSaidas),
      icon: ArrowUpCircle,
      tone: "negative",
    },
    {
      title: `Resultado de ${monthLabel}`,
      value: cashFlow.resultadoMes,
      subtitle: `${cashFlow.lancamentosMes} lançamento(s) no mês`,
      icon: Scale,
      tone: cashFlow.resultadoMes >= 0 ? "positive" : "negative",
    },
  ];

  // Linha 2: todo o período.
  const allTimeStats = [
    {
      title: "Receitas de todo o período",
      value: cashFlow.receitasTotal,
      icon: TrendingUp,
      tone: "positive",
    },
    {
      title: "Despesas de todo o período",
      value: cashFlow.despesasTotal,
      icon: TrendingDown,
      tone: "negative",
    },
    {
      title: "Saldo de todo o período",
      value: cashFlow.saldoAtual,
      icon: DollarSign,
      tone: cashFlow.saldoAtual >= 0 ? "positive" : "negative",
    },
    {
      title: "Despesas/Receitas",
      value: cashFlow.percentualDespesasTotal,
      percent: true,
      badge: "Saúde Financeira",
      badgeType:
        cashFlow.percentualDespesasTotal < 80
          ? "good"
          : cashFlow.percentualDespesasTotal < 90
            ? "warning"
            : "bad",
      badgeStatus:
        cashFlow.percentualDespesasTotal < 80
          ? "Bom"
          : cashFlow.percentualDespesasTotal < 90
            ? "Regular"
            : "Ruim",
      icon: cashFlow.percentualDespesasTotal < 80 ? TrendingUp : TrendingDown,
      tone: "neutral",
    },
  ];

  const renderStatCard = (stat: any, index: number) => {
    const isHighlight = Boolean(stat.highlight);
    const toneClass =
      stat.tone === "positive" ? "text-green-600" : stat.tone === "negative" ? "text-red-600" : "text-gray-600";
    return (
      <Card
        key={`${stat.title}-${index}`}
        className={`p-4 md:p-6 transition-transform duration-200 hover:-translate-y-1 ${
          isHighlight
            ? "bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20 shadow-lg relative overflow-hidden"
            : ""
        }`}
      >
        {isHighlight && (
          <div className="absolute top-0 right-0 w-16 h-16 bg-gradient-to-br from-primary/10 to-transparent rounded-bl-full -mr-8 -mt-8" />
        )}
        <div className="space-y-2 relative z-10">
          <div className="flex items-center justify-between">
            <p className={`text-xs md:text-sm ${isHighlight ? "font-semibold text-primary" : "text-gray-600"}`}>
              {stat.title}
            </p>
            {stat.icon && <stat.icon className={`w-4 h-4 ${toneClass}`} />}
          </div>
          <AnimatedNumber
            value={Number(stat.value || 0)}
            formatFn={(val) =>
              stat.percent
                ? `${val.toFixed(1)}%`
                : val.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
            }
            className={`font-bold block ${
              isHighlight ? "text-2xl md:text-3xl text-gray-900" : `text-lg md:text-2xl ${stat.percent ? "text-gray-900" : toneClass}`
            }`}
          />
          {stat.subtitle && <p className="text-xs md:text-sm text-gray-500">{stat.subtitle}</p>}
          {stat.change && (
            <p className={`text-xs md:text-sm ${String(stat.change).startsWith("+") ? "text-green-600" : "text-red-600"}`}>
              {stat.change}
            </p>
          )}
          {stat.badge && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">{stat.badge}</span>
              <span
                className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                  stat.badgeType === "good"
                    ? "bg-green-100 text-green-800"
                    : stat.badgeType === "warning"
                      ? "bg-wa-green-light text-wa-green-dark"
                      : "bg-red-100 text-red-800"
                }`}
              >
                <div
                  className={`w-2 h-2 rounded-full mr-1 ${
                    stat.badgeType === "good" ? "bg-green-500" : stat.badgeType === "warning" ? "bg-wa-green" : "bg-red-500"
                  }`}
                ></div>
                {stat.badgeStatus}
              </span>
            </div>
          )}
        </div>
      </Card>
    );
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6 md:mb-8">
          <div className="flex items-center space-x-4">
            <div className="bg-wa-green rounded-full p-2 md:p-3">
              <span className="text-white font-bold text-lg md:text-xl">
                {profile?.name ? profile.name.charAt(0).toUpperCase() : "U"}
              </span>
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-gray-900">
                Olá, {user.name}
              </h1>
              <p className="text-sm md:text-base text-gray-600">
                {todayLongLabel(timezone)}
                {selectedPeriod !== "dia" && selectedPeriod !== "mês" && selectedPeriod !== "mes"
                  ? ` · ${user.getCurrentPeriod()}`
                  : ""}
              </p>
            </div>
          </div>
          <div className="w-full sm:w-auto">
            <Tabs
              value={selectedPeriod}
              onValueChange={setSelectedPeriod}
              className="w-full sm:w-auto"
            >
              <TabsList className="w-full sm:w-auto grid grid-cols-4 sm:flex">
                <TabsTrigger value="dia" className="text-sm">
                  Dia
                </TabsTrigger>
                <TabsTrigger value="semana" className="text-sm">
                  Semana
                </TabsTrigger>
                <TabsTrigger value="mês" className="text-sm">
                  Mês
                </TabsTrigger>
                <TabsTrigger value="ano" className="text-sm">
                  Ano
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>

        {/* Smart Insight Card */}
        {loadingTransacoes ? (
          <Skeleton className="w-full h-32 rounded-xl mb-8" />
        ) : (
          <SmartInsightCard transacoes={transacoes} loading={loadingTransacoes} />
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <Button
            onClick={() => setIsNovaReceitaOpen(true)}
            className="h-14 text-lg bg-green-600 hover:bg-green-700 shadow-sm hover:shadow-md transition-all duration-200"
          >
            <Plus className="w-6 h-6 mr-2" />
            Nova Receita
          </Button>
          <Button
            onClick={() => setIsNovaDespesaOpen(true)}
            className="h-14 text-lg bg-red-600 hover:bg-red-700 shadow-sm hover:shadow-md transition-all duration-200"
          >
            <Plus className="w-6 h-6 mr-2" />
            Nova Despesa
          </Button>
          <Button
            variant="outline"
            className="h-14 text-lg border-2 hover:bg-gray-50 text-gray-700 shadow-sm hover:shadow-md transition-all duration-200"
            onClick={() => navigate("/relatorios")}
          >
            <FileDown className="w-6 h-6 mr-2" />
            Gerar Relatório
          </Button>
        </div>

        {/* Núcleo Financeiro: abas */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-6">
          <TabsList className="w-full grid grid-cols-5 sm:w-auto sm:inline-flex mb-4">
            <TabsTrigger value="fluxo">Fluxo de Caixa</TabsTrigger>
            <TabsTrigger value="recebimentos">Recebimentos</TabsTrigger>
            <TabsTrigger value="despesas">Despesas</TabsTrigger>
            <TabsTrigger value="categorias">Categorias</TabsTrigger>
            <TabsTrigger value="extrato">Extrato</TabsTrigger>
          </TabsList>

          <TabsContent value="fluxo" className="mt-0">
        {/* Fluxo de caixa do mês atual */}
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg md:text-xl font-bold text-gray-900">Fluxo de caixa</h2>
          <span className="text-xs text-gray-500">Hoje e mês atual ({monthLabel}) · fuso {timezone}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 md:gap-6 mb-6 md:mb-8">
          {loadingTransacoes
            ? Array(monthStats.length).fill(0).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)
            : monthStats.map(renderStatCard)}
        </div>

        {/* Todo o período */}
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg md:text-xl font-bold text-gray-900">Todo o período</h2>
          <span className="text-xs text-gray-500">Receitas, despesas e saldo acumulados desde o início</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-6 md:mb-8">
          {loadingTransacoes
            ? Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)
            : allTimeStats.map(renderStatCard)}
        </div>

        {/* Financeiro do CRM: faturas, funil e vendas da EMPRESA */}
        {crmSummary && (
          <div className="mb-6 md:mb-8">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg md:text-xl font-bold text-gray-900">
                💼 Financeiro do CRM (empresa)
              </h2>
              <span className="text-xs text-gray-500">
                Faturas, funil de vendas e catálogo em tempo real
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
              <Card className="p-4 md:p-6">
                <p className="text-xs md:text-sm text-gray-600">A receber (faturas abertas)</p>
                <span className="font-bold text-gray-900 block text-lg md:text-2xl">
                  {formatBRL(crmSummary.faturas.abertas.valor)}
                </span>
                <p className="text-xs md:text-sm text-gray-600">
                  {crmSummary.faturas.abertas.count} fatura(s) aberta(s)
                </p>
              </Card>
              <Card className="p-4 md:p-6">
                <p className="text-xs md:text-sm text-gray-600">Recebido no mês (baixas)</p>
                <span className="font-bold text-green-700 block text-lg md:text-2xl">
                  {formatBRL(crmSummary.faturas.recebidoMes)}
                </span>
                <p className="text-xs md:text-sm text-gray-600">
                  Total recebido: {formatBRL(crmSummary.faturas.pagas.valorPago)} em {crmSummary.faturas.pagas.count} fatura(s)
                </p>
              </Card>
              <Card className={`p-4 md:p-6 ${crmSummary.faturas.vencidas.count > 0 ? "border-red-200 bg-red-50/50" : ""}`}>
                <p className="text-xs md:text-sm text-gray-600">Faturas vencidas</p>
                <span className={`font-bold block text-lg md:text-2xl ${crmSummary.faturas.vencidas.count > 0 ? "text-red-600" : "text-gray-900"}`}>
                  {formatBRL(crmSummary.faturas.vencidas.valor)}
                </span>
                <p className="text-xs md:text-sm text-gray-600">
                  {crmSummary.faturas.vencidas.count} fatura(s) vencida(s)
                </p>
              </Card>
              <Card className="p-4 md:p-6">
                <p className="text-xs md:text-sm text-gray-600">Valor no funil de vendas</p>
                <span className="font-bold text-blue-700 block text-lg md:text-2xl">
                  {formatBRL(crmSummary.funil.abertas.valor)}
                </span>
                <p className="text-xs md:text-sm text-gray-600">
                  {crmSummary.funil.abertas.count} oportunidade(s) aberta(s)
                </p>
              </Card>
              <Card className="p-4 md:p-6">
                <p className="text-xs md:text-sm text-gray-600">Vendas ganhas no mês</p>
                <span className="font-bold text-green-700 block text-lg md:text-2xl">
                  {formatBRL(crmSummary.funil.ganhasMes.valor)}
                </span>
                <p className="text-xs md:text-sm text-gray-600">
                  {crmSummary.funil.ganhasMes.count} venda(s) — total histórico {formatBRL(crmSummary.funil.ganhas.valor)}
                </p>
              </Card>
              <Card className="p-4 md:p-6">
                <p className="text-xs md:text-sm text-gray-600">Leads convertidos</p>
                <span className="font-bold text-gray-900 block text-lg md:text-2xl">
                  {crmSummary.leadsConvertidos.count}
                </span>
                <p className="text-xs md:text-sm text-gray-600">
                  Compras: {formatBRL(crmSummary.leadsConvertidos.valorCompras)}
                </p>
              </Card>
              <Card className="p-4 md:p-6">
                <p className="text-xs md:text-sm text-gray-600">Catálogo</p>
                <span className="font-bold text-gray-900 block text-lg md:text-2xl">
                  {crmSummary.catalogo.produtos + crmSummary.catalogo.servicos}
                </span>
                <p className="text-xs md:text-sm text-gray-600">
                  {crmSummary.catalogo.produtos} produto(s) e {crmSummary.catalogo.servicos} serviço(s)
                </p>
              </Card>
              <Card className="p-4 md:p-6">
                <p className="text-xs md:text-sm text-gray-600">Faturas no total</p>
                <span className="font-bold text-gray-900 block text-lg md:text-2xl">
                  {crmSummary.faturas.total}
                </span>
                <p className="text-xs md:text-sm text-gray-600">
                  {crmSummary.funil.perdidas.count} oportunidade(s) perdida(s)
                </p>
              </Card>
            </div>
          </div>
        )}

        {/* Charts & Goals Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          <div className="lg:col-span-2">
            <CashFlowChart transacoes={transacoes} loading={loadingTransacoes} />
          </div>
          <div className="space-y-6">
            <FinancialGoalProgress />
            <CategoryChart transacoes={transacoes} loading={loadingTransacoes} />
          </div>
        </div>

        {/* Recent Transactions */}
        <EnhancedTransactionList
          transactions={transacoesFiltradas}
          onViewAll={() => navigate("/transacoes")}
        />

        {/* Alert Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6 mb-6 md:mb-8">
          {/* Estoque Baixo Card */}
          <Card className="p-4 md:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-3">
                <div className="bg-red-100 rounded-full p-2 md:p-3">
                  <Package className="w-5 h-5 md:w-6 md:h-6 text-red-600" />
                </div>
                <div>
                  <h3 className="text-base md:text-lg font-bold text-gray-900">
                    Estoque Baixo
                  </h3>
                  <p className="text-xs md:text-sm text-gray-600">
                    {itensEstoqueBaixo.length} item
                    {itensEstoqueBaixo.length !== 1 ? "s" : ""} precisa
                    {itensEstoqueBaixo.length === 1 ? "" : "m"} de atenção
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                className="text-wa-green hover:text-wa-green-dark text-sm"
                onClick={() => navigate("/mercado")}
              >
                Ver todos
              </Button>
            </div>
            <div className="space-y-3">
              {itensEstoqueBaixo.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-3 rounded-lg bg-red-50 border border-red-100"
                >
                  <div className="flex items-center space-x-3">
                    <div
                      className={`w-2 h-2 rounded-full ${item.status === "sem_estoque"
                        ? "bg-red-600"
                        : "bg-yellow-500"
                        }`}
                    ></div>
                    <div>
                      <p className="text-xs md:text-sm font-medium text-gray-900">
                        {item.descricao}
                      </p>
                      <p className="text-xs text-gray-600">
                        {item.quantidade_atual}/{item.quantidade_ideal}{" "}
                        {item.unidade_medida}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-1 rounded text-xs font-medium ${item.status === "sem_estoque"
                      ? "bg-red-100 text-red-800"
                      : "bg-yellow-100 text-yellow-800"
                      }`}
                  >
                    {item.status === "sem_estoque"
                      ? "Sem estoque"
                      : "Estoque baixo"}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          {/* Dívidas Vencidas Card */}
          <Card className="p-4 md:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-3">
                <div className="bg-red-100 rounded-full p-2 md:p-3">
                  <CreditCard className="w-5 h-5 md:w-6 md:h-6 text-red-600" />
                </div>
                <div>
                  <h3 className="text-base md:text-lg font-bold text-gray-900">
                    Dívidas Vencidas
                  </h3>
                  <p className="text-xs md:text-sm text-gray-600">
                    R${" "}
                    {totalDividasVencidas.toLocaleString("pt-BR", {
                      minimumFractionDigits: 2,
                    })}{" "}
                    em {dividasVencidas.length} dívida
                    {dividasVencidas.length !== 1 ? "s" : ""}
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                className="text-wa-green hover:text-wa-green-dark text-sm"
                onClick={() => navigate("/dividas")}
              >
                Ver todas
              </Button>
            </div>
            <div className="space-y-3">
              {dividasVencidas.slice(0, 3).map((divida) => (
                <div
                  key={divida.id}
                  className="flex items-center justify-between p-3 rounded-lg bg-red-50 border border-red-100"
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-2 h-2 bg-red-600 rounded-full"></div>
                    <div>
                      <p className="text-xs md:text-sm font-medium text-gray-900">
                        {divida.descricao}
                      </p>
                      <p className="text-xs text-gray-600">
                        Venc: {formatarData(divida.data_vencimento)}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs md:text-sm font-bold text-red-600">
                    R${" "}
                    {divida.valor_restante.toLocaleString("pt-BR", {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Veículos Card */}
        <Card className="p-4 md:p-6">
          <div className="flex items-center justify-between mb-4 md:mb-6">
            <h2 className="text-lg md:text-xl font-bold text-gray-900 flex items-center">
              <Car className="w-4 h-4 md:w-5 md:h-5 mr-2 text-wa-green" />
              Meus Veículos
            </h2>
            <Button
              variant="ghost"
              className="text-wa-green hover:text-wa-green-dark text-sm"
              onClick={() => navigate("/veiculos")}
            >
              Ver todos
            </Button>
          </div>
          <div className="space-y-3 md:space-y-4">
            {loadingVeiculos ? (
              <div className="text-center py-4 text-sm md:text-base text-gray-500">
                Carregando veículos...
              </div>
            ) : veiculos.length > 0 ? (
              veiculos.map((veiculo) => (
                <div
                  key={veiculo.id}
                  className="flex items-center justify-between p-3 md:p-4 rounded-lg border border-gray-100 hover:bg-gray-50"
                >
                  <div className="flex items-center space-x-3 md:space-x-4">
                    <div className="p-2 rounded-lg bg-wa-green bg-opacity-20">
                      <Car className="w-4 h-4 md:w-5 md:h-5 text-wa-green" />
                    </div>
                    <div>
                      <p className="text-sm md:text-base font-medium text-gray-900">
                        {veiculo.marca} {veiculo.modelo}
                      </p>
                      <p className="text-xs md:text-sm text-gray-600">
                        {veiculo.ano} • {veiculo.quilometragem.toLocaleString()}{" "}
                        km
                      </p>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6 md:py-8 text-sm md:text-base text-gray-500">
                Nenhum veículo cadastrado ainda.
              </div>
            )}
          </div>
        </Card>
          </TabsContent>

          <TabsContent value="recebimentos" className="mt-0">
            <MovimentacoesTab
              tipo="receita"
              transacoes={transacoes}
              loading={loadingTransacoes}
              timezone={timezone}
              monthLabel={monthLabel}
              onAdd={() => setIsNovaReceitaOpen(true)}
            />
          </TabsContent>

          <TabsContent value="despesas" className="mt-0">
            <MovimentacoesTab
              tipo="despesa"
              transacoes={transacoes}
              loading={loadingTransacoes}
              timezone={timezone}
              monthLabel={monthLabel}
              onAdd={() => setIsNovaDespesaOpen(true)}
            />
          </TabsContent>

          <TabsContent value="categorias" className="mt-0">
            <CategoriasTab />
          </TabsContent>

          <TabsContent value="extrato" className="mt-0">
            <ExtratoTab
              transacoes={transacoes}
              loading={loadingTransacoes}
              timezone={timezone}
              monthLabel={monthLabel}
            />
          </TabsContent>
        </Tabs>
      </div>

      <NovaReceitaModal
        isOpen={isNovaReceitaOpen}
        onClose={() => setIsNovaReceitaOpen(false)}
      />

      <NovaDespesaModal
        isOpen={isNovaDespesaOpen}
        onClose={() => setIsNovaDespesaOpen(false)}
      />
    </DashboardLayout>
  );
};

export default Dashboard;
