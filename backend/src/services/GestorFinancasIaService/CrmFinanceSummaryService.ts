import { Op, fn, col } from "sequelize";
import FinanceiroFatura from "../../models/FinanceiroFatura";
import Opportunity from "../../models/Opportunity";
import CrmLead from "../../models/CrmLead";
import Produto from "../../models/Produto";
import Servico from "../../models/Servico";

// Resumo financeiro do CRM para o Gestor Financeiro IA (dashboard + contexto
// do chat). SEGURANÇA/MULTI-TENANT: toda query é escopada por companyId vindo
// do token (nunca do cliente) e usa apenas agregados/atributos mínimos.

export interface CrmFinanceSummary {
  faturas: {
    total: number;
    abertas: { count: number; valor: number };
    pagas: { count: number; valor: number; valorPago: number };
    vencidas: { count: number; valor: number };
    recorrentes: { count: number; valor: number };
    recebidoMes: number;
    geradasMes: { count: number; valor: number };
    somaGeral: number;
  };
  pagamentosRecentes: Array<{
    id: number;
    descricao: string;
    valorPago: number;
    dataPagamento: string | null;
  }>;
  funil: {
    abertas: { count: number; valor: number };
    ganhas: { count: number; valor: number };
    ganhasMes: { count: number; valor: number };
    perdidas: { count: number };
  };
  leadsConvertidos: { count: number; valorCompras: number };
  catalogo: { produtos: number; servicos: number };
}

const num = (value: any): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

// Início do mês atual NO FUSO DO USUÁRIO (ex.: America/Sao_Paulo). O servidor
// roda em UTC; sem isso, no dia 1 às 22h em Brasília o "mês atual" já seria
// o mês seguinte.
export const startOfMonthInTimezone = (timezone?: string | null): Date => {
  const tz = String(timezone || "America/Sao_Paulo");
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date());
    const get = (type: string) => Number(parts.find(part => part.type === type)?.value || 0);
    // Meia-noite local do dia 1 convertida para UTC: pega o instante "agora"
    // visto no fuso e subtrai o que já passou do mês.
    const localNow = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    const localStart = Date.UTC(get("year"), get("month") - 1, 1, 0, 0, 0);
    return new Date(Date.now() - (localNow - localStart));
  } catch {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
};

