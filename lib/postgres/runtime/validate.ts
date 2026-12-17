export type ValidatorJson =
  | { type: "string" | "number" | "boolean" | "null" | "any" | "bytes" | "int64" }
  | { type: "literal"; value: string | number | boolean | bigint }
  | { type: "id"; tableName: string }
  | { type: "array"; value: ValidatorJson }
  | { type: "union"; value: ValidatorJson[] }
  | { type: "record"; keys: ValidatorJson; values: { fieldType: ValidatorJson; optional: boolean } }
  | { type: "object"; value: Record<string, { fieldType: ValidatorJson; optional: boolean }> };

export class ArgumentValidationError extends Error {
  constructor(message: string) { super(message); this.name = "ArgumentValidationError"; }
}
export class ReturnValidationError extends Error {
  constructor(message: string) { super(message); this.name = "ReturnValidationError"; }
}
export interface IdValidation { id: string; table: string; where: string }
export interface ValidationOptions {
  ids?: IdValidation[];
  idTable?: (id: string) => string | undefined;
}
function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (value instanceof ArrayBuffer) return "bytes";
  return typeof value;
}
function plainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

const RECORD_KEY = Symbol("recordKey");
type PathSegment = string | number | typeof RECORD_KEY;
interface Path { root: string; segments: PathSegment[] }

function formatPath(path: Path): string {
  let text = path.root;
  for (const segment of path.segments) {
    if (segment === RECORD_KEY) text += " key";
    else if (typeof segment === "number") text += `[${segment}]`;
    else text += `.${segment}`;
  }
  return text;
}

function validateSerializable(value: unknown, path: Path, ancestors: Set<object>): void {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value instanceof ArrayBuffer) return;
  if (typeof value === "bigint") {
    if (value < -(1n << 63n) || value >= (1n << 63n)) throw new ArgumentValidationError(`${formatPath(path)}: int64 is out of range`);
    return;
  }
  if (typeof value !== "object" || (!Array.isArray(value) && !plainObject(value))) throw new ArgumentValidationError(`${formatPath(path)}: unsupported application value ${describe(value)}`);
  if (ancestors.has(value)) throw new ArgumentValidationError(`${formatPath(path)}: cyclic application value`);
  ancestors.add(value);
  const segments = path.segments;
  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        segments.push(i);
        validateSerializable(value[i], path, ancestors);
        segments.pop();
      }
    } else {
      if (Object.getOwnPropertySymbols(value).length) throw new ArgumentValidationError(`${formatPath(path)}: symbol fields are not supported`);
      for (const key in value) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
        const field = (value as Record<string, unknown>)[key];
        if (field === undefined) continue;
        segments.push(key);
        validateSerializable(field, path, ancestors);
        segments.pop();
      }
    }
  } finally { ancestors.delete(value); }
}

export function validateValue(validator: ValidatorJson, value: unknown, where: string, options: ValidationOptions = {}): void {
  validateSerializable(value, { root: where, segments: [] }, new Set());
  validateShape(validator, value, { root: where, segments: [] }, options);
}
function validateShape(validator: ValidatorJson, value: unknown, path: Path, options: ValidationOptions): void {
  switch (validator.type) {
    case "any": return;
    case "null":
      if (value !== null) throw new ArgumentValidationError(`${formatPath(path)}: expected null, got ${describe(value)}`);
      return;
    case "string":
    case "number":
    case "boolean":
      if (typeof value !== validator.type) throw new ArgumentValidationError(`${formatPath(path)}: expected ${validator.type}, got ${describe(value)}`);
      return;
    case "int64":
      if (typeof value !== "bigint") throw new ArgumentValidationError(`${formatPath(path)}: expected int64, got ${describe(value)}`);
      return;
    case "bytes":
      if (!(value instanceof ArrayBuffer)) throw new ArgumentValidationError(`${formatPath(path)}: expected bytes, got ${describe(value)}`);
      return;
    case "id": {
      if (typeof value !== "string" || !/^[a-z0-9]{32}$/.test(value)) throw new ArgumentValidationError(`${formatPath(path)}: expected an opaque document id for ${validator.tableName}`);
      const knownTable = options.idTable?.(value);
      if (knownTable !== undefined && knownTable !== validator.tableName) throw new ArgumentValidationError(`${formatPath(path)}: id belongs to ${knownTable}, expected ${validator.tableName}`);
      options.ids?.push({ id: value, table: validator.tableName, where: formatPath(path) });
      return;
    }
    case "literal":
      if (!Object.is(value, validator.value)) throw new ArgumentValidationError(`${formatPath(path)}: expected literal ${String(validator.value)}`);
      return;
    case "array": {
      if (!Array.isArray(value)) throw new ArgumentValidationError(`${formatPath(path)}: expected array, got ${describe(value)}`);
      const segments = path.segments;
      for (let i = 0; i < value.length; i += 1) {
        segments.push(i);
        validateShape(validator.value, value[i], path, options);
        segments.pop();
      }
      return;
    }
    case "union": {
      const depth = path.segments.length;
      for (const member of validator.value) {
        const idCount = options.ids?.length ?? 0;
        try { validateShape(member, value, path, options); return; }
        catch (error) {
          path.segments.length = depth;
          if (options.ids) options.ids.length = idCount;
          if (!(error instanceof ArgumentValidationError)) throw error;
        }
      }
      throw new ArgumentValidationError(`${formatPath(path)}: no union member matched`);
    }
    case "record": {
      if (!plainObject(value)) throw new ArgumentValidationError(`${formatPath(path)}: expected record, got ${describe(value)}`);
      const segments = path.segments;
      for (const [key, item] of Object.entries(value)) {
        segments.push(RECORD_KEY);
        validateShape(validator.keys, key, path, options);
        segments.pop();
        segments.push(key);
        if (item === undefined) throw new ArgumentValidationError(`${formatPath(path)}: undefined record value`);
        validateShape(validator.values.fieldType, item, path, options);
        segments.pop();
      }
      return;
    }
    case "object": {
      if (!plainObject(value)) throw new ArgumentValidationError(`${formatPath(path)}: expected object, got ${describe(value)}`);
      for (const key of Object.keys(value)) {
        if (value[key] !== undefined && !Object.prototype.hasOwnProperty.call(validator.value, key)) throw new ArgumentValidationError(`${formatPath(path)}: unexpected field ${key}`);
      }
      const segments = path.segments;
      for (const [key, field] of Object.entries(validator.value)) {
        const item = Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined;
        if (item === undefined) {
          if (!field.optional) throw new ArgumentValidationError(`${formatPath(path)}: missing required field ${key}`);
        } else {
          segments.push(key);
          validateShape(field.fieldType, item, path, options);
          segments.pop();
        }
      }
      return;
    }
    default: throw new ArgumentValidationError(`${formatPath(path)}: unsupported validator type`);
  }
}

export function validateReturn(validator: ValidatorJson, value: unknown, where: string, options?: ValidationOptions): unknown {
  const result = value === undefined ? null : value;
  try { validateValue(validator, result, where, options); }
  catch (error) {
    if (error instanceof ArgumentValidationError) throw new ReturnValidationError(error.message);
    throw error;
  }
  return result;
}
