/* Local PDF v2 integration + failure cleanup. No database, provider or network. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("../node_modules/typescript");
const source = fs.readFileSync(path.join(__dirname, "../src/helpers/extractPdfText.ts"), "utf8");
function load(pdf) {
  const module = { exports: {} };
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Buffer, Uint8Array, require: name => {
    assert.equal(name, "pdf-parse");
    return pdf;
  } });
  return module.exports.extractPdfText;
}
function fixture() {
  const stream = "BT /F1 12 Tf 40 100 Td (Knowledge PDF fixture) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Author (Test author) /Keywords (knowledge) >>"
  ];
  let text = "%PDF-1.4\n", offsets = [0];
  objects.forEach((body, index) => { offsets.push(Buffer.byteLength(text)); text += `${index + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = Buffer.byteLength(text);
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach(offset => { text += `${String(offset).padStart(10, "0")} 00000 n \n`; });
  return Buffer.from(text + `trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF`);
}
(async () => {
  const extract = load(require("../node_modules/pdf-parse"));
  const result = await extract(fixture());
  assert(result.text.includes("Knowledge PDF fixture"));
  assert.equal(result.numpages, 1);
  assert.equal(result.info.Author, "Test author");
  assert.equal(result.info.Keywords, "knowledge");
  await assert.rejects(() => extract(Buffer.alloc(0)), /EMPTY_PDF_BUFFER/);
  await assert.rejects(() => extract(Buffer.from("not a pdf")));
  let destroyed = 0;
  const broken = load({ PDFParse: class {
    async getText() { throw new Error("extract failed"); }
    async destroy() { destroyed++; }
  } });
  await assert.rejects(() => broken(fixture()), /extract failed/);
  assert.equal(destroyed, 1);
  const optionalMetadata = load({ PDFParse: class {
    async getText() { return { text: "usable text", total: 2 }; }
    async getInfo() { throw new Error("metadata failed"); }
    async destroy() { destroyed++; }
  } });
  assert.equal((await optionalMetadata(fixture())).text, "usable text");
  assert.equal(destroyed, 2);
  for (const file of ["services/KnowledgeBaseService/KnowledgeBaseProcessor.ts", "services/AiExternalRagServices/AiExternalRagServices.ts"]) {
    const consumer = fs.readFileSync(path.join(__dirname, "../src", file), "utf8");
    assert(consumer.includes('from "../../helpers/extractPdfText"'));
    assert(!consumer.includes('require("pdf-parse")'));
  }
  console.log("PDF extraction: real v2 text/pages/metadata, invalid PDF and cleanup checks passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
