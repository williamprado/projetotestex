const assert = require("assert");
const {
  googleSheetRowsToCsv,
  parseGoogleSpreadsheetId,
  quoteGoogleSheetRange
} = require("../dist/services/CompanyKnowledgeService/CompanyKnowledgeGoogleSheetsUtils");

assert.equal(parseGoogleSpreadsheetId("https://docs.google.com/spreadsheets/d/1Abcdefghij_KlmnoP/edit#gid=0"), "1Abcdefghij_KlmnoP");
assert.equal(parseGoogleSpreadsheetId("1Abcdefghij_KlmnoP"), "1Abcdefghij_KlmnoP");
assert.throws(() => parseGoogleSpreadsheetId("https://docs.google.com.evil.test/spreadsheets/d/1Abcdefghij_KlmnoP/edit"));
assert.throws(() => parseGoogleSpreadsheetId("javascript:alert(1)"));
assert.equal(quoteGoogleSheetRange("Dados O'Brien"), "'Dados O''Brien'!A1:AD501");
assert.throws(() => quoteGoogleSheetRange("Dados\n!A1"));
assert.equal(googleSheetRowsToCsv([["Nome", "Comentário"], ["Ana", 'disse "oi", tudo bem']]), '"Nome","Comentário"\r\n"Ana","disse ""oi"", tudo bem"');
assert.equal(googleSheetRowsToCsv([["Fórmula"], ["=1+1"]]), '"Fórmula"\r\n"=1+1"');
assert.throws(() => googleSheetRowsToCsv([["x".repeat(1024 * 1024 + 1)]]), error => error?.statusCode === 413 && /1 MB/.test(error.message));
console.log("Company knowledge Google Sheets utility checks passed.");
