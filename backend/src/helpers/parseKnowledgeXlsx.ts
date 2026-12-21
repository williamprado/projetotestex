import * as yauzl from "yauzl";
import * as sax from "sax";
import { parseKnowledgeCsv, ParsedKnowledgeCsv } from "./parseKnowledgeCsv";

const MAX_UPLOAD = 15 * 1024 * 1024;
const MAX_UNCOMPRESSED = 20 * 1024 * 1024;
const MAX_ENTRY = 8 * 1024 * 1024;
const MAX_ENTRIES = 256;
const MAX_XML_NODES = 250000;
const MAX_ROWS = 501;
const MAX_COLUMNS = 30;
const MAX_SERIALIZED_CSV = 200000;

const xlsxError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const openZip = (buffer: Buffer): Promise<yauzl.ZipFile> =>
  new Promise((resolve, reject) => {
    yauzl.fromBuffer(
      buffer,
      {
        lazyEntries: true,
        decodeStrings: true,
        validateEntrySizes: true,
        strictFileNames: true
      },
      (error, zip) => {
        if (error || !zip) reject(xlsxError("INVALID_XLSX"));
        else resolve(zip);
      }
    );
  });

const safeEntryName = (name: string): boolean => {
  if (
    !name ||
    name.length > 512 ||
    name.includes("\\") ||
    name.includes("\0") ||
    name.startsWith("/") ||
    /^[A-Za-z]:/.test(name)
  )
    return false;
  return name.split("/").every(part => part !== ".." && part !== ".");
};

const validateZip = async (buffer: Buffer): Promise<void> => {
  const zip = await openZip(buffer);
  await new Promise<void>((resolve, reject) => {
    let entries = 0;
    let total = 0;
    const names = new Set<string>();
    let done = false;
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      zip.close();
      if (error) reject(error);
      else resolve();
    };
    zip.on("error", () => finish(xlsxError("INVALID_XLSX")));
    zip.on("entry", entry => {
      entries += 1;
      total += entry.uncompressedSize;
      if (
        entries > MAX_ENTRIES ||
        total > MAX_UNCOMPRESSED ||
        !safeEntryName(entry.fileName)
      )
        return finish(xlsxError("XLSX_LIMIT_EXCEEDED"));
      if (names.has(entry.fileName) || entry.isEncrypted())
        return finish(xlsxError("INVALID_XLSX"));
      names.add(entry.fileName);
      if (entry.fileName.toLowerCase() === "xl/vbaproject.bin")
        return finish(xlsxError("XLSX_MACRO_UNSUPPORTED"));
      zip.readEntry();
      return undefined;
    });
    zip.on("end", () => finish());
    zip.readEntry();
  });
};

/** Reads one ZIP member without extracting it and enforces the limit on actual decompressed bytes. */
const readZipEntry = async (
  buffer: Buffer,
  target: string,
  limit = MAX_ENTRY
): Promise<Buffer | null> => {
  await validateZip(buffer);
  const zip = await openZip(buffer);
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (error?: Error, value: Buffer | null = null) => {
      if (done) return;
      done = true;
      zip.close();
      if (error) reject(error);
      else resolve(value);
    };
    zip.on("error", () => finish(xlsxError("INVALID_XLSX")));
    zip.on("entry", entry => {
      if (entry.fileName === target) {
        if (entry.uncompressedSize > limit || entry.isEncrypted())
          return finish(xlsxError("XLSX_LIMIT_EXCEEDED"));
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) return finish(xlsxError("INVALID_XLSX"));
          const chunks: Buffer[] = [];
          let actualSize = 0;
          stream.on("data", chunk => {
            const bytes = Buffer.from(chunk);
            actualSize += bytes.length;
            if (actualSize > limit) {
              stream.destroy();
              finish(xlsxError("XLSX_LIMIT_EXCEEDED"));
              return;
            }
            chunks.push(bytes);
          });
          stream.on("error", () => finish(xlsxError("INVALID_XLSX")));
          stream.on("end", () => finish(undefined, Buffer.concat(chunks)));
          return undefined;
        });
        return undefined;
      }
      zip.readEntry();
      return undefined;
    });
    zip.on("end", () => finish(undefined, null));
    zip.readEntry();
  });
};

