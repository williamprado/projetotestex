import fs from "fs";
import path from "path";

export function companyKnowledgePath(publicRoot: string, reference: string | undefined, companyId: number | undefined): string | null {
  if (!reference || !Number.isSafeInteger(companyId) || companyId < 1 || reference.includes("\0")) return null;
  const normalized = reference.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^public\//i, "");
  const prefix = `company${companyId}/`;
  if (/^company\d+\//i.test(normalized) && !normalized.startsWith(prefix)) return null;
  const relative = normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
  if (relative.split("/").some(part => part === "..") || path.isAbsolute(relative)) return null;
  try {
    const directory = path.join(fs.realpathSync(publicRoot), `company${companyId}`);
    if (fs.lstatSync(directory).isSymbolicLink()) return null;
    const root = fs.realpathSync(directory);
    const file = fs.realpathSync(path.resolve(root, relative));
    const inside = path.relative(root, file);
    if (!inside || inside.startsWith(`..${path.sep}`) || inside === ".." || path.isAbsolute(inside)) return null;
    return fs.statSync(file).isFile() && fs.statSync(file).size <= 15 * 1024 * 1024 ? file : null;
  } catch { return null; }
}
