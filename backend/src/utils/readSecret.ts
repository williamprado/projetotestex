import fs from "fs";

/** Read a Docker secret without ever logging its value. File configuration wins. */
export const readSecret = (name: string): string => {
  const file = process.env[`${name}_FILE`]?.trim();
  let value = "";
  if (file) {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 16384) throw new Error(`${name}_FILE is invalid`);
    value = fs.readFileSync(file, "utf8").trim();
  } else {
    value = process.env[name]?.trim() || "";
  }
  if (!value) throw new Error(`${name} is not configured`);
  return value;
};