export const getCrmFinanceSummary = async (
  companyId: number,
  timezone?: string | null
): Promise<CrmFinanceSummary> => {
  const startOfMonth = startOfMonthInTimezone(timezone);

  const [
    faturasPorStatus,
    recorrentesRow,
    recebidoMesRow,
    geradasMesRow,
    pagamentosRecentes,
    funilPorStatus,
    ganhasMesRow,
    leadsConvertidosRow,
    produtosCount,
    servicosCount
  ] = await Promise.all([
    FinanceiroFatura.findAll({
      where: { companyId },
      attributes: [
        "status",
        [fn("COUNT", col("id")), "count"],
        [fn("SUM", col("valor")), "valor"],
        [fn("SUM", col("valor_pago")), "valorPago"]
      ],
      group: ["status"],
      raw: true
    }) as any,
    FinanceiroFatura.findOne({
      where: {
        companyId,
        tipoRecorrencia: { [Op.notIn]: ["unica"] },
        status: { [Op.ne]: "cancelada" }
      },
      attributes: [
        [fn("COUNT", col("id")), "count"],
        [fn("SUM", col("valor")), "valor"]
      ],
      raw: true
    }) as any,
    FinanceiroFatura.findOne({
      where: {
        companyId,
        status: "paga",
        dataPagamento: { [Op.gte]: startOfMonth }
      },
      attributes: [[fn("SUM", col("valor_pago")), "valorPago"]],
      raw: true
    }) as any,
    FinanceiroFatura.findOne({
      where: {
        companyId,
        createdAt: { [Op.gte]: startOfMonth },
        status: { [Op.ne]: "cancelada" }
      },
      attributes: [
        [fn("COUNT", col("id")), "count"],
        [fn("SUM", col("valor")), "valor"]
      ],
      raw: true
    }) as any,
    FinanceiroFatura.findAll({
      where: { companyId, status: "paga" },
      attributes: ["id", "descricao", "valorPago", "dataPagamento"],
      order: [["dataPagamento", "DESC"]],
      limit: 5,
      raw: true
    }) as any,
    Opportunity.findAll({
      where: { companyId },
      attributes: [
        "status",
        [fn("COUNT", col("id")), "count"],
        [fn("SUM", col("value")), "valor"]
      ],
      group: ["status"],
      raw: true
    }) as any,
    Opportunity.findOne({
      // Não há coluna "wonAt": usamos updatedAt como aproximação do fechamento
      where: {
        companyId,
        status: "WON",
        updatedAt: { [Op.gte]: startOfMonth }
      },
      attributes: [
        [fn("COUNT", col("id")), "count"],
        [fn("SUM", col("value")), "valor"]
      ],
      raw: true
    }) as any,
    CrmLead.findOne({
      where: {
        companyId,
        status: { [Op.in]: ["convertido", "won", "converted"] }
      },
      attributes: [
        [fn("COUNT", col("id")), "count"],
        [fn("SUM", col("purchase_value")), "valorCompras"]
      ],
      raw: true
    }) as any,
    Produto.count({ where: { companyId } }),
    Servico.count({ where: { companyId } })
  ]);

  const byStatus = (status: string) =>
    (faturasPorStatus as any[]).find(row => row.status === status) || {};
  const funilStatus = (status: string) =>
    (funilPorStatus as any[]).find(row => row.status === status) || {};

  const abertas = byStatus("aberta");
  const pagas = byStatus("paga");
  const vencidas = byStatus("vencida");

  return {
    faturas: {
      total: (faturasPorStatus as any[]).reduce(
        (acc, row) => acc + num(row.count),
        0
      ),
      abertas: { count: num(abertas.count), valor: num(abertas.valor) },
      pagas: {
        count: num(pagas.count),
        valor: num(pagas.valor),
        valorPago: num(pagas.valorPago)
      },
      vencidas: { count: num(vencidas.count), valor: num(vencidas.valor) },
      recorrentes: {
        count: num(recorrentesRow?.count),
        valor: num(recorrentesRow?.valor)
      },
      recebidoMes: num(recebidoMesRow?.valorPago),
      geradasMes: {
        count: num(geradasMesRow?.count),
        valor: num(geradasMesRow?.valor)
      },
      // Soma geral: tudo que foi emitido (aberto + vencido) + recebido
      somaGeral:
        num(abertas.valor) + num(vencidas.valor) + num(pagas.valorPago)
    },
    pagamentosRecentes: (pagamentosRecentes as any[]).map(row => ({
      id: row.id,
      descricao: row.descricao,
      valorPago: num(row.valorPago),
      dataPagamento: row.dataPagamento
        ? new Date(row.dataPagamento).toISOString()
        : null
    })),
    funil: {
      abertas: {
        count: num(funilStatus("OPEN").count),
        valor: num(funilStatus("OPEN").valor)
      },
      ganhas: {
        count: num(funilStatus("WON").count),
        valor: num(funilStatus("WON").valor)
      },
      ganhasMes: {
        count: num(ganhasMesRow?.count),
        valor: num(ganhasMesRow?.valor)
      },
      perdidas: { count: num(funilStatus("LOST").count) }
    },
    leadsConvertidos: {
      count: num(leadsConvertidosRow?.count),
      valorCompras: num(leadsConvertidosRow?.valorCompras)
    },
    catalogo: { produtos: produtosCount, servicos: servicosCount }
  };
};

const money = (value: number) =>
  `R$ ${value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;

// Bloco compacto em PT-BR injetado no prompt do chat do Gestor Financeiro IA
// — assim a IA "conversa" com faturas, baixas, funil, vendas e catálogo.
export const buildCrmFinanceContext = (summary: CrmFinanceSummary): string => {
  const lines = [
    "### DADOS FINANCEIROS REAIS DA EMPRESA (CRM — use-os nas respostas):",
    `- Faturas: ${summary.faturas.total} no total | Abertas (a receber): ${summary.faturas.abertas.count} somando ${money(summary.faturas.abertas.valor)} | Vencidas: ${summary.faturas.vencidas.count} somando ${money(summary.faturas.vencidas.valor)} | Pagas: ${summary.faturas.pagas.count} somando ${money(summary.faturas.pagas.valorPago)} recebidos`,
    `- Recebido no mês atual (baixas em faturas): ${money(summary.faturas.recebidoMes)}`,
    `- Funil de vendas: ${summary.funil.abertas.count} oportunidades abertas somando ${money(summary.funil.abertas.valor)} | Vendas GANHAS: ${summary.funil.ganhas.count} somando ${money(summary.funil.ganhas.valor)} (no mês: ${summary.funil.ganhasMes.count} somando ${money(summary.funil.ganhasMes.valor)}) | Perdidas: ${summary.funil.perdidas.count}`,
    `- Leads convertidos em clientes: ${summary.leadsConvertidos.count} (valor de compras: ${money(summary.leadsConvertidos.valorCompras)})`,
    `- Catálogo: ${summary.catalogo.produtos} produtos e ${summary.catalogo.servicos} serviços cadastrados`
  ];

  if (summary.pagamentosRecentes.length) {
    lines.push(
      `- Últimos pagamentos recebidos: ${summary.pagamentosRecentes
        .map(
          payment =>
            `${payment.descricao} (${money(payment.valorPago)}${payment.dataPagamento ? ` em ${new Date(payment.dataPagamento).toLocaleDateString("pt-BR")}` : ""})`
        )
        .join("; ")}`
    );
  }

  return lines.join("\n");
};
