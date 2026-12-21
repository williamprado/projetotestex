export interface RetrievedKnowledgeSource {
  sourceId: number;
  title?: string;
  similarity: number;
}

const discount = (rank: number): number => 1 / Math.log2(rank + 1);

export const scoreCompanyKnowledgeRetrieval = (
  expectedSourceIds: number[],
  matches: RetrievedKnowledgeSource[],
  topK = 5
) => {
  const expected = new Set(expectedSourceIds.map(Number));
  const unique: RetrievedKnowledgeSource[] = [];
  const seen = new Set<number>();
  for (const match of matches) {
    const sourceId = Number(match.sourceId);
    if (!Number.isSafeInteger(sourceId) || sourceId < 1 || seen.has(sourceId)) continue;
    seen.add(sourceId);
    const similarity = Number(match.similarity);
    unique.push({ sourceId, title: match.title, similarity: Number.isFinite(similarity) ? similarity : 0 });
    if (unique.length >= topK) break;
  }

  const hits = unique.reduce((total, result) => total + (expected.has(result.sourceId) ? 1 : 0), 0);
  const firstRelevantRank = unique.findIndex(result => expected.has(result.sourceId));
  const dcg = unique.reduce((total, result, index) => total + (expected.has(result.sourceId) ? discount(index + 1) : 0), 0);
  const idealHits = Math.min(topK, expected.size);
  const idcg = Array.from({ length: idealHits }, (_, index) => discount(index + 1)).reduce((sum, value) => sum + value, 0);
  return {
    retrievedSources: unique,
    precision: hits / topK,
    recall: expected.size ? hits / expected.size : 0,
    reciprocalRank: firstRelevantRank < 0 ? 0 : 1 / (firstRelevantRank + 1),
    ndcg: idcg ? dcg / idcg : 0
  };
};
