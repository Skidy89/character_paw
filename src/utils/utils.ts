export function fromNextWebToken(token: string): string {
  const match = token.match(/web-next-auth=([^;]+)/);
  if ((Array.isArray(match) && match.length < 2) || match === null) {
    throw new Error(
      "Invalid token format, cannot Match web-next-auth=\n\nHint: The token should be in the format 'web-next-auth=...' and can contain additional cookies",
    );
  }
  const webNextAuth = match[1];
  if (webNextAuth === undefined) {
    throw new Error("Cannot extract web-next-auth from token");
  }
  return webNextAuth;
}

export function isNullish(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

export function isString(value: unknown): value is string {
  return typeof value === "string";
}

export function isNullString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

export function isNumber(value: unknown): value is number {
  return typeof value === "number";
}

export function isInteger(value: unknown): value is number | bigint {
  return typeof value === "bigint" || Number.isInteger(value);
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

export function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readField<T>(
  source: Record<string, unknown>,
  key: string,
  guard: (value: unknown) => value is T,
): T {
  const value = source[key];
  if (!guard(value)) {
    throw new Error(`Invalid response: unexpected type for field "${key}"`);
  }
  return value;
}

export function readOptionalField<T>(
  source: Record<string, unknown>,
  key: string,
  guard: (value: unknown) => value is T,
): T | undefined {
  return isNullish(source[key]) ? undefined : readField(source, key, guard);
}
