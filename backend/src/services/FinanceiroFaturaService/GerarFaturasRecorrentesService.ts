import { Op } from "sequelize";
import FinanceiroFatura from "../../models/FinanceiroFatura";
import CreateFinanceiroFaturaService from "./CreateFinanceiroFaturaService";
import logger from "../../utils/logger";

// Recorrência automática de faturas: o cron diário gera o PRÓXIMO ciclo de
// cada fatura recorrente (autoGerar=true, ativa) 3 DIAS ANTES do vencimento.
// proximaGerada marca o ciclo já renovado (idempotência — o cron pode rodar
// quantas vezes for preciso sem duplicar).

const CYCLE_DAYS: Record<string, { days?: number; months?: number }> = {
  semanal: { days: 7 },
  mensal: { months: 1 },
  trimestral: { months: 3 },
  anual: { months: 12 }
};

const addCycle = (date: Date, tipo: string): Date => {
  const next = new Date(date);
  const cycle = CYCLE_DAYS[tipo];
  if (!cycle) return next;
  if (cycle.days) next.setDate(next.getDate() + cycle.days);
  if (cycle.months) next.setMonth(next.getMonth() + cycle.months);
  return next;
};

export const gerarFaturasRecorrentes = async (): Promise<number> => {
  const threeDaysAhead = new Date();
  threeDaysAhead.setDate(threeDaysAhead.getDate() + 3);

  // Candidatas: recorrentes com renovação automática, ainda não renovadas,
  // vencendo em até 3 dias (ou já vencidas sem renovação gerada)
  const candidates = await FinanceiroFatura.findAll({
    where: {
      autoGerar: true,
      ativa: true,
      proximaGerada: false,
      tipoRecorrencia: { [Op.in]: Object.keys(CYCLE_DAYS) },
      status: { [Op.in]: ["aberta", "paga", "vencida"] },
      dataVencimento: { [Op.lte]: threeDaysAhead }
    },
    limit: 200
  });

  let generated = 0;

  for (const fatura of candidates) {
    try {
      // Respeita limite de ciclos/data fim quando configurados
      if (fatura.quantidadeCiclos && fatura.cicloAtual >= fatura.quantidadeCiclos) {
        await fatura.update({ proximaGerada: true });
        continue;
      }

      const nextDueDate = addCycle(new Date(fatura.dataVencimento), fatura.tipoRecorrencia);
      if (fatura.dataFim && nextDueDate > new Date(fatura.dataFim)) {
        await fatura.update({ proximaGerada: true });
        continue;
      }

      await CreateFinanceiroFaturaService({
        companyId: fatura.companyId,
        clientId: fatura.clientId || null,
        leadId: fatura.leadId || null,
        descricao: fatura.descricao,
        valor: Number(fatura.valor),
        status: "aberta",
        dataVencimento: nextDueDate,
        tipoReferencia: fatura.tipoReferencia,
        referenciaId: fatura.referenciaId,
        tipoRecorrencia: fatura.tipoRecorrencia,
        quantidadeCiclos: fatura.quantidadeCiclos,
        cicloAtual: (fatura.cicloAtual || 1) + 1,
        dataInicio: fatura.dataInicio,
        dataFim: fatura.dataFim,
        ativa: true,
        observacoes: fatura.observacoes,
        paymentProvider: (fatura.paymentProvider as any) || null,
        projectId: fatura.projectId,
        formaPagamento: (fatura.formaPagamento as any) || null,
        autoGerar: true
      });

      await fatura.update({ proximaGerada: true });
      generated += 1;
    } catch (err: any) {
      logger.error(
        `[FaturaRecorrente] falha ao renovar fatura #${fatura.id}: ${err?.message}`
      );
    }
  }

  if (generated > 0) {
    logger.info(`[FaturaRecorrente] ${generated} fatura(s) renovada(s) automaticamente`);
  }

  return generated;
};

export default gerarFaturasRecorrentes;
