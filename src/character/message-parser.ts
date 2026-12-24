import {
  isArray,
  isBoolean,
  isNumber,
  isRecord,
  isString,
  readField,
  readOptionalField,
} from "../utils/utils";
import type {
  Turn,
  TurnAuthor,
  TurnCandidate,
  UpdateTurnMessage,
  WebSocketMessage,
} from "./messages";

export function parseRecords<T>(
  values: unknown[],
  name: string,
  parse: (value: Record<string, unknown>) => T,
): T[] {
  return values.map((value) => {
    if (!isRecord(value)) {
      throw new Error(`Invalid response: "${name}" contains a non-object`);
    }
    return parse(value);
  });
}

function parseAuthor(author: Record<string, unknown>): TurnAuthor {
  return {
    author_id: readField(author, "author_id", isString),
    name: readField(author, "name", isString),
    is_human: readOptionalField(author, "is_human", isBoolean),
  };
}

function parseCandidate(candidate: Record<string, unknown>): TurnCandidate {
  const editor = readOptionalField(candidate, "editor", isRecord);
  return {
    candidate_id: readField(candidate, "candidate_id", isString),
    raw_content: readField(candidate, "raw_content", isString),
    is_final: readOptionalField(candidate, "is_final", isBoolean),
    create_time: readOptionalField(candidate, "create_time", isString),
    model_type: readOptionalField(candidate, "model_type", isString),
    editor: editor === undefined ? undefined : parseAuthor(editor),
  };
}

export function parseTurn(turn: Record<string, unknown>): Turn {
  const turnKey = readField(turn, "turn_key", isRecord);
  return {
    turn_key: {
      chat_id: readField(turnKey, "chat_id", isString),
      turn_id: readField(turnKey, "turn_id", isString),
    },
    author: parseAuthor(readField(turn, "author", isRecord)),
    candidates: parseRecords(
      readField(turn, "candidates", isArray),
      "candidates",
      parseCandidate,
    ),
    primary_candidate_id: readField(turn, "primary_candidate_id", isString),
    state: readField(turn, "state", isString),
    create_time: readOptionalField(turn, "create_time", isString),
    last_update_time: readOptionalField(turn, "last_update_time", isString),
  };
}

function parseGenerationMode(
  message: Record<string, unknown>,
): UpdateTurnMessage["generation_mode"] {
  const mode = readOptionalField(message, "generation_mode", isRecord);
  if (mode === undefined) {
    return undefined;
  }
  return {
    mode: readField(mode, "mode", isString),
    remaining_quota_frac: readField(mode, "remaining_quota_frac", isNumber),
  };
}

function parseContextStats(
  message: Record<string, unknown>,
): UpdateTurnMessage["context_stats"] {
  const stats = readOptionalField(message, "context_stats", isRecord);
  if (stats === undefined) {
    return undefined;
  }
  return {
    context_usage_stats: parseRecords(
      readField(stats, "context_usage_stats", isArray),
      "context_usage_stats",
      (entry) => ({
        context_type: readField(entry, "context_type", isString),
        usage: readField(entry, "usage", isNumber),
      }),
    ),
  };
}

export function parseMessage(message: unknown): WebSocketMessage | undefined {
  if (!isRecord(message)) {
    return undefined;
  }
  const command = message["command"];
  if (command !== "add_turn" && command !== "update_turn") {
    return undefined;
  }
  const request_id = readField(message, "request_id", isString);
  const chat_info = {
    type: readField(
      readField(message, "chat_info", isRecord),
      "type",
      isString,
    ),
  };
  const turn = parseTurn(readField(message, "turn", isRecord));
  if (command === "add_turn") {
    return { command, request_id, chat_info, turn };
  }
  return {
    command,
    request_id,
    chat_info,
    turn,
    generation_mode: parseGenerationMode(message),
    context_stats: parseContextStats(message),
  };
}