const parseXml = <T>(
  xml: Buffer,
  handlers: (parser: sax.SAXParser) => T,
  maxBytes = MAX_ENTRY
): T => {
  if (xml.length > maxBytes || xml.includes(0))
    throw xlsxError("XLSX_LIMIT_EXCEEDED");
  const parser = sax.parser(true, {
    trim: false,
    normalize: false,
    xmlns: false
  });
  let nodes = 0;
  const result = handlers(parser);
  const onOpen = parser.onopentag;
  let depth = 0;
  parser.onopentag = tag => {
    nodes += 1;
    depth += 1;
    if (nodes > MAX_XML_NODES || depth > 64)
      throw xlsxError("XLSX_LIMIT_EXCEEDED");
    if (onOpen) onOpen(tag);
  };
  const onClose = parser.onclosetag;
  parser.onclosetag = name => {
    if (onClose) onClose(name);
    depth -= 1;
  };
  parser.ondoctype = () => {
    throw xlsxError("XLSX_INVALID_XML");
  };
  try {
    parser.write(xml.toString("utf8")).close();
  } catch (error) {
    throw (error as any)?.code ? error : xlsxError("XLSX_INVALID_XML");
  }
  return result;
};

const localAttribute = (
  attributes: Record<string, sax.QualifiedAttribute>,
  key: string
): string => {
  const normalizedKey = key.toLowerCase();
  const found = Object.keys(attributes).find(
    name =>
      name.toLowerCase() === normalizedKey ||
      name.toLowerCase().endsWith(`:${normalizedKey}`)
  );
  if (!found) return "";
  const value: any = attributes[found];
  return String(
    value && typeof value === "object" && "value" in value ? value.value : value
  );
};

const quoteCsv = (value: string): string =>
  `"${String(value).replace(/"/g, '""')}"`;

