import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import uploadConfig from "../../config/upload";
import { fail } from "./SiteValidation";
import Jimp from "jimp";

// Geometry only: no CSS, links, entities, text, filters or scripts.
export const sanitizeSvg = (input: string): string => {
  if (input.length > 100000 || /<!|<\?|&|[\u0000-\u0008]/.test(input))
    fail("SVG inválido: use formas sem entidades ou código.");
  const tags = new Set([
    "svg",
    "g",
    "path",
    "circle",
    "ellipse",
    "rect",
    "line",
    "polyline",
    "polygon"
  ]);
  const attrs = new Set([
    "viewBox",
    "width",
    "height",
    "d",
    "x",
    "y",
    "x1",
    "x2",
    "y1",
    "y2",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "points",
    "fill",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "fill-rule",
    "clip-rule",
    "opacity",
    "fill-opacity",
    "stroke-opacity",
    "transform"
  ]);
  const stack: string[] = [];
  let root = false,
    output = "",
    cursor = 0;
  const re = /<\s*(\/)?([a-zA-Z]+)([^<>]*?)(\/)?\s*>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    if (input.slice(cursor, m.index).trim()) fail("SVG contém conteúdo não permitido.");
    cursor = re.lastIndex;
    const [, closing, tag, rawAttrs, selfClosing] = m;
    if (!tags.has(tag)) fail(`Elemento SVG não permitido: ${tag}`);
    if (closing) {
      if (rawAttrs.trim() || selfClosing || stack.pop() !== tag) fail("SVG malformado.");
      output += `</${tag}>`;
      continue;
    }
    if (!root) {
      if (tag !== "svg") fail("SVG deve iniciar por svg.");
      root = true;
    } else if (!stack.length || tag === "svg") fail("SVG deve ter uma única raiz.");
    let attributes = "",
      position = 0;
    const seen = new Set<string>();
    const ar = /\s+([a-zA-Z][a-zA-Z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a: RegExpExecArray | null;
    while ((a = ar.exec(rawAttrs))) {
      if (rawAttrs.slice(position, a.index).trim()) fail("Atributo SVG inválido.");
      position = ar.lastIndex;
      const key = a[1],
        value = a[2] ?? a[3];
      if (key === "xmlns" && tag === "svg" && value === "http://www.w3.org/2000/svg") continue;
      if (
        !attrs.has(key) ||
        seen.has(key) ||
        !/^[a-zA-Z0-9#.,+()\s%-]*$/.test(value) ||
        /url|javascript|data|https?/i.test(value)
      )
        fail(`Atributo SVG não permitido: ${key}`);
      seen.add(key);
      attributes += ` ${key}="${value}"`;
    }
    if (rawAttrs.slice(position).trim()) fail("Atributo SVG sem validação.");
    output += `<${tag}${tag === "svg" ? ' xmlns="http://www.w3.org/2000/svg"' : ""}${attributes}${
      selfClosing ? "/" : ""
    }>`;
    if (!selfClosing) stack.push(tag);
  }
  if (!root || stack.length || input.slice(cursor).trim()) fail("SVG incompleto.");
  return output;
};
export const storeAsset = async (companyId: number, file: Express.Multer.File): Promise<string> => {
  if (!file?.buffer || file.size > 1024 * 1024) fail("Arquivo ausente ou acima de 1 MB.");
  let ext: string,
    buffer = file.buffer;
  if (file.mimetype === "image/svg+xml") {
    ext = "svg";
    buffer = Buffer.from(sanitizeSvg(buffer.toString("utf8")));
  } else if (
    file.mimetype === "image/png" &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    if (
      buffer.length < 33 ||
      buffer.toString("ascii", 12, 16) !== "IHDR" ||
      !buffer.readUInt32BE(16) ||
      !buffer.readUInt32BE(20) ||
      buffer.readUInt32BE(16) > 4096 ||
      buffer.readUInt32BE(20) > 4096
    )
      fail("PNG inválido ou acima de 4096 px.");
    try {
      const image = await Jimp.read(buffer);
      buffer = await image.getBufferAsync(Jimp.MIME_PNG);
    } catch {
      fail("Não foi possível decodificar o PNG.");
    }
    ext = "png";
  } else if (
    file.mimetype === "image/webp" &&
    buffer.length >= 30 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    if (buffer.readUInt32LE(4) + 8 !== buffer.length) fail("WebP incompleto.");
    const type = buffer.toString("ascii", 12, 16);
    let width = 0,
      height = 0;
    if (type === "VP8X") {
      width = buffer.readUIntLE(24, 3) + 1;
      height = buffer.readUIntLE(27, 3) + 1;
    }
    if (type === "VP8 " && buffer.subarray(23, 26).equals(Buffer.from([157, 1, 42]))) {
      width = buffer.readUInt16LE(26) & 16383;
      height = buffer.readUInt16LE(28) & 16383;
    }
    if (type === "VP8L" && buffer[20] === 47) {
      const bits = buffer.readUInt32LE(21);
      width = (bits & 16383) + 1;
      height = ((bits >>> 14) & 16383) + 1;
    }
    if (!width || !height || width > 4096 || height > 4096)
      fail("WebP inválido ou acima de 4096 px.");
    for (let offset = 12; offset < buffer.length; ) {
      if (offset + 8 > buffer.length) fail("WebP malformado.");
      const size = buffer.readUInt32LE(offset + 4);
      offset += 8 + size + (size % 2);
      if (offset > buffer.length) fail("WebP malformado.");
    }
    ext = "webp";
  } else fail("Envie SVG seguro, PNG ou WebP válido.");
  const filename = `${crypto.randomUUID()}.${ext}`,
    directory = path.join(uploadConfig.directory, `company${companyId}`, "site-assets");
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, filename), buffer, { flag: "wx" });
  return `${String(process.env.BACKEND_URL || "").replace(
    /\/$/,
    ""
  )}/public/company${companyId}/site-assets/${filename}`;
};
