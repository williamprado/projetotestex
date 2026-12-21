/* Bounded table CSV parser checks. No database, provider, spreadsheet engine or network. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("../node_modules/typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/helpers/parseKnowledgeCsv.ts"), "utf8");
const parsedModule = { exports: {} };
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText;
vm.runInNewContext(code, { module: parsedModule, exports: parsedModule.exports, Buffer, TextDecoder });
const { parseKnowledgeCsv } = parsedModule.exports;

const result = parseKnowledgeCsv(Buffer.from('\uFEFFName;Description;Group\r\nAna;"Loves; coffee";A\r\nBob;"line one\nline two";B\r\nFormula;"=HYPERLINK(""https://example.invalid"")";C', "utf8"));
assert.equal(result.rowCount, 3);
assert.equal(result.columnCount, 3);
assert(result.content.includes("Name: Ana | Description: Loves; coffee | Group: A"));
assert(result.content.includes('Description: =HYPERLINK("https://example.invalid")'));
assert(result.content.includes("line one\nline two"));

assert.throws(() => parseKnowledgeCsv(Buffer.from("a,a\n1,2")), { code: "CSV_DUPLICATE_HEADERS" });
assert.throws(() => parseKnowledgeCsv(Buffer.from('a,b\n"broken,cell')), { code: "INVALID_CSV_QUOTES" });
assert.throws(() => parseKnowledgeCsv(Buffer.from("a\n" + Array(503).fill("x").join("\n"))), { code: "CSV_TOO_MANY_ROWS" });
assert.throws(() => parseKnowledgeCsv(Buffer.from(Array(31).fill("h").join(",") + "\n" + Array(31).fill("v").join(","))), { code: "CSV_TOO_MANY_COLUMNS" });
assert.throws(() => parseKnowledgeCsv(Buffer.from([0xff, 0xfe])), { code: "INVALID_CSV_ENCODING" });

console.log("Knowledge CSV: quoted fields, semicolon delimiter, UTF-8 BOM, plain formula-like data, and invalid/oversized tables passed.");
