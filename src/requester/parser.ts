const LONG_DIGITS = /\d{16}/;
const INTEGER = /^-?\d+$/;

function reviveBigInt(
  _key: string,
  value: unknown,
  context: { source?: string },
): unknown {
  if (typeof value !== "number" || Number.isSafeInteger(value)) {
    return value;
  }
  const source = context.source;
  return source !== undefined && INTEGER.test(source) ? BigInt(source) : value;
}

function replaceBigInt(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? JSON.rawJSON(value.toString()) : value;
}

function parse(text: string): unknown {
  return LONG_DIGITS.test(text)
    ? JSON.parse(text, reviveBigInt)
    : JSON.parse(text);
}

export function parseJSON(text: string): unknown {
  try {
    return parse(text);
  } catch {
    return text;
  }
}

export function parseJSONStrict(text: string): unknown {
  try {
    return parse(text);
  } catch (cause) {
    throw new Error("Failed to parse JSON", { cause });
  }
}

export function stringifyJSON(input: unknown): string | undefined {
  return JSON.stringify(input, replaceBigInt);
}

export async function parseResponse(response: Response): Promise<unknown> {
  return parseJSON(await response.text());
}
