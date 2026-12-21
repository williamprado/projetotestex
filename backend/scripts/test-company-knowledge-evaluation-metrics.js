const assert = require("assert");
const { scoreCompanyKnowledgeRetrieval } = require("../dist/services/CompanyKnowledgeService/CompanyKnowledgeEvaluationMetrics");

const result = scoreCompanyKnowledgeRetrieval([22, 33], [
  { sourceId: 11, title: "ruído", similarity: 0.91 },
  { sourceId: 22, title: "relevante 1", similarity: 0.88 },
  { sourceId: 22, title: "chunk duplicado", similarity: 0.85 },
  { sourceId: 33, title: "relevante 2", similarity: 0.80 }
]);

assert.deepStrictEqual(result.retrievedSources.map(item => item.sourceId), [11, 22, 33]);
assert.strictEqual(result.precision, 0.4);
assert.strictEqual(result.recall, 1);
assert.strictEqual(result.reciprocalRank, 0.5);
assert(Math.abs(result.ndcg - 0.6934264036172708) < 1e-12);

const noHits = scoreCompanyKnowledgeRetrieval([99], [{ sourceId: 12, similarity: 0.2 }]);
assert.strictEqual(noHits.recall, 0);
assert.strictEqual(noHits.reciprocalRank, 0);
assert.strictEqual(noHits.ndcg, 0);
console.log("Company knowledge evaluation metrics passed.");
