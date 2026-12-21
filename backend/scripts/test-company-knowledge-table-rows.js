const assert = require("assert");
const crypto = require("crypto");
const { parseKnowledgeCsv } = require("../dist/helpers/parseKnowledgeCsv");
const { buildCompanyKnowledgeTableChunks, createCompanyKnowledgeTableIndex } = require("../dist/helpers/companyKnowledgeTableIndex");

const csv = Buffer.from('SKU,Nome,Detalhes\n001,"Café | Moído","linha 1\nlinha 2"\n002,Chá,Verde', "utf8");
const parsed = parseKnowledgeCsv(csv);
assert.deepStrictEqual(parsed.headers, ["SKU", "Nome", "Detalhes"]);
assert.deepStrictEqual(parsed.rows, [["001", "Café | Moído", "linha 1\nlinha 2"], ["002", "Chá", "Verde"]]);

const index = createCompanyKnowledgeTableIndex(parsed);
const chunks = buildCompanyKnowledgeTableChunks(parsed.content, index);
assert.strictEqual(chunks.length, 2);
assert(chunks[0].includes("Linha 1:") && chunks[0].includes("SKU: 001") && chunks[0].includes("Nome: Café | Moído"));
assert(chunks[0].includes("linha 1 linha 2"));
assert(chunks[1].includes("Linha 2:") && chunks[1].includes("SKU: 002"));
assert.strictEqual(buildCompanyKnowledgeTableChunks(parsed.content, { ...index, contentHash: "0".repeat(64) }), null);
assert.throws(() => parseKnowledgeCsv(Buffer.from(`${"H".repeat(256)},X\na,b`, "utf8")), error => error.code === "CSV_HEADER_TOO_LONG");

const longParsed = {
  content: "Longo: " + "x".repeat(3000), rowCount: 1, columnCount: 1,
  headers: ["Longo"], rows: [["x".repeat(3000)]]
};
const longChunks = buildCompanyKnowledgeTableChunks(longParsed.content, createCompanyKnowledgeTableIndex(longParsed));
assert(longChunks.length > 1);
assert(longChunks.every((chunk, i) => chunk.length <= 1200 && chunk.startsWith(`Linha 1 (parte ${i + 1}):`)));

assert.strictEqual(buildCompanyKnowledgeTableChunks("x", {
  version: 1, contentHash: crypto.createHash("sha256").update("x").digest("hex"),
  headers: ["H"], rows: Array.from({ length: 501 }, () => ["x"])
}), null);
console.log("Company knowledge row retrieval passed.");
