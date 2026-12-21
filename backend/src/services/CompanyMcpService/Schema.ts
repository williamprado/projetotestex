import AppError from "../../errors/AppError";

export interface Schema {
  type: string | string[];
  description?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
  required?: string[];
  additionalProperties?: boolean;
  maxLength?: number;
  minLength?: number;
  minimum?: number;
  maximum?: number;
  maxItems?: number;
  enum?: any[];
}
export function bounded(schema: Schema): Schema {
  const result = { ...schema };
  const types = Array.isArray(result.type) ? result.type : [result.type];
  if (types.includes("string"))
    result.maxLength = Math.min(result.maxLength || 8000, 8000);
  if (types.includes("array")) {
    result.maxItems = 50;
    result.items = bounded(result.items || { type: "object" });
  }
  if (types.includes("object") && result.properties) {
    result.additionalProperties = false;
    result.properties = Object.fromEntries(
      Object.entries(result.properties).map(([k, v]) => [k, bounded(v)])
    );
  }
  return result;
}
export function check(
  schema: Schema,
  value: any,
  path = "argumentos",
  depth = 0
): void {
  const fail = () => {
    throw new AppError(`Campo inválido: ${path}.`);
  };
  if (depth > 8) fail();
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  const type =
    value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  if (
    !types.includes(type) &&
    !(type === "number" && types.includes("integer") && Number.isInteger(value))
  )
    fail();
  if (schema.enum && !schema.enum.includes(value)) fail();
  if (
    type === "string" &&
    (value.length > (schema.maxLength || 8000) ||
      value.length < (schema.minLength || 0))
  )
    fail();
  if (
    type === "number" &&
    (!Number.isFinite(value) ||
      value < (schema.minimum ?? -1e12) ||
      value > (schema.maximum ?? 1e12))
  )
    fail();
  if (type === "array") {
    if (value.length > (schema.maxItems || 50)) fail();
    value.forEach((item: any, i: number) =>
      check(
        schema.items || {
          type: ["object", "string", "number", "boolean", "null", "array"]
        },
        item,
        `${path}[${i}]`,
        depth + 1
      )
    );
  }
  if (type === "object") {
    if (Object.keys(value).length > 50) fail();
    for (const key of schema.required || [])
      if (!Object.prototype.hasOwnProperty.call(value, key)) fail();
    for (const [key, item] of Object.entries(value)) {
      if (["__proto__", "constructor", "prototype"].includes(key)) fail();
      if (
        schema.properties &&
        !Object.prototype.hasOwnProperty.call(schema.properties, key)
      )
        fail();
      check(
        schema.properties?.[key] || {
          type: ["object", "string", "number", "boolean", "null", "array"]
        },
        item,
        `${path}.${key}`,
        depth + 1
      );
    }
  }
}