/** Safely reads the first worksheet in a bounded XLSX workbook; formulas are deliberately ignored. */
export const parseKnowledgeXlsx = async (
  buffer: Buffer
): Promise<ParsedKnowledgeCsv> => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw xlsxError("EMPTY_XLSX");
  if (buffer.length > MAX_UPLOAD) throw xlsxError("XLSX_TOO_LARGE");
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50)
    throw xlsxError("INVALID_XLSX");

  const workbook = await readZipEntry(buffer, "xl/workbook.xml", 512 * 1024);
  const relations = await readZipEntry(
    buffer,
    "xl/_rels/workbook.xml.rels",
    512 * 1024
  );
  if (!workbook || !relations) throw xlsxError("INVALID_XLSX");

  let firstSheetId = "";
  parseXml(workbook, parser => {
    parser.onopentag = tag => {
      if (!firstSheetId && tag.name.toLowerCase() === "sheet")
        firstSheetId = localAttribute(tag.attributes as any, "id");
    };
    return undefined;
  });
  if (!firstSheetId) throw xlsxError("XLSX_NO_SHEET");

  let sheetTarget = "";
  parseXml(relations, parser => {
    parser.onopentag = tag => {
      if (
        tag.name.toLowerCase() === "relationship" &&
        localAttribute(tag.attributes as any, "Id") === firstSheetId
      ) {
        const mode = localAttribute(tag.attributes as any, "TargetMode");
        const target = localAttribute(tag.attributes as any, "Target");
        if (
          mode.toLowerCase() === "external" ||
          !target ||
          target.includes("\\") ||
          target.includes(":") ||
          target.startsWith("/")
        )
          throw xlsxError("XLSX_INVALID_RELATIONSHIP");
        const resolved = target.startsWith("xl/")
          ? target
          : `xl/${target.replace(/^\.\//, "")}`;
        if (
          !safeEntryName(resolved) ||
          !/^xl\/worksheets\/[^/]+\.xml$/i.test(resolved)
        )
          throw xlsxError("XLSX_INVALID_RELATIONSHIP");
        sheetTarget = resolved;
      }
    };
    return undefined;
  });
  if (!sheetTarget) throw xlsxError("XLSX_INVALID_RELATIONSHIP");

  const sharedXml = await readZipEntry(
    buffer,
    "xl/sharedStrings.xml",
    MAX_ENTRY
  );
  const sharedStrings: string[] = [];
  if (sharedXml)
    parseXml(sharedXml, parser => {
      let inString = false;
      let inText = false;
      let current = "";
      parser.onopentag = tag => {
        if (tag.name === "si") {
          inString = true;
          current = "";
        } else if (inString && tag.name === "t") inText = true;
      };
      parser.ontext = value => {
        if (inText) current += value;
      };
      parser.oncdata = value => {
        if (inText) current += value;
      };
      parser.onclosetag = name => {
        if (name === "t") inText = false;
        if (name === "si") {
          if (
            sharedStrings.length >= MAX_ROWS * MAX_COLUMNS ||
            current.length > 10000
          )
            throw xlsxError("XLSX_LIMIT_EXCEEDED");
          sharedStrings.push(current);
          inString = false;
        }
      };
      return undefined;
    });

  const sheetXml = await readZipEntry(buffer, sheetTarget, 10 * 1024 * 1024);
  if (!sheetXml) throw xlsxError("XLSX_NO_SHEET");
  const rows: string[][] = [];
  parseXml(
    sheetXml,
    parser => {
      let currentRow: string[] | null = null;
      let currentRowNumber = 0;
      let lastRowNumber = 0;
      let currentColumn = -1;
      let cellType = "";
      let cellValue = "";
      let inValue = false;
      let inInlineText = false;
      let formula = false;
      const setCell = (value: string) => {
        if (!currentRow || currentColumn < 0 || currentColumn >= MAX_COLUMNS)
          throw xlsxError("XLSX_TOO_MANY_COLUMNS");
        currentRow[currentColumn] = value;
      };
      parser.onopentag = tag => {
        if (tag.name === "row") {
          const rowNumber = Number(tag.attributes.r || rows.length + 1);
          if (
            !Number.isSafeInteger(rowNumber) ||
            rowNumber < 1 ||
            rowNumber > MAX_ROWS ||
            rowNumber <= lastRowNumber ||
            rows.length >= MAX_ROWS
          )
            throw xlsxError("XLSX_TOO_MANY_ROWS");
          currentRow = [];
          currentRowNumber = rowNumber;
          lastRowNumber = rowNumber;
        } else if (tag.name === "c") {
          const reference = String(tag.attributes.r || "");
          const match = reference.match(/^([A-Z]{1,2})([1-9]\d*)$/i);
          if (!match) throw xlsxError("XLSX_INVALID_CELL_REFERENCE");
          const columnLetters = match[1];
          const referencedRow = Number(match[2]);
          if (
            referencedRow > MAX_ROWS ||
            referencedRow !== currentRowNumber ||
            (currentRow && currentRow.length > MAX_COLUMNS)
          )
            throw xlsxError("XLSX_TOO_MANY_ROWS");
          currentColumn = columnLetters
            ? Array.from(columnLetters.toUpperCase()).reduce(
                (value, letter) => value * 26 + letter.charCodeAt(0) - 64,
                0
              ) - 1
            : -1;
          if (currentColumn >= MAX_COLUMNS)
            throw xlsxError("XLSX_TOO_MANY_COLUMNS");
          cellType = String(tag.attributes.t || "");
          cellValue = "";
          formula = false;
        } else if (tag.name === "v") inValue = true;
        else if (tag.name === "t" && currentRow) inInlineText = true;
        else if (tag.name === "f") formula = true;
      };
      parser.ontext = value => {
        if (inValue || inInlineText) cellValue += value;
      };
      parser.oncdata = value => {
        if (inValue || inInlineText) cellValue += value;
      };
      parser.onclosetag = name => {
        if (name === "v") inValue = false;
        else if (name === "t") inInlineText = false;
        else if (name === "c") {
          if (!formula && currentColumn >= 0) {
            let value = cellValue;
            if (cellType === "s") {
              const index = Number(value);
              if (
                !Number.isSafeInteger(index) ||
                index < 0 ||
                index >= sharedStrings.length
              )
                throw xlsxError("XLSX_INVALID_SHARED_STRING");
              value = sharedStrings[index];
            } else if (cellType === "b")
              value = value === "1" ? "TRUE" : "FALSE";
            if (value.length > 10000) throw xlsxError("XLSX_LIMIT_EXCEEDED");
            setCell(value);
          }
          currentColumn = -1;
        } else if (name === "row" && currentRow) {
          rows.push(currentRow);
          currentRow = null;
        }
      };
      return undefined;
    },
    10 * 1024 * 1024
  );

  if (!rows.length) throw xlsxError("XLSX_EMPTY_TABLE");
  const csvRows: string[] = [];
  let serializedCharacters = 0;
  rows.forEach((row, rowIndex) => {
    if (rowIndex) serializedCharacters += 1;
    const cells: string[] = [];
    row.forEach(value => {
      const cell = quoteCsv(value);
      serializedCharacters += cell.length + (cells.length ? 1 : 0);
      if (serializedCharacters > MAX_SERIALIZED_CSV)
        throw xlsxError("XLSX_LIMIT_EXCEEDED");
      cells.push(cell);
    });
    csvRows.push(cells.join(","));
  });
  return parseKnowledgeCsv(Buffer.from(csvRows.join("\n"), "utf8"));
};
