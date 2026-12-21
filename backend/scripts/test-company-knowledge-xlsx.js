const assert = require("assert");
const { parseKnowledgeXlsx } = require("../dist/helpers/parseKnowledgeXlsx");
const { buildCompanyKnowledgeTableChunks, createCompanyKnowledgeTableIndex } = require("../dist/helpers/companyKnowledgeTableIndex");

const crc32 = buffer => {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const zip = entries => {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const nameBuffer = Buffer.from(name);
    const data = Buffer.from(value);
    const checksum = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt32LE(checksum, 14);
    header.writeUInt32LE(data.length, 18); header.writeUInt32LE(data.length, 22); header.writeUInt16LE(nameBuffer.length, 26);
    local.push(header, nameBuffer, data);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6);
    directory.writeUInt32LE(checksum, 16); directory.writeUInt32LE(data.length, 20); directory.writeUInt32LE(data.length, 24);
    directory.writeUInt16LE(nameBuffer.length, 28); directory.writeUInt32LE(offset, 42);
    central.push(directory, nameBuffer);
    offset += header.length + nameBuffer.length + data.length;
  }
  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 8); end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralBuffer.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralBuffer, end]);
};

const workbookEntries = {
  "xl/workbook.xml": '<workbook xmlns:r="urn:r"><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/></Relationships>',
  "xl/sharedStrings.xml": '<sst><si><t>Nome</t></si><si><t>Produto</t></si><si><t>Widget</t></si></sst>',
  "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>'
};

(async () => {
  const result = await parseKnowledgeXlsx(zip(workbookEntries));
  assert.deepStrictEqual(result, { content: "Nome: Widget | Produto: ", rowCount: 1, columnCount: 2, headers: ["Nome", "Produto"], rows: [["Widget", ""]] });
  const rowChunks = buildCompanyKnowledgeTableChunks(result.content, createCompanyKnowledgeTableIndex(result));
  assert.deepStrictEqual(rowChunks, ["Linha 1: Nome: Widget | Produto:"]);
  await assert.rejects(parseKnowledgeXlsx(Buffer.from("not a workbook")), error => error.code === "INVALID_XLSX");
  await assert.rejects(parseKnowledgeXlsx(zip({ ...workbookEntries, "xl/../escape.xml": "x" })), error => ["XLSX_LIMIT_EXCEEDED", "INVALID_XLSX"].includes(error.code));
  await assert.rejects(parseKnowledgeXlsx(zip({ ...workbookEntries, [`${"a/".repeat(300)}bad.xml`]: "x" })), error => error.code === "XLSX_LIMIT_EXCEEDED");
  const repeatedSharedString = "x".repeat(10000);
  const oversizedSheet = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Header</t></is></c></row>' +
    Array.from({ length: 25 }, (_, index) => `<row r="${index + 2}"><c r="A${index + 2}" t="s"><v>2</v></c><c r="B${index + 2}" t="s"><v>2</v></c></row>`).join("") +
    "</sheetData></worksheet>";
  await assert.rejects(parseKnowledgeXlsx(zip({ ...workbookEntries, "xl/sharedStrings.xml": `<sst><si><t>Nome</t></si><si><t>Produto</t></si><si><t>${repeatedSharedString}</t></si></sst>`, "xl/worksheets/sheet1.xml": oversizedSheet })), error => error.code === "XLSX_LIMIT_EXCEEDED");
  console.log("Company knowledge XLSX parser passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
