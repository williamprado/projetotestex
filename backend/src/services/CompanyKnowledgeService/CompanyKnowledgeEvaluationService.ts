import AppError from "../../errors/AppError";
import sequelize from "../../database";
import Company from "../../models/Company";
import CompanyKnowledgeEvaluationCase from "../../models/CompanyKnowledgeEvaluationCase";
import CompanyKnowledgeSource from "../../models/CompanyKnowledgeSource";
import { searchCompanyKnowledgeBySource } from "./CompanyKnowledgeRagService";
import { scoreCompanyKnowledgeRetrieval } from "./CompanyKnowledgeEvaluationMetrics";

const MAX_CASES = 8;
const MAX_EXPECTED_SOURCES = 10;
const TOP_K = 5;

const normalizeExpectedSourceIds = (value: unknown): number[] => {
  if (!Array.isArray(value)) throw new AppError("Selecione ao menos uma fonte esperada.", 400);
  const ids = Array.from(new Set(value.map(Number)));
  if (!ids.length || ids.length > MAX_EXPECTED_SOURCES || ids.some(id => !Number.isSafeInteger(id) || id < 1)) {
    throw new AppError(`Selecione de 1 a ${MAX_EXPECTED_SOURCES} fontes esperadas.`, 400);
  }
  return ids;
};

export const listCompanyKnowledgeEvaluationCases = async (companyId: number) =>
  CompanyKnowledgeEvaluationCase.findAll({
    where: { companyId }, order: [["createdAt", "ASC"], ["id", "ASC"]], limit: MAX_CASES
  });

export const saveCompanyKnowledgeEvaluationCase = async (
  companyId: number,
  input: { id?: number; title?: string; question?: string; expectedSourceIds?: unknown }
) => {
  const question = String(input.question || "").trim();
  const title = String(input.title || "").trim();
  const expectedSourceIds = normalizeExpectedSourceIds(input.expectedSourceIds);
  if (!title || title.length > 255) throw new AppError("Informe um título de até 255 caracteres.", 400);
  if (!question || question.length > 1000) throw new AppError("Informe uma pergunta de até 1.000 caracteres.", 400);

  const activeSources = await CompanyKnowledgeSource.findAll({
    where: { companyId, active: true, id: expectedSourceIds }, attributes: ["id"]
  });
  const foundIds = new Set(activeSources.map(source => Number(source.id)));
  if (expectedSourceIds.some(id => !foundIds.has(id))) {
    throw new AppError("Todas as fontes esperadas precisam estar ativas nesta empresa.", 400);
  }

  if (input.id) {
    const item = await CompanyKnowledgeEvaluationCase.findOne({ where: { id: input.id, companyId } });
    if (!item) throw new AppError("Caso de avaliação não encontrado.", 404);
    await item.update({ title, question, expectedSourceIds });
    return item;
  }

  const transaction = await sequelize.transaction();
  try {
    const company = await Company.findByPk(companyId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!company) throw new AppError("Empresa não encontrada.", 404);
    const count = await CompanyKnowledgeEvaluationCase.count({ where: { companyId }, transaction });
    if (count >= MAX_CASES) throw new AppError(`O limite atual é de ${MAX_CASES} casos de avaliação por empresa.`, 409);
    const created = await CompanyKnowledgeEvaluationCase.create({ companyId, title, question, expectedSourceIds }, { transaction });
    await transaction.commit();
    return created;
  } catch (error) {
    if (!(transaction as any).finished) await transaction.rollback();
    throw error;
  }
};

export const deleteCompanyKnowledgeEvaluationCase = async (companyId: number, caseId: number): Promise<void> => {
  const deleted = await CompanyKnowledgeEvaluationCase.destroy({ where: { id: caseId, companyId } });
  if (!deleted) throw new AppError("Caso de avaliação não encontrado.", 404);
};

export const runCompanyKnowledgeEvaluation = async (companyId: number) => {
  const cases = await listCompanyKnowledgeEvaluationCases(companyId);
  if (!cases.length) throw new AppError("Cadastre ao menos um caso de avaliação antes de executar.", 400);

  const expectedIds = Array.from(new Set(cases.flatMap(item => item.expectedSourceIds || []).map(Number)));
  const activeSources = await CompanyKnowledgeSource.findAll({
    where: { companyId, active: true, id: expectedIds }, attributes: ["id", "title"]
  });
  const sourceById = new Map(activeSources.map(source => [Number(source.id), source.title]));
  const invalid = expectedIds.filter(id => !sourceById.has(id));
  if (invalid.length) throw new AppError("Uma ou mais fontes esperadas foram removidas ou desativadas. Atualize os casos antes de executar.", 409);

  const results: any[] = [];
  let stoppedEarly = false;
  for (const item of cases) {
    let matches: any[];
    try {
      matches = await searchCompanyKnowledgeBySource(companyId, item.question, TOP_K);
    } catch {
      stoppedEarly = true;
      break;
    }
    const expected = (item.expectedSourceIds || []).map(Number);
    const scored = scoreCompanyKnowledgeRetrieval(expected, matches, TOP_K);
    results.push({
      caseId: item.id,
      title: item.title,
      question: item.question,
      expectedSources: expected.map(sourceId => ({ sourceId, title: sourceById.get(sourceId) })),
      retrievedSources: scored.retrievedSources,
      precisionAt5: scored.precision,
      recallAt5: scored.recall,
      reciprocalRank: scored.reciprocalRank,
      ndcgAt5: scored.ndcg
    });
  }

  if (!results.length) throw new AppError("A avaliação não conseguiu executar nenhuma pergunta. Verifique os créditos e a configuração de embeddings.", 502);

  const average = (key: string) => results.reduce((sum, result) => sum + result[key], 0) / results.length;
  return {
    evaluated: results.length,
    completed: !stoppedEarly && results.length === cases.length,
    ...(stoppedEarly ? { warning: "A execução parou por uma falha no serviço de busca. Os resultados parciais não incluem os casos restantes." } : {}),
    topK: TOP_K,
    metrics: {
      precisionAt5: average("precisionAt5"),
      recallAt5: average("recallAt5"),
      meanReciprocalRank: average("reciprocalRank"),
      ndcgAt5: average("ndcgAt5")
    },
    results
  };
};
