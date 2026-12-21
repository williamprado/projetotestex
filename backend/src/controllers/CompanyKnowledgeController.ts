import { Request, Response } from "express";
import AppError from "../errors/AppError";
import {
  deleteCompanyKnowledge,
  listCompanyKnowledge,
  saveCompanyKnowledge,
  uploadCompanyKnowledgePdf,
  uploadCompanyKnowledgeTable
} from "../services/CompanyKnowledgeService/CompanyKnowledgeService";
import { getCompanyKnowledgeIndexStatus, searchCompanyKnowledge } from "../services/CompanyKnowledgeService/CompanyKnowledgeRagService";
import {
  requestCompanyKnowledgeBackfill,
  requestCompanyKnowledgeReindex
} from "../services/CompanyKnowledgeService/CompanyKnowledgeIndexQueueService";
import {
  deleteCompanyKnowledgeEvaluationCase,
  listCompanyKnowledgeEvaluationCases,
  runCompanyKnowledgeEvaluation,
  saveCompanyKnowledgeEvaluationCase
} from "../services/CompanyKnowledgeService/CompanyKnowledgeEvaluationService";
import { importCompanyKnowledgeFromGoogleSheet } from "../services/CompanyKnowledgeService/CompanyKnowledgeGoogleSheetsService";

export const index = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  return res.json(await listCompanyKnowledge(companyId, String(req.query.search || "")));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const saved = await saveCompanyKnowledge(Number(req.user.companyId), req.body || {});
  return res.status(201).json(saved);
};

export const uploadPdf = async (req: Request, res: Response): Promise<Response> => {
  const saved = await uploadCompanyKnowledgePdf(Number(req.user.companyId), req.file);
  return res.status(201).json(saved);
};

export const uploadTable = async (req: Request, res: Response): Promise<Response> => {
  const saved = await uploadCompanyKnowledgeTable(Number(req.user.companyId), req.file);
  return res.status(201).json(saved);
};

export const importGoogleSheet = async (req: Request, res: Response): Promise<Response> => {
  const result = await importCompanyKnowledgeFromGoogleSheet(Number(req.user.companyId), {
    spreadsheet: String(req.body?.spreadsheet || ""),
    sheetName: String(req.body?.sheetName || "")
  });
  return res.status(result.updated ? 200 : 201).json(result);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError("Fonte inválida.", 400);
  return res.json(await saveCompanyKnowledge(Number(req.user.companyId), req.body || {}, id));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError("Fonte inválida.", 400);
  await deleteCompanyKnowledge(Number(req.user.companyId), id);
  return res.status(204).send();
};

export const indexStatus = async (req: Request, res: Response): Promise<Response> =>
  res.json(await getCompanyKnowledgeIndexStatus(Number(req.user.companyId)));

export const backfill = async (req: Request, res: Response): Promise<Response> =>
  res.status(202).json(await requestCompanyKnowledgeBackfill(Number(req.user.companyId)));

export const searchPreview = async (req: Request, res: Response): Promise<Response> => {
  const query = String(req.body?.query || "").trim();
  if (!query || query.length > 1000) throw new AppError("Informe uma pergunta de até 1.000 caracteres.", 400);
  const matches: any[] = await searchCompanyKnowledge(Number(req.user.companyId), query, 5, 30000, "knowledge_preview");
  return res.json(matches.map(match => ({
    sourceId: match.sourceId,
    title: match.title,
    type: match.type,
    url: match.url || null,
    content: String(match.content || "").slice(0, 1800),
    similarity: Number(match.similarity)
  })));
};

export const listEvaluationCases = async (req: Request, res: Response): Promise<Response> =>
  res.json(await listCompanyKnowledgeEvaluationCases(Number(req.user.companyId)));

export const createEvaluationCase = async (req: Request, res: Response): Promise<Response> =>
  res.status(201).json(await saveCompanyKnowledgeEvaluationCase(Number(req.user.companyId), {
    title: req.body?.title,
    question: req.body?.question,
    expectedSourceIds: req.body?.expectedSourceIds
  }));

export const updateEvaluationCase = async (req: Request, res: Response): Promise<Response> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError("Caso de avaliação inválido.", 400);
  return res.json(await saveCompanyKnowledgeEvaluationCase(Number(req.user.companyId), { ...(req.body || {}), id }));
};

export const removeEvaluationCase = async (req: Request, res: Response): Promise<Response> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError("Caso de avaliação inválido.", 400);
  await deleteCompanyKnowledgeEvaluationCase(Number(req.user.companyId), id);
  return res.status(204).send();
};

export const runEvaluation = async (req: Request, res: Response): Promise<Response> =>
  res.json(await runCompanyKnowledgeEvaluation(Number(req.user.companyId)));

export const reindex = async (req: Request, res: Response): Promise<Response> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError("Fonte inválida.", 400);
  return res.status(202).json(await requestCompanyKnowledgeReindex(Number(req.user.companyId), id));
};
