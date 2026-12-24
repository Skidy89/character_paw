import {
  isArray,
  isBoolean,
  isNullString,
  isNumber,
  isRecord,
  isString,
  readField,
  readOptionalField,
} from "../utils/utils";

export interface SearchCharacter {
  external_id: string;
  name: string;
  participant__name: string;
  title: string;
  description: string;
  greeting: string;
  avatar_file_name: string;
  has_avatar: boolean;
  has_definition: boolean;
  is_licensed_professional: boolean;
  lorebook_id: string | null;
  gender: string;
  primary_language: string;
  user_id: number;
  user__username: string;
  created_at: number;
  updated_at: number;
  num_interactions: number;
  participant__num_interactions: number;
  num_likes: number;
  num_chats: number;
  tag: string;
  tag_id: string;
  tag_v2: string;
  tag_id_v2: string;
  tags: string;
  tag_ids: string;
  score?: number;
  __score?: number;
  vector_distance?: number;
  head_click_label?: number;
  head_conversion_label?: number;
  head_conversion_v2_label?: number;
}

export interface SearchTag {
  id: string;
  name: string;
}

export interface SearchCharactersResult {
  characters: SearchCharacter[];
  tags: SearchTag[];
  uuid: string;
  safetyFiltered: boolean;
  nextCursor: string | null;
  adsContext?: {
    content_tier: number;
    ads_eligible: boolean;
  };
}

function readRecords(
  source: Record<string, unknown>,
  key: string,
): Record<string, unknown>[] {
  return readField(source, key, isArray).map((item) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid response: "${key}" contains a non-object`);
    }
    return item;
  });
}

function parseSearchCharacter(raw: Record<string, unknown>): SearchCharacter {
  const text = (key: string): string => readField(raw, key, isString);
  const flag = (key: string): boolean => readField(raw, key, isBoolean);
  const count = (key: string): number => readField(raw, key, isNumber);
  const signal = (key: string): number | undefined =>
    readOptionalField(raw, key, isNumber);

  return {
    external_id: text("external_id"),
    name: text("name"),
    participant__name: text("participant__name"),
    title: text("title"),
    description: text("description"),
    greeting: text("greeting"),
    avatar_file_name: text("avatar_file_name"),
    has_avatar: flag("has_avatar"),
    has_definition: flag("has_definition"),
    is_licensed_professional: flag("is_licensed_professional"),
    lorebook_id: readField(raw, "lorebook_id", isNullString),
    gender: text("gender"),
    primary_language: text("primary_language"),
    user_id: count("user_id"),
    user__username: text("user__username"),
    created_at: count("created_at"),
    updated_at: count("updated_at"),
    num_interactions: count("num_interactions"),
    participant__num_interactions: count("participant__num_interactions"),
    num_likes: count("num_likes"),
    num_chats: count("num_chats"),
    tag: text("tag"),
    tag_id: text("tag_id"),
    tag_v2: text("tag_v2"),
    tag_id_v2: text("tag_id_v2"),
    tags: text("tags"),
    tag_ids: text("tag_ids"),
    score: signal("score"),
    __score: signal("__score"),
    vector_distance: signal("vector_distance"),
    head_click_label: signal("head_click_label"),
    head_conversion_label: signal("head_conversion_label"),
    head_conversion_v2_label: signal("head_conversion_v2_label"),
  };
}

export function parseSearchCharacters(
  response: unknown,
): SearchCharactersResult {
  const entry = isArray(response) ? response[0] : undefined;
  if (!isRecord(entry)) {
    throw new Error("Invalid response: the search is not a tRPC batch");
  }
  const result = readField(entry, "result", isRecord);
  const json = readField(readField(result, "data", isRecord), "json", isRecord);
  const adsContext = readOptionalField(json, "adsContext", isRecord);

  return {
    characters: readRecords(json, "characters").map((character) =>
      parseSearchCharacter(character),
    ),
    tags: readRecords(json, "tags").map((tag) => ({
      id: readField(tag, "id", isString),
      name: readField(tag, "name", isString),
    })),
    uuid: readField(json, "uuid", isString),
    safetyFiltered: readField(json, "safetyFiltered", isBoolean),
    nextCursor: readField(json, "nextCursor", isNullString),
    adsContext: adsContext && {
      content_tier: readField(adsContext, "content_tier", isNumber),
      ads_eligible: readField(adsContext, "ads_eligible", isBoolean),
    },
  };
}
