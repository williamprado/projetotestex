import { reindexCompanyKnowledgeSource } from "../services/CompanyKnowledgeService/CompanyKnowledgeRagService";

export default {
  key: "companyKnowledgeIndexQueue",
  async handle(job: { data: { companyId: number; sourceId: number; sourceUpdatedAt: string }; attemptsMade?: number; opts?: { attempts?: number } }) {
    const attempts = Math.max(1, Number(job.opts?.attempts) || 1);
    const finalAttempt = Number(job.attemptsMade || 0) + 1 >= attempts;
    try {
      await reindexCompanyKnowledgeSource(
        Number(job.data.companyId), Number(job.data.sourceId), new Date(job.data.sourceUpdatedAt), finalAttempt
      );
    } catch (error: any) {
      // Validation/configuration errors will not improve on retry. The service has
      // already persisted a safe failure state; swallow only those known 4xx errors.
      if (Number(error?.statusCode) >= 400 && Number(error?.statusCode) < 500) return;
      throw error;
    }
  }
};
